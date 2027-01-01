// Значение токена в поле ввода: `#2563eb`, `16px`, `{color.blue.600}` вместо сырого JSON.
// Сложное (typography, shadow, переход) остаётся JSON. Форма значения в файле сохраняется:
// строка остаётся строкой, объект DTCG — объектом.

import { DTCG_TYPES, validateValue } from './check.ts';
import { isObject } from './json.ts';
import { ALIAS } from './token-document.ts';

export class TokenInputError extends Error {
  readonly code: 'token-exists' | 'unreadable-value';

  constructor(code: TokenInputError['code'], message: string) {
    super(message);
    this.code = code;
  }
}

export interface ValueInput {
  text: string;
  /** Сложное значение: в поле многострочный JSON. */
  json: boolean;
}

const SRGB_HEX = /^#([0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})$/i;
const DIMENSION = /^([+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?)\s*([a-z%]*)$/i;
const round = (value: number, digits = 4) => Number(value.toFixed(digits));

const pretty = (raw: unknown): ValueInput => ({ text: JSON.stringify(raw, null, 2), json: true });

/** Как показать значение из файла: ссылка и простые типы — одной строкой, остальное — JSON. */
export function valueInput(type: string, raw: unknown): ValueInput {
  if (typeof raw === 'string') return { text: raw, json: false };
  if (typeof raw === 'number') return { text: String(raw), json: false };
  if (type === 'color' && isObject(raw)) {
    const { colorSpace, hex, alpha } = raw;
    if (colorSpace === 'srgb' && typeof hex === 'string' && (alpha === undefined || alpha === 1)) {
      return { text: hex, json: false };
    }
  }
  if ((type === 'dimension' || type === 'duration') && isObject(raw)) {
    if (typeof raw.value === 'number' && typeof raw.unit === 'string') {
      return { text: `${raw.value}${raw.unit}`, json: false };
    }
  }
  if (type === 'cubicBezier' && Array.isArray(raw) && raw.every(Number.isFinite)) {
    return { text: raw.join(', '), json: false };
  }
  if (
    type === 'fontFamily' &&
    Array.isArray(raw) &&
    !/^[\[{]/.test(raw[0]) &&
    raw.every((item) => typeof item === 'string' && item === item.trim() && !/[,"']/.test(item))
  ) {
    return { text: raw.join(', '), json: false };
  }
  return pretty(raw);
}

/** `#rgb`, `#rgba`, `#rrggbb`, `#rrggbbaa` → цвет DTCG в sRGB с `hex`. */
function srgbColor(text: string) {
  let digits = text.slice(1).toLowerCase();
  if (digits.length <= 4) digits = [...digits].map((digit) => digit + digit).join('');
  const bytes = digits.match(/../g)!.map((byte) => parseInt(byte, 16));
  const alpha = bytes.length === 4 ? round(bytes[3] / 255, 3) : 1;
  return {
    colorSpace: 'srgb',
    components: bytes.slice(0, 3).map((byte) => round(byte / 255)),
    ...(alpha < 1 ? { alpha } : {}),
    hex: `#${digits.slice(0, 6)}`,
  };
}

/**
 * Текст поля → значение для файла. `raw` — значение сейчас: по нему сохраняется форма
 * (строка, число, объект). Ошибка — понятное сообщение для автора.
 */
export function parseInput(type: string, text: string, raw: unknown): unknown {
  const value = text.trim();
  let result: unknown;
  if (value.startsWith('{') || (type === 'fontWeight' && value.startsWith('"'))) {
    try {
      result = JSON.parse(value);
    } catch {
      if (ALIAS.test(value)) return value;
    }
  }
  if (type === 'fontWeight' && result === undefined) {
    if (/^[a-z-]+$/.test(value)) result = value;
    else if (value !== '' && Number.isFinite(Number(value))) result = Number(value);
  }

  if (result === undefined) {
    if (
      typeof raw === 'string' &&
      (!ALIAS.test(raw) || !DTCG_TYPES.some((known) => known === type))
    ) {
      // Строка остаётся строкой; но если прежняя была корректной, новая не должна её портить.
      if (validateValue(type, raw).errors.length === 0) {
        const { errors } = validateValue(type, value);
        if (errors.length > 0) throw new Error(errors[0]);
      }
      return value;
    }

    if (type === 'color' && value.startsWith('#')) {
      if (!SRGB_HEX.test(value))
        throw new Error(`Color must be #rgb, #rrggbb or #rrggbbaa: ${value}`);
      result =
        isObject(raw) &&
        raw.colorSpace === 'srgb' &&
        raw.hex === value &&
        (raw.alpha === undefined || raw.alpha === 1)
          ? raw
          : srgbColor(value);
    } else if (type === 'dimension' || type === 'duration') {
      const match = DIMENSION.exec(value);
      const unit = match?.[2] || (isObject(raw) && typeof raw.unit === 'string' ? raw.unit : '');
      if (match)
        result = {
          ...(isObject(raw) && typeof raw.value === 'number' && typeof raw.unit === 'string'
            ? raw
            : {}),
          value: Number(match[1]),
          unit: unit || (type === 'duration' ? 'ms' : 'px'),
        };
    } else if (
      (typeof raw === 'number' && value !== '') ||
      (type === 'number' && /^[+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?$/i.test(value))
    ) {
      result = Number(value);
      if (!Number.isFinite(result)) throw new Error(`Expected a number: ${value}`);
    } else if (type === 'strokeStyle' && /^[a-z]+$/.test(value)) {
      result = value;
    } else if (type === 'cubicBezier' && !value.startsWith('[') && !value.startsWith('{')) {
      if (/(?:^|,)\s*,|,\s*$/.test(value))
        throw new Error('Enter four coordinates without empty values');
      result = value
        .split(/[\s,]+/)
        .filter(Boolean)
        .map(Number);
    } else if (
      type === 'fontFamily' &&
      !value.startsWith('[') &&
      !/^"(?:[^"\\]|\\.)*"$/.test(value) &&
      !value.startsWith('{')
    ) {
      const families: string[] = [];
      let rest = value;
      while (rest) {
        const part =
          /^(?:"((?:[^"\\]|\\.)*)"|'((?:[^'\\]|\\.)*)'|([^'",][^,]*?))\s*(?:,\s*|$)/.exec(rest);
        if (!part) throw new Error('Check the quotes and commas in the font list');
        families.push((part[1] ?? part[2] ?? part[3]).replace(/\\(['"\\])/g, '$1'));
        rest = rest.slice(part[0].length);
      }
      result = families;
    }
    if (result === undefined) {
      try {
        result = JSON.parse(value);
      } catch {
        throw new TokenInputError(
          'unreadable-value',
          `Cannot read the value: ${value || '(empty)'}`
        );
      }
    }
  }

  const { errors } = validateValue(type, result);
  if (errors.length > 0) throw new Error(errors[0]);
  return result;
}
