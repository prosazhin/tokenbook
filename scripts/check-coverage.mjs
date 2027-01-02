import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const thresholds = {
  'node.core': { functions: 98, branches: 95 },
  'browser.client': { functions: 67, branches: 65 },
  'union.cli': { functions: 84, branches: 82 },
  'union.next': { functions: 93, branches: 86 },
  'union.ui': { branches: 90 },
  'union.all': { functions: 91, branches: 85 },
};

const dir = process.argv[2] ?? '.tokenbook/coverage';
const { partial, completed, samples, results } = JSON.parse(
  readFileSync(join(dir, 'summary.json'), 'utf8')
);
if (
  partial !== false ||
  !Array.isArray(completed) ||
  !['node', 'browser'].every((name) => completed.includes(name)) ||
  !['node', 'browser', 'server'].every(
    (name) => Number.isSafeInteger(samples?.[name]) && samples[name] > 0
  )
) {
  throw Error(
    'Incomplete coverage. Run the full Node and Chromium suites and generate the report.'
  );
}

for (const [area, metrics] of Object.entries(thresholds)) {
  const [suite, group] = area.split('.');
  for (const [metric, min] of Object.entries(metrics)) {
    const { hit, total, pct } = results?.[suite]?.[group]?.[metric] ?? {};
    const name = `${area}.${metric}`;
    if (
      !Number.isSafeInteger(total) ||
      !Number.isSafeInteger(hit) ||
      total <= 0 ||
      hit < 0 ||
      hit > total ||
      pct !== (100 * hit) / total
    ) {
      console.error(`Missing or invalid coverage for ${name}. Regenerate the report.`);
      process.exitCode = 1;
    } else if (100 * hit < min * total) {
      console.error(`${name} below ${min}% (${hit}/${total}).`);
      process.exitCode = 1;
    } else {
      console.log(`${name} ${pct.toFixed(2)}% (${hit}/${total}), minimum ${min}%`);
    }
  }
}
