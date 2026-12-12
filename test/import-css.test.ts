import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { fromCss } from '../src/core/import-css.ts';
import { planImport } from '../src/core/import.ts';
import { modelTokens } from '../src/core/tree.ts';
import { modelFrom } from './helpers.ts';

const CSS = `
/* Токены сайта */
:root {
  --color-primary-300: #2563eb;
  --color-text: var(--color-gray-900);
  --color-gray-900: rgb(15 23 42 / 0.9);
  --space-4: 16px;
  --space-4-5: 18px;
  --radius-md: 0.5rem;
  --duration-fast: 120ms;
  --ease-out: cubic-bezier(0.2, 0, 0, 1);
  --font-family-sans: 'Inter', system-ui, sans-serif;
  --font-weight-bold: 700;
  --shadow-sm: 0 1px 2px rgb(0 0 0 / 0.1);
}
[data-theme='dark'] {
  --color-primary-300: #60a5fa;
  --space-4: 16px;
}
@theme {
  --color-brand: oklch(62% 0.2 260);
}
.button { --local: 1px; }
`;

describe('tokens from CSS', () => {
  const result = fromCss([CSS]);
  const base = result.bases[0] as Record<string, Record<string, Record<string, unknown>>>;

  it('turns variable names into paths and guesses the type by value', () => {
    assert.deepEqual(base.color.primary['300'], {
      $type: 'color',
      $value: { colorSpace: 'srgb', components: [0.1451, 0.3882, 0.9216], hex: '#2563eb' },
    });
    assert.deepEqual(base.color.text, { $value: '{color.gray.900}' });
    assert.equal((base.color.gray['900'] as { $value: { alpha: number } }).$value.alpha, 0.9);
    assert.deepEqual(base.radius.md, { $type: 'dimension', $value: { value: 0.5, unit: 'rem' } });
    assert.deepEqual(base.duration.fast, { $type: 'duration', $value: { value: 120, unit: 'ms' } });
    assert.deepEqual(base.ease.out, { $type: 'cubicBezier', $value: [0.2, 0, 0, 1] });
    assert.deepEqual((base.font.family as Record<string, unknown>).sans, {
      $type: 'fontFamily',
      $value: ['Inter', 'system-ui', 'sans-serif'],
    });
    assert.deepEqual((base.font.weight as Record<string, unknown>).bold, {
      $type: 'fontWeight',
      $value: 700,
    });
    assert.deepEqual(base.color.brand, {
      $type: 'color',
      $value: { colorSpace: 'oklch', components: [0.62, 0.2, 260] },
    });
    // Неизвестное значение остаётся строкой без типа.
    assert.deepEqual(base.shadow.sm, { $value: '0 1px 2px rgb(0 0 0 / 0.1)' });
  });

  it('keeps a token and its longer neighbour apart with $root', () => {
    assert.deepEqual(base.space['4'], {
      $root: { $type: 'dimension', $value: { value: 16, unit: 'px' } },
      '5': { $type: 'dimension', $value: { value: 18, unit: 'px' } },
    });
  });

  it('keeps prototype names as own properties of the imported tree', () => {
    const [base] = fromCss([':root { --__proto__-size: 4px; --constructor: 1; }']).bases;
    assert.equal(Object.getPrototypeOf(base), Object.prototype);
    assert.equal(Object.hasOwn(base, '__proto__'), true);
    assert.equal(Object.hasOwn(base, 'constructor'), true);
  });

  it('puts only changed values into the theme and skips other selectors', () => {
    assert.deepEqual(Object.keys(result.themes), ['dark']);
    const dark = result.themes.dark as Record<string, Record<string, Record<string, unknown>>>;
    assert.equal((dark.color.primary['300'] as { $value: { hex: string } }).$value.hex, '#60a5fa');
    assert.equal(dark.space, undefined);
    assert.match(result.warnings.join(), /\.button/);
  });

  it('imports grouped roots, wrapped roots and prefixed themes', () => {
    const imported = fromCss([
      `
      :root,.p-theme-light { --pf-t--global--space: 4px; --space: var(--pf-t--global--space); }
      :where(html) { --size: 8px; }
      .p-theme-dark-experimental { --size: 12px; }
      :root:where(.pf-v6-theme-dark) { --size: 16px; }
      :root:where(.pf-v6-theme-dark.pf-v6-theme-glass) { --size: 24px; }
    `,
    ]);
    assert.deepEqual(imported.bases[0].space, { $value: '{pf.t.global.space}' });
    assert.deepEqual(imported.bases[0].size, {
      $type: 'dimension',
      $value: { value: 8, unit: 'px' },
    });
    assert.deepEqual(imported.themes, {
      'dark-experimental': { size: { $type: 'dimension', $value: { value: 12, unit: 'px' } } },
      dark: { size: { $type: 'dimension', $value: { value: 16, unit: 'px' } } },
    });
    assert.match(imported.warnings.join(), /dark\.pf-v6-theme-glass/);
  });

  it('plans token and theme files, and reads YAML', () => {
    const plan = planImport('css', [{ name: 'tokens', json: {}, text: CSS }]);
    assert.deepEqual(Object.keys(plan.outputs).sort(), ['themes/dark.json', 'tokens.json']);
    assert.deepEqual(plan.themes, ['dark']);
    const yaml = planImport('yaml', [
      { name: 'colors', json: {}, text: 'color:\n  $type: color\n  red:\n    $value: "#ff0000"\n' },
    ]);
    assert.deepEqual(yaml.outputs['colors.json'], {
      color: { $type: 'color', red: { $value: '#ff0000' } },
    });
    assert.throws(
      () => planImport('yaml', [{ name: 'bad', json: {}, text: 'a: [1' }]),
      /Invalid YAML/
    );
  });

  it('combines dark overrides from several files and inherits the other base values', async () => {
    const plan = planImport('css', [
      {
        name: 'b',
        json: {},
        text: ':root { --radius: 4px; --gap: 12px; --padding: 4px; } .dark { --radius: 16px; --padding: 4px; }',
      },
      {
        name: 'a',
        json: {},
        text: ':root { --space: 4px; } .dark { --space: 8px; --radius: 12px; --padding: 8px; }',
      },
    ]);
    assert.deepEqual(plan.themes, ['dark']);
    assert.deepEqual(Object.keys(plan.outputs['themes/dark.json']).sort(), ['radius', 'space']);
    const model = await modelFrom(
      Object.fromEntries(
        Object.entries(plan.outputs).map(([path, tree]) => [`tokens/${path}`, tree])
      ),
      { themes: { light: ['tokens/*.json'], dark: ['tokens/themes/dark.json'] } }
    );
    assert.deepEqual(
      Object.fromEntries(modelTokens(model).map(({ token }) => [token.id, token.modes.dark.css])),
      { space: '8px', radius: '16px', gap: '12px', padding: '4px' }
    );
  });

  it('keeps the group token and its children across input files and themes', async () => {
    const plan = planImport('css', [
      { name: 'a', json: {}, text: ':root { --space: 4px; } .dark { --space: 8px; }' },
      { name: 'b', json: {}, text: ':root { --space-small: 2px; }' },
    ]);
    const model = await modelFrom(
      Object.fromEntries(
        Object.entries(plan.outputs).map(([path, tree]) => [`tokens/${path}`, tree])
      ),
      { themes: { light: ['tokens/*.json'], dark: ['tokens/themes/dark.json'] } }
    );
    assert.deepEqual(
      Object.fromEntries(
        modelTokens(model).map(({ token }) => [
          token.id,
          [token.modes.light?.css, token.modes.dark?.css],
        ])
      ),
      { space: ['4px', '8px'], 'space.small': ['2px', '2px'] }
    );
  });

  it('preserves punctuation inside quoted CSS values and functions', () => {
    const { bases } = fromCss([
      ':root { --font-family: "ACME; {Display}"; --image: url(data:image/svg+xml;base64,YQ==); --space: 2px; }',
    ]);
    assert.deepEqual(bases[0], {
      font: { family: { $type: 'fontFamily', $value: ['ACME; {Display}'] } },
      image: { $value: 'url(data:image/svg+xml;base64,YQ==)' },
      space: { $type: 'dimension', $value: { value: 2, unit: 'px' } },
    });
  });
});

it('preserves values across CSS layers, units, angles and fallback expressions', () => {
  const [base] = fromCss([
    `@layer tokens { :root {
    --gap: +1.2e1PX; --time: 50MS; --font: "A, B", sans-serif;
    --tint: hsl(.5turn 50% 25%); --lab: oklab(50% 25% -25%);
    --brand: oklch(60% 50% 200grad); --red: rgb(300 -1 0 / 150%);
    --fallback: var(--missing, 4px); --ease: cubic-bezier(0,,0,1);
    --invalid: rgb(0 0 0 / oops);
  }}`,
  ]).bases;
  assert.deepEqual(base.gap, { $type: 'dimension', $value: { value: 12, unit: 'px' } });
  assert.deepEqual(base.time, { $type: 'duration', $value: { value: 50, unit: 'ms' } });
  assert.deepEqual(base.font, { $type: 'fontFamily', $value: ['A, B', 'sans-serif'] });
  assert.deepEqual(base.tint, {
    $type: 'color',
    $value: { colorSpace: 'hsl', components: [180, 50, 25] },
  });
  assert.deepEqual(base.lab, {
    $type: 'color',
    $value: { colorSpace: 'oklab', components: [0.5, 0.1, -0.1] },
  });
  assert.deepEqual(base.brand, {
    $type: 'color',
    $value: { colorSpace: 'oklch', components: [0.6, 0.2, 180] },
  });
  assert.deepEqual(base.red, {
    $type: 'color',
    $value: { colorSpace: 'srgb', components: [1, 0, 0] },
  });
  assert.deepEqual(base.fallback, { $value: 'var(--missing, 4px)' });
  assert.deepEqual(base.ease, { $value: 'cubic-bezier(0,,0,1)' });
  assert.deepEqual(base.invalid, { $value: 'rgb(0 0 0 / oops)' });
});
