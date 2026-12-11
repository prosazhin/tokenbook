'use client';

import { Select } from '@prosazhin/pbcomponents';
import { createContext, useContext, useState, type CSSProperties, type ReactNode } from 'react';

const ModeContext = createContext<string | null>(null);
const ModeSetContext = createContext<(mode: string) => void>(() => {});

/** Тема токенов одного блока: показывается одна, по умолчанию первая. Переключатель и панели берут её отсюда. */
export const ModeScope = ({ modes, children }: { modes: string[]; children: ReactNode }) => {
  const [mode, setMode] = useState(modes[0]);
  return (
    <ModeSetContext value={setMode}>
      <ModeContext value={mode}>{children}</ModeContext>
    </ModeSetContext>
  );
};

/** Выбор темы для блока — небольшой список: с двумя темами и с пятью выглядит одинаково. С одной темой ничего не показывает. */
export const ModeToggle = ({
  modes,
  label,
}: {
  modes: { id: string; title: string }[];
  label: string;
}) => {
  const mode = useContext(ModeContext);
  const setMode = useContext(ModeSetContext);
  if (modes.length < 2 || mode === null) return null;
  const current = modes.find((item) => item.id === mode) ?? modes[0];
  // Ширина — по самому длинному названию темы: поля по бокам и стрелка — 42px.
  const longest = Math.max(...modes.map((item) => item.title.length));
  return (
    <span
      className='tb:block'
      style={{ '--tb-mode-w': `calc(${longest + 1}ch + 42px)` } as CSSProperties}
    >
      <Select
        size='s'
        aria-label={label}
        options={modes.map((item) => ({ display: item.title, value: item.id }))}
        value={{ display: current.title, value: current.id }}
        onChange={(option) => option?.value && setMode(option.value)}
        wrapperClassName='tb:w-(--tb-mode-w)!'
      />
    </span>
  );
};

/** Содержимое одной темы: скрыто, пока в блоке выбрана другая (на сервере отрисованы все). */
export const ModePanel = ({ mode, children }: { mode: string; children: ReactNode }) => {
  const active = useContext(ModeContext);
  return <div hidden={active !== null && active !== mode}>{children}</div>;
};

/** Фон за блоком: выходит за его края и плавно меняет цвет вместе с выбранной темой. Рамки нет. */
export const ModeSurface = ({ surfaces }: { surfaces: Record<string, string> }) => {
  const mode = useContext(ModeContext);
  return (
    <span
      aria-hidden
      className='tb:pointer-events-none tb:absolute tb:-inset-12 tb:rounded-24 tb:transition-[background-color] tb:duration-300'
      style={{ background: mode && Object.hasOwn(surfaces, mode) ? surfaces[mode] : undefined }}
    />
  );
};
