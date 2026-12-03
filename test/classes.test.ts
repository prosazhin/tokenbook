import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { describe, it } from 'node:test';
import { glob } from 'tinyglobby';

const CSS = 'dist/tokenbook.css';

// Tailwind молча пропускает классы, которых нет в теме: сверяем каждый tb:-класс из src/ с dist.
describe('tailwind classes', () => {
  it('generates every tb: class used in src', async () => {
    assert.ok(existsSync(CSS), 'Run npm run build before npm test');
    const css = readFileSync(CSS, 'utf8');
    const files = await glob(['src/**/*.{ts,tsx}']);
    const used = new Set<string>();
    for (const file of files) {
      for (const match of readFileSync(file, 'utf8').matchAll(/(?<![\w-])tb:[^\s'"`{}]+/g)) {
        used.add(match[0]);
      }
    }
    const escape = (name: string) => name.replace(/[^\w-]/g, (char) => `\\${char}`);
    const missing = [...used].filter((name) => !css.includes(`.${escape(name)}`));
    assert.ok(used.size > 0, 'No Tailwind classes found in src');
    assert.deepEqual(missing, []);
  });
});
