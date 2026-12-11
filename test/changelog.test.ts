import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { describe, it } from 'node:test';
import { loadChangelog } from '../src/core/changelog.ts';
import { tokenHistory } from '../src/core/history.ts';
import { checkTokens } from '../src/core/check.ts';
import { contextFiles } from '../src/core/context.ts';
import { updateToken } from '../src/core/edit.ts';
import { formatDiffMarkdown } from '../src/core/diff.ts';
import { buildModel, loadTokenbook } from '../src/core/load.ts';
import { handleMcpMessage } from '../src/core/mcp.ts';
import { cli, fixture, px, resolvedConfig } from './helpers.ts';

const diff = (name: string | undefined, date: string) => ({
  format: 1,
  ...(name ? { name } : {}),
  date,
  from: { title: 'A', count: 1 },
  to: { title: 'A', count: 1 },
  added: [],
  removed: [],
  changed: [],
});

const tokens = { 'tokens/a.json': { space: { $type: 'dimension', 1: { $value: px(4) } } } };

describe('changelog', () => {
  it('keeps history and rules for a token named __proto__', async () => {
    const config = await resolvedConfig({
      'tokens/a.json': { ['__proto__']: { $type: 'dimension', $value: px(4) } },
      'rules/__proto__.md': 'Custom gap.',
      'tokenbook-changes/01.json': {
        ...diff('Release', '2026-01-01'),
        added: [
          {
            id: '__proto__',
            type: 'dimension',
            cssVar: '--__proto__',
            values: { default: { css: '4px' } },
          },
        ],
      },
    });
    const model = await buildModel(config);
    assert.equal(Object.hasOwn(model.rules, '__proto__'), true);
    assert.equal(Object.hasOwn(tokenHistory(model.changelog), '__proto__'), true);
  });

  it('exports context when a section name matches an inherited property without a rule', async () => {
    const config = await resolvedConfig({
      'tokens/a.json': { constructor: { $type: 'dimension', $value: px(4) } },
    });
    const model = await buildModel(config);
    assert.match(contextFiles(model)['tokens.md'], /--constructor/);
  });

  it('keeps stable anchors when repeated names collide across batches', async () => {
    const config = await resolvedConfig({
      ...tokens,
      ...Object.fromEntries(
        Array.from({ length: 30 }, (_, index) => [
          `tokenbook-changes/00-${index}.json`,
          diff(`Earlier-${index}`, '2025-12-01'),
        ])
      ),
      'tokenbook-changes/01.json': diff('Release', '2026-01-01'),
      'tokenbook-changes/02.json': diff('Release-2', '2026-01-02'),
      'tokenbook-changes/03.json': diff('Release', '2026-01-03'),
      'tokenbook-changes/04.json': diff('Release-3', '2026-01-04'),
      'tokenbook-changes/05.json': diff('Release', '2026-01-05'),
    });
    const ids = (await loadChangelog(config)).map(({ id }) => id);
    assert.equal(new Set(ids).size, 35);
    assert.deepEqual(ids.slice(0, 5), [
      'release-4',
      'release-3-2',
      'release-3',
      'release-2',
      'release',
    ]);
  });

  it('records a dependent value change even when CSS rounding leaves the display identical', async () => {
    const config = await resolvedConfig({
      'tokens/a.json': {
        gap: { $type: 'dimension', $value: px(0.12341) },
        alias: { $value: '{gap}' },
        unchanged: { $type: 'dimension', $value: px(0.12341) },
      },
    });
    await updateToken(
      config,
      'gap',
      'dimension',
      {
        values: { 'tokens/a.json': '0.12342px' },
      },
      config.rootDir
    );
    const model = await buildModel(config);
    const [entry] = model.changelog;
    assert.deepEqual(
      entry.changed.map(({ id }) => id),
      ['gap', 'alias']
    );
    const [change] = entry.changed[1].changes;
    assert.deepEqual(change.before, change.after);
    assert.equal(change.resolvedValueChanged, true);
    assert.equal(tokenHistory(model.changelog).alias[0].changes[0].resolvedValueChanged, true);
    assert.match(formatDiffMarkdown(entry), /resolved value changed/);
  });
  it('keeps the previous name and values of all themes in a rename entry', async () => {
    const config = await resolvedConfig(
      {
        'tokens/a.json': { space: { small: { $type: 'dimension', $value: px(4) } } },
        'themes/light.json': {},
        'themes/dark.json': { space: { small: { $value: px(8) } } },
      },
      { themes: { light: ['themes/light.json'], dark: ['themes/dark.json'] } }
    );
    await updateToken(config, 'space.small', 'dimension', { name: 'compact' }, config.rootDir);
    const model = await buildModel(config);
    const [item] = tokenHistory(model.changelog)['space.compact'];
    assert.equal(item.renamedFrom, 'space.small');
    assert.deepEqual(item.addedByMode, { light: { css: '4px' }, dark: { css: '8px' } });
    const reply = (await handleMcpMessage(async () => model, {
      id: 1,
      method: 'tools/call',
      params: { name: 'get_changelog', arguments: { id: 'space.compact' } },
    })) as { result: { content: { text: string }[] } };
    const history = JSON.parse(reply.result.content[0].text);
    assert.equal(history.total, 1);
    assert.deepEqual(history.items[0].added, model.changelog[0].added);
    assert.deepEqual(history.items[0].removed, model.changelog[0].removed);
  });

  it('records an equal-CSS pointer edit without exposing the source of a hidden token', async () => {
    const config = await resolvedConfig(
      {
        'tokens/a.json': {
          privateFont: {
            $type: 'typography',
            $value: {
              fontFamily: 'Inter',
              fontSize: px(16),
              fontWeight: 1,
              letterSpacing: px(0),
              lineHeight: 1,
            },
          },
          selected: { $type: 'number', $ref: '#/privateFont/$value/fontWeight' },
        },
      },
      { sections: [{ id: 'private-font', tokens: ['privateFont'], hidden: true }] }
    );
    await updateToken(
      config,
      'selected',
      'number',
      {
        values: { 'tokens/a.json': '{"$ref":"#/privateFont/$value/lineHeight"}' },
      },
      config.rootDir
    );
    const model = await buildModel(config);
    const [entry] = model.changelog;
    const [change] = entry.changed[0].changes;
    assert.deepEqual(change, {
      mode: 'default',
      before: { css: '1' },
      after: { css: '1' },
      definitionChanged: true,
    });
    assert.deepEqual(tokenHistory(model.changelog).selected[0].changes, [change]);
    assert.doesNotMatch(JSON.stringify(model.changelog), /privateFont|lineHeight/);
    assert.match(contextFiles(model)['llms-full.txt'], /definition changed/);
  });

  it('marks a change when publication hides two different reference targets', async () => {
    const config = await resolvedConfig(
      {
        'tokens/a.json': {
          privateScale: {
            $type: 'number',
            first: { $value: 1 },
            second: { $value: 1 },
          },
          selected: { $value: '{privateScale.first}' },
        },
      },
      { sections: [{ id: 'private-scale', tokens: ['privateScale'], hidden: true }] }
    );
    await updateToken(
      config,
      'selected',
      'number',
      {
        values: { 'tokens/a.json': '{privateScale.second}' },
      },
      config.rootDir
    );
    const [entry] = (await buildModel(config)).changelog;
    assert.deepEqual(entry.changed[0].changes, [
      {
        mode: 'default',
        before: { css: '1' },
        after: { css: '1' },
        definitionChanged: true,
      },
    ]);
    assert.doesNotMatch(JSON.stringify(entry), /privateScale/);
  });

  it('collects the history of a token from the entries', async () => {
    const model = await loadTokenbook('examples/pbstyles/tokenbook.config.json');
    const history = tokenHistory(model.changelog);
    const [change] = history['component.button.fill'];
    assert.equal(change.title, 'Демо 1.0');
    assert.equal(change.entry, model.changelog[0].id);
    assert.deepEqual(change.changes[0].after, { css: '#2563eb', ref: 'color.primary.300' });
    assert.equal(
      history['motion.transition.fade'][0].added?.css,
      '180ms cubic-bezier(0.2, 0, 0, 1) 0ms'
    );
    // Удалённого токена на сайте нет — истории у него тоже.
    assert.equal(history['motion.transition.instant'], undefined);
    assert.deepEqual(tokenHistory([]), {});
  });

  it('loads entries newest first: by date, then by version', async () => {
    const config = await resolvedConfig(
      {
        ...tokens,
        'changes/a.json': diff('1.9.0', '2026-01-01'),
        'changes/b.json': diff('1.10.0', '2026-01-01'),
        'changes/c.json': diff('2.0.0', '2026-03-01'),
        'changes/no-name.json': diff(undefined, '2025-12-01'),
      },
      { changelog: ['changes/*.json'] }
    );
    const entries = await loadChangelog(config);
    assert.deepEqual(
      entries.map((entry) => entry.id),
      ['2.0.0', '1.10.0', '1.9.0', 'no-name']
    );
    assert.deepEqual(await loadChangelog({ ...config, changelog: undefined }), []);
  });

  it('check: rejects files that are not diffs and the reserved section id', async () => {
    const config = await resolvedConfig(
      { ...tokens, 'changes/bad.json': { hello: 1 }, 'changes/broken.json': '{' },
      { changelog: ['changes/*.json'], sections: [{ id: 'changelog', tokens: ['space'] }] }
    );
    const report = await checkTokens(config);
    assert.deepEqual(report.errors.map((issue) => issue.code).sort(), [
      'invalid-changelog',
      'invalid-changelog',
      'reserved-section-id',
    ]);
    for (const id of ['ai', 'rules', 'en']) {
      const config = await resolvedConfig(tokens, { sections: [{ id, tokens: ['space'] }] });
      assert.deepEqual(
        (await checkTokens(config)).errors.map((issue) => `${issue.code}:${issue.token}`),
        [`reserved-section-id:${id}`]
      );
    }
    const none = await resolvedConfig(tokens, { changelog: ['nope/*.json'] });
    assert.deepEqual(
      (await checkTokens(none)).warnings.map((issue) => issue.code),
      ['no-changelog']
    );
  });

  it('diff --name writes a file the site can read', async () => {
    const dir = await fixture({
      'old/tokenbook.config.json': { source: ['tokens/*.json'] },
      'old/tokens/a.json': tokens['tokens/a.json'],
      'new/tokenbook.config.json': { source: ['tokens/*.json'], changelog: ['changes/*.json'] },
      'new/tokens/a.json': {
        space: { $type: 'dimension', 1: { $value: px(4) }, 2: { $value: px(8) } },
      },
    });
    const out = join(dir, 'new', 'changes', '1.1.0.json');
    const result = cli(
      'diff',
      '--from',
      join(dir, 'old'),
      '--config',
      join(dir, 'new', 'tokenbook.config.json'),
      '--name',
      '1.1.0',
      '--json',
      '--out',
      out
    );
    assert.equal(result.status, 0, result.stderr);
    const written = JSON.parse(readFileSync(out, 'utf8'));
    assert.equal(written.name, '1.1.0');
    assert.match(written.date, /^\d{4}-\d{2}-\d{2}$/);
    const model = await loadTokenbook(join(dir, 'new', 'tokenbook.config.json'));
    assert.equal(model.changelog[0].id, '1.1.0');
    assert.deepEqual(
      model.changelog[0].added.map((token) => token.id),
      ['space.2']
    );
    assert.match(contextFiles(model)['llms.txt'], /- \[Changelog\]\(\/changelog\/\)/);

    const recorded = cli('diff', '--from', join(dir, 'old'), '--to', join(dir, 'new'), '--record');
    assert.equal(recorded.status, 0, recorded.stderr);
    assert.match(recorded.stderr, /Changelog entry saved/);
    const entries = (await loadTokenbook(join(dir, 'new', 'tokenbook.config.json'))).changelog;
    assert.equal(entries.length, 2);
    assert.ok(
      entries.find((entry) => entry.recordedAt)?.added.some((token) => token.id === 'space.2')
    );
  });

  it('records committed edits with before and after values and exposes them to agents', async () => {
    const config = await resolvedConfig(tokens);
    await updateToken(
      config,
      'space.1',
      'dimension',
      {
        values: { 'tokens/a.json': '8px' },
        description: 'Card gutter',
      },
      config.rootDir
    );
    await updateToken(
      config,
      'space.1',
      'dimension',
      { values: { 'tokens/a.json': '8px' } },
      config.rootDir
    );
    await assert.rejects(
      updateToken(
        config,
        'space.1',
        'dimension',
        { values: { 'tokens/a.json': '{missing}' } },
        config.rootDir
      )
    );

    const model = await buildModel(config);
    assert.equal(readdirSync(join(config.rootDir, 'tokenbook-changes')).length, 1);
    const [entry] = model.changelog;
    assert.equal(entry.date, entry.recordedAt?.slice(0, 10));
    assert.deepEqual(entry.changed[0].changes, [
      { mode: 'default', before: { css: '4px' }, after: { css: '8px' } },
    ]);
    assert.deepEqual(entry.changed[0].description, { before: null, after: 'Card gutter' });
    const files = contextFiles(model);
    assert.match(files['llms-full.txt'], /\| space\.1 \| default \| `4px` \| `8px` \|/);
    assert.deepEqual(JSON.parse(files['tokens.json']).changelog, model.changelog);

    const preview = await buildModel(
      {
        ...config,
        sections: [{ id: 'spacing', tokens: ['space'], hidden: true }],
      },
      { preview: true }
    );
    assert.equal(preview.changelog.length, 1);
    assert.equal(JSON.parse(contextFiles(preview)['tokens.json']).changelog, undefined);
    for (const [source, total] of [
      [model, 1],
      [preview, 0],
    ] as const) {
      const reply = (await handleMcpMessage(async () => source, {
        id: 1,
        method: 'tools/call',
        params: { name: 'get_changelog', arguments: { id: 'space.1' } },
      })) as { result: { content: { text: string }[] } };
      const history = JSON.parse(reply.result.content[0].text);
      assert.equal(history.total, total);
      assert.deepEqual(history.items, total ? [entry] : []);
    }
  });

  it('pbstyles has a changelog', async () => {
    const model = await loadTokenbook('examples/pbstyles/tokenbook.config.json');
    assert.equal(model.changelog[0].name, 'Демо 1.0');
    assert.ok(model.changelog[0].changed.some((token) => token.deprecated));
  });
});
