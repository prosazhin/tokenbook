// Контраст по WCAG 2.x для пар «текст на фоне».

import type { ContrastConfig, ContrastPair, ContrastResult, TokenModel } from './types.ts';

type Rgba = [number, number, number, number];

// ─── Цвета вне sRGB ──────────────────────────────────────────────────────────
// Контраст считается в sRGB: цвет из display-p3, rec2020 или OKLab переводится в sRGB, а то, что не
// помещается в его охват, обрезается до края.

type Matrix = [number[], number[], number[]];
const multiply = (m: Matrix, [x, y, z]: number[]) =>
  m.map((row) => row[0] * x + row[1] * y + row[2] * z);
const XYZ_TO_SRGB: Matrix = [
  [3.2409699419045226, -1.537383177570094, -0.4986107602930034],
  [-0.9692436362808796, 1.8759675015077202, 0.04155505740717559],
  [0.05563007969699366, -0.20397695888897652, 1.0569715142428786],
];
const P3_TO_XYZ: Matrix = [
  [0.4865709486482162, 0.26566769316909306, 0.1982172852343625],
  [0.2289745640697488, 0.6917385218365064, 0.079286914093745],
  [0, 0.04511338185890264, 1.043944368900976],
];
const REC2020_TO_XYZ: Matrix = [
  [0.6369580483012914, 0.14461690358620832, 0.1688809751641721],
  [0.2627002120112671, 0.6779980715188708, 0.05930171646986196],
  [0, 0.028072693049087428, 1.060985057710791],
];
const srgbToLinear = (v: number) =>
  Math.abs(v) <= 0.04045 ? v / 12.92 : Math.sign(v) * ((Math.abs(v) + 0.055) / 1.055) ** 2.4;
const linearToSrgb = (v: number) =>
  Math.abs(v) <= 0.0031308 ? v * 12.92 : Math.sign(v) * (1.055 * Math.abs(v) ** (1 / 2.4) - 0.055);
const rec2020ToLinear = (v: number) => {
  const alpha = 1.09929682680944;
  const beta = 0.018053968510807;
  return v < beta * 4.5 ? v / 4.5 : ((v + alpha - 1) / alpha) ** (1 / 0.45);
};
const toChannels = (linear: number[], clip: boolean) =>
  linear.map((v) => {
    const channel = linearToSrgb(v);
    return (clip ? Math.min(1, Math.max(0, channel)) : channel) * 255;
  }) as [number, number, number];
const oklabToLinear = (l: number, a: number, b: number) => {
  const [x, y, z] = [
    l + 0.3963377774 * a + 0.2158037573 * b,
    l - 0.1055613458 * a - 0.0638541728 * b,
    l - 0.0894841775 * a - 1.291485548 * b,
  ].map((v) => v ** 3);
  return [
    4.0767416621 * x - 3.3077115913 * y + 0.2309699292 * z,
    -1.2684380046 * x + 2.6097574011 * y - 0.3413193965 * z,
    -0.0041960863 * x - 0.7034186147 * y + 1.707614701 * z,
  ];
};
/** Число или процент из CSS: `50%` → 0.5 (или `scale` процентов), `none` → 0. */
const amount = (part: string, scale = 1) =>
  part === 'none'
    ? 0
    : !/^[+-]?(?:\d+(?:\.\d+)?|\.\d+)(?:e[+-]?\d+)?%?$/.test(part)
      ? NaN
      : part.endsWith('%')
        ? (parseFloat(part) / 100) * scale
        : Number(part);
const alphaOf = (part: string | undefined) => (part === undefined ? 1 : amount(part));
export const angleInDegrees = (part: string) => {
  if (part === 'none') return 0;
  const angle = /^([+-]?(?:\d+(?:\.\d+)?|\.\d+)(?:e[+-]?\d+)?)(deg|grad|rad|turn)?$/.exec(part);
  if (!angle) return NaN;
  const [, value, unit = 'deg'] = angle;
  const scale = { deg: 1, grad: 0.9, rad: 180 / Math.PI, turn: 360 };
  return Number(value) * scale[unit as keyof typeof scale];
};

/** `color(display-p3 …)`, `color(rec2020 …)`, `oklab()`, `oklch()`, `hsl()` → sRGB 0–255; иначе `null`. */
function parseWideColor(value: string, clip = true): Rgba | null {
  const match = value.match(/^([a-z]+)\(\s*([^)]*?)\s*\)$/);
  if (!match) return null;
  const [, fn, body] = match;
  const [main, slashAlpha, extra] = body.split('/').map((part) => part.trim());
  if (extra !== undefined) return null;
  const comma = main.includes(',');
  if (comma && ((fn !== 'hsl' && fn !== 'hsla') || slashAlpha !== undefined)) return null;
  const parts = main.split(comma ? /\s*,\s*/ : /\s+/);
  const alphaPart = comma && parts.length === 4 ? parts.pop() : slashAlpha;
  const opacity = alphaOf(alphaPart);
  if (!Number.isFinite(opacity)) return null;
  const alpha = Math.min(1, Math.max(0, opacity));
  if (fn === 'color') {
    const [space, ...rest] = parts;
    const c = rest.map((part) => amount(part));
    if (c.length !== 3 || !c.every(Number.isFinite)) return null;
    const linear =
      space === 'srgb'
        ? c.map(srgbToLinear)
        : space === 'srgb-linear'
          ? c
          : space === 'display-p3'
            ? multiply(XYZ_TO_SRGB, multiply(P3_TO_XYZ, c.map(srgbToLinear)))
            : space === 'rec2020'
              ? multiply(XYZ_TO_SRGB, multiply(REC2020_TO_XYZ, c.map(rec2020ToLinear)))
              : null;
    return linear ? [...toChannels(linear, clip), alpha] : null;
  }
  if (parts.length !== 3) return null;
  if (fn === 'oklab' || fn === 'oklch') {
    const l = amount(parts[0]);
    const second = amount(parts[1], 0.4);
    const third = fn === 'oklab' ? amount(parts[2], 0.4) : angleInDegrees(parts[2]);
    const [a, b] =
      fn === 'oklab'
        ? [second, third]
        : [second * Math.cos((third * Math.PI) / 180), second * Math.sin((third * Math.PI) / 180)];
    if (![l, a, b].every(Number.isFinite)) return null;
    return [...toChannels(oklabToLinear(l, a, b), clip), alpha];
  }
  if (fn === 'hsl' || fn === 'hsla') {
    const h = (((angleInDegrees(parts[0]) % 360) + 360) % 360) / 360;
    const sat = Math.min(1, Math.max(0, amount(parts[1], 100) / 100));
    const light = Math.min(1, Math.max(0, amount(parts[2], 100) / 100));
    if (![h, sat, light].every(Number.isFinite)) return null;
    const q = light < 0.5 ? light * (1 + sat) : light + sat - light * sat;
    const p = 2 * light - q;
    const hue = (t: number) => {
      const x = (t + 1) % 1;
      return x < 1 / 6
        ? p + (q - p) * 6 * x
        : x < 1 / 2
          ? q
          : x < 2 / 3
            ? p + (q - p) * (2 / 3 - x) * 6
            : p;
    };
    return [hue(h + 1 / 3) * 255, hue(h) * 255, hue(h - 1 / 3) * 255, alpha];
  }
  return null;
}

/** Для точного поиска сохраняем и дробные каналы, и выход за границы sRGB. */
export const parseUnclippedColor = (css: string): Rgba | null =>
  parseSrgb(css) ?? parseWideColor(css.trim().toLowerCase(), false);

/**
 * `#rgb`, `#rgba`, `#rrggbb`, `#rrggbbaa`, `rgb(r g b / a)`, `rgb(r, g, b)` → каналы 0–255 и альфа.
 * При переводе в sRGB каналы по умолчанию округляются. Для расчёта контраста можно сохранить дробные каналы.
 * Возвращает `null`, если цвет не удалось разобрать.
 */
export function parseColor(css: string, roundConvertedChannels = true): Rgba | null {
  const srgb = parseSrgb(css);
  if (srgb) return srgb;
  const converted = parseWideColor(css.trim().toLowerCase());
  if (!converted || !roundConvertedChannels) return converted;
  const [r, g, b, alpha] = converted;
  return [Math.round(r), Math.round(g), Math.round(b), alpha];
}

/** Только записи sRGB (hex и `rgb()`), без перевода из других пространств: для файлов под платформы. */
export function parseSrgb(css: string, strictRange = false): Rgba | null {
  const value = css.trim().toLowerCase();
  const hex = value.match(/^#([0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})$/)?.[1];
  if (hex) {
    const full = hex.length <= 4 ? [...hex].map((char) => char + char).join('') : hex;
    const [r, g, b] = [0, 2, 4].map((index) => parseInt(full.slice(index, index + 2), 16));
    const a = full.length === 8 ? parseInt(full.slice(6, 8), 16) / 255 : 1;
    return [r, g, b, a];
  }
  const rgb = /^rgba?\(\s*([^()]*)\s*\)$/.exec(value)?.[1];
  if (!rgb) return null;
  const [channels, alpha, extra] = rgb.trim().split(/\s*\/\s*/);
  const comma = channels.includes(',');
  const parts = channels.split(comma ? /\s*,\s*/ : /\s+/);
  if (alpha !== undefined) {
    if (extra !== undefined || comma || parts.length !== 3) return null;
    parts.push(alpha);
  } else if (!comma && parts.length !== 3) return null;
  if (
    (parts.length !== 3 && parts.length !== 4) ||
    parts.some((part) => !/^[+-]?(?:\d+(?:\.\d+)?|\.\d+)(?:e[+-]?\d+)?%?$/.test(part))
  )
    return null;
  const rgbValues = parts.slice(0, 3).map((part) => amount(part, 255));
  const opacity = alphaOf(parts[3]);
  if (
    strictRange &&
    (rgbValues.some((channel) => channel < 0 || channel > 255) || opacity < 0 || opacity > 1)
  )
    return null;
  return [
    Math.min(255, Math.max(0, rgbValues[0])),
    Math.min(255, Math.max(0, rgbValues[1])),
    Math.min(255, Math.max(0, rgbValues[2])),
    Math.min(1, Math.max(0, opacity)),
  ];
}

/** Цвет с альфой поверх непрозрачного фона. */
const over = ([r, g, b, a]: Rgba, [br, bg, bb]: Rgba): Rgba => [
  r * a + br * (1 - a),
  g * a + bg * (1 - a),
  b * a + bb * (1 - a),
  1,
];

/** Относительная яркость по WCAG 2.x. */
export function relativeLuminance([r, g, b]: Rgba | [number, number, number]): number {
  const [lr, lg, lb] = [r, g, b].map((channel) => {
    const value = channel / 255;
    return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * lr + 0.7152 * lg + 0.0722 * lb;
}

/**
 * Контраст текста на фоне (1–21). Полупрозрачный фон кладётся на `backdrop` (фон темы),
 * полупрозрачный текст — на получившийся фон. `null`, если один из цветов не удалось разобрать.
 */
export function contrastRatio(
  text: string,
  background: string,
  backdrop = '#ffffff'
): number | null {
  const base = parseColor(backdrop, false);
  const fg = parseColor(text, false);
  const bg = parseColor(background, false);
  if (!fg || !bg || !base) return null;
  const solidBg = over(bg, over(base, [255, 255, 255, 1]));
  const solidFg = over(fg, solidBg);
  const [light, dark] = [relativeLuminance(solidFg), relativeLuminance(solidBg)].sort(
    (x, y) => y - x
  );
  // Округление только при показе: 4.499 не проходит AA, даже если показывается как 4.50.
  return (light + 0.05) / (dark + 0.05);
}

/** Фон темы при показе образцов и проверке цветов. */
export const surfaceFor = (mode: string, surfaces: Record<string, string>) =>
  Object.hasOwn(surfaces, mode) ? surfaces[mode] : /dark|night/i.test(mode) ? '#0f172a' : '#ffffff';

/** Уровни WCAG 2.x: AA — 4.5 (крупный текст — 3), AAA — 7 (крупный — 4.5). */
export const wcag = (ratio: number) => ({
  aa: ratio >= 4.5,
  aaLarge: ratio >= 3,
  aaa: ratio >= 7,
  aaaLarge: ratio >= 4.5,
});

export type ContrastLevel = 'aaa' | 'aa' | 'large' | 'fail' | 'unknown';

/** Лучший пройденный уровень пары; `unknown` — контраст не посчитан (цвет не в sRGB). */
export const contrastLevel = (result: ContrastResult): ContrastLevel =>
  result.ratio === null
    ? 'unknown'
    : result.aaa
      ? 'aaa'
      : result.aa
        ? 'aa'
        : result.aaLarge
          ? 'large'
          : 'fail';

export const configTokenReference = (ref: string) => ref.trim().replace(/^\{|\}$/g, '');

/** Пара из конфига задана целиком: текст и фон — строки. */
export const isPair = (pair: unknown): pair is ContrastConfig =>
  typeof pair === 'object' &&
  pair !== null &&
  typeof (pair as ContrastConfig).text === 'string' &&
  typeof (pair as ContrastConfig).background === 'string';

const TEXT = /^(text|fg|foreground|content|on|ink|copy)$/i;
/** Слова после роли, с которыми имя — уже компонент: `textField`, `content-switcher`, `page-header`. */
const PART_WORD =
  /^(field|input|area|box|switcher|header|footer|link|button|tab|tag|list|item|block|editor|bar|menu|card|tile|wrap|shell)/i;
/**
 * Сегмент — роль целиком (`text`) или плоское имя роли по первому слову (`text-primary`, `textPrimary`, `layer-01`),
 * как у Carbon, shadcn и Material, — но не имя компонента.
 */
const role = (pattern: RegExp, part: string) => {
  if (pattern.test(part)) return true;
  const words = part.split(/[-_]|(?=[A-Z])/).filter(Boolean);
  return words.length > 1 && pattern.test(words[0]) && !PART_WORD.test(words[1]);
};
/** Пара «текст на заливке» по имени у соседей: `on-primary` / `onPrimary` (Material) и `primary-foreground` (shadcn) → `primary`. */
const ON_NAME = [
  (name: string) => /^on[-_](.+)$/i.exec(name)?.[1],
  (name: string) => {
    const rest = /^on([A-Z].*)$/.exec(name)?.[1];
    return rest ? rest[0].toLowerCase() + rest.slice(1) : undefined;
  },
  (name: string) => /^(.+?)[-_]?(?:foreground|Foreground|fg)$/.exec(name)?.[1],
];
/** Пары сегментов «текст ↔ фон» у соседей: `button.fgColor.rest` ↔ `button.bgColor.rest`. */
const SIBLINGS: [RegExp, string[]][] = [
  [/^fgColor$/, ['bgColor']],
  [/^fg-color$/, ['bg-color']],
  [/^fg$/, ['bg']],
  [/^foreground$/, ['background']],
  [/^textColor$/, ['backgroundColor', 'bgColor']],
  [/^text-color$/, ['background-color', 'bg-color']],
];
/** Общие пространства имён цветов: соседи в них — не пара из интерфейса (`color.fg.subtle` пишут не только на `color.bg.subtle`). */
const NAMESPACE = /^(color|colors|semantic|theme|palette|base|sys|ref|core|global|functional)$/i;
/** Фоны страницы, на которых проверяются общие цвета текста, если фоны тем не заданы. */
const PAGE_SURFACE = /^(default|base|page|canvas|surface|primary|subtle|muted|0|50)$/i;
const SURFACE = /^(bg|background|surface|canvas|page|layer|elevation|backdrop)$/i;
const SPECIAL = /contrast|inverse|inverted|on-/i;

/**
 * Пары для проверки. Явные — из `contrast` в конфиге. Без них — автоматически, в два шага.
 * 1. Соседи: текст и фон с одинаковым путём, где отличается только сегмент цвета
 *    (`button.primary.fgColor.rest` на `button.primary.bgColor.rest`) — так стоят пары в интерфейсе.
 * 2. Общие цвета текста из групп `text`/`fg`/`foreground` — на фонах тем (`themeSurface`), а без них —
 *    на фонах страницы из групп `bg`/`background`/`surface` (`default`, `subtle`…), а не на всех фонах подряд.
 * Тексты вроде `text.contrast`/`inverse` пропускаются: они рассчитаны на акцентный фон, а не на фон страницы.
 */
export function contrastPairs(
  tokens: TokenModel[],
  config: { contrast?: ContrastConfig[]; themeSurface?: Record<string, string> }
): { text: string; background: string; label?: string }[] {
  const ids = new Set(tokens.map((token) => token.id));
  if (config.contrast) {
    // Пара без текста или фона (опечатка в конфиге) пропускается: о ней скажет `tokenbook check`.
    return config.contrast.filter(isPair).map((pair) => ({
      text: configTokenReference(pair.text),
      background: configTokenReference(pair.background),
      label: pair.label,
    }));
  }
  const colors = tokens.filter((token) => token.type === 'color');
  const colorIds = new Set(colors.map((token) => token.id));
  const pairs: { text: string; background: string }[] = [];
  const seen = new Set<string>();
  const add = (text: string, background: string) => {
    const key = `${text}|${background}`;
    if (seen.has(key)) return;
    seen.add(key);
    pairs.push({ text, background });
  };

  // 1. Соседи: тот же путь, другой сегмент цвета.
  for (const token of colors) {
    token.path.forEach((part, index) => {
      // Соседи — внутри компонента или вложенной группы: перед сегментом цвета есть своё имя.
      if (!token.path.slice(0, index).some((segment) => !NAMESPACE.test(segment))) return;
      for (const [from, targets] of SIBLINGS) {
        if (!from.test(part)) continue;
        for (const target of targets) {
          const id = [...token.path.slice(0, index), target, ...token.path.slice(index + 1)].join(
            '.'
          );
          if (colorIds.has(id)) add(token.id, id);
        }
      }
    });
  }
  // 1б. Соседи по имени: `on-primary` на `primary`, `card-foreground` на `card`.
  for (const token of colors) {
    for (const base of ON_NAME) {
      const name = base(token.name);
      if (!name) continue;
      const id = [...token.path.slice(0, -1), name].join('.');
      if (id !== token.id && colorIds.has(id)) add(token.id, id);
    }
  }
  const paired = new Set(pairs.map((pair) => pair.text));

  // 2. Общие цвета текста на фонах страницы. И те и другие — верхнего уровня, вне компонентов:
  // `color.text.primary` на `color.bg.default`, `text-primary` на `layer-01`. Фон внутри компонента
  // (`button.background`), глубокий фон (`bg.accent.blue.default`) и цвет вроде `syntax.content.default` не берём.
  const surfaceRefs = Object.values(config.themeSurface ?? {})
    .map(configTokenReference)
    .filter((id) => ids.has(id));
  const outer = (path: string[]) =>
    path.every((part) => NAMESPACE.test(part) || role(SURFACE, part));
  const page = colors.filter((token) => {
    if (paired.has(token.id) || SPECIAL.test(token.id)) return false;
    const parent = token.path.slice(0, -1);
    if (!outer(parent)) return false;
    if (
      SURFACE.test(token.name) ||
      /^(layer|surface|background|bg)[-_]?(0?1|default|base|page)$/i.test(token.name)
    )
      return true;
    return PAGE_SURFACE.test(token.name) && parent.length > 0 && role(SURFACE, parent.at(-1)!);
  });
  const surfaces =
    surfaceRefs.length > 0 ? [...new Set(surfaceRefs)] : page.map((token) => token.id);
  const general = (token: TokenModel) => {
    const index = token.path.findIndex(
      (part, at) => at < token.path.length - 1 && role(TEXT, part)
    );
    if (index >= 0)
      return (
        token.path.slice(0, index).every((part) => NAMESPACE.test(part)) &&
        !PART_WORD.test(token.path[index + 1] ?? '')
      );
    return role(TEXT, token.name) && token.path.slice(0, -1).every((part) => NAMESPACE.test(part));
  };
  const texts = colors.filter(
    (token) =>
      !paired.has(token.id) &&
      general(token) &&
      !role(SURFACE, token.name) &&
      !SPECIAL.test(token.id)
  );
  for (const text of texts) for (const background of surfaces) add(text.id, background);
  return pairs;
}

/** Контраст пар по темам. Пары с неизвестными токенами пропускаются (их ловит `tokenbook check`). */
export function computeContrast(
  tokens: TokenModel[],
  modes: string[],
  surfaces: Record<string, string>,
  config: { contrast?: ContrastConfig[]; themeSurface?: Record<string, string> }
): ContrastPair[] {
  const byId = new Map(tokens.map((token) => [token.id, token]));
  return contrastPairs(tokens, config).flatMap((pair) => {
    const text = byId.get(pair.text);
    const background = byId.get(pair.background);
    if (!text || !background) return [];
    const results: ContrastPair['results'] = {};
    for (const mode of modes) {
      const fg = text.modes[mode]?.css;
      const bg = background.modes[mode]?.css;
      if (!fg || !bg) continue;
      // Прозрачный фон: контраст зависит от того, что под ним, — не проверяем, а не считаем на фоне темы.
      const translucent = (parseColor(bg)?.[3] ?? 1) < 1;
      const ratio = translucent
        ? null
        : contrastRatio(fg, bg, Object.hasOwn(surfaces, mode) ? surfaces[mode] : undefined);
      Object.defineProperty(results, mode, {
        value: {
          text: fg,
          background: bg,
          ratio,
          ...(translucent ? { translucent: true } : {}),
          ...(ratio === null ? {} : wcag(ratio)),
        },
        enumerable: true,
        configurable: true,
        writable: true,
      });
    }
    return [{ ...pair, results }];
  });
}
