import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { symlinkSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, it } from 'node:test';
import { diffModels, formatDiffMarkdown } from '../src/core/diff.ts';
import { cli, fixture, modelFrom, px, srgb } from './helpers.ts';

const blue = { ...srgb(0, 0, 1), hex: '#0000ff' };
const red = { ...srgb(1, 0, 0), hex: '#ff0000' };
const themes = { light: ['themes/light.json'], dark: ['themes/dark.json'] };

const before = {
  'tokens/a.json': {
    color: { $type: 'color', blue: { $value: blue }, red: { $value: red } },
    space: { $type: 'dimension', 1: { $value: px(4) }, 2: { $value: px(8) } },
  },
  'themes/light.json': { color: { accent: { $value: '{color.blue}' } } },
  'themes/dark.json': { color: { accent: { $value: '{color.blue}' } } },
};
const after = {
  'tokens/a.json': {
    color: { $type: 'color', blue: { $value: blue }, red: { $value: red } },
    space: { $type: 'dimension', 1: { $value: px(4) }, 3: { $value: px(12) } },
    z: { $type: 'number', 2: { $value: 8 } },
  },
  'themes/light.json': { color: { accent: { $value: '{color.blue}' } } },
  'themes/dark.json': { color: { accent: { $value: '{color.red}' } } },
};

describe('diffModels', () => {
  it('reports a type change limited to one theme when its CSS stays the same', async () => {
    const data = {
      'tokens/a.json': { weight: { $type: 'number', $value: 500 } },
      'themes/light.json': {},
      'themes/dark.json': { weight: { $value: 600 } },
    };
    const diff = diffModels(
      await modelFrom(data, { themes }),
      await modelFrom(
        {
          ...data,
          'themes/light.json': { weight: { $type: 'fontWeight', $value: 500 } },
        },
        { themes }
      )
    );
    assert.deepEqual(diff.changed, [
      {
        id: 'weight',
        cssVar: '--weight',
        changes: [
          {
            mode: 'light',
            before: { css: '500' },
            after: { css: '500' },
            type: { before: 'number', after: 'fontWeight' },
          },
        ],
      },
    ]);
    assert.match(
      formatDiffMarkdown(diff),
      /\| weight \| light \| `500` \(number\) \| `500` \(fontWeight\) \|/
    );
  });

  it('keeps a type change in the last theme local and ignores reordered themes', async () => {
    const data = {
      'tokens/a.json': { weight: { $type: 'number', $value: 500 } },
      'themes/light.json': {},
      'themes/dark.json': { weight: { $value: 600 } },
    };
    const changed = {
      ...data,
      'themes/dark.json': { weight: { $type: 'fontWeight', $value: 600 } },
    };
    const a = await modelFrom(data, { themes });
    const b = await modelFrom(changed, { themes });
    const reordered = await modelFrom(changed, {
      themes: { dark: themes.dark, light: themes.light },
    });
    assert.deepEqual(diffModels(a, b).changed, [
      {
        id: 'weight',
        cssVar: '--weight',
        changes: [
          {
            mode: 'dark',
            before: { css: '600' },
            after: { css: '600' },
            type: { before: 'number', after: 'fontWeight' },
          },
        ],
      },
    ]);
    assert.deepEqual(diffModels(b, reordered).changed, []);
  });

  it('ignores changes to the order of properties in source values', async () => {
    const a = await modelFrom({
      'tokens/a.json': { space: { $type: 'dimension', $value: { value: 4, unit: 'px' } } },
    });
    const b = await modelFrom({
      'tokens/a.json': { space: { $type: 'dimension', $value: { unit: 'px', value: 4 } } },
    });
    assert.deepEqual(diffModels(a, b).changed, []);
  });

  it('finds added, removed and changed tokens per theme', async () => {
    const diff = diffModels(
      await modelFrom(before, { themes }),
      await modelFrom(after, { themes }),
      {
        from: 'v1',
        to: 'v2',
      }
    );
    assert.deepEqual(
      diff.added.map((t) => t.id),
      ['space.3', 'z.2']
    );
    assert.deepEqual(
      diff.removed.map((t) => t.id),
      ['space.2']
    );
    assert.deepEqual(diff.changed, [
      {
        id: 'color.accent',
        cssVar: '--color-accent',
        changes: [
          {
            mode: 'dark',
            before: { css: '#0000ff', ref: 'color.blue' },
            after: { css: '#ff0000', ref: 'color.red' },
          },
        ],
      },
    ]);
    assert.equal(diff.from.label, 'v1');
    assert.equal(diff.to.count, 6);
  });

  it('reports type and reference changes', async () => {
    const a = await modelFrom({
      'tokens/a.json': {
        x: { $type: 'number', $value: 1 },
        y: { $type: 'number', $value: 1 },
        r: { $value: '{x}' },
      },
    });
    const b = await modelFrom({
      'tokens/a.json': {
        x: { $type: 'fontWeight', $value: 1 },
        y: { $type: 'number', $value: 1 },
        r: { $value: '{y}' },
      },
    });
    const diff = diffModels(a, b);
    assert.deepEqual(diff.changed.find((t) => t.id === 'x')?.type, {
      before: 'number',
      after: 'fontWeight',
    });
    assert.deepEqual(diff.changed.find((t) => t.id === 'r')?.changes[0].after, {
      css: '1',
      ref: 'y',
    });
  });

  it('formats Markdown', async () => {
    const diff = diffModels(
      await modelFrom(before, { themes }),
      await modelFrom(after, { themes }),
      {
        from: 'v1',
        to: 'v2',
      }
    );
    const md = formatDiffMarkdown(diff);
    assert.match(md, /^# Token changes: v1 → v2\n\n2 added, 1 removed, 1 changed, 5 → 6 tokens/);
    assert.match(md, /## Added \(2\)\n\n\| Token \| CSS variable \| Value \|/);
    assert.match(md, /\| space\.3 \| `--space-3` \| `12px` \|/);
    assert.match(md, /## Removed \(1\)/);
    assert.match(
      md,
      /\| color\.accent \| dark \| `#0000ff` ← color\.blue \| `#ff0000` ← color\.red \|/
    );
    const same = await modelFrom(before, { themes });
    assert.match(formatDiffMarkdown(diffModels(same, same)), /No changes\./);
  });
});

describe('cli diff', () => {
  const config = { source: ['tokens/*.json'], themes };

  it('compares two folders', async () => {
    const a = await fixture({ ...before, 'tokenbook.config.json': config });
    const b = await fixture({ ...after, 'tokenbook.config.json': config });
    const md = cli('diff', '--from', a, '--to', b);
    assert.equal(md.status, 0, md.stderr);
    assert.match(md.stdout, /2 added, 1 removed, 1 changed/);
    const json = cli('diff', '--from', a, '--to', join(b, 'tokenbook.config.json'), '--json');
    assert.equal(JSON.parse(json.stdout).added.length, 2);
    const out = join(b, 'changes.md');
    const file = cli('diff', '--from', a, '--to', b, '--out', out);
    assert.equal(file.status, 0);
    assert.match(readFileSync(out, 'utf8'), /## Changed \(1\)/);
  });

  it('compares a git ref with the working tree without touching it', async () => {
    const dir = await fixture(
      Object.fromEntries(
        Object.entries({ ...before, 'tokenbook.config.json': config }).map(([file, value]) => [
          `..design/${file}`,
          value,
        ])
      )
    );
    const git = (...args: string[]) =>
      spawnSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', ...args], {
        cwd: dir,
        encoding: 'utf8',
      });
    git('init', '-q');
    git('add', '.');
    git('commit', '-qm', 'v1');
    writeFileSync(join(dir, '..design/tokens/a.json'), JSON.stringify(after['tokens/a.json']));
    writeFileSync(
      join(dir, '..design/themes/dark.json'),
      JSON.stringify(after['themes/dark.json'])
    );
    const status = git('status', '--porcelain').stdout;

    const result = cli(
      'diff',
      '--config',
      join(dir, '..design/tokenbook.config.json'),
      '--git',
      'HEAD'
    );
    assert.equal(result.status, 0, result.stderr);
    assert.match(result.stdout, /# Token changes: HEAD → working tree/);
    assert.match(result.stdout, /2 added, 1 removed, 1 changed/);
    assert.equal(git('status', '--porcelain').stdout, status);
    assert.equal(git('worktree', 'list').stdout.trim().split('\n').length, 1);

    const bad = cli(
      'diff',
      '--config',
      join(dir, '..design/tokenbook.config.json'),
      '--git',
      'nope'
    );
    assert.equal(bad.status, 1);
    assert.match(bad.stderr, /git archive nope failed/);
    const file = join(dir, '..design/tokenbook.config.json');
    const live = join(dir, '..design/tokens/a.json');
    symlinkSync(live, join(dir, '..design/live.json'));
    for (const source of [live, 'live.json']) {
      writeFileSync(file, JSON.stringify({ source: [source] }));
      git('add', '.');
      git('commit', '-qm', 'external source');
      const result = cli('diff', '--config', file, '--git', 'HEAD');
      assert.equal(result.status, 1);
      assert.match(result.stderr, /outside Git snapshot/);
    }
  });

  it('explains missing arguments', () => {
    const result = cli('diff', '--config', 'examples/pbstyles/tokenbook.config.json');
    assert.equal(result.status, 1);
    assert.match(result.stderr, /--git <ref> or --from <path>/);
  });
});
