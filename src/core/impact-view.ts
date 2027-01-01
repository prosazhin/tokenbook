import { isLocalPreview } from './project-paths.ts';
import type { TokenbookModel } from './types.ts';
import { rm } from 'node:fs/promises';
import { resolve } from 'node:path';
import { diffModels } from './diff.ts';
import { gitSnapshot } from './git-snapshot.ts';
import { buildImpact } from './impact.ts';
import { buildModel } from './load.ts';
import { loadConfig } from './token-sources.ts';
import { fieldVar, typographyFields } from './usage.ts';
import { modelTokens } from './tree.ts';

export async function impactView(
  file: string,
  ref: string,
  preview: boolean,
  current?: TokenbookModel
) {
  const snapshot = await gitSnapshot(resolve(file), ref);
  try {
    const [base, config] = await Promise.all([loadConfig(snapshot.file), loadConfig(file)]);
    if (!preview && config.publish?.changelog === false)
      throw new Error('Enable publish.changelog to export the impact report');
    const [from, to] = await Promise.all([
      buildModel(base, { preview, skipChangelog: true, includeReferences: true }),
      preview && current
        ? current
        : buildModel(config, { preview, skipChangelog: true, includeReferences: true }),
    ]);
    const report = await buildImpact(
      from,
      to,
      diffModels(from, to),
      preview ? config : { ...config, usage: [] },
      base
    );
    const visible = new Set(modelTokens(to).map(({ token }) => token.id));
    // Статика получает только строки текущего каталога. Не переносим пути, Git и удалённые токены.
    const changes = report.changes.filter((row) => preview || visible.has(row.id));
    if (!preview) {
      for (const row of changes) {
        for (const value of [row.before, row.after])
          if (value)
            value.paths = value.paths.filter((path) => path.every((id) => visible.has(id)));
      }
    }
    const warnings = report.audit.findings.filter(
      (f) =>
        f.status === 'new' &&
        f.after?.level === 'warning' &&
        (preview || to.publish.audit) &&
        f.tokens.every((id) => visible.has(id))
    );
    const playground =
      preview && config.playground
        ? {
            revision: current?.devRevision,
            sha: snapshot.sha,
            button: config.playground.button === true,
            pages: Array.isArray(config.playground.pages)
              ? config.playground.pages.filter(isLocalPreview)
              : [],
            versions: [from, to].map((model) =>
              Object.fromEntries(
                model.modes.map((mode) => {
                  const variables: Record<string, string> = {};
                  for (const { token } of modelTokens(model)) {
                    if (!Object.hasOwn(token.modes, mode)) continue;
                    const value = token.modes[mode];
                    variables[token.cssVar] = value.css;
                    for (const field of typographyFields(token, mode)) {
                      if (value.fields?.[field] !== undefined)
                        variables[fieldVar(token, field)] = value.fields[field];
                    }
                  }
                  return [mode, variables];
                })
              )
            ),
          }
        : undefined;
    return {
      ...(playground && { playground }),
      changes,
      warnings,
      incomplete:
        (preview || to.publish.audit) &&
        (report.audit.settingsChanged ||
          report.audit.findings.some(
            (f) => f.status === 'uncompared' && (preview || f.tokens.every((id) => visible.has(id)))
          )),
      unchanged: report.unchanged.filter(
        (item) => preview || item.paths.every((path) => path.every((id) => visible.has(id)))
      ),
      ...(preview ? { sha: snapshot.sha, usage: report.usage } : {}),
    };
  } finally {
    await rm(snapshot.dir, { recursive: true, force: true });
  }
}

export type ImpactView = Awaited<ReturnType<typeof impactView>>;
