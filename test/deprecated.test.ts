import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { checkTokens } from '../src/core/check.ts';
import { contextFiles } from '../src/core/context.ts';
import { diffModels, formatDiffMarkdown } from '../src/core/diff.ts';
import { modelTokens } from '../src/core/tree.ts';
import { modelFrom, px, resolvedConfig } from './helpers.ts';

const files = {
  'tokens/a.json': {
    space: {
      $type: 'dimension',
      1: { $value: px(4) },
      old: { $value: px(5), $deprecated: 'Use space.1' },
      legacy: {
        $deprecated: true,
        a: { $value: px(6) },
        b: { $value: px(7), $deprecated: false },
      },
      gap: { $value: '{space.old}' },
    },
  },
};

const deprecation = (model: Awaited<ReturnType<typeof modelFrom>>) =>
  Object.fromEntries(modelTokens(model).map(({ token }) => [token.id, token.deprecated]));

describe('$deprecated', () => {
  it('reads it from tokens and groups, a token can opt out', async () => {
    assert.deepEqual(deprecation(await modelFrom(files)), {
      'space.1': undefined,
      'space.old': 'Use space.1',
      'space.legacy.a': true,
      'space.legacy.b': undefined,
      'space.gap': undefined,
    });
  });

  it('marks deprecated tokens in tokens.md and tokens.json', async () => {
    const context = contextFiles(await modelFrom(files));
    assert.match(context['tokens.md'], /\| space\.old \(\*deprecated\*: Use space\.1\) \|/);
    assert.match(context['tokens.md'], /\| space\.legacy\.a \(\*deprecated\*\) \|/);
    assert.match(context['tokens.md'], /- Tokens marked \*deprecated\* still work/);
    const json = JSON.parse(context['tokens.json']);
    assert.equal(
      json.tokens.find((t: { id: string }) => t.id === 'space.old').deprecated,
      'Use space.1'
    );
  });

  it('check: warns on references to deprecated tokens, rejects a wrong $deprecated', async () => {
    const report = await checkTokens(await resolvedConfig(files));
    assert.deepEqual(
      report.warnings.map((issue) => `${issue.code}:${issue.token}`),
      ['deprecated-reference:space.gap']
    );
    assert.match(report.warnings[0].message, /space\.old.*Use space\.1/);
    const wrong = await checkTokens(
      await resolvedConfig({
        'tokens/a.json': { x: { $type: 'number', $value: 1, $deprecated: 1 } },
      })
    );
    assert.deepEqual(
      wrong.errors.map((issue) => issue.code),
      ['invalid-deprecated']
    );
  });

  it('shows deprecation changes in the diff', async () => {
    const before = await modelFrom({
      'tokens/a.json': { space: { $type: 'dimension', 1: { $value: px(4) } } },
    });
    const after = await modelFrom({
      'tokens/a.json': {
        space: { $type: 'dimension', 1: { $value: px(4), $deprecated: 'Use gap' } },
      },
    });
    const diff = diffModels(before, after);
    assert.deepEqual(diff.changed, [
      {
        id: 'space.1',
        cssVar: '--space-1',
        deprecated: { before: false, after: 'Use gap' },
        changes: [],
      },
    ]);
    assert.match(formatDiffMarkdown(diff), /\| space\.1 \| deprecated \| no \| yes: Use gap \|/);
  });
});
