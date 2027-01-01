import { createHash } from 'node:crypto';
import { realpath, rm } from 'node:fs/promises';
import { relative, resolve, sep } from 'node:path';
import { publishedModel } from './context.ts';
import { diffModels } from './diff.ts';
import { gitSnapshot } from './git-snapshot.ts';
import { buildImpact } from './impact.ts';
import { buildModel } from './load.ts';
import { loadConfig } from './token-sources.ts';
import type { TokenbookModel } from './types.ts';

const parts = ['changes', 'unchanged', 'checks', 'usage', 'literals'] as const;

export const impactTool = {
  name: 'get_impact',
  description:
    'Local, read-only comparison with Git HEAD. Start with changes. Count distinct ids with valueChanged=true. Follow before/after paths for dependencies. Request checks for audit changes, usage for code references or literals for unconfirmed matches. Pass revision across pages and parts. Restart on stale_revision.',
  annotations: { readOnlyHint: true },
  inputSchema: {
    type: 'object',
    additionalProperties: false,
    properties: {
      part: { type: 'string', enum: parts, default: 'changes' },
      mode: {
        type: 'string',
        description: 'Theme for changes, unchanged or checks. Includes global checks.',
      },
      offset: { type: 'integer', minimum: 0, default: 0 },
      limit: { type: 'integer', minimum: 1, maximum: 100, default: 25 },
      revision: { type: 'string', description: 'Required after the first page.' },
    },
  },
};

export async function readImpact(file: string, model: TokenbookModel) {
  const snapshot = await gitSnapshot(file, 'HEAD');
  try {
    const [base, config] = await Promise.all([loadConfig(snapshot.file), loadConfig(file)]);
    const from = publishedModel(
      await buildModel(base, { skipChangelog: true, includeReferences: true })
    );
    const root = await realpath(config.rootDir);
    const usage = [];
    let excluded = 0;
    for (const path of config.usage ?? []) {
      const absolute = resolve(config.rootDir, path);
      const local = relative(root, await realpath(absolute).catch(() => absolute));
      if (local === '..' || local.startsWith('..' + sep)) excluded++;
      else usage.push(path);
    }
    const report = await buildImpact(
      from,
      model,
      diffModels(from, model),
      { ...config, usage },
      base
    );
    const modelRevision =
      model.devRevision ?? createHash('sha256').update(JSON.stringify(model)).digest('hex');
    const revision = createHash('sha256')
      .update(JSON.stringify([snapshot.sha, modelRevision, report]))
      .digest('hex');
    return { report, revision, modelRevision, base: snapshot.sha, excluded };
  } finally {
    await rm(snapshot.dir, { recursive: true, force: true });
  }
}

export async function impactPage(
  args: Record<string, unknown>,
  read: () => ReturnType<typeof readImpact>,
  audit: boolean
) {
  const { part = 'changes', mode, offset = 0, limit = 25, revision: expected } = args;
  if (
    Object.keys(args).some((key) => !Object.hasOwn(impactTool.inputSchema.properties, key)) ||
    !parts.some((value) => value === part) ||
    (mode !== undefined && (typeof mode !== 'string' || part === 'usage' || part === 'literals')) ||
    typeof offset !== 'number' ||
    !Number.isSafeInteger(offset) ||
    offset < 0 ||
    typeof limit !== 'number' ||
    !Number.isInteger(limit) ||
    limit < 1 ||
    limit > 100 ||
    (expected !== undefined && typeof expected !== 'string') ||
    (offset > 0 && !expected)
  )
    throw new Error(
      'Invalid get_impact arguments. Check tools/list and send revision with offset.'
    );
  if (part === 'checks' && !audit) throw new Error('Audit is disabled.');
  const { report, revision, modelRevision, base, excluded } = await read().catch(() => {
    throw new Error(
      'Cannot compare with HEAD. Check the Git commit, config and token files with tokenbook diff --git HEAD --impact.'
    );
  });
  if (expected !== undefined && expected !== revision)
    throw new Error(
      'stale_revision: discard earlier pages and restart without revision or offset.'
    );
  if (mode !== undefined && ![...report.themes.before, ...report.themes.after].includes(mode))
    throw new Error('Unknown theme.');
  const rows =
    part === 'checks'
      ? report.audit.findings
      : part === 'usage'
        ? report.usage.locations
        : part === 'literals'
          ? report.usage.literals
          : part === 'unchanged'
            ? report.unchanged
            : report.changes;
  const items =
    mode === undefined
      ? rows
      : rows.filter((row) => !('mode' in row) || !row.mode || row.mode === mode);
  return {
    revision,
    modelRevision,
    base,
    part,
    mode: mode ?? null,
    themes: report.themes,
    coverage: {
      tokens: 'published per revision',
      usage: excluded ? 'partial' : report.usage.status,
      scanned: report.usage.scanned,
      audit,
    },
    diagnostics: {
      excluded,
      unavailable: report.usage.unavailable.length,
      ...(audit && {
        settingsChanged: report.audit.settingsChanged,
        uncompared: report.audit.findings.filter((row) => row.status === 'uncompared').length,
      }),
    },
    total: items.length,
    offset,
    nextOffset: offset + limit < items.length ? offset + limit : null,
    items: items.slice(offset, offset + limit),
  };
}
