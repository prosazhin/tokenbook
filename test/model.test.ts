import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { checkTokens } from '../src/core/check.ts';
import { loadTokenbook } from '../src/core/load.ts';
import { allTokens } from '../src/core/tree.ts';
import type { TokenbookModel } from '../src/core/types.ts';
import { modelFrom, px, resolvedConfig, srgb } from './helpers.ts';

const tokensOf = (model: TokenbookModel) =>
  model.sections.flatMap((s) => s.groups.flatMap(allTokens));
const token = (model: TokenbookModel, id: string) => {
  const found = tokensOf(model).find((item) => item.id === id);
  assert.ok(found, `token ${id} not found`);
  return found;
};

describe('references', () => {
  it('resolves explicit $root aliases without changing the published token id', async () => {
    const config = await resolvedConfig({
      'tokens/base.json': {
        space: {
          $type: 'dimension',
          $root: { $value: px(8) },
          large: { $value: px(16) },
        },
        layout: {
          gap: { $value: '{space.$root}' },
          legacy: { $value: '{space}' },
          margin: {
            $type: 'border',
            $value: { width: '{space.$root}', style: 'solid', color: '{color.edge}' },
          },
        },
        color: { edge: { $type: 'color', $value: srgb(0, 0, 0) } },
      },
    });
    assert.deepEqual((await checkTokens(config)).errors, []);
    const model = await loadTokenbook(config, config.rootDir);
    assert.deepEqual(token(model, 'layout.gap').modes.default.aliases, ['space']);
    assert.equal(token(model, 'layout.gap').modes.default.css, '8px');
    assert.equal(token(model, 'layout.legacy').modes.default.css, '8px');
    assert.equal(token(model, 'layout.margin').modes.default.css, '8px solid #000000');
    assert.deepEqual(token(model, 'layout.margin').references, ['space', 'color.edge']);
    assert.equal(token(model, 'space').cssVar, '--space');
  });

  it('resolves whole tokens and fields by JSON Pointer in each theme', async () => {
    const files = {
      'tokens/base.json': {
        'base/size~': {
          $type: 'dimension',
          step: { $value: px(8) },
          alias: { $ref: '#/base~1size~0/step' },
        },
        color: { $type: 'color', blue: { $value: srgb(0, 0, 1) } },
        output: {
          size: { $ref: '#/base~1size~0/alias/$value' },
          n: { $type: 'number', $ref: '#/base~1size~0/alias/$value/value' },
          blue: { $type: 'number', $ref: '#/color/blue/$value/components/2' },
          composite: {
            $type: 'dimension',
            $value: { value: { $ref: '#/output/n/$value' }, unit: 'rem' },
          },
          self: {
            $type: 'color',
            $value: {
              colorSpace: 'srgb',
              components: [0.5, { $ref: '#/output/self/$value/components/0' }, 0],
            },
          },
        },
      },
      'dark.json': { 'base/size~': { step: { $value: px(12) } } },
    };
    const config = await resolvedConfig(files, {
      themes: { light: ['tokens/*.json'], dark: ['dark.json'] },
    });
    const report = await checkTokens(config);
    assert.deepEqual(report.errors, []);
    assert.deepEqual(report.warnings, []);
    const model = await loadTokenbook(config, config.rootDir);
    const size = token(model, 'output.size');
    assert.equal(size.type, 'dimension');
    assert.deepEqual(size.modes.light.aliases, ['base/size~.alias', 'base/size~.step']);
    assert.equal(size.modes.dark.css, '12px');
    assert.equal(token(model, 'output.blue').modes.dark.value, 1);
    assert.equal(token(model, 'output.composite').modes.dark.css, '12rem');
    assert.deepEqual(token(model, 'output.self').modes.dark.value, srgb(0.5, 0.5, 0));
    assert.deepEqual(token(model, 'output.n').references, ['base/size~.alias']);
  });

  it('inherits groups with local token replacements and theme overrides', async () => {
    const files = {
      'tokens/base.json': {
        base: {
          $type: 'dimension',
          $description: 'Base group',
          nested: {
            keep: { $value: px(4) },
            local: { $value: px(8), $description: 'Base token', $deprecated: true },
          },
        },
        middle: { $ref: '#/base' },
        derived: {
          $extends: '{middle}',
          nested: { local: { $value: px(16) } },
        },
        output: { $ref: '#/derived/nested/keep' },
      },
      'dark.json': {
        base: { nested: { keep: { $value: px(12) } } },
        middle: { nested: { local: { $value: px(20) } } },
      },
    };
    const model = await modelFrom(files, {
      themes: { light: ['tokens/*.json'], dark: ['dark.json'] },
    });
    const local = token(model, 'derived.nested.local');
    assert.equal(local.description, undefined);
    assert.equal(local.deprecated, undefined);
    assert.equal(local.modes.dark.css, '16px');
    assert.equal(token(model, 'derived.nested.keep').modes.light.css, '4px');
    assert.equal(token(model, 'middle.nested.local').modes.dark.css, '20px');
    assert.equal(token(model, 'output').modes.dark.css, '12px');
    assert.deepEqual(token(model, 'output').modes.dark.aliases, ['derived.nested.keep']);
  });

  it('reports broken pointers, cycles and invalid group targets', async () => {
    for (const [tree, message] of [
      [
        { x: { $type: 'dimension', $value: px(1) }, y: { $extends: '{x}' } },
        /must reference a group/,
      ],
      [{ x: { $extends: '{y}' }, y: { $ref: '#/x' } }, /Circular group inheritance/],
      [{ x: { $ref: '#/y' }, y: { $ref: '#/x' } }, /Circular reference/],
      [{ x: { $ref: '#/y/$value/unit' } }, /Unknown JSON Pointer/],
      [{ x: { $ref: '#/x/$value' } }, /Circular reference/],
      [
        {
          x: {
            $type: 'dimension',
            $value: { value: { $ref: '#/x/$value/unit' }, unit: { $ref: '#/x/$value/value' } },
          },
        },
        /Circular JSON Pointer/,
      ],
      [{ x: { $ref: '#/broken~3' } }, /Invalid JSON Pointer/],
    ] as const) {
      const files = { 'tokens/base.json': tree };
      const report = await checkTokens(await resolvedConfig(files));
      assert.match(report.errors.map(({ message }) => message).join('\n'), message);
      await assert.rejects(modelFrom(files), message);
    }
  });

  it('resolves aliases and keeps the chain', async () => {
    const model = await modelFrom({
      'tokens/color.json': {
        color: {
          $type: 'color',
          blue: { 500: { $value: { ...srgb(0, 0, 1), hex: '#0000ff' } } },
          primary: { $value: '{color.blue.500}' },
          accent: { $value: '{color.primary}' },
        },
      },
    });
    const accent = token(model, 'color.accent');
    assert.equal(accent.type, 'color');
    assert.equal(accent.cssVar, '--color-accent');
    assert.equal(accent.modes.default.css, '#0000ff');
    assert.deepEqual(accent.modes.default.aliases, ['color.primary', 'color.blue.500']);
    assert.equal(accent.themed, false);
  });

  it('resolves references inside composite values', async () => {
    const model = await modelFrom({
      'tokens/a.json': {
        color: { $type: 'color', shade: { $value: { ...srgb(0, 0, 0, 0.2), hex: '#000000' } } },
        space: { $type: 'dimension', 1: { $value: px(4) } },
        shadow: {
          $type: 'shadow',
          sm: {
            $value: {
              color: '{color.shade}',
              offsetX: '{space.1}',
              offsetY: px(1),
              blur: px(2),
              spread: px(0),
              inset: true,
            },
          },
        },
      },
    });
    const shadow = token(model, 'shadow.sm');
    assert.equal(shadow.modes.default.css, 'inset 4px 1px 2px 0px rgb(0 0 0 / 0.2)');
    assert.deepEqual(shadow.modes.default.aliases, []);
  });

  it('collects direct references and backlinks', async () => {
    const model = await modelFrom({
      'tokens/a.json': {
        color: {
          $type: 'color',
          base: { $value: { ...srgb(0, 0, 0), hex: '#000000' } },
          text: { $value: '{color.base}' },
          muted: { $value: '{color.text}' },
        },
        shadow: {
          $type: 'shadow',
          sm: {
            $value: {
              color: '{color.base}',
              offsetX: px(0),
              offsetY: px(1),
              blur: px(2),
              spread: px(0),
            },
          },
        },
      },
    });
    assert.deepEqual(token(model, 'color.muted').references, ['color.text']);
    assert.deepEqual(token(model, 'shadow.sm').references, ['color.base']);
    assert.deepEqual(token(model, 'color.base').referencedBy, ['color.text', 'shadow.sm']);
    assert.deepEqual(token(model, 'color.text').referencedBy, ['color.muted']);
    assert.deepEqual(token(model, 'color.muted').referencedBy, []);
  });

  it('builds typography fields from references', async () => {
    const model = await modelFrom({
      'tokens/font.json': {
        font: {
          size: { $type: 'dimension', 16: { $value: px(16) } },
          h16: {
            $type: 'typography',
            $value: { fontSize: '{font.size.16}', fontWeight: 600, lineHeight: 1.5 },
          },
        },
      },
    });
    const h16 = token(model, 'font.h16');
    assert.deepEqual(h16.modes.default.fields, {
      fontSize: '16px',
      fontWeight: '600',
      lineHeight: '1.5',
    });
  });

  it('inherits $type from groups and falls back to string', async () => {
    const model = await modelFrom({
      'tokens/a.json': { misc: { a: { $value: 'none' }, b: { $value: 1 } } },
    });
    assert.equal(token(model, 'misc.a').type, 'string');
    assert.equal(token(model, 'misc.b').type, 'unknown');
  });

  it('keeps top-level tokens without a group', async () => {
    const model = await modelFrom({ 'tokens/a.json': { gap: { $type: 'number', $value: 4 } } });
    assert.equal(model.sections[0].id, 'gap');
    assert.equal(token(model, 'gap').modes.default.css, '4');
  });

  it('reports circular references', async () => {
    await assert.rejects(
      modelFrom({ 'tokens/a.json': { a: { $value: '{b}' }, b: { $value: '{a}' } } }),
      /Circular reference: a → b → a/
    );
  });

  it('reports unknown references with the referencing token', async () => {
    await assert.rejects(
      modelFrom({ 'tokens/a.json': { a: { $value: '{missing.token}' } } }),
      /Unknown reference \{missing\.token\} in a/
    );
  });

  it('fails when no files match', async () => {
    await assert.rejects(modelFrom({}, { source: ['nope/*.json'] }), /No token files match/);
  });
});

describe('themes', () => {
  const files = {
    'tokens/base.json': {
      color: {
        $type: 'color',
        white: { $value: { ...srgb(1, 1, 1), hex: '#ffffff' } },
        black: { $value: { ...srgb(0, 0, 0), hex: '#000000' } },
        static: { $value: '{color.white}' },
      },
    },
    'themes/light.json': {
      color: { bg: { $value: '{color.white}' }, text: { $value: '{color.black}' } },
    },
    'themes/dark.json': {
      color: {
        bg: { $value: '{color.black}' },
        text: { $value: '{color.white}' },
        glow: { $value: '{color.white}' },
      },
    },
  };
  const config = {
    themes: { light: ['themes/light.json'], dark: ['themes/dark.json'] },
    themeSurface: { light: 'color.bg', dark: '{color.bg}' },
  };

  it('resolves values per theme', async () => {
    const model = await modelFrom(files, config);
    assert.deepEqual(model.modes, ['light', 'dark']);
    const bg = token(model, 'color.bg');
    assert.equal(bg.themed, true);
    assert.equal(bg.modes.light.css, '#ffffff');
    assert.equal(bg.modes.dark.css, '#000000');
    assert.deepEqual(bg.modes.dark.aliases, ['color.black']);
    assert.equal(token(model, 'color.static').themed, false);
    assert.deepEqual(model.surfaces, { light: '#ffffff', dark: '#000000' });
  });

  it('keeps tokens that exist only in some themes', async () => {
    const model = await modelFrom(files, config);
    const glow = token(model, 'color.glow');
    assert.deepEqual(Object.keys(glow.modes), ['dark']);
    assert.equal(glow.themed, true);
    assert.equal(model.count, 6);
  });

  it('marks tokens themed when only the resolved value differs', async () => {
    const model = await modelFrom(
      {
        'tokens/base.json': { color: { $type: 'color', link: { $value: '{color.bg}' } } },
        'themes/light.json': { color: { bg: { $value: { ...srgb(1, 1, 1), hex: '#ffffff' } } } },
        'themes/dark.json': { color: { bg: { $value: { ...srgb(0, 0, 0), hex: '#000000' } } } },
      },
      config
    );
    assert.equal(token(model, 'color.link').themed, true);
  });
});

describe('sections', () => {
  const files = {
    'tokens/a.json': {
      color: { $type: 'color', red: { $value: { ...srgb(1, 0, 0), hex: '#ff0000' } } },
      font: { family: { $type: 'fontFamily', sans: { $value: ['Inter', 'sans-serif'] } } },
      shadow: {
        $type: 'shadow',
        sm: {
          $value: {
            color: '{color.red}',
            offsetX: px(0),
            offsetY: px(1),
            blur: px(2),
            spread: px(0),
          },
        },
      },
      screen: { $type: 'dimension', md: { $value: px(768) } },
      rounded: { $type: 'dimension', sm: { $value: px(4) } },
      stroke: { $type: 'dimension', 1: { $value: px(1) } },
      opacity: { $type: 'number', 50: { $value: 0.5 } },
      space: { $type: 'dimension', 4: { $value: px(4) } },
      misc: { $type: 'number', z: { $value: 10 } },
    },
  };

  it('creates a section per top-level group and detects views', async () => {
    const model = await modelFrom(files);
    const views = Object.fromEntries(model.sections.map((s) => [s.id, s.view]));
    assert.deepEqual(views, {
      color: 'color',
      font: 'typography',
      shadow: 'shadow',
      screen: 'breakpoint',
      rounded: 'radius',
      stroke: 'stroke',
      opacity: 'opacity',
      space: 'scale',
      misc: 'table',
    });
    assert.equal(model.sections.find((s) => s.id === 'color')?.title, 'Colors');
  });

  it('follows configured sections, merges groups and appends the rest', async () => {
    const model = await modelFrom(files, {
      locale: 'ru',
      sections: [
        { id: 'layout', title: 'Layout', tokens: ['space', 'screen'] },
        { id: 'colors', tokens: ['color'] },
        { id: 'empty', tokens: ['nothing'] },
      ],
      views: { misc: 'scale' },
    });
    const ids = model.sections.map((s) => s.id);
    assert.deepEqual(ids.slice(0, 2), ['layout', 'colors']);
    assert.ok(!ids.includes('empty'));
    const layout = model.sections[0];
    assert.equal(layout.count, 2);
    assert.equal(layout.view, 'scale');
    assert.equal(model.sections[1].title, 'Цвета');
    assert.equal(model.sections.find((s) => s.id === 'misc')?.view, 'scale');
  });

  it('keeps a nested group token inside its configured section', async () => {
    const model = await modelFrom(
      {
        'tokens/a.json': {
          color: {
            $type: 'color',
            text: { $root: { $value: '#111' }, muted: { $value: '#666' } },
          },
        },
      },
      { sections: [{ id: 'text', tokens: ['color.text'] }] }
    );
    assert.deepEqual(
      model.sections.map(({ id }) => id),
      ['text']
    );
    assert.deepEqual(
      tokensOf(model).map(({ id }) => id),
      ['color.text', 'color.text.muted']
    );
  });

  it('does not reintroduce a hidden subgroup through an automatic parent section', async () => {
    const model = await modelFrom(
      {
        'tokens/a.json': {
          color: {
            $type: 'color',
            palette: { $root: { $value: '#111' }, ink: { $value: '#000' } },
            text: { $value: '#333' },
          },
        },
      },
      { sections: [{ id: 'palette', tokens: ['color.palette'], hidden: true }] }
    );
    assert.deepEqual(
      model.sections.map(({ id }) => id),
      ['color']
    );
    assert.deepEqual(
      tokensOf(model).map(({ id }) => id),
      ['color.text']
    );
  });

  it('gives an automatic section a distinct anchor when its name is already in use', async () => {
    const model = await modelFrom(
      {
        'tokens/a.json': {
          gap: { $type: 'dimension', $value: px(4) },
          'gap-2': { $type: 'dimension', $value: px(8) },
          opacity: { $type: 'number', $value: 0.5 },
        },
      },
      { sections: [{ id: 'gap', tokens: ['opacity'] }] }
    );
    assert.deepEqual(
      model.sections.map(({ id }) => id),
      ['gap', 'gap-3', 'gap-2']
    );
  });
});

describe('example', () => {
  it('loads the pbstyles example', async () => {
    const model = await loadTokenbook('examples/pbstyles/tokenbook.config.json');
    assert.equal(model.count, 293);
    assert.deepEqual(model.modes, ['light', 'dark']);
    const primary = token(model, 'color.primary.300');
    assert.equal(primary.themed, true);
    assert.ok(primary.modes.light.aliases.length > 0);
  });
});

describe('interface languages', () => {
  it('puts the default locale first and offers all languages by default', async () => {
    const files = { 'tokens/a.json': { x: { $type: 'number', $value: 1 } } };
    assert.deepEqual((await modelFrom(files, { locale: 'en' })).locales, ['en', 'ru']);
    assert.deepEqual((await modelFrom(files, { locale: 'ru' })).locales, ['ru', 'en']);
    assert.deepEqual((await modelFrom(files, { locale: 'ru', locales: ['ru'] })).locales, ['ru']);
  });
});
