'use client';

import { CheckIcon } from '@heroicons/react/16/solid';
import { Button, Popover } from '@prosazhin/pbcomponents';
import { createContext, useContext, useState, type ReactNode } from 'react';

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
  return (
    <Popover
      placement='bottom-end'
      portal
    >
      <Popover.Trigger>
        <Button
          size='s'
          theme='border'
          color='secondary'
          aria-label={`${label}: ${current.title}`}
          className='tb:w-auto! tb:min-w-128 tb:max-w-[min(320px,80vw)]'
          textClassName='tb:w-full tb:text-left tb:[&>span]:truncate'
        >
          {current.title}
        </Button>
      </Popover.Trigger>
      <Popover.Content
        aria-label={label}
        className='tb:w-max! tb:min-w-[min(208px,90vw)] tb:max-w-[calc(100vw-32px)]!'
      >
        {modes.map(({ id, title }) => (
          <Popover.Item
            key={id}
            aria-pressed={id === current.id}
            className='tb:max-h-none!'
            textClassName='tb:wrap-anywhere'
            rightIcon={CheckIcon}
            rightIconClassName={id === current.id ? undefined : 'tb:invisible'}
            onClick={() => setMode(id)}
          >
            {title}
          </Popover.Item>
        ))}
      </Popover.Content>
    </Popover>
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
