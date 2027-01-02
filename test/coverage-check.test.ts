import { spawnSync } from 'node:child_process';
import assert from 'node:assert/strict';
import { it } from 'node:test';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fixture } from './helpers.ts';

const metric = (hit: number, total = 100) => ({ hit, total, pct: (100 * hit) / total });
const full = { functions: metric(100), branches: metric(100) };
const summary = {
  partial: false,
  completed: ['node', 'browser'],
  samples: { node: 1, browser: 1, server: 1 },
  results: {
    node: { core: { functions: metric(98), branches: metric(95) } },
    browser: { client: full },
    union: { all: full, cli: full, next: full, ui: { branches: metric(90) } },
  },
};

it('accepts a complete report at the limit and rejects even a drop hidden by rounding', async () => {
  const dir = await fixture({ 'summary.json': summary });
  const args = ['scripts/check-coverage.mjs', dir];
  const ok = spawnSync(process.execPath, args, { encoding: 'utf8' });
  assert.equal(ok.status, 0, ok.stderr);
  const lower = structuredClone(summary);
  lower.results.node.core.branches = metric(94999, 100000);
  lower.results.browser.client.functions = metric(60);
  lower.results.union.ui.branches = metric(89999, 100000);
  writeFileSync(join(dir, 'summary.json'), JSON.stringify(lower));
  const result = spawnSync(process.execPath, args, { encoding: 'utf8' });
  assert.equal(result.status, 1);
  assert.match(result.stderr, /node\.core\.branches below 95%/);
  assert.match(result.stderr, /union\.ui\.branches below 90%/);
  assert.match(result.stderr, /browser\.client\.functions below/);
});

it('rejects partial, missing and contradictory coverage data', async () => {
  const dir = await fixture({});
  for (const patch of [
    { partial: true },
    { completed: ['node'] },
    { samples: { ...summary.samples, server: 0 } },
    { samples: { node: 1, server: 1 } },
    { results: { ...summary.results, union: { all: full, cli: full } } },
    ...[undefined, metric(0, 0), metric(101), { hit: 90, total: 100, pct: 100 }].map(
      (branches) => ({
        results: { ...summary.results, node: { core: { functions: metric(100), branches } } },
      })
    ),
  ]) {
    writeFileSync(join(dir, 'summary.json'), JSON.stringify({ ...summary, ...patch }));
    const result = spawnSync(process.execPath, ['scripts/check-coverage.mjs', dir], {
      encoding: 'utf8',
    });
    assert.equal(result.status, 1);
    assert.match(result.stderr, /Incomplete coverage|Missing or invalid coverage/);
  }
});
