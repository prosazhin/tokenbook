// Свои языки: файл переводов подменяет строки английского словаря. Строки с числами — шаблоны ICU
// (`message`): их тоже переводят, формы числа берутся по правилам языка. Прочие функции остаются английскими. Файл плоский: ключ — путь строки в словаре с пространством имён впереди
// (`site.search`, `edit.settingsPage.save`), значение — перевод проекта.

// ─── Строки с числами: шаблоны ICU ───────────────────────────────────────────

/**
 * Строка с подстановками, которую можно перевести файлом: `{count}`, формы числа
 * `{count, plural, one {# token} other {# tokens}}` (формы — по правилам языка: у русского one, few, many)
 * и выбор `{kind, select, a {…} other {…}}`. Вызывается как функция — так её зовёт интерфейс.
 */
export interface Message<A extends unknown[]> {
  (...args: A): string;
  /** Текст шаблона: его видит переводчик. */
  template?: string;
  params?: string[];
  locale?: string;
}

type Node =
  | string
  | { name: string }
  | { name: string; kind: 'plural' | 'select'; options: Record<string, Node[]> };

/** Разбор шаблона; ошибка — исключение с местом. */
function parse(text: string, params?: string[]): Node[] {
  let at = 0;
  const nodes = (stop: boolean): Node[] => {
    const out: Node[] = [];
    let plain = '';
    while (at < text.length) {
      const char = text[at];
      if (char === '}') {
        if (!stop) throw new Error(`unexpected } at ${at}`);
        break;
      }
      if (char !== '{') {
        plain += char;
        at += 1;
        continue;
      }
      if (plain) out.push(plain);
      plain = '';
      at += 1;
      const head = /^\s*([\w$]+)\s*(?:,\s*(plural|select)\s*,)?\s*/.exec(text.slice(at));
      if (!head) throw new Error(`bad placeholder at ${at}`);
      at += head[0].length;
      const [, name, kind] = head;
      if (params && !params.includes(name)) throw new Error(`Unknown placeholder: ${name}`);
      if (!kind) {
        if (text[at] !== '}') throw new Error(`missing } at ${at}`);
        at += 1;
        out.push({ name });
        continue;
      }
      const options: Record<string, Node[]> = Object.create(null);
      for (;;) {
        const option = /^\s*(=\d+|[\w-]+)\s*\{/.exec(text.slice(at));
        if (!option) break;
        at += option[0].length;
        if (Object.hasOwn(options, option[1])) throw new Error(`Duplicate option: ${option[1]}`);
        if (kind === 'plural' && !/^(?:=\d+|zero|one|two|few|many|other)$/.test(option[1]))
          throw new Error(`Unknown plural option: ${option[1]}`);
        options[option[1]] = nodes(true);
        if (text[at] !== '}') throw new Error(`missing } at ${at}`);
        at += 1;
      }
      const end = /^\s*\}/.exec(text.slice(at));
      if (!end || !options.other) throw new Error(`${name}: needs an "other" form and a closing }`);
      at += end[0].length;
      out.push({ name, kind: kind as 'plural' | 'select', options });
    }
    if (plain) out.push(plain);
    return out;
  };
  const result = nodes(false);
  if (at < text.length) throw new Error(`unexpected } at ${at}`);
  return result;
}

const pluralRules = new Map<string, Intl.PluralRules>();
const pluralOf = (locale: string, value: number) => {
  let rules = pluralRules.get(locale);
  if (!rules) {
    try {
      rules = new Intl.PluralRules(locale);
    } catch {
      rules = new Intl.PluralRules('en');
    }
    pluralRules.set(locale, rules);
  }
  return rules.select(value);
};

function render(
  nodes: Node[],
  values: Record<string, unknown>,
  locale: string,
  hash?: string
): string {
  return nodes
    .map((node) => {
      if (typeof node === 'string') return hash === undefined ? node : node.replace(/#/g, hash);
      const value = values[node.name];
      if (!('kind' in node)) return String(value ?? '');
      if (node.kind === 'select') {
        return render(node.options[String(value)] ?? node.options.other, values, locale, hash);
      }
      const number = Number(value);
      const shown = String(value ?? '');
      const form =
        node.options[`=${number}`] ?? node.options[pluralOf(locale, number)] ?? node.options.other;
      return render(form, values, locale, shown);
    })
    .join('');
}

/** Проверка шаблона перевода: текст ошибки или `null`. */
export function templateError(text: string): string | null {
  try {
    parse(text);
    return null;
  } catch (error) {
    return (error as Error).message;
  }
}

/**
 * Строка с подстановками. `params` — имена аргументов по порядку; `ratio:2` округляет число до двух знаков,
 * `flag?` превращает логическое значение в `yes` / `no` для `select`.
 */
export function message<A extends unknown[]>(
  params: string[],
  template: string,
  locale = 'en'
): Message<A> {
  const specs = params.map((param) => {
    const [, name, digits, flag] = /^([\w$]+)(?::(\d+))?(\?)?$/.exec(param) ?? [, param];
    return { name: name!, digits: digits === undefined ? undefined : Number(digits), flag: !!flag };
  });
  const nodes = parse(
    template,
    specs.map((spec) => spec.name)
  );
  const fn = ((...args: unknown[]) => {
    const values: Record<string, unknown> = Object.create(null);
    specs.forEach((spec, index) => {
      const value = args[index];
      values[spec.name] = spec.flag
        ? value === null || value === undefined
          ? 'none'
          : value
            ? 'yes'
            : 'no'
        : spec.digits !== undefined && typeof value === 'number'
          ? value.toFixed(spec.digits)
          : value;
    });
    return render(nodes, values, locale);
  }) as Message<A>;
  fn.template = template;
  fn.params = params;
  fn.locale = locale;
  return fn;
}

/** Шаблон в данных для браузера: функции через границу сервера не передаются. */
interface SerializedMessage {
  $message: string;
  params: string[];
  locale: string;
}

/**
 * Словарь → данные для клиентского компонента: строки как есть, шаблоны `message` — объектами.
 * Обычная функция в словаре — ошибка: её не передать в браузер.
 */
export function serializeMessages(value: unknown): unknown {
  if (isMessage(value)) {
    return { $message: value.template!, params: value.params ?? [], locale: value.locale ?? 'en' };
  }
  if (typeof value === 'function')
    throw new Error('Only message() templates can be sent to the browser');
  if (Array.isArray(value)) return value.map(serializeMessages);
  if (value && typeof value === 'object') {
    return Object.fromEntries(
      Object.entries(value).map(([key, item]) => [key, serializeMessages(item)])
    );
  }
  return value;
}

/** Обратно: данные из `serializeMessages` → словарь с функциями-шаблонами. */
export function reviveMessages(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(reviveMessages);
  if (value && typeof value === 'object') {
    const item = value as Partial<SerializedMessage>;
    if (typeof item.$message === 'string') {
      return message(item.params ?? [], item.$message, item.locale);
    }
    return Object.fromEntries(
      Object.entries(value).map(([key, entry]) => [key, reviveMessages(entry)])
    );
  }
  return value;
}

const isMessage = (value: unknown): value is Message<unknown[]> =>
  typeof value === 'function' && typeof (value as Message<unknown[]>).template === 'string';

export const NAMESPACES = ['site', 'ui', 'audit', 'edit', 'context'] as const;
export type Namespace = (typeof NAMESPACES)[number];

export type TranslationStrings = Readonly<Record<string, string>>;
export type MessageLocale = string | { locale: string; strings?: TranslationStrings };

const cache = new WeakMap<TranslationStrings, WeakMap<object, Map<string, unknown>>>();

/** Переводы языка для браузера: только пространства имён, которые нужны клиентским компонентам. */
export function translationsFor(flat: TranslationStrings | undefined, namespaces: Namespace[]) {
  if (!flat) return undefined;
  const prefixes = namespaces.map((name) => `${name}.`);
  return Object.fromEntries(
    Object.entries(flat).filter(([key]) => prefixes.some((prefix) => key.startsWith(prefix)))
  );
}

/** Название языка: из словаря интерфейса, иначе по коду средствами Intl, иначе сам код. */
export function languageName(code: string, known: Record<string, string>, display: string) {
  if (known[code]) return known[code];
  try {
    const name = new Intl.DisplayNames([display], { type: 'language' }).of(code);
    return name ? name.charAt(0).toLocaleUpperCase(display) + name.slice(1) : code.toUpperCase();
  } catch {
    return code.toUpperCase();
  }
}

/** Строки словаря плоским списком: путь → текст. Шаблоны `message` — их текстом; прочие функции и числа не берутся. */
export function flattenMessages(value: unknown, prefix: string, out: Record<string, string> = {}) {
  if (typeof value === 'string') out[prefix] = value;
  else if (isMessage(value)) out[prefix] = value.template!;
  else if (Array.isArray(value))
    value.forEach((item, index) => flattenMessages(item, `${prefix}.${index}`, out));
  else if (value && typeof value === 'object') {
    for (const [key, item] of Object.entries(value)) flattenMessages(item, `${prefix}.${key}`, out);
  }
  return out;
}

const apply = (
  value: unknown,
  prefix: string,
  flat: TranslationStrings,
  locale: string
): unknown => {
  if (typeof value === 'string') return flat[prefix]?.trim() ? flat[prefix] : value;
  if (isMessage(value)) {
    const text = flat[prefix];
    if (!text?.trim()) return value;
    // Сломанный шаблон перевода — английский текст, а не ошибка на странице. Формы числа — по языку перевода.
    try {
      return message(value.params ?? [], text, locale);
    } catch {
      return value;
    }
  }
  if (Array.isArray(value))
    return value.map((item, index) => apply(item, `${prefix}.${index}`, flat, locale));
  if (value && typeof value === 'object') {
    return Object.fromEntries(
      Object.entries(value).map(([key, item]) => [
        key,
        apply(item, `${prefix}.${key}`, flat, locale),
      ])
    );
  }
  return value;
};

/**
 * Словарь языка: встроенный как есть, иначе английский с подставленными переводами,
 * а без переводов — просто английский.
 */
export function pickMessages<T>(
  namespace: Namespace,
  dictionary: Record<string, T>,
  language: MessageLocale
): T {
  const { locale, strings } = typeof language === 'string' ? { locale: language } : language;
  if (Object.hasOwn(dictionary, locale)) return dictionary[locale];
  if (!strings) return dictionary.en;
  let dictionaries = cache.get(strings);
  if (!dictionaries) {
    dictionaries = new WeakMap();
    cache.set(strings, dictionaries);
  }
  let messages = dictionaries.get(dictionary);
  if (!messages) {
    messages = new Map();
    dictionaries.set(dictionary, messages);
  }
  const key = `${namespace}:${locale}`;
  let found = messages.get(key) as T | undefined;
  if (!found) {
    found = apply(dictionary.en, namespace, strings, locale) as T;
    messages.set(key, found);
  }
  return found;
}

/** Все строки английского интерфейса — то, что нужно перевести. */
export function translationTemplate(dictionaries: Record<Namespace, unknown>) {
  const out: Record<string, string> = {};
  for (const namespace of NAMESPACES) flattenMessages(dictionaries[namespace], namespace, out);
  return out;
}

/** Только переводы, которые подходят шаблону: лишние ключи и пустые строки отбрасываются. */
export function cleanTranslations(raw: unknown, template: Record<string, string>) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    throw new Error('The translation file must be a JSON object: key → text');
  }
  const out: Record<string, string> = {};
  for (const [key, value] of Object.entries(raw)) {
    if (typeof value !== 'string' || !value.trim() || !Object.hasOwn(template, key)) continue;
    // Шаблон с подстановками, который не разобрать, не берём: останется английский.
    if (template[key].includes('{') && !templateError(template[key]) && templateError(value))
      continue;
    out[key] = value;
  }
  return out;
}
