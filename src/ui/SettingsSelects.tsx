'use client';

import {
  CheckIcon,
  ChevronUpDownIcon,
  ComputerDesktopIcon,
  MoonIcon,
  SunIcon,
} from '@heroicons/react/16/solid';
import { Popover } from '@prosazhin/pbcomponents';
import { useRouter } from 'next/navigation';
import { useEffect, type ComponentType, type ReactNode, type SVGProps } from 'react';
import { type Theme, useTheme } from './ThemeSwitch.tsx';

interface SettingsSelectsProps {
  locale: string;
  /** Язык → адрес текущей страницы на нём; меньше двух — без выбора языка. */
  locales: { id: string; href: string }[];
  /** Версии документации: переход на адрес версии; пусто или одна — без выбора. */
  versions?: { name: string; url: string }[];
  /** Адрес текущей версии из `versions`. */
  version?: string;
  /** Пункт «Тема»; по умолчанию показан. */
  showTheme?: boolean;
  labels: {
    language: string;
    version: string;
    theme: string;
    themeLight: string;
    themeDark: string;
    themeSystem: string;
    languageNames: Record<string, string>;
  };
}

type Icon = ComponentType<SVGProps<SVGSVGElement>>;

/** Пункт меню, который по клику открывает поповер справа от него (верхние края вровень): текущее значение и значок списка. */
const Row = ({ label, value, children }: { label: string; value: string; children: ReactNode }) => (
  <Popover
    placement='right-start'
    portal
  >
    <Popover.Trigger>
      <button
        type='button'
        aria-label={`${label}: ${value}`}
        className='tb:text-t14 tb:text-text-primary tb:hover:bg-secondary-100 tb:flex tb:w-full tb:items-center tb:gap-x-8 tb:rounded-8 tb:px-12 tb:py-8 tb:text-left tb:transition-colors tb:duration-150'
      >
        <span className='tb:flex-1 tb:truncate'>{value}</span>
        <ChevronUpDownIcon className='tb:text-text-secondary tb:size-14 tb:shrink-0' />
      </button>
    </Popover.Trigger>
    <Popover.Content>{children}</Popover.Content>
  </Popover>
);

/** Язык, версия и тема под меню — пункты меню с поповером выбора. */
const SettingsSelects = ({
  locale,
  locales,
  versions = [],
  version,
  showTheme = true,
  labels,
}: SettingsSelectsProps) => {
  const router = useRouter();
  const { theme, set } = useTheme();
  const current = theme ?? 'system';
  const themes: { id: Theme; title: string; icon: Icon }[] = [
    { id: 'light', title: labels.themeLight, icon: SunIcon },
    { id: 'dark', title: labels.themeDark, icon: MoonIcon },
    { id: 'system', title: labels.themeSystem, icon: ComputerDesktopIcon },
  ];
  const currentTheme = themes.find((item) => item.id === current)!;

  // <html lang> задаёт корневой layout по языку по умолчанию — на копии другого языка правим здесь.
  useEffect(() => {
    document.documentElement.lang = locale;
  }, [locale]);

  // Язык по ссылке: `?lang=en` открывает ту же страницу на нужном языке и убирает параметр из адреса.
  useEffect(() => {
    const url = new URL(window.location.href);
    const lang = url.searchParams.get('lang');
    if (lang === null) return;
    const target = lang !== locale ? locales.find((option) => option.id === lang) : undefined;
    url.searchParams.delete('lang');
    if (target) {
      router.replace(`${target.href}${url.search}${url.hash}`);
      return;
    }
    window.history.replaceState(null, '', `${url.pathname}${url.search}${url.hash}`);
  }, [locale, locales, router]);

  return (
    <div className='tb:grid tb:grid-cols-[repeat(auto-fit,minmax(min(100%,136px),1fr))] tb:desktop:flex tb:desktop:flex-col tb:gap-y-4'>
      {locales.length > 1 && (
        <Row
          label={labels.language}
          value={labels.languageNames[locale] ?? locale.toUpperCase()}
        >
          {locales.map((option) => (
            <Popover.Item
              key={option.id}
              rightIcon={option.id === locale ? CheckIcon : undefined}
              onClick={() => {
                if (
                  option.id !== locale &&
                  !window.dispatchEvent(
                    new Event('tokenbook:before-navigate', { cancelable: true })
                  )
                )
                  return;
                const url = new URL(window.location.href);
                url.searchParams.delete('lang');
                router.push(`${option.href}${url.search}${url.hash}`);
              }}
            >
              {labels.languageNames[option.id] ?? option.id.toUpperCase()}
            </Popover.Item>
          ))}
        </Row>
      )}
      {versions.length > 1 && (
        <Row
          label={labels.version}
          value={versions.find((option) => option.url === version)?.name ?? '—'}
        >
          {versions.map((option) => (
            <Popover.Item
              key={option.url}
              rightIcon={option.url === version ? CheckIcon : undefined}
              // Версия — отдельный сайт, поэтому обычный переход, а не клиентская навигация.
              onClick={() => window.location.assign(option.url)}
            >
              {option.name}
            </Popover.Item>
          ))}
        </Row>
      )}
      {showTheme && (
        <Row
          label={labels.theme}
          value={currentTheme.title}
        >
          {themes.map((item) => (
            <Popover.Item
              key={item.id}
              leftIcon={item.icon}
              rightIcon={item.id === current ? CheckIcon : undefined}
              onClick={() => set(item.id)}
            >
              {item.title}
            </Popover.Item>
          ))}
        </Row>
      )}
    </div>
  );
};

export default SettingsSelects;
