// Локальный эталон. Агент получает только выбранный источник, ответы оцениваются отдельно.
import { execFileSync } from 'node:child_process';
import { mkdir, mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { resolve, join } from 'node:path';
import { parseArgs } from 'node:util';
import { loadTokenbook, tokensJson } from '../dist/index.js';

const {
  positionals: [answerFile],
  values: { scenario },
} = parseArgs({
  allowPositionals: true,
  options: { scenario: { type: 'string', default: 'chain' } },
});
if (!['chain', 'theme', 'rewire'].includes(scenario))
  throw new Error('Use --scenario chain, theme or rewire.');
if (answerFile) {
  const rows = JSON.parse(await readFile(answerFile, 'utf8'));
  const expected =
    scenario === 'theme'
      ? ['dark/action', 'dark/button', 'dark/fixed']
      : scenario === 'rewire'
        ? []
        : ['dark/brand', 'light/action', 'light/brand', 'light/button'];
  const paths =
    scenario === 'rewire'
      ? ['action', 'fixed']
      : ['button', 'action', scenario === 'chain' ? 'brand' : 'fixed'];
  if (
    !Array.isArray(rows) ||
    rows.length !== 3 ||
    !['context', 'cli', 'mcp'].every((channel) => rows.some((row) => row.channel === channel))
  )
    throw new Error('Provide one response per channel.');
  const scores = rows.map(({ channel, affected, chain, editedLines, corrections }) => {
    if (
      !Array.isArray(affected) ||
      !Array.isArray(chain) ||
      new Set(affected).size !== affected.length ||
      ![editedLines, corrections].every((value) => Number.isSafeInteger(value) && value >= 0)
    )
      throw new Error('Invalid response for ' + channel);
    const missing = expected.filter((key) => !affected.includes(key));
    const extra = affected.filter((key) => !expected.includes(key));
    return {
      channel,
      scenario,
      missing,
      extra,
      chainCorrect: JSON.stringify(chain) === JSON.stringify(paths),
      editedLines,
      corrections,
    };
  });
  console.log(JSON.stringify(scores, null, 2));
  if (
    scores.some(
      (row) => row.extra.length || row.missing.length || !row.chainCorrect || row.editedLines
    )
  )
    process.exitCode = 1;
} else {
  await mkdir('.tokenbook', { recursive: true });
  const dir = await mkdtemp(resolve('.tokenbook', 'agent-'));
  const file = join(dir, 'tokenbook.config.json');
  await writeFile(
    file,
    JSON.stringify({
      source: ['base.json'],
      themes: { light: ['light.json'], dark: ['dark.json'] },
    })
  );
  await writeFile(join(dir, 'light.json'), '{}');
  await writeFile(
    join(dir, 'dark.json'),
    JSON.stringify({ action: { $type: 'color', $value: '{fixed}' } })
  );
  for (const [stage, color] of [
    ['before', '#112233'],
    ['after', '#eeffff'],
  ]) {
    await writeFile(
      join(dir, 'base.json'),
      JSON.stringify({
        $type: 'color',
        brand: { $value: scenario === 'chain' ? color : '#112233' },
        fixed: { $value: '#112233' },
        action: { $value: scenario === 'rewire' && stage === 'after' ? '{fixed}' : '{brand}' },
        button: { $value: '{action}' },
      })
    );
    if (scenario === 'theme')
      await writeFile(
        join(dir, 'dark.json'),
        JSON.stringify({
          action: { $type: 'color', $value: '{fixed}' },
          fixed: { $type: 'color', $value: color },
        })
      );
    if (stage === 'before') {
      for (const args of [
        ['init', '-q'],
        ['add', 'tokenbook.config.json', 'base.json', 'light.json', 'dark.json'],
        ['commit', '-qm', 'Initial tokens'],
      ])
        execFileSync(
          'git',
          ['-c', 'user.name=Tokenbook', '-c', 'user.email=demo@example.invalid', ...args],
          { cwd: dir }
        );
    }
    await writeFile(join(dir, stage + '.json'), tokensJson(await loadTokenbook(file)));
  }
  console.log(dir);
}
