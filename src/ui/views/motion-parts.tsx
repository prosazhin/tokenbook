import clsx from 'clsx';
import type { CSSProperties } from 'react';
import type { TokenModel } from '../../core/types.ts';
import { firstValue } from '../utils.ts';

/** `transition` для демонстрации: длительность — с кривой `ease-in-out`, кривая — за 600ms. */
const demoTransition = (type: string, css: string) => {
  if (type === 'transition') return `left ${css}`;
  if (type === 'duration') return `left ${css} ease-in-out`;
  return `left 600ms ${css}`;
};

/** Кривая `cubicBezier`: `[x1, y1, x2, y2]`, в том числе с выходом за 0–1 по y. */
export const EasingCurve = ({ value, className }: { value: unknown; className?: string }) => {
  if (!Array.isArray(value) || value.length !== 4 || !value.every((n) => typeof n === 'number')) {
    return null;
  }
  const [x1, y1, x2, y2] = value as number[];
  const y = (v: number) => 100 - v * 100;
  return (
    <svg
      viewBox='-6 -36 112 172'
      aria-hidden
      className={clsx('tb:text-primary-300 tb:block tb:overflow-visible', className)}
    >
      <rect
        x='0'
        y='0'
        width='100'
        height='100'
        className='tb:stroke-secondary-200'
        fill='none'
        strokeDasharray='3 3'
      />
      <line
        x1='0'
        y1='100'
        x2={x1 * 100}
        y2={y(y1)}
        className='tb:stroke-secondary-200'
      />
      <line
        x1='100'
        y1='0'
        x2={x2 * 100}
        y2={y(y2)}
        className='tb:stroke-secondary-200'
      />
      <path
        d={`M0 100 C ${x1 * 100} ${y(y1)} ${x2 * 100} ${y(y2)} 100 0`}
        fill='none'
        stroke='currentColor'
        strokeWidth='3'
        strokeLinecap='round'
      />
    </svg>
  );
};

/**
 * Точка едет по дорожке с длительностью и кривой токена, когда курсор над ближайшим
 * `.tb-motion-trigger` (или он в фокусе), и возвращается обратно.
 */
export const MotionDemo = ({ type, css }: { type: string; css: string }) => (
  <span className='tb:bg-secondary-50 tb:relative tb:block tb:h-24 tb:w-full tb:rounded-999'>
    <span
      className='tb-motion-dot tb:bg-primary-300 tb:absolute tb:top-4 tb:left-4 tb:block tb:size-16 tb:rounded-999'
      style={{ transition: demoTransition(type, css) }}
    />
  </span>
);

/** Кривая анимации токена: своя у `cubicBezier`, `timingFunction` у `transition`. */
export const curveOf = (token: TokenModel) => {
  const { value } = firstValue(token);
  if (token.type === 'cubicBezier') return value;
  if (token.type === 'transition' && value && typeof value === 'object') {
    return (value as { timingFunction?: unknown }).timingFunction;
  }
  return undefined;
};

// ─── Готовые анимации: `animation: show 300ms ease-in forwards` и их кадры ─────

const FRAME = /^(from|to|\d+%?)$/i;
const SAFE = /^[\w.%#(),+\s-]+$/;
const kebab = (name: string) => name.replace(/[A-Z]/g, (letter) => `-${letter.toLowerCase()}`);

/** Имена keyframes получают префикс: они глобальные, а на странице есть и свои стили. */
export const KEYFRAMES_PREFIX = 'tb-kf-';

/**
 * `@keyframes` из токенов вида `keyframes.<имя>.<кадр>.<свойство>` (кадр — from, to или проценты).
 * Значения, которых нет в безопасном наборе символов, пропускаются: CSS попадает на страницу как есть.
 */
export const keyframesFrom = (tokens: TokenModel[]) => {
  const names = new Map<string, Map<string, string[]>>();
  for (const token of tokens) {
    const [root, name, frame, ...prop] = token.path;
    if (!/^keyframes?$/i.test(root ?? '') || !name || !frame || prop.length === 0) continue;
    if (!FRAME.test(frame)) continue;
    const value = firstValue(token).css;
    const property = kebab(prop.join('-'));
    if (!SAFE.test(name) || !SAFE.test(value) || !SAFE.test(property)) continue;
    const frames = names.get(name) ?? new Map<string, string[]>();
    const key = /^\d+$/.test(frame) ? `${frame}%` : frame.toLowerCase();
    frames.set(key, [...(frames.get(key) ?? []), `${property}:${value}`]);
    names.set(name, frames);
  }
  const css = [...names]
    .map(
      ([name, frames]) =>
        `@keyframes ${KEYFRAMES_PREFIX}${name}{${[...frames]
          .map(([frame, rules]) => `${frame}{${rules.join(';')}}`)
          .join('')}}`
    )
    .join('');
  return { css, names: new Set(names.keys()) };
};

/** Токен — готовая анимация: свёрнутая запись `animation` с временем, а не отдельная длительность или кривая. */
export const isAnimation = (token: TokenModel, css: string) =>
  !['duration', 'cubicBezier', 'transition'].includes(token.type) &&
  /(^|\s)\d*\.?\d+m?s(\s|$)/.test(css);

/**
 * Образец играет саму анимацию токена, пока курсор над карточкой: квадрат с её `animation`.
 * Кадры берутся из токенов `keyframes` того же раздела (см. `keyframesFrom`).
 */
export const AnimationDemo = ({ css, names }: { css: string; names: Set<string> }) => (
  <span className='tb:bg-secondary-50 tb:flex tb:h-48 tb:w-full tb:items-center tb:justify-center tb:rounded-12'>
    <span
      className='tb-anim-box tb:bg-primary-300 tb:block tb:size-24 tb:rounded-8'
      style={
        {
          '--tb-anim': css.replace(/[\w-]+/g, (word) =>
            names.has(word) ? `${KEYFRAMES_PREFIX}${word}` : word
          ),
        } as CSSProperties
      }
    />
  </span>
);
