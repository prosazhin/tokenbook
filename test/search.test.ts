import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { loadTokenbook } from '../src/core/load.ts';
import { nearestByValue } from '../src/core/nearest.ts';
import { nearTokens, searchIndex, searchTokens, type SearchIndex } from '../src/core/search.ts';
import { modelFrom, px } from './helpers.ts';

const model = await loadTokenbook('examples/pbstyles/tokenbook.config.json');
const index = searchIndex(model);
const ids = (query: string, limit?: number) => searchTokens(index, query, limit).map((r) => r.id);

describe('search', () => {
  it('builds a compact index of every token', () => {
    assert.equal(index.tokens.length, 293);
    const [id, section, type, values] = index.tokens.find(
      ([item]) => item === 'color.primary.300'
    )!;
    assert.equal(id, 'color.primary.300');
    assert.equal(index.sections[section][0], 'colors');
    assert.equal(type, 'color');
    assert.equal(
      values,
      '#2563eb\n#60a5fa\n$color-primary-300\n@color-primary-300\nbg-primary-300'
    );
    assert.ok(JSON.stringify(index).length < 30_000);
  });

  it('finds by name, exact first', () => {
    assert.equal(ids('color.primary.300')[0], 'color.primary.300');
    assert.deepEqual(ids('primary 300').slice(0, 1), ['color.primary.300']);
    assert.equal(ids('shadow')[0], 'shadow.xs');
  });

  it('finds by CSS variable and var()', () => {
    assert.equal(ids('--color-primary-300')[0], 'color.primary.300');
    assert.equal(ids('var(--color-primary-300)')[0], 'color.primary.300');
    assert.equal(ids('color-text')[0], 'color.text.primary');
  });

  it('finds by value in any theme and reports it', () => {
    const results = searchTokens(index, '#60a5fa');
    assert.ok(results.some((r) => r.id === 'color.primary.300'));
    assert.equal(results.find((r) => r.id === 'color.primary.300')?.matchedValue, '#60a5fa');
    assert.ok(ids('64px').includes('size.64'));
  });

  it('finds by names in code from the config templates', () => {
    assert.equal(ids('bg-primary-300')[0], 'color.primary.300');
    assert.equal(ids('$color-primary-300')[0], 'color.primary.300');
    assert.equal(ids('text-h32')[0], 'font.h32');
    const [outline] = searchTokens(index, 'border-outline-primary');
    assert.equal(outline.id, 'color.outline.primary');
    assert.equal(outline.matchedValue, 'border-outline-primary');
  });

  it('matches complete colours in every theme without matching prefixes or code names', () => {
    for (const query of ['rgb(37 99 235)', 'rgb(37, 99, 235)', 'RGB(96 165 250)']) {
      const expected = query.includes('96') ? '#60a5fa' : '#2563eb';
      assert.equal(
        searchTokens(index, query).find((item) => item.id === 'color.primary.300')?.matchedValue,
        expected
      );
    }
    assert.deepEqual(ids('#fff'), ids('#ffffff'));
    assert.ok(!ids('#fff').includes('color.orange.50'));
    const palette: SearchIndex = {
      sections: [],
      tokens: [
        ['red', 0, 'color', '#ff0000\n#00ff00', 1],
        ['overlay', 0, 'color', 'rgb(255 0 0 / 0.5)'],
        ['near', 0, 'color', '#ff0100'],
        ['shadow', 0, 'shadow', '0 1px #f00'],
      ],
    };
    assert.deepEqual(
      searchTokens(palette, 'hsl(0 100% 50%)').map((item) => item.id),
      ['red']
    );
    assert.deepEqual(
      searchTokens(palette, 'rgba(255,0,0,.5)').map((item) => item.id),
      ['overlay']
    );
    assert.deepEqual(searchTokens(palette, '#0f0'), []);
    assert.deepEqual(searchTokens(palette, '#fe0000'), []);
    assert.equal(nearTokens(palette, '#fe0000')?.items[0].id, 'red');
  });

  it('distinguishes wide-gamut reds that clip to the same sRGB colour', () => {
    const colors = ['color(display-p3 1 0 0)', 'color(display-p3 0.95 0 0)', '#f00'];
    const palette: SearchIndex = {
      sections: [],
      tokens: colors.map((css, i) => [`red.${i}`, 0, 'color', css, 1]),
    };
    const candidates = colors.map((css, i) => ({ id: `red.${i}`, type: 'color', css }));
    for (const [i, query] of [...colors, 'color(display-p3 95% 0 0)'].entries()) {
      const expected = i === 3 ? 'red.1' : `red.${i}`;
      assert.deepEqual(
        searchTokens(palette, query).map((item) => item.id),
        [expected]
      );
      const [first] = nearestByValue(candidates, query, { limit: 1 })!.items;
      assert.equal(first.id, expected);
      assert.equal(first.exact, true);
    }
  });

  it('reserves full sizes for matching dimensions and leaves gaps to nearest search', () => {
    const sizes: SearchIndex = {
      sections: [],
      tokens: [
        ['size.fifteen', 0, 'dimension', '15px\nw-15px'],
        ['shadow.sm', 0, 'shadow', '0 5px 8px #000'],
        ['gap.sm', 0, 'dimension', '0.25rem'],
        ['gap.md', 0, 'dimension', '6px'],
      ],
    };
    assert.deepEqual(searchTokens(sizes, '5px'), []);
    assert.deepEqual(
      nearTokens(sizes, '5px', 2)?.items.map((item) => item.id),
      ['gap.sm', 'gap.md']
    );
    assert.equal(searchTokens(sizes, '4px')[0].matchedValue, '0.25rem');
    assert.equal(searchTokens(sizes, '0.375rem')[0].matchedValue, '6px');
    assert.equal(searchTokens(sizes, 'w-15px')[0].id, 'size.fifteen');
    assert.equal(searchTokens(sizes, 'var(--gap-sm)')[0].id, 'gap.sm');
    assert.equal(searchTokens(sizes, 'shadow 5px')[0].id, 'shadow.sm');
    sizes.tokens.push(['theme.gap', 0, 'dimension', '15px\n5px']);
    assert.deepEqual(
      searchTokens(sizes, '5px').map((item) => item.matchedValue),
      ['5px']
    );
    assert.equal(searchTokens(sizes, '.3125REM')[0].matchedValue, '5px');
  });

  it('never treats a generated code name as a literal or equivalent dimension', async () => {
    const source = await modelFrom(
      {
        'tokens/base.json': { space: { $type: 'dimension', 5: { $value: px(20) } } },
        'themes/light.json': {},
        'themes/dark.json': { space: { 5: { $value: px(12) } } },
      },
      {
        themes: { light: ['themes/light.json'], dark: ['themes/dark.json'] },
        code: [
          { label: 'Utility', template: '{name}px' },
          { label: 'Width', template: 'w-{name}px' },
        ],
      }
    );
    const saved = JSON.parse(JSON.stringify(searchIndex(source))) as SearchIndex;
    assert.deepEqual(searchTokens(saved, '0.3125rem'), []);
    assert.deepEqual(searchTokens(saved, '5px'), []);
    assert.equal(nearTokens(saved, '5px')?.items[0].value, '20px');
    assert.equal(searchTokens(saved, 'w-5px')[0].id, 'space.5');
    assert.equal(searchTokens(saved, '0.75rem')[0].matchedValue, '12px');
  });

  it('returns href parts and limits results', () => {
    const [result] = searchTokens(index, 'color.blue.600');
    assert.equal(result.section, 'colors');
    assert.equal(result.sectionTitle, 'Цвета');
    assert.deepEqual(result.path, ['color', 'blue', '600']);
    assert.equal(result.cssVar, '--color-blue-600');
    assert.equal(ids('color', 5).length, 5);
    assert.deepEqual(ids('   '), []);
    assert.deepEqual(ids('no-such-token-xyz'), []);
  });

  it('offers the nearest tokens for a colour or a size that no token has', () => {
    // #2563eb — color.primary.300; соседний оттенок точного совпадения не даёт.
    assert.deepEqual(ids('#2562ea'), []);
    const color = nearTokens(index, '#2562ea')!;
    assert.equal(color.kind, 'color');
    // Токены с одним и тем же цветом идут рядом: палитра и её смысловой токен.
    assert.ok(color.items.slice(0, 2).some((item) => item.id === 'color.primary.300'));
    assert.equal(color.items[0].section, 'colors');
    assert.ok(color.items[0].distance < 0.01);
    assert.ok(color.items.length <= 6);
    const size = nearTokens(index, '15px')!;
    assert.equal(size.kind, 'size');
    assert.equal(Math.abs(size.items[0].distance), 1);
    assert.equal(nearTokens(index, 'primary'), null);
    // Цвет, далёкий от всех токенов, близких не даёт — список пуст.
    assert.deepEqual(
      nearTokens({ sections: [], tokens: [['c.red', 0, 'color', '#ff0000']] }, '#00ff00')!.items,
      []
    );
  });
});
