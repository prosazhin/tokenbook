'use client';

import { Button, InlineRadio, InlineRadioGroup, Input } from '@prosazhin/pbcomponents';
import clsx from 'clsx';
import { useRouter } from 'next/navigation';
import { useState, useSyncExternalStore } from 'react';
import type { FigmaStatus } from '../core/import.ts';
import type { DetectedTokens, ExtractedTokens } from '../core/onboarding.ts';
import type { Settings } from '../core/settings.ts';
import type { Locale } from '../core/types.ts';
import { getEditMessages } from '../i18n-edit.ts';
import { editRequest } from './edit-request.ts';
import { useEdit } from './EditContext.tsx';
import { Label, LabelGroup, ToggleList, ToggleRow } from './form-parts.tsx';
import ImportForm from './ImportForm.tsx';
import { useSettingsPatch } from './use-settings-patch.ts';

type Source = 'existing' | 'figma' | 'starter' | 'code';
type Notice = { text: string; error?: boolean } | null;
type Language = Locale | 'both';

const SOURCES: Source[] = ['existing', 'figma', 'starter', 'code'];
const STEPS = 3;
const HEX = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i;
const noSubscribe = () => () => {};
/** Номер шага из `?step=` (с единицы) → индекс с нуля. */
const stepFromUrl = () => {
  const value = Number(new URLSearchParams(window.location.search).get('step'));
  return value >= 1 && value <= STEPS ? value - 1 : 0;
};
const splitList = (value: string) =>
  value
    .split(/,(?![^{}]*\})/)
    .map((item) => item.trim())
    .filter(Boolean);

interface OnboardingProps {
  settings: Settings;
  figma: FigmaStatus;
  /** Папки проекта, где нашлись файлы, похожие на токены. */
  detected: DetectedTokens[];
  /** Папки проекта, где вероятно лежит код. */
  codeFolders: string[];
  /** Сколько токенов на сайте сейчас. */
  count: number;
  homeHref: string;
}

const Status = ({ notice }: { notice: Notice }) =>
  notice && (
    <span
      role={notice.error ? 'alert' : 'status'}
      className={clsx('tb:text-t14', notice.error ? 'tb:text-danger-300' : 'tb:text-text-primary')}
    >
      {notice.text}
    </span>
  );

/**
 * Первый запуск (`tokenbook init`): настройка проекта по шагам прямо в интерфейсе. Шаги: название и язык,
 * откуда взять токены (есть в проекте / Figma / стартовый набор / собрать из кода), готово.
 * Каждый шаг сразу пишет в файлы проекта, так что страницу можно закрыть на любом месте.
 */
const Onboarding = ({
  settings,
  figma,
  detected,
  codeFolders,
  count,
  homeHref,
}: OnboardingProps) => {
  const edit = useEdit();
  const router = useRouter();
  const patcher = useSettingsPatch();
  // Сохранение настроек перезагружает страницу в `dev`: шаг хранится в адресе, чтобы не начинать сначала.
  const savedStep = useSyncExternalStore(noSubscribe, stepFromUrl, () => 0);
  const [picked, setPicked] = useState<number | null>(null);
  const step = picked ?? savedStep;
  const setStep = (next: number) => {
    setPicked(next);
    // Через роутер Next: иначе обновление страницы после сохранения вернёт адрес без шага.
    const url = new URL(window.location.href);
    if (next > 0) url.searchParams.set('step', String(next + 1));
    else url.searchParams.delete('step');
    router.replace(`${url.pathname}${url.search}`, { scroll: false });
  };
  const [title, setTitle] = useState(settings.title);
  const [language, setLanguage] = useState<Language>(
    settings.locales.length > 1 ? 'both' : settings.locale
  );
  const [source, setSource] = useState<Source>(detected.length > 0 ? 'existing' : 'starter');
  const [paths, setPaths] = useState(detected[0]?.pattern ?? '');
  const [color, setColor] = useState('#2563eb');
  const [dark, setDark] = useState(false);
  const [codePaths, setCodePaths] = useState(codeFolders[0] ?? 'src');
  const [found, setFound] = useState<ExtractedTokens | null>(null);
  const [tokens, setTokens] = useState(count);
  const [notice, setNotice] = useState<Notice>(null);
  const [busy, setBusy] = useState(false);
  if (!edit) return null;
  const all = getEditMessages(edit);
  const t = all.onboarding;

  const request = async (body: Record<string, unknown>) => {
    setBusy(true);
    setNotice(null);
    try {
      return await editRequest<Record<string, unknown>>(edit.endpoint, body);
    } catch (error) {
      setNotice({ text: (error as Error).message, error: true });
      return null;
    } finally {
      setBusy(false);
    }
  };

  const saveProject = async () => {
    const locales: Locale[] = language === 'both' ? ['ru', 'en'] : [language];
    const locale: Locale = language === 'both' ? settings.locale : language;
    const ok = await patcher.save({
      title: title.trim(),
      locale,
      locales: language === 'both' && !locales.includes(locale) ? [locale, ...locales] : locales,
    });
    if (ok) setStep(1);
  };

  const connectExisting = async () => {
    const data = await request({ action: 'onboarding-source', source: splitList(paths) });
    if (data) {
      setTokens(Number(data.tokens));
      setNotice({ text: t.connected(Number(data.tokens)) });
      router.refresh();
    }
  };

  const createStarter = async () => {
    if (!HEX.test(color.trim())) return setNotice({ text: t.starterColorBad, error: true });
    const data = await request({
      action: 'onboarding-starter',
      color: color.trim().startsWith('#') ? color.trim() : `#${color.trim()}`,
      dark,
    });
    if (data) {
      setTokens(Number(data.tokens));
      setNotice({ text: t.connected(Number(data.tokens)) });
      router.refresh();
    }
  };

  const scanCode = async () => {
    const data = await request({ action: 'onboarding-scan', paths: splitList(codePaths) });
    if (data) setFound(data.found as ExtractedTokens);
  };

  const createFromCode = async () => {
    const data = await request({ action: 'onboarding-extract', paths: splitList(codePaths) });
    if (data) {
      setTokens(Number(data.tokens));
      setNotice({ text: t.connected(Number(data.tokens)) });
      router.refresh();
    }
  };

  const finish = async () => {
    const data = await request({ action: 'onboarding-done' });
    if (data) {
      router.push(homeHref);
      router.refresh();
    }
  };

  const foundCount = found
    ? found.colors.length + found.space.length + found.radius.length + found.fontSize.length
    : 0;

  const nav = (next?: () => void | Promise<void>, skip = false) => (
    <div className='tb:flex tb:flex-wrap tb:items-center tb:gap-12'>
      {step > 0 && (
        <Button
          size='m'
          color='secondary'
          theme='border'
          onClick={() => setStep(step - 1)}
          className='tb:w-auto!'
        >
          {t.back}
        </Button>
      )}
      <Button
        size='m'
        color='primary'
        loading={busy || patcher.busy}
        onClick={() => void (next ? next() : setStep(step + 1))}
        className='tb:w-auto!'
      >
        {t.next}
      </Button>
      {skip && (
        <Button
          size='m'
          color='secondary'
          theme='ghost'
          onClick={() => setStep(step + 1)}
          className='tb:w-auto!'
        >
          {t.skip}
        </Button>
      )}
    </div>
  );

  return (
    <div className='tb:fixed tb:inset-0 tb:z-50 tb:overflow-y-auto tb:bg-secondary-50'>
      <div className='tb:flex tb:min-h-full tb:items-center tb:justify-center tb:p-16 tb:desktop:p-40'>
        <article className='tb:flex tb:w-full tb:max-w-600 tb:flex-col tb:gap-y-24 tb:rounded-16 tb:border tb:border-secondary-200 tb:bg-basic-0 tb:p-24 tb:shadow-lg tb:desktop:p-40'>
          <header className='tb:flex tb:flex-col tb:gap-y-12'>
            <div
              className='tb:grid tb:grid-cols-4 tb:gap-4'
              role='progressbar'
              aria-valuemin={1}
              aria-valuemax={STEPS}
              aria-valuenow={step + 1}
              aria-label={t.step(step + 1, STEPS)}
            >
              {t.steps.map((name, index) => (
                <span
                  key={name}
                  className={clsx(
                    'tb:h-4 tb:rounded-999 tb:transition-colors tb:duration-150',
                    index <= step ? 'tb:bg-primary-400' : 'tb:bg-secondary-200'
                  )}
                />
              ))}
            </div>
            <p className='tb:text-t14 tb:text-text-secondary'>
              {t.step(step + 1, STEPS)} · {t.steps[step]}
            </p>
            <h1 className='tb:text-h32 tb:text-text-primary tb:tracking-[-0.02em]'>{t.title}</h1>
            {step === 0 && <p className='tb:text-t16 tb:text-text-primary'>{t.lead}</p>}
          </header>

          {step === 0 && (
            <section className='tb:flex tb:flex-col tb:gap-y-16'>
              <p className='tb:text-t16 tb:text-text-primary'>{t.projectLead}</p>
              <Label text={t.name}>
                <Input size='m'>
                  <Input.Control
                    value={title}
                    onChange={setTitle}
                  />
                </Input>
              </Label>
              <LabelGroup text={t.language}>
                <InlineRadioGroup
                  size='s'
                  value={language}
                  onChange={(value) => setLanguage(value as Language)}
                  aria-label={t.language}
                >
                  {(['ru', 'en', 'both'] as const).map((value) => (
                    <InlineRadio
                      key={value}
                      value={value}
                    >
                      {t.languages[value]}
                    </InlineRadio>
                  ))}
                </InlineRadioGroup>
              </LabelGroup>
              <Status notice={patcher.error ? { text: patcher.error, error: true } : null} />
              {nav(saveProject)}
            </section>
          )}

          {step === 1 && (
            <section className='tb:flex tb:flex-col tb:gap-y-16'>
              <h2 className='tb:text-h24 tb:text-text-primary'>{t.tokensLead}</h2>
              <ul className='tb:grid tb:grid-cols-1 tb:gap-8'>
                {SOURCES.map((item) => (
                  <li key={item}>
                    <button
                      type='button'
                      aria-pressed={source === item}
                      onClick={() => {
                        setSource(item);
                        setNotice(null);
                      }}
                      className={clsx(
                        'tb:flex tb:w-full tb:cursor-pointer tb:flex-col tb:gap-y-2 tb:rounded-12 tb:border tb:p-12 tb:text-left tb:transition-colors tb:duration-150',
                        source === item
                          ? 'tb:border-primary-400 tb:bg-secondary-50'
                          : 'tb:border-secondary-200 tb:hover:bg-secondary-50'
                      )}
                    >
                      <span className='tb:text-tm16 tb:text-text-primary'>
                        {t.sources[item][0]}
                      </span>
                      <span className='tb:text-t14 tb:text-text-secondary'>
                        {t.sources[item][1]}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>

              {source === 'existing' && (
                <div className='tb:flex tb:flex-col tb:gap-y-12'>
                  {detected.length > 0 ? (
                    <div className='tb:flex tb:flex-col tb:gap-y-8'>
                      <span className='tb:text-t14 tb:text-text-primary'>{t.existingFound}</span>
                      <div className='tb:flex tb:flex-wrap tb:gap-8'>
                        {detected.map((item) => (
                          <Button
                            key={item.pattern}
                            size='s'
                            color='secondary'
                            theme={paths === item.pattern ? 'light' : 'border'}
                            onClick={() => setPaths(item.pattern)}
                            className='tb:w-auto!'
                          >
                            {`${item.pattern} · ${t.folderTokens(item.files, item.tokens)}`}
                          </Button>
                        ))}
                      </div>
                    </div>
                  ) : (
                    <p className='tb:text-t14 tb:text-text-primary'>{t.existingNone}</p>
                  )}
                  <Label text={t.existingPath}>
                    <Input size='s'>
                      <Input.Control
                        value={paths}
                        placeholder='design/tokens/*.json'
                        onChange={setPaths}
                      />
                    </Input>
                  </Label>
                  <div>
                    <Button
                      size='s'
                      color='primary'
                      loading={busy}
                      disabled={splitList(paths).length === 0}
                      onClick={() => void connectExisting()}
                      className='tb:w-auto!'
                    >
                      {t.existingUse}
                    </Button>
                  </div>
                </div>
              )}

              {source === 'figma' && <ImportForm figma={figma} />}

              {source === 'starter' && (
                <div className='tb:flex tb:flex-col tb:gap-y-12'>
                  <Label text={t.starterColor}>
                    <Input size='s'>
                      <Input.Control
                        value={color}
                        placeholder='#2563eb'
                        onChange={setColor}
                      />
                    </Input>
                  </Label>
                  <ToggleList>
                    <ToggleRow
                      title={t.starterDark}
                      checked={dark}
                      onChange={setDark}
                    />
                  </ToggleList>
                  <div>
                    <Button
                      size='s'
                      color='primary'
                      loading={busy}
                      onClick={() => void createStarter()}
                      className='tb:w-auto!'
                    >
                      {t.starterCreate}
                    </Button>
                  </div>
                </div>
              )}

              {source === 'code' && (
                <div className='tb:flex tb:flex-col tb:gap-y-12'>
                  <p className='tb:text-t14 tb:text-text-primary'>{t.codeHint}</p>
                  <Label text={t.codePaths}>
                    <Input size='s'>
                      <Input.Control
                        value={codePaths}
                        placeholder='src'
                        onChange={(value) => {
                          setCodePaths(value);
                          setFound(null);
                        }}
                      />
                    </Input>
                  </Label>
                  <div className='tb:flex tb:flex-wrap tb:gap-8'>
                    <Button
                      size='s'
                      color='secondary'
                      theme='border'
                      loading={busy && !found}
                      disabled={splitList(codePaths).length === 0}
                      onClick={() => void scanCode()}
                      className='tb:w-auto!'
                    >
                      {t.codeScan}
                    </Button>
                    {found && foundCount > 0 && (
                      <Button
                        size='s'
                        color='primary'
                        loading={busy}
                        onClick={() => void createFromCode()}
                        className='tb:w-auto!'
                      >
                        {t.codeCreate}
                      </Button>
                    )}
                  </div>
                  {found && (
                    <p className='tb:text-t14 tb:text-text-primary'>
                      {foundCount > 0
                        ? t.codeFound(
                            found.files,
                            found.colors.length,
                            found.space.length,
                            found.radius.length,
                            found.fontSize.length
                          )
                        : t.codeEmpty}
                    </p>
                  )}
                </div>
              )}

              <Status notice={notice} />
              {nav()}
            </section>
          )}

          {step === 2 && (
            <section className='tb:flex tb:flex-col tb:gap-y-16'>
              <h2 className='tb:text-h24 tb:text-text-primary'>{t.doneTitle}</h2>
              <p className='tb:text-t16 tb:text-text-primary'>{t.doneText(tokens)}</p>
              <Status notice={notice} />
              <div className='tb:flex tb:flex-wrap tb:items-center tb:gap-12'>
                <Button
                  size='m'
                  color='secondary'
                  theme='border'
                  onClick={() => setStep(1)}
                  className='tb:w-auto!'
                >
                  {t.back}
                </Button>
                <Button
                  size='m'
                  color='primary'
                  loading={busy}
                  onClick={() => void finish()}
                  className='tb:w-auto!'
                >
                  {t.open}
                </Button>
              </div>
            </section>
          )}
        </article>
      </div>
    </div>
  );
};

export default Onboarding;
