// Значение цвета в выбранной записи: HEX, RGB, HSL или как в CSS токена. Без зависимостей —
// файл импортирует клиентский переключатель на странице цветов.

import { parseSrgb as parseColor } from './contrast.ts';

export const COLOR_FORMATS = ['css', 'hex', 'rgb', 'hsl'] as const;
export type ColorFormat = (typeof COLOR_FORMATS)[number];

const round = (value: number, digits = 0) => Number(value.toFixed(digits));

/**
 * Цвет в нужной записи. Цвета вне sRGB (`oklch`, `color(display-p3 …)`) и всё, что не разобрать,
 * остаются как в CSS: пересчёт исказил бы их.
 */
export function formatColor(css: string, format: ColorFormat): string {
  if (format === 'css') return css;
  const rgba = parseColor(css);
  if (!rgba) return css;
  const [r, g, b, a] = rgba;
  const compact = round(a, 2);
  const alpha =
    a === 1
      ? null
      : Math.round(compact * 255) === Math.round(a * 255) && (compact > 0 || a === 0) && compact < 1
        ? compact
        : round(a, 4);
  if (format === 'hex') {
    const hex = (value: number) => Math.round(value).toString(16).padStart(2, '0');
    return `#${hex(r)}${hex(g)}${hex(b)}${alpha === null ? '' : hex(a * 255)}`;
  }
  if (format === 'rgb') {
    return `rgb(${Math.round(r)} ${Math.round(g)} ${Math.round(b)}${alpha === null ? '' : ` / ${alpha}`})`;
  }
  const [rn, gn, bn] = [r, g, b].map((value) => value / 255);
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  const lightness = (max + min) / 2;
  const delta = max - min;
  const saturation = delta === 0 ? 0 : delta / (1 - Math.abs(2 * lightness - 1));
  let hue = 0;
  if (delta !== 0) {
    if (max === rn) hue = ((gn - bn) / delta) % 6;
    else if (max === gn) hue = (bn - rn) / delta + 2;
    else hue = (rn - gn) / delta + 4;
    hue = (hue * 60 + 360) % 360;
  }
  return `hsl(${round(hue)} ${round(saturation * 100)}% ${round(lightness * 100)}%${alpha === null ? '' : ` / ${alpha}`})`;
}
