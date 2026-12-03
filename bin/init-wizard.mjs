// Мастер `tokenbook init`: вопросы по шагам в терминале, ответы — настройки нового проекта.
// Читает строки через readline, поэтому работает и с вводом из канала (так мастер проверяется в тестах).
// Конец ввода (Ctrl+D, пустой канал) — «остальное по умолчанию». Ctrl+C — выход без записи файлов.

import { existsSync } from 'node:fs';
import { createInterface } from 'node:readline';
import { resolve } from 'node:path';

const TEXT = {
  ru: {
    intro: 'tokenbook — новый проект',
    hint: 'Ответьте на несколько вопросов: настройки и токены я создам сам. Enter — оставить как есть.',
    step: (n, total, title) => `Шаг ${n} из ${total} · ${title}`,
    language: 'Язык сайта',
    languages: ['Русский', 'English'],
    secondTitle: 'Второй язык',
    second: (name) => `Добавить на сайт ${name}?`,
    secondHint: 'Появится переключатель языка.',
    name: 'Название сайта',
    tokens: 'Токены',
    tokensChoices: [
      'Начать со стартового набора: цвета, отступы, скругления',
      'Взять свои из Tokens Studio (файл или папка JSON)',
      'Взять свои из Figma Variables (файл JSON)',
    ],
    color: 'Основной цвет бренда (#2563eb)',
    colorBad: 'Не похоже на цвет. Пример: #2563eb.',
    dark: 'Добавить тёмную тему?',
    importPath: 'Путь к файлу или папке',
    importMissing: 'Такого пути нет. Проверьте и введите снова.',
    styles: 'Файлы стилей',
    stylesHint: 'Соберу из токенов. Номера через запятую, 0 — не нужны.',
    stylesChoices: [
      'CSS-переменные',
      'Тема Tailwind 4',
      'Переменные SCSS',
      'Переменные Less',
      'SwiftUI (iOS)',
      'Ресурсы Android (XML)',
    ],
    ai: 'ИИ',
    aiAsk: 'Подключить ИИ? Помощник сможет читать токены и правила (файлы llms.txt и MCP).',
    github: 'Публикация',
    githubAsk: 'Подготовить публикацию на GitHub Pages?',
    summary: 'Проверьте',
    rows: {
      name: 'Название',
      language: 'Язык',
      tokens: 'Токены',
      styles: 'Стили',
      ai: 'ИИ',
      github: 'Публикация',
    },
    starter: (color, dark) => `стартовый набор, цвет ${color}${dark ? ', тёмная тема' : ''}`,
    imported: (kind, path) => `${kind} из ${path}`,
    none: 'нет',
    on: 'подключён',
    off: 'выключен',
    githubOn: 'GitHub Pages',
    create: 'Создать проект?',
    cancelled: 'Остановлено, файлы не созданы.',
    yes: /^(д|да|y|yes)$/i,
    no: /^(н|нет|n|no)$/i,
    again: 'Ответьте «да» или «нет».',
    number: (max) => `Введите число от 1 до ${max}.`,
  },
  en: {
    intro: 'tokenbook — new project',
    hint: 'Answer a few questions: I will create the settings and tokens. Enter keeps the default.',
    step: (n, total, title) => `Step ${n} of ${total} · ${title}`,
    language: 'Site language',
    languages: ['Русский', 'English'],
    secondTitle: 'Second language',
    second: (name) => `Add ${name} to the site?`,
    secondHint: 'A language switcher will appear.',
    name: 'Site name',
    tokens: 'Tokens',
    tokensChoices: [
      'Start with a starter set: colors, spacing, radius',
      'Use my own from Tokens Studio (JSON file or folder)',
      'Use my own from Figma Variables (JSON file)',
    ],
    color: 'Brand color (#2563eb)',
    colorBad: 'This does not look like a color. Example: #2563eb.',
    dark: 'Add a dark theme?',
    importPath: 'Path to the file or folder',
    importMissing: 'There is no such path. Check it and try again.',
    styles: 'Style files',
    stylesHint: 'Built from the tokens. Numbers separated by commas, 0 for none.',
    stylesChoices: [
      'CSS variables',
      'Tailwind 4 theme',
      'SCSS variables',
      'Less variables',
      'SwiftUI (iOS)',
      'Android resources (XML)',
    ],
    ai: 'AI',
    aiAsk: 'Connect AI? An assistant will be able to read tokens and rules (llms.txt and MCP).',
    github: 'Publishing',
    githubAsk: 'Prepare publishing to GitHub Pages?',
    summary: 'Check',
    rows: {
      name: 'Name',
      language: 'Language',
      tokens: 'Tokens',
      styles: 'Styles',
      ai: 'AI',
      github: 'Publishing',
    },
    starter: (color, dark) => `starter set, color ${color}${dark ? ', dark theme' : ''}`,
    imported: (kind, path) => `${kind} from ${path}`,
    none: 'none',
    on: 'connected',
    off: 'off',
    githubOn: 'GitHub Pages',
    create: 'Create the project?',
    cancelled: 'Stopped, no files created.',
    yes: /^(y|yes)$/i,
    no: /^(n|no)$/i,
    again: 'Answer "yes" or "no".',
    number: (max) => `Enter a number from 1 to ${max}.`,
  },
};

const STYLE_FORMATS = ['css', 'tailwind', 'scss', 'less', 'swift', 'android'];
const IMPORT_KINDS = [null, 'tokens-studio', 'figma-variables'];
const KIND_NAMES = { 'tokens-studio': 'Tokens Studio', 'figma-variables': 'Figma Variables' };

/** `#2563eb` или `#26e` → `#2563eb`; иначе `null`. */
const normalizeHex = (value) => {
  const text = value.trim().replace(/^#/, '');
  if (/^[0-9a-f]{3}$/i.test(text)) {
    return `#${text
      .split('')
      .map((char) => char + char)
      .join('')
      .toLowerCase()}`;
  }
  return /^[0-9a-f]{6}$/i.test(text) ? `#${text.toLowerCase()}` : null;
};

/**
 * Проводит по шагам и возвращает ответы: `{ cancelled: true }` или параметры для `initFiles`
 * плюс `importSource` (`{ format, path }`), если токены берутся из Tokens Studio или Figma.
 */
export async function runWizard({
  cwd,
  folderName,
  github,
  input = process.stdin,
  output = process.stdout,
}) {
  const rl = createInterface({ input, output, terminal: Boolean(input.isTTY) });
  const lines = rl[Symbol.asyncIterator]();
  let cancelled = false;
  let closed = false;
  rl.on('close', () => {
    closed = true;
  });
  rl.on('SIGINT', () => {
    cancelled = true;
    rl.close();
  });
  const paint = output.isTTY && !process.env.NO_COLOR;
  const bold = (text) => (paint ? `\u001b[1m${text}\u001b[22m` : text);
  const dim = (text) => (paint ? `\u001b[2m${text}\u001b[22m` : text);
  const say = (text = '') => output.write(`${text}\n`);

  /** Одна строка ответа; конец ввода — пустая строка (значит, значение по умолчанию). */
  const ask = async (prompt) => {
    if (cancelled) return null;
    // Ввод уже закончился, но строки в очереди ещё читаются: подсказку печатаем сами.
    if (closed) output.write(prompt);
    else {
      rl.setPrompt(prompt);
      rl.prompt();
    }
    const next = await lines.next();
    if (cancelled) return null;
    if (next.done) {
      say();
      return '';
    }
    return next.value.trim();
  };

  const ending = () => cancelled;
  let t = TEXT[/^ru/i.test(process.env.LC_ALL || process.env.LANG || '') ? 'ru' : 'en'];

  const choose = async (options, fallback = 0) => {
    options.forEach((option, index) =>
      say(`  ${index + 1}) ${option}${index === fallback ? dim('  ← Enter') : ''}`)
    );
    for (;;) {
      const answer = await ask('> ');
      if (answer === null) return null;
      if (answer === '') return fallback;
      const number = Number(answer);
      if (Number.isInteger(number) && number >= 1 && number <= options.length) return number - 1;
      say(t.number(options.length));
    }
  };

  const confirm = async (question, fallback) => {
    for (;;) {
      const answer = await ask(`${question} ${dim(fallback ? '[Y/n]' : '[y/N]')} `);
      if (answer === null) return null;
      if (answer === '') return fallback;
      if (t.yes.test(answer)) return true;
      if (t.no.test(answer)) return false;
      say(t.again);
    }
  };

  const total = github ? 6 : 7;
  let step = 0;
  const header = (title, note) => {
    step += 1;
    say();
    say(bold(t.step(step, total, title)));
    if (note) say(dim(note));
  };

  say(bold(t.intro));
  say(dim(t.hint));

  // 1. Язык: до него мастер говорит на языке системы, после — на выбранном.
  header(`${TEXT.ru.language} / ${TEXT.en.language}`);
  const languageIndex = await choose(t.languages, t === TEXT.ru ? 0 : 1);
  if (languageIndex === null) return { cancelled: true };
  const locale = languageIndex === 0 ? 'ru' : 'en';
  t = TEXT[locale];
  const other = locale === 'ru' ? 'en' : 'ru';

  // 2. Второй язык.
  header(t.secondTitle, t.secondHint);
  const second = await confirm(t.second(t.languages[languageIndex === 0 ? 1 : 0]), false);
  if (second === null) return { cancelled: true };

  // 3. Название.
  header(t.name);
  const nameAnswer = await ask(`${t.name} ${dim(`[${folderName}]`)}: `);
  if (nameAnswer === null) return { cancelled: true };
  const title = nameAnswer || folderName;

  // 4. Токены.
  header(t.tokens);
  const source = await choose(t.tokensChoices, 0);
  if (source === null) return { cancelled: true };
  let color = '#2563eb';
  let dark = true;
  let importSource = null;
  if (source === 0) {
    for (;;) {
      const answer = await ask(`${t.color} ${dim(`[${color}]`)}: `);
      if (answer === null) return { cancelled: true };
      if (answer === '') break;
      const hex = normalizeHex(answer);
      if (hex) {
        color = hex;
        break;
      }
      say(t.colorBad);
    }
    const answer = await confirm(t.dark, true);
    if (answer === null) return { cancelled: true };
    dark = answer;
  } else {
    for (;;) {
      const answer = await ask(`${t.importPath}: `);
      if (answer === null) return { cancelled: true };
      if (answer === '') {
        // Нечего импортировать: возвращаемся к стартовому набору.
        importSource = null;
        break;
      }
      if (existsSync(resolve(cwd, answer))) {
        importSource = { format: IMPORT_KINDS[source], path: answer };
        break;
      }
      say(t.importMissing);
    }
  }

  // 5. Файлы стилей.
  header(t.styles, t.stylesHint);
  t.stylesChoices.forEach((option, index) =>
    say(`  ${index + 1}) ${option}${index === 0 ? dim('  ← Enter') : ''}`)
  );
  let generate = ['css'];
  for (;;) {
    const answer = await ask('> ');
    if (answer === null) return { cancelled: true };
    if (answer === '') break;
    if (answer === '0') {
      generate = [];
      break;
    }
    const picked = [
      ...new Set(
        answer
          .split(/[\s,;]+/)
          .filter(Boolean)
          .map(Number)
      ),
    ];
    if (
      picked.every(
        (number) => Number.isInteger(number) && number >= 1 && number <= STYLE_FORMATS.length
      )
    ) {
      generate = picked.sort().map((number) => STYLE_FORMATS[number - 1]);
      break;
    }
    say(t.number(STYLE_FORMATS.length));
  }

  // 6. ИИ.
  header(t.ai);
  const ai = await confirm(t.aiAsk, true);
  if (ai === null) return { cancelled: true };

  // 7. GitHub Pages: если флаг `--github` уже есть, вопроса нет.
  let pages = Boolean(github);
  if (!github) {
    header(t.github);
    const answer = await confirm(t.githubAsk, false);
    if (answer === null) return { cancelled: true };
    pages = answer;
  }

  // Итог и подтверждение.
  say();
  say(bold(t.summary));
  const row = (label, value) => say(`  ${label.padEnd(12)} ${value}`);
  const languageNames = t.languages;
  row(t.rows.name, title);
  row(
    t.rows.language,
    second
      ? `${languageNames[languageIndex]} + ${languageNames[languageIndex === 0 ? 1 : 0]}`
      : languageNames[languageIndex]
  );
  row(
    t.rows.tokens,
    importSource
      ? t.imported(KIND_NAMES[importSource.format], importSource.path)
      : t.starter(color, dark)
  );
  row(t.rows.styles, generate.length ? generate.join(', ') : t.none);
  row(t.rows.ai, ai ? t.on : t.off);
  row(t.rows.github, pages ? t.githubOn : t.none);
  say();
  const ok = await confirm(t.create, true);
  rl.close();
  if (ending() || ok === null || ok === false) {
    say(t.cancelled);
    return { cancelled: true };
  }

  return {
    cancelled: false,
    locale,
    locales: second ? [locale, other] : [locale],
    title,
    tokens: importSource ? 'none' : 'starter',
    color,
    dark: importSource ? false : dark,
    generate,
    ai,
    github: pages,
    importSource,
  };
}
