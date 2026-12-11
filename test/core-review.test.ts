import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { auditTokens } from '../src/core/audit.ts';
import { loadChangelog } from '../src/core/changelog.ts';
import { checkTokens } from '../src/core/check.ts';
import { fromFigmaVariables } from '../src/core/figma-variables.ts';
import {
  formatBorder,
  formatGradient,
  formatShadow,
  formatTransition,
  luminance,
} from '../src/core/format.ts';
import { removeMember } from '../src/core/json-edit.ts';
import { flatten } from '../src/core/token-document.ts';
import { loadConfig } from '../src/core/token-sources.ts';
import { handleMcpMessage } from '../src/core/mcp.ts';
import { countTokens } from '../src/core/import.ts';
import { normalizeTokens } from '../src/core/normalize.ts';
import { fromTokensStudio } from '../src/core/tokens-studio.ts';
import type { TokenbookConfig } from '../src/core/types.ts';
import { fixture, modelFrom, px, resolvedConfig, srgb } from './helpers.ts';

const figma = (variables: object[]) => ({
  meta: {
    variableCollections: {
      c: { id: 'c', name: 'Core', defaultModeId: 'm', modes: [{ modeId: 'm', name: 'Value' }] },
    },
    variables: Object.fromEntries(
      variables.map((variable, index) => [
        `v${index}`,
        { id: `v${index}`, variableCollectionId: 'c', ...variable },
      ])
    ),
  },
});
const red = { r: 1, g: 0, b: 0, a: 1 };

describe('core review', () => {
  it('imports Figma collections and modes named like inherited properties', () => {
    const input = figma([{ name: 'spacing', resolvedType: 'FLOAT', valuesByMode: { m: 8 } }]);
    Object.assign(input.meta.variableCollections.c, {
      name: 'constructor',
      modes: [
        { modeId: 'm', name: 'constructor' },
        { modeId: 'n', name: 'dark' },
      ],
    });
    const result = fromFigmaVariables(input);
    assert.equal(Object.hasOwn(result.files, 'constructor'), true);
    assert.equal(Object.hasOwn(result.themes, 'constructor'), true);
  });

  it('counts group root tokens when previewing an import', () => {
    assert.equal(countTokens({ gap: { $root: { $value: 4 } } }), 1);
  });

  it('keeps Figma variable names away from object prototypes', () => {
    const { files } = fromFigmaVariables(
      figma([
        { name: '__proto__/reviewPolluted', resolvedType: 'COLOR', valuesByMode: { m: red } },
        { name: 'constructor/prototype/x', resolvedType: 'COLOR', valuesByMode: { m: red } },
      ])
    );
    assert.equal(Object.hasOwn(Object.prototype, 'reviewPolluted'), false);
    assert.equal('reviewPolluted' in {}, false);
    assert.deepEqual(
      [...flatten(files.core).keys()],
      ['__proto__.reviewPolluted', 'constructor.prototype.x']
    );
  });

  it('keeps a Figma variable that is named like a folder as the group token', () => {
    const variables = [
      { name: 'color/primary', resolvedType: 'COLOR', valuesByMode: { m: red } },
      { name: 'color/primary/hover', resolvedType: 'COLOR', valuesByMode: { m: red } },
    ];
    for (const list of [variables, [...variables].reverse()]) {
      const { files, warnings } = fromFigmaVariables(figma(list));
      assert.deepEqual([...flatten(files.core).keys()].sort(), [
        'color.primary',
        'color.primary.hover',
      ]);
      assert.deepEqual(warnings, []);
    }
  });

  it('skips a Figma colour without channels instead of failing', () => {
    const { files, warnings } = fromFigmaVariables(
      figma([{ name: 'color/broken', resolvedType: 'COLOR', valuesByMode: { m: { r: 1 } } }])
    );
    assert.deepEqual(files, { core: {} });
    assert.match(warnings[0], /color\/broken: no usable value/);
  });

  it('reads groups named __proto__ in Style Dictionary and Tokens Studio files', () => {
    const legacy = normalizeTokens(
      JSON.parse('{"__proto__":{"ink":{"value":"#000000","type":"color"}}}')
    );
    assert.deepEqual([...flatten(legacy).keys()], ['__proto__.ink']);
    const studio = fromTokensStudio(
      JSON.parse('{"__proto__":{"ink":{"value":"#000000","type":"color"}}}')
    );
    assert.deepEqual([...flatten(studio.sets.tokens).keys()], ['__proto__.ink']);
    assert.equal(Object.getPrototypeOf(studio.sets.tokens), Object.prototype);
  });

  it('reads duration strings as DTCG durations', async () => {
    const tree = normalizeTokens({
      motion: { $type: 'duration', fast: { $value: '150ms' }, slow: { $value: '0.4s' } },
    });
    assert.deepEqual(flatten(tree).get('motion.fast')?.value, { value: 150, unit: 'ms' });
    assert.deepEqual(flatten(tree).get('motion.slow')?.value, { value: 0.4, unit: 's' });
    const report = await checkTokens(
      await resolvedConfig({
        'tokens/a.json': { motion: { $type: 'duration', fast: { $value: '150ms' } } },
      })
    );
    assert.deepEqual(report.errors, []);
  });

  it('never prints "undefined" or "NaN" for incomplete composite values', () => {
    const color = srgb(0, 0, 0);
    assert.equal(
      formatShadow({ color, offsetX: px(0), offsetY: px(1), blur: px(2) }),
      '0px 1px 2px 0px #000000'
    );
    assert.equal(formatBorder({ width: px(1), color }), '1px #000000');
    assert.equal(
      formatTransition({ duration: { value: 200, unit: 'ms' }, timingFunction: [0, 0, 1, 1] }),
      '200ms cubic-bezier(0, 0, 1, 1)'
    );
    assert.equal(
      formatGradient([{ color }, { color, position: 1 }]),
      'linear-gradient(90deg, #000000, #000000 100%)'
    );
  });

  it('computes luminance for every sRGB notation', () => {
    assert.equal(luminance('#fff'), 1);
    assert.equal(luminance('#000000cc'), 0);
    assert.equal(luminance('rgb(255, 255, 255)'), 1);
    assert.equal(typeof luminance('oklch(0.7 0.1 200)'), 'number');
  });

  it('removes the member that is in effect when a key repeats', () => {
    const text = '{ "a": 1, "b": 2, "a": 3 }';
    assert.deepEqual(JSON.parse(removeMember(text, [], 'a')), { a: 1, b: 2 });
  });

  it('reports a malformed section or contrast pair instead of failing', async () => {
    const files = {
      'tokens/a.json': {
        color: { $type: 'color', text: { $value: srgb(0, 0, 0) }, bg: { $value: srgb(1, 1, 1) } },
      },
    };
    const broken = {
      sections: [{ id: 'colors' }, { id: 'color', tokens: ['color'] }],
      contrast: [{ text: 'color.text' }, { text: 'color.text', background: 'color.bg' }],
    } as unknown as Partial<TokenbookConfig>;
    const model = await modelFrom(files, broken);
    assert.deepEqual(
      model.sections.map((section) => section.id),
      ['color']
    );
    assert.equal(model.contrast.length, 1);
    const report = await checkTokens(await resolvedConfig(files, broken));
    assert.deepEqual(report.errors.map((issue) => issue.code).sort(), [
      'invalid-contrast',
      'invalid-section',
    ]);
  });

  it('names the config file when its JSON is broken', async () => {
    const dir = await fixture({ 'tokenbook.config.json': '{ "source": [' });
    await assert.rejects(
      loadConfig('tokenbook.config.json', dir),
      /Invalid JSON in .*tokenbook\.config\.json/
    );
  });

  it('gives changelog entries with the same name different anchors', async () => {
    const diff = {
      format: 1,
      name: '1.0.0',
      date: '2026-01-01',
      from: { title: 'A', count: 1 },
      to: { title: 'A', count: 1 },
      added: [],
      removed: [],
      changed: [],
    };
    const config = await resolvedConfig(
      {
        'tokens/a.json': { space: { $type: 'dimension', 1: { $value: px(4) } } },
        'changes/a.json': diff,
        'changes/b.json': diff,
      },
      { changelog: ['changes/*.json'] }
    );
    assert.deepEqual(
      (await loadChangelog(config)).map((entry) => entry.id),
      ['1.0.0', '1.0.0-2']
    );
  });

  it('checks tight line height given in rem', async () => {
    const style = (lineHeight: unknown) => ({
      $value: { fontFamily: 'Inter', fontSize: px(14), fontWeight: 400, lineHeight },
    });
    const model = await modelFrom({
      'tokens/a.json': {
        font: {
          $type: 'typography',
          body: style({ value: 1, unit: 'rem' }),
          note: style({ value: 16, unit: 'px' }),
          lead: style(1.5),
          size: {
            $type: 'dimension',
            sm: { $value: px(12) },
            md: { $value: px(14) },
            lg: { $value: px(16) },
          },
        },
      },
    });
    assert.deepEqual(
      auditTokens(model).grid?.type?.tight.map((item) => item.id),
      ['font.body', 'font.note']
    );
  });

  it('answers an odd theme name in resolve_reference with a clear error', async () => {
    const model = await modelFrom({
      'tokens/a.json': { color: { $type: 'color', ink: { $value: srgb(0, 0, 0) } } },
    });
    const response = (await handleMcpMessage(async () => model, {
      id: 1,
      method: 'tools/call',
      params: { name: 'resolve_reference', arguments: { id: 'color.ink', mode: 'constructor' } },
    })) as { result: { content: { text: string }[]; isError?: boolean } };
    assert.equal(response.result.isError, true);
    assert.match(response.result.content[0].text, /Unknown theme: constructor/);
  });
});
