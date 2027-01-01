const families = ['Astra', 'Terra', 'Sol', 'Luna'];
const names = new Map([
  ['gpt', 'GPT'],
  ['gemini', 'Gemini'],
  ['gemma', 'Gemma'],
  ['grok', 'Grok'],
  ['mistral', 'Mistral'],
  ['magistral', 'Magistral'],
  ['codestral', 'Codestral'],
  ['deepseek', 'DeepSeek'],
  ['llama', 'Llama'],
  ['qwen', 'Qwen'],
]);
const numeric = new Intl.Collator('en', { numeric: true });

/** Только полученные от провайдера ID. Подпись не участвует в выборе модели. */
export function modelOptions(
  models: string[],
  company: string
): { display: string; value: string }[] {
  if (company === 'custom') return [...new Set(models)].map((value) => ({ display: value, value }));
  const labels = new Set<string>();
  const duplicates = new Set<string>();
  const options = [...new Set(models)].map((value) => {
    const id =
      company === 'groq' || company === 'openrouter' ? value.replace(/^[^/]+\//, '') : value;
    const date = id.match(/-(\d{4}-\d{2}-\d{2}|\d{8})$/)?.[1];
    const base = date ? id.slice(0, -date.length - 1) : id;
    const gpt = base.match(/^gpt-(\d+(?:\.\d+)*)-([a-z]+)$/);
    const family = families.find((name) => name.toLowerCase() === gpt?.[2]);
    const claude = base
      .replace(/^claude-(\d+(?:-\d+)?)-([a-z]+)$/, 'claude-$2-$1')
      .match(/^claude-(fable|opus|sonnet|haiku)-(\d+(?:-\d+)?)$/);
    let display = value;
    let rank = families.length;
    let version = base.match(/\d+(?:\.\d+)*/)?.[0] ?? '';
    if (gpt && family) {
      display = `${family} GPT-${gpt[1]}`;
      if (company === 'openai') rank = families.indexOf(family);
    } else if (claude) {
      const [, family, number] = claude;
      version = number.replace('-', '.');
      display = `Claude ${family[0].toUpperCase() + family.slice(1)} ${version}`;
    } else {
      const [prefix, ...parts] = base.split('-');
      const name = names.get(prefix);
      if (name && parts.length) {
        display = name + (prefix === 'gpt' ? '-' : ' ') + parts.join(' ');
        if (prefix !== 'gpt')
          display = display.replace(/ [a-z]/g, (letter) => letter.toUpperCase());
      }
    }
    if (display === value) rank = families.length + 1;
    else if (date) display += ` (${date})`;
    if (labels.has(display)) duplicates.add(display);
    labels.add(display);
    return { display, value, rank, version, date };
  });
  // В начале — по одной свежей версии каждой серии OpenAI.
  if (company === 'openai') {
    for (const [rank] of families.entries()) {
      const group = options.filter((o) => o.rank === rank && !o.date);
      group.sort((a, b) => numeric.compare(b.version, a.version));
      for (const older of group.slice(1)) older.rank = families.length;
    }
  }
  return options
    .sort(
      (a, b) =>
        Number(!!a.date) - Number(!!b.date) ||
        a.rank - b.rank ||
        numeric.compare(b.version, a.version) ||
        numeric.compare(b.date ?? '', a.date ?? '') ||
        numeric.compare(a.display, b.display)
    )
    .map(({ display, value }) => ({
      display: duplicates.has(display) ? `${display} (${value})` : display,
      value,
    }));
}

/** Сохранённое подключение остаётся доступным даже после изменения каталога. */
export function modelShortlist(ids: string[], company: string, saved = '', current = '') {
  const groups = new Map<string, string>();
  for (const { value } of modelOptions(
    ids.filter(
      (id) =>
        !/(?:^|[-/:_.])(?:embed\w*|rerank\w*|tts|whisper|audio|image|vision-only|moderation|realtime|transcribe|guard|video|ocr|speech|dall-e|sora|veo|imagen|music|cyber)(?:[-/:_.]|$)/i.test(
          id
        )
    ),
    company
  )) {
    const name = value.toLowerCase().replace(/-(?:\d{4}-\d{2}-\d{2}|\d{8})$/, '');
    const family = name.match(
      /(?:^|[-/])(astra|terra|sol|luna|sonnet|haiku|opus|fable|flash-lite|flash|pro|mini|nano|large|small|medium)(?:-|$)/
    )?.[1];
    const group =
      company === 'custom'
        ? name
        : family
          ? name.split('/').pop()!.split('-')[0] + '-' + family
          : name.replace(/-latest$/, '').replace(/-v?\d+(?:\.\d+)*(?=-|$)/g, '');
    if (!groups.has(group)) groups.set(group, value);
    if (groups.size === 5) break;
  }
  const pinned = new Set([saved, current].filter(Boolean));
  const visible = [...groups.values()];
  for (const id of pinned) {
    if (!visible.includes(id)) visible.unshift(id);
    if (visible.length > 5)
      visible.splice(
        visible.findLastIndex((item) => !pinned.has(item)),
        1
      );
  }
  return modelOptions(visible, company);
}
