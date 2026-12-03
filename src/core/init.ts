// ─── tokenbook init ──────────────────────────────────────────────────────────
// Стартовые файлы нового проекта: конфиг, пример токенов, первое правило и workflow для GitHub Pages.

import { VERSION } from '../version.ts';
import { formatJson } from './json-edit.ts';
import type { GenerateFormat, Locale } from './types.ts';

type Rgb = [number, number, number];

const srgb = (r: number, g: number, b: number) => ({
  colorSpace: 'srgb',
  components: [r, g, b].map((channel) => Number((channel / 255).toFixed(4))),
  hex: `#${[r, g, b].map((channel) => channel.toString(16).padStart(2, '0')).join('')}`,
});

const px = (value: number) => ({ value, unit: 'px' });

const RULES = {
  en: `Build interfaces from the semantic layer (\`color.bg\`, \`color.fg\`, \`color.action\`); the palette is only its source.

## Do

- Pair every background with its foreground: {color.bg.default} with {color.fg.default}.
- Use \`space\` tokens for gaps and padding.

## Don't

- Use \`color.palette.*\` in components.
`,
  ru: `Интерфейсы собираются из смысловых токенов (\`color.bg\`, \`color.fg\`, \`color.action\`); палитра — только их источник.

## Можно

- Брать фон вместе с его цветом текста: {color.bg.default} с {color.fg.default}.
- Отступы и промежутки задавать токенами \`space\`.

## Нельзя

- Использовать \`color.palette.*\` в компонентах.
`,
};

const workflow = (output: string) => `# Публикация сайта токенов на GitHub Pages.
# Включите Pages: Settings → Pages → Source: GitHub Actions.
name: Tokenbook

on:
  push:
    branches: [main]
  pull_request:
  workflow_dispatch:

permissions:
  contents: read
  pages: write
  id-token: write

concurrency:
  group: pages
  cancel-in-progress: true

jobs:
  check:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v7
      - uses: actions/setup-node@v7
        with:
          node-version: 22.x
      - run: npm install --no-save --package-lock=false tokenbook@${VERSION}
      - run: npm exec -- tokenbook check

  deploy:
    needs: check
    if: github.event_name != 'pull_request'
    runs-on: ubuntu-latest
    environment:
      name: github-pages
      url: \${{ steps.deployment.outputs.page_url }}
    steps:
      - uses: actions/checkout@v7
      - uses: actions/setup-node@v7
        with:
          node-version: 22.x
      - run: npm install --no-save --package-lock=false tokenbook@${VERSION}
      - run: npm exec -- tokenbook build --no-mcp
      - uses: actions/upload-pages-artifact@v5
        with:
          path: ${output}
      - id: deployment
        uses: actions/deploy-pages@v5
`;

/** Пути файлов стилей, которые мастер предлагает по умолчанию. */
export const INIT_GENERATE_PATHS: Record<GenerateFormat, string> = {
  css: 'styles/tokens.css',
  tailwind: 'styles/theme.css',
  scss: 'styles/_tokens.scss',
  less: 'styles/tokens.less',
  swift: 'styles/Tokens.swift',
  android: 'styles/tokens.xml',
};

/** `#2563eb` или `#26e` → цвет; всё остальное — `null`. */
export function parseHex(value: string): Rgb | null {
  const text = value.trim().replace(/^#/, '');
  const full = /^[0-9a-f]{3}$/i.test(text)
    ? text
        .split('')
        .map((char) => char + char)
        .join('')
    : text;
  if (!/^[0-9a-f]{6}$/i.test(full)) return null;
  return [0, 2, 4].map((index) => parseInt(full.slice(index, index + 2), 16)) as Rgb;
}

const mix = (from: Rgb, to: Rgb, amount: number): Rgb =>
  from.map((channel, index) => Math.round(channel * (1 - amount) + to[index] * amount)) as Rgb;

/** Светлота 0…1 по WCAG: нужна, чтобы выбрать цвет текста на основном цвете. */
const lightness = ([r, g, b]: Rgb) => {
  const [lr, lg, lb] = [r, g, b].map((channel) => {
    const value = channel / 255;
    return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * lr + 0.7152 * lg + 0.0722 * lb;
};

const WHITE: Rgb = [255, 255, 255];
const BLACK: Rgb = [0, 0, 0];

/** Шкала основного цвета: 600 — сам цвет, светлее и темнее — смесь с белым и чёрным. */
function primaryScale(color: Rgb): Record<string, Rgb> {
  return {
    50: mix(color, WHITE, 0.92),
    100: mix(color, WHITE, 0.84),
    200: mix(color, WHITE, 0.68),
    300: mix(color, WHITE, 0.5),
    400: mix(color, WHITE, 0.28),
    500: mix(color, WHITE, 0.12),
    600: color,
    700: mix(color, BLACK, 0.18),
    800: mix(color, BLACK, 0.34),
    900: mix(color, BLACK, 0.5),
  };
}

/** Нейтральные цвета: Tailwind slate. */
const NEUTRAL: Record<string, Rgb> = {
  50: [248, 250, 252],
  100: [241, 245, 249],
  200: [226, 232, 240],
  300: [203, 213, 225],
  400: [148, 163, 184],
  500: [100, 116, 139],
  600: [71, 85, 105],
  700: [51, 65, 85],
  800: [30, 41, 59],
  900: [15, 23, 42],
};

const ref = (path: string) => ({ $value: `{color.palette.${path}}` });

/** Смысловые цвета: что куда берётся из палитры в светлой и тёмной теме. */
function semantic(theme: 'light' | 'dark', onAction: 'white' | 'neutral.900') {
  const light = theme === 'light';
  return {
    color: {
      $type: 'color',
      bg: {
        default: ref(light ? 'white' : 'neutral.900'),
        subtle: ref(light ? 'neutral.50' : 'neutral.800'),
        muted: ref(light ? 'neutral.100' : 'neutral.700'),
      },
      fg: {
        default: ref(light ? 'neutral.900' : 'neutral.50'),
        muted: ref(light ? 'neutral.600' : 'neutral.300'),
        onAction: ref(onAction),
      },
      border: { default: ref(light ? 'neutral.500' : 'neutral.400') },
      action: {
        default: ref('primary.600'),
        hover: ref('primary.700'),
      },
      status: {
        success: ref(light ? 'teal.700' : 'teal.400'),
        warning: ref(light ? 'amber.500' : 'amber.400'),
        danger: ref(light ? 'red.600' : 'red.500'),
      },
    },
  };
}

export interface InitOptions {
  title: string;
  locale: Locale;
  /** Языки сайта; по умолчанию — один, `locale`. */
  locales?: Locale[];
  github?: string;
  /** Основной цвет стартового набора (`#2563eb`). */
  color?: string;
  /** Добавить тёмную тему (`tokens/themes/*.json`). */
  dark?: boolean;
  /** Какие файлы стилей собирать из токенов (по `INIT_GENERATE_PATHS`). */
  generate?: GenerateFormat[];
  /** `false` — без ИИ: MCP выключен, файлов для ИИ на сайте нет. */
  ai?: boolean;
  /** `none` — без стартовых токенов и правила (токены будут импортированы). */
  tokens?: 'starter' | 'none';
}

/**
 * Файлы нового проекта: путь относительно папки проекта → содержимое.
 * С `github` добавляется workflow и `basePath` по имени репозитория (сайт на `user.github.io/<repo>`).
 */
export function initFiles(options: InitOptions): Record<string, string> {
  const starter = options.tokens !== 'none';
  const locales = options.locales?.length ? options.locales : [options.locale];
  const color = parseHex(options.color ?? '') ?? [37, 99, 235];
  // Текст на основном цвете — тот, у которого контраст выше: иначе стартовый набор сам не проходит аудит
  // (белый на бирюзовом или зелёном — около 2.5:1).
  const contrastWith = (other: Rgb) => {
    const [high, low] = [lightness(color), lightness(other)].sort((a, b) => b - a);
    return (high + 0.05) / (low + 0.05);
  };
  const onAction = contrastWith(NEUTRAL[900]) > contrastWith(WHITE) ? 'neutral.900' : 'white';
  // Тот же стиль, что у «Настроек» и редактора: правка в dev не переписывает строки, которых не касалась.
  const json = (value: unknown) => `${formatJson(value, { expand: true })}\n`;

  const config = {
    title: options.title,
    locale: options.locale,
    ...(locales.length > 1 || locales[0] !== options.locale ? { locales } : {}),
    source: ['tokens/*.json'],
    ...(starter && options.dark
      ? {
          themes: {
            light: ['tokens/themes/light.json'],
            dark: ['tokens/themes/dark.json'],
          },
          themeSurface: { light: 'color.bg.default', dark: 'color.bg.default' },
        }
      : {}),
    ...(options.generate?.length
      ? {
          generate: options.generate.map((format) => ({
            format,
            path: INIT_GENERATE_PATHS[format],
          })),
        }
      : {}),
    // Пары «текст на фоне» для аудита: без них он пробовал бы каждый цвет текста на каждом фоне.
    ...(starter
      ? {
          contrast: [
            ['fg.default', 'bg.default'],
            ['fg.default', 'bg.subtle'],
            ['fg.default', 'bg.muted'],
            ['fg.muted', 'bg.default'],
            ['fg.muted', 'bg.subtle'],
            ['fg.onAction', 'action.default'],
            ['fg.onAction', 'action.hover'],
          ].map(([text, background]) => ({
            text: `color.${text}`,
            background: `color.${background}`,
          })),
        }
      : {}),
    ...(options.ai === false ? { mcp: 'off', publish: { agents: false } } : {}),
    ...(options.github ? { basePath: `/${options.github}` } : {}),
  };

  const files: Record<string, string> = { 'tokenbook.config.json': json(config) };
  if (starter) {
    const scale = primaryScale(color);
    const palette = {
      white: { $value: srgb(...WHITE) },
      neutral: Object.fromEntries(
        Object.entries(NEUTRAL).map(([step, rgb]) => [step, { $value: srgb(...rgb) }])
      ),
      primary: Object.fromEntries(
        Object.entries(scale).map(([step, rgb]) => [step, { $value: srgb(...rgb) }])
      ),
      teal: { 400: { $value: srgb(45, 212, 191) }, 700: { $value: srgb(15, 118, 110) } },
      amber: { 400: { $value: srgb(251, 191, 36) }, 500: { $value: srgb(245, 158, 11) } },
      red: { 500: { $value: srgb(239, 68, 68) }, 600: { $value: srgb(220, 38, 38) } },
    };
    const base = semantic('light', onAction);
    files['tokens/base.json'] = json({
      // С темами смысловые цвета лежат только в файлах тем (как в pbstyles), без темы — в базе.
      color: {
        ...(options.dark ? {} : base.color),
        palette: { $type: 'color', ...palette },
      },
      space: {
        $type: 'dimension',
        1: { $value: px(4) },
        2: { $value: px(8) },
        3: { $value: px(12) },
        4: { $value: px(16) },
        6: { $value: px(24) },
        8: { $value: px(32) },
      },
      radius: {
        $type: 'dimension',
        sm: { $value: px(4) },
        md: { $value: px(8) },
        lg: { $value: px(16) },
      },
    });
    if (options.dark) {
      files['tokens/themes/light.json'] = json(semantic('light', onAction));
      files['tokens/themes/dark.json'] = json(semantic('dark', onAction));
    }
    files['rules/index.md'] = RULES[options.locale as keyof typeof RULES] ?? RULES.en;
  }
  if (options.github) files['.github/workflows/tokenbook.yml'] = workflow('tokenbook-static');
  return files;
}
