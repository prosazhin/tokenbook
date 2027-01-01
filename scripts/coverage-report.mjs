import { readFileSync, writeFileSync, existsSync, globSync } from 'node:fs';
import { join } from 'node:path';

export function report(out, args = []) {
  const partial = args.includes('--partial');
  const read = (path) => JSON.parse(readFileSync(join(out, path), 'utf8'));
  const { maps, clients } = read('map.json');
  const files = Object.keys(maps);
  const metrics = ['statements', 'functions', 'branches'];
  const flatten = (c) => [Object.values(c.s), Object.values(c.f), Object.values(c.b).flat()];
  const zero = () => Object.fromEntries(files.map((file) => [file, flatten(maps[file])]));
  const sources = { node: zero(), server: zero(), browser: zero(), union: zero() };
  const hashes = new Map();
  const samples = { node: 0, server: 0, browser: 0 };
  for (const suite of ['node', 'browser']) {
    for (const path of globSync(suite + '/*.json', { cwd: out })) {
      const key = suite === 'node' ? 'node' : path.includes('chromium-') ? 'browser' : 'server';
      samples[key]++;
      for (const [file, row] of Object.entries(read(path))) {
        if (!maps[file]) throw Error('Unknown file ' + file);
        if (!hashes.has(file)) {
          const code = readFileSync(join(out, 'work', file), 'utf8');
          const hash = code.match(/var hash = "([a-f0-9]+)"/)?.[1];
          if (!hash) throw Error('Missing source hash for ' + file);
          hashes.set(file, hash);
        }
        if (row.hash !== hashes.get(file)) throw Error('Different source revision for ' + file);
        flatten(row).forEach((counts, i) => {
          const dest = sources[key][file][i];
          if (dest.length !== counts.length) throw Error('Stale counters for ' + file);
          for (let j = 0; j < counts.length; j++)
            if (counts[j] > 0) dest[j] = sources.union[file][i][j] = 1;
        });
      }
    }
  }
  const clientsSet = new Set(clients);
  for (const file of files)
    if (sources.browser[file].some((a) => a.includes(1))) clientsSet.add(file);
  const groups = {
    all: files,
    core: files.filter((x) => x.startsWith('src/core/')),
    cli: files.filter((x) => x.startsWith('bin/')),
    next: files.filter((x) => x.startsWith('src/next/')),
    ui: files.filter((x) => x.startsWith('src/ui/')),
    other: files.filter((x) => !x.startsWith('bin/') && !/^src\/(core|next|ui)\//.test(x)),
    client: [...clientsSet],
  };
  const totals = (source, group) =>
    Object.fromEntries(
      metrics.map((m, i) => {
        let hit = 0,
          total = 0;
        for (const file of group) {
          const a = source[file][i];
          hit += a.filter(Boolean).length;
          total += a.length;
        }
        return [m, { hit, total, pct: total ? (100 * hit) / total : null }];
      })
    );
  const results = {},
    gaps = {};
  const fmt = (v) => (v.total ? v.pct.toFixed(2) + '% (' + v.hit + '/' + v.total + ')' : '—');
  const lines = [
    '# Покрытие по исходным файлам',
    '',
    partial
      ? 'Предварительный срез. Включает частичные прогоны и повторы.'
      : 'Результаты полного прогона.',
    '',
    'node — тесты Node и их дочерние процессы. server — процессы Node в наборе Playwright. browser — счётчики внутри Chromium. union — каждый выполненный счётчик учтён один раз.',
    '',
    'all включает все модули src и bin с нулевыми значениями для незагруженного кода. client включает модули use client с зависимостями, мост предпросмотра, смешанный модуль снимков и код, замеченный в Chromium. Эта группа пересекается с остальными.',
    '',
    '| Набор | Область | Операторы | Функции | Ветви |',
    '|---|---|---:|---:|---:|',
  ];
  for (const [kind, source] of Object.entries(sources)) {
    results[kind] = {};
    for (const [name, group] of Object.entries(groups)) {
      const values = totals(source, group);
      results[kind][name] = values;
      lines.push('| ' + [kind, name, ...Object.values(values).map(fmt)].join(' | ') + ' |');
    }
  }
  const details = [
    '',
    '| Файл | Операторы | Функции | Ветви | Функции Chromium | Ветви Chromium |',
    '|---|---:|---:|---:|---:|---:|',
  ];
  for (const [file, m] of Object.entries(maps)) {
    const values = totals(sources.union, [file]);
    const browser = totals(sources.browser, [file]);
    const missing = ([s, f, b]) => ({
      statements: Object.values(m.statementMap)
        .filter((_, i) => !s[i])
        .map((l) => l.start.line),
      functions: Object.values(m.fnMap).flatMap((fn, i) =>
        f[i] ? [] : [{ name: fn.name, line: fn.loc.start.line }]
      ),
      branches: Object.values(m.branchMap)
        .flatMap((branch) =>
          branch.locations.map((loc, index) => ({
            line: loc.start.line ?? branch.line,
            column: loc.start.column ?? branch.loc.start.column,
            type: branch.type,
            index,
          }))
        )
        .filter((_, i) => !b[i]),
    });
    gaps[file] = {
      ...missing(sources.union[file]),
      browser: clientsSet.has(file) ? missing(sources.browser[file]) : undefined,
    };
    details.push(
      '| ' +
        [
          file,
          ...Object.values(values).map(fmt),
          ...(clientsSet.has(file) ? [fmt(browser.functions), fmt(browser.branches)] : ['—', '—']),
        ].join(' | ') +
        ' |'
    );
  }
  const completed = ['node', 'browser'].filter((name) => existsSync(join(out, name, 'complete')));
  for (const [name, data] of Object.entries({
    summary: { partial, samples, completed, results },
    gaps,
  }))
    writeFileSync(join(out, name + '.json'), JSON.stringify(data, null, 2));
  if (
    !partial &&
    (completed.length !== 2 ||
      !samples.node ||
      !samples.browser ||
      !samples.server ||
      !results.browser.client.functions.hit)
  )
    throw Error('Incomplete coverage run');
  writeFileSync(join(out, 'report.md'), [...lines, ...details].join('\n') + '\n');
  console.log(
    samples,
    completed,
    lines
      .filter(
        (l) => l.includes('core') || l.includes('browser | client') || l.includes('union | all')
      )
      .join('\n')
  );
}
