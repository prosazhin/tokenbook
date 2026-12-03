// Цветовая математика для аудита: APCA, OKLab и симуляция дальтонизма.

import { parseColor } from './contrast.ts';

export type Rgb = [number, number, number];

/** Цвет с альфой поверх непрозрачного фона. */
const blend = ([r, g, b, a]: number[], [br, bg, bb]: Rgb): Rgb => [
  r * a + br * (1 - a),
  g * a + bg * (1 - a),
  b * a + bb * (1 - a),
];

/** Цвет `css` поверх непрозрачного `under`; цвет вне sRGB сводится к sRGB, `null` — цвет не разобрать. */
export function solidOver(css: string, under: Rgb): Rgb | null {
  const color = parseColor(css);
  return color ? blend(color, under) : null;
}

/**
 * Непрозрачный sRGB-цвет: альфа кладётся на `backdrop` (фон темы), а он — на белый.
 * `null`, если цвет не разобрать.
 */
export function solidColor(css: string, backdrop = '#ffffff'): Rgb | null {
  const base = solidOver(backdrop, [255, 255, 255]);
  return base && solidOver(css, base);
}

/** `#rrggbb` из каналов 0–255. */
export const hex = ([r, g, b]: Rgb) =>
  `#${[r, g, b]
    .map((channel) =>
      Math.round(Math.min(255, Math.max(0, channel)))
        .toString(16)
        .padStart(2, '0')
    )
    .join('')}`;

const toLinear = (channel: number) => {
  const value = channel / 255;
  return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
};

const toGamma = (value: number) => {
  const clamped = Math.min(1, Math.max(0, value));
  return 255 * (clamped <= 0.0031308 ? 12.92 * clamped : 1.055 * clamped ** (1 / 2.4) - 0.055);
};

/** OKLab: `[L, a, b]`; `L` — светлота 0–1, перцептивно ровная вдоль шкалы. */
export function oklab(rgb: Rgb): [number, number, number] {
  const [r, g, b] = rgb.map(toLinear);
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return [
    0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
    1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
    0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
  ];
}

/** Насыщенность (chroma) в OKLab. */
export const chroma = (rgb: Rgb) => {
  const [, a, b] = oklab(rgb);
  return Math.hypot(a, b);
};

/** Расстояние между цветами в OKLab: ≈0,02 — едва заметная разница, от ≈0,1 — различимы с первого взгляда. */
export function deltaOk(x: Rgb, y: Rgb) {
  const [l1, a1, b1] = oklab(x);
  const [l2, a2, b2] = oklab(y);
  return Math.hypot(l1 - l2, a1 - a2, b1 - b2);
}

/**
 * Контраст по APCA (0.0.98G): `Lc` со знаком — положительный для тёмного текста на светлом,
 * отрицательный для светлого на тёмном. Почти равные цвета дают 0.
 */
export function apcaLc(text: Rgb, background: Rgb) {
  const luminance = ([r, g, b]: Rgb) => {
    const y =
      0.2126729 * (r / 255) ** 2.4 + 0.7151522 * (g / 255) ** 2.4 + 0.072175 * (b / 255) ** 2.4;
    // Мягкое ограничение чёрного.
    return y < 0.022 ? y + (0.022 - y) ** 1.414 : y;
  };
  const yText = luminance(text);
  const yBackground = luminance(background);
  if (Math.abs(yBackground - yText) < 0.0005) return 0;
  if (yBackground > yText) {
    const sapc = (yBackground ** 0.56 - yText ** 0.57) * 1.14;
    return sapc < 0.1 ? 0 : (sapc - 0.027) * 100;
  }
  const sapc = (yBackground ** 0.65 - yText ** 0.62) * 1.14;
  return sapc > -0.1 ? 0 : (sapc + 0.027) * 100;
}

export type Cvd = 'prot' | 'deut' | 'trit';

/** Матрицы симуляции Machado и др., 2009, полная выраженность; сумма строк равна 1 — белый остаётся белым. */
export const CVD_MATRICES: Record<Cvd, number[][]> = {
  prot: [
    [0.152286, 1.052583, -0.204868],
    [0.114503, 0.786281, 0.099216],
    [-0.003882, -0.048116, 1.051998],
  ],
  deut: [
    [0.367322, 0.860646, -0.227968],
    [0.280085, 0.672501, 0.047413],
    [-0.01182, 0.04294, 0.968881],
  ],
  trit: [
    [1.255528, -0.076749, -0.178779],
    [-0.078411, 0.930809, 0.147602],
    [0.004733, 0.691367, 0.3039],
  ],
};

/** Как цвет видят при протанопии, дейтеранопии и тританопии (полная выраженность). */
export function simulateCvd(rgb: Rgb, kind: Cvd): Rgb {
  const linear = rgb.map(toLinear);
  return CVD_MATRICES[kind].map((row) =>
    toGamma(row[0] * linear[0] + row[1] * linear[1] + row[2] * linear[2])
  ) as Rgb;
}
