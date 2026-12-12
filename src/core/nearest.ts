// Ближайшие токены к «сырому» значению: цвету (`#2563eb`, `rgb()`) или размеру (`14px`, `0.875rem`).
// Без зависимостей от Node — используется в MCP и в поиске на клиенте.

import { deltaOk, solidColor } from './color-math.ts';

/** `12px`, `0.75rem` → пиксели (1rem = 16px); иначе `null`. */
export const toPx = (css: string | undefined) => {
  const match = css?.trim().match(/^([+-]?\d*\.?\d+(?:e[+-]?\d+)?)(px|rem|em)$/i);
  if (!match) return null;
  const pixels = Number(match[1]) * (match[2].toLowerCase() === 'px' ? 1 : 16);
  return Number.isFinite(pixels) ? pixels : null;
};

export interface NearCandidate {
  id: string;
  type: string;
  css: string;
}

export interface NearResult {
  id: string;
  css: string;
  /** Цвет — расстояние в OKLab (от ≈0,02 разница заметна), размер — разница в px со знаком. */
  distance: number;
  exact: boolean;
}

/** Что за значение: цвет, размер или ни то ни другое. */
export const valueKind = (value: string): 'color' | 'size' | null =>
  toPx(value) !== null ? 'size' : solidColor(value) ? 'color' : null;

/**
 * Токены, ближайшие к значению: цвет сравнивается с цветами, размер — с размерами.
 * `null`, если значение не цвет и не размер. `surface` — фон темы под полупрозрачные цвета.
 */
export function nearestByValue(
  candidates: NearCandidate[],
  value: string,
  options: { surface?: string; limit?: number; maxColorDistance?: number } = {}
): { kind: 'color' | 'size'; items: NearResult[] } | null {
  const { surface, limit = 5, maxColorDistance = Infinity } = options;
  const px = toPx(value);
  const rgb = px === null ? solidColor(value.trim(), surface) : null;
  if (px === null && !rgb) return null;
  const ranked = candidates.flatMap((item): NearResult[] => {
    if (rgb) {
      const own = item.type === 'color' ? solidColor(item.css, surface) : null;
      if (!own) return [];
      const distance = deltaOk(rgb, own);
      return distance <= maxColorDistance
        ? [{ id: item.id, css: item.css, distance, exact: distance < 0.0005 }]
        : [];
    }
    const own = item.type === 'dimension' ? toPx(item.css) : null;
    if (own === null) return [];
    const distance = own - px!;
    return [{ id: item.id, css: item.css, distance, exact: Math.abs(distance) < 0.001 }];
  });
  return {
    kind: rgb ? 'color' : 'size',
    items: ranked
      .sort((a, b) => Math.abs(a.distance) - Math.abs(b.distance))
      .slice(0, Math.max(0, limit)),
  };
}
