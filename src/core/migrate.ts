import { createHash } from 'node:crypto';
import { realpath } from 'node:fs/promises';
import { dirname, resolve, relative } from 'node:path';
import { reviewTokenEdit } from './edit.ts';
import { tailwindVar } from './css.ts';
import { fieldVar, typographyFields } from './usage.ts';
import { diffModels } from './diff.ts';
import { buildImpact } from './impact.ts';
import { compareAudit } from './impact-audit.ts';
import { buildModel } from './load.ts';
import { commitProjectFiles, planProjectChange } from './project-files.ts';
import { withProjectLock } from './project-lock.ts';
import { insideRoot, outside, relativePath } from './project-paths.ts';
import { replaceReferences } from './rules.ts';
import { scanUsage } from './scan.ts';
import { loadConfig } from './token-sources.ts';
import { modelTokens } from './tree.ts';

export async function checkRoles(file: string) {
  const config = await loadConfig(file);
  const model = await buildModel(config, { preview: true, includeReferences: true });
  const tokens = new Map(modelTokens(model).map(({ token }) => [token.id, token]));
  const roles = [...(config.roles ?? [])];
  for (const [key, markdown] of Object.entries(model.rules)) {
    // Обычные ссылки правил участвуют в переименовании и проверке удаления. Не читаем примеры кода.
    const marked = replaceReferences(markdown, (id) => '⟦' + id + '⟧');
    for (const line of marked.split('\n')) {
      if (!line.startsWith('@role ') || !line.includes('⟦')) continue;
      const match = line.match(/^@role (⟦[^⟧]+⟧) → (⟦[^⟧]+⟧(?:, ⟦[^⟧]+⟧)*)\s*$/);
      if (!match) throw new Error('Invalid @role in ' + key + '. Use @role {token} → {allowed}.');
      roles.push({
        token: match[1].slice(1, -1),
        allowed: match[2].split(', ').map((ref) => ref.slice(1, -1)),
      });
    }
  }
  return roles.flatMap(({ token, allowed, exception }) => {
    if (!token || !Array.isArray(allowed) || !allowed.length || allowed.some((id) => !id))
      throw new Error('Each role needs a token and allowed token ids.');
    if (exception && (!exception.owner?.trim() || !exception.reason?.trim()))
      throw new Error('An exception needs an owner and reason.');
    return model.modes.map((mode) => {
      const value = tokens.get(token)?.modes[mode];
      const refs = value?.references ?? [];
      const matches = allowed.filter(
        (id) => value && tokens.get(id)?.modes[mode]?.css === value.css
      );
      const result =
        !value || !allowed.every((id) => tokens.get(id)?.modes[mode])
          ? 'unknown'
          : refs.length === 1 && allowed.includes(refs[0])
            ? 'pass'
            : refs.length
              ? 'violation'
              : matches.length
                ? 'suspect'
                : 'unknown';
      return { token, mode, allowed, refs, matches, result, ...(exception && { exception }) };
    });
  });
}

export async function migrate(
  file: string,
  args: {
    from?: string;
    to?: string;
    value?: string;
    source?: string;
    remove?: boolean;
    apply?: string;
    undo?: string;
    code?: string[];
  }
) {
  file = await realpath(file);
  const root = dirname(file);
  return withProjectLock(root, async () => {
    const config = await loadConfig(file);
    if (args.undo !== undefined) {
      if (
        !/^[a-f0-9]{64}$/.test(args.undo) ||
        args.apply !== undefined ||
        args.source !== undefined ||
        args.value !== undefined ||
        args.remove ||
        args.to ||
        args.from ||
        args.code?.length
      )
        throw new Error('Use migrate --undo <receipt> alone.');
      const log = await planProjectChange(
        resolve(root, '.tokenbook/migrations', args.undo + '.json'),
        null,
        root
      );
      if (
        typeof log.before !== 'string' ||
        createHash('sha256').update(log.before).digest('hex') !== args.undo
      )
        throw new Error('Missing or changed migration receipt.');
      const batch = [];
      for (const entry of JSON.parse(log.before)) {
        if (typeof entry.before !== 'string' && entry.before !== null)
          throw new Error('Invalid migration receipt.');
        const change = await planProjectChange(insideRoot(root, entry.path), entry.before, root);
        if (change.target !== change.file || change.before !== entry.after)
          throw new Error('Changed since migration: ' + entry.path);
        batch.push(change);
      }
      await commitProjectFiles([...batch, log], {
        verifyAfter: async () => {
          await buildModel(await loadConfig(file), { preview: true });
        },
      });
      return { undone: args.undo };
    }
    const id = args.from;
    if (
      !id ||
      Number(!!args.to) + Number(!!args.remove) + Number(args.value !== undefined) !== 1 ||
      (args.value !== undefined) !== !!args.source ||
      (!args.to && args.code?.length)
    )
      throw new Error(
        'Use migrate --from <id> with --to <name>, --remove or --source <file> --value <value>.'
      );
    if (args.source && outside(relative(root, await realpath(insideRoot(root, args.source)))))
      throw new Error('Select a token file inside the project.');
    const model = await buildModel(config, { preview: true, skipChangelog: true });
    const token = modelTokens(model).find((row) => row.token.id === id)?.token;
    if (!token) throw new Error('Token not found: ' + id);
    if (args.to === token.path.at(-1)) throw new Error('Name unchanged.');
    const locations: { id: string; variable: string; file: string; line: number }[] = [];
    const unavailable: string[] = [];
    const scan = await scanUsage(
      model,
      { cwd: config.rootDir, paths: args.value === undefined ? (config.usage ?? []) : [] },
      {
        previous: model,
        prefixes: config.usagePrefixes,
        ids: new Set([id]),
        exclude: [
          config.output ?? 'tokenbook-static',
          ...model.generate.flatMap((o) => (o.path ? [o.path] : [])),
        ].map((p) => resolve(config.rootDir, p)),
        locations,
        unavailable,
      }
    );
    const review = {
      id,
      referencedBy: token.referencedBy,
      locations,
      unavailable,
      scanned: scan.files,
      dynamic: 'manual review',
    };
    let plan: object | undefined;
    try {
      await reviewTokenEdit(
        file,
        id,
        token.type,
        args.value !== undefined && args.source
          ? { values: { [args.source]: args.value } }
          : args.to
            ? { name: args.to }
            : null,
        async (batch, before, after, journal) => {
          if (args.remove && unavailable.length)
            throw new Error('Check unavailable usage paths before removing this token.');
          if (args.remove && locations.length)
            throw new Error('Replace the code references before removing this token.');
          const target = [...token.path.slice(0, -1), args.to].join('.');
          const prefixes = new Set(['', ...(config.usagePrefixes ?? [])]);
          const replacements = new Map<string, string>();
          if (args.code?.length && args.to) {
            const next = modelTokens(after).find((row) => row.token.id === target)?.token;
            if (!next) throw new Error('Missing replacement variable.');
            const variables = new Set<string>();
            for (const row of locations) {
              if (args.code.includes(row.file)) variables.add(row.variable);
            }
            const pairs: [string, string | undefined][] = [[token.cssVar, next.cssVar]];
            for (const field of typographyFields(token))
              pairs.push([fieldVar(token, field), fieldVar(next, field)]);
            if (before.generate.some((item) => item.format === 'tailwind')) {
              const alias = tailwindVar(token);
              if (alias) pairs.push([alias, tailwindVar(next) || undefined]);
            }
            for (const [from, to] of pairs) {
              for (const prefix of prefixes) {
                const variable = '--' + prefix + from.slice(2);
                if (!variables.has(variable)) continue;
                if (!to) throw new Error('Missing replacement for ' + variable);
                const replacement = '--' + prefix + to.slice(2);
                if (replacements.has(variable) && replacements.get(variable) !== replacement)
                  throw new Error('Ambiguous replacement for ' + variable);
                replacements.set(variable, replacement);
              }
            }
            for (const [version, selected, names] of [
              [before, id, new Set(replacements.keys())],
              [after, target, new Set(replacements.values())],
            ] as const) {
              const tailwind = version.generate.some((item) => item.format === 'tailwind');
              for (const { token: other } of modelTokens(version)) {
                if (other.id === selected) continue;
                for (const variable of [
                  other.cssVar,
                  ...typographyFields(other).map((field) => fieldVar(other, field)),
                  tailwind && tailwindVar(other),
                ]) {
                  if (!variable) continue;
                  for (const prefix of prefixes)
                    if (names.has('--' + prefix + variable.slice(2)))
                      throw new Error('Multiple tokens share a CSS variable. Review ' + variable);
                }
              }
            }
          }
          for (const name of new Set(args.code ?? [])) {
            if (
              !args.to ||
              !name.endsWith('.css') ||
              !locations.some((row) => row.file === name && replacements.has(row.variable))
            )
              throw new Error('Select a reported CSS file: ' + name);
            const change = await planProjectChange<string>(insideRoot(root, name), '', root);
            if (typeof change.before !== 'string') throw new Error('Cannot read ' + name);
            change.after = change.before.replace(
              /\/\*[\s\S]*?\*\/|"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|(?<![\w\u0080-\u{10ffff}-])var\((?:\s|\/\*(?:[^*]|\*(?!\/))*\*\/)*(--[\w\u0080-\u{10ffff}-]+)(?=(?:\s|\/\*(?:[^*]|\*(?!\/))*\*\/)*[,)])/gu,
              (full, key) =>
                replacements.has(key) ? full.slice(0, -key.length) + replacements.get(key) : full
            );
            if (change.before === change.after)
              throw new Error('No editable CSS reference in ' + name);
            batch.push(change);
          }
          const changes = batch.map((change) => {
            if (change.target && change.target !== change.file)
              throw new Error('Review symbolic links manually.');
            if (outside(relative(root, change.target ?? change.file)))
              throw new Error('Migration is restricted to this project.');
            for (const value of [change.before, change.after])
              if (value !== null && typeof value !== 'string' && !Buffer.isBuffer(value))
                throw new Error('Review symbolic links manually.');
            return {
              path: relativePath(root, change.file),
              before: change.before?.toString() ?? null,
              after: change.after?.toString() ?? null,
            };
          });
          const patch = changes.filter((_, index) => batch[index].file !== journal);
          const impact =
            args.value !== undefined
              ? await buildImpact(before, after, diffModels(before, after), config)
              : undefined;
          const audit = impact?.audit ?? compareAudit(before, after);
          if (impact) {
            review.locations = impact.usage.locations;
            review.scanned = impact.usage.scanned;
            review.unavailable = impact.usage.unavailable;
          }
          const revision = createHash('sha256')
            .update(
              JSON.stringify([config, review, patch, before.sections, audit, impact?.changes])
            )
            .digest('hex');
          plan = {
            ...review,
            patch,
            revision,
            applied: false,
            ...(impact && {
              summary: impact.summary,
              changes: impact.changes,
              coverage: impact.usage.status,
            }),
            findings: audit.findings.filter(
              (row) => row.status !== 'existing' || row.before?.value !== row.after?.value
            ),
          };
          if (!args.apply) return false;
          if (revision !== args.apply)
            throw new Error('Stale migration. Review the current patch first.');
          const contents = JSON.stringify(changes);
          const receipt = createHash('sha256').update(contents).digest('hex');
          const log = await planProjectChange(
            resolve(root, '.tokenbook/migrations', receipt + '.json'),
            contents,
            root
          );
          if (log.before !== null) throw new Error('Migration already recorded.');
          batch.push(log);
          plan = { ...plan, applied: true, receipt };
          return true;
        }
      );
    } catch (error) {
      if (args.apply) throw error;
      return { ...review, blocked: (error as Error).message };
    }
    if (!plan && args.apply) throw new Error('Stale migration. Value already set.');
    return plan ?? { ...review, applied: false, patch: [], unchanged: true };
  });
}
