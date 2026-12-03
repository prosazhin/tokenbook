// Версия пакета вшивается в код: читать package.json в рантайме нельзя —
// внутри бандла Next.js путь до него не сохраняется.
import { readFileSync, writeFileSync } from 'node:fs';

const { version } = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'));
const file = new URL('../src/version.ts', import.meta.url);
const content = `export const VERSION = '${version}';\n`;

let current = '';
try {
  current = readFileSync(file, 'utf8');
} catch {}
if (current !== content) writeFileSync(file, content);
