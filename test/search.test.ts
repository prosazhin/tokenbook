import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { loadTokenbook } from '../src/core/load.ts';
import { nearTokens, searchIndex, searchTokens } from '../src/core/search.ts';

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
