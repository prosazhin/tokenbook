'use client';

import { ArrowRightIcon } from '@heroicons/react/16/solid';
import { Button, InlineRadio, InlineRadioGroup, Input } from '@prosazhin/pbcomponents';
import clsx from 'clsx';
import { useRouter } from 'next/navigation';
import { useRef, useState, useSyncExternalStore } from 'react';
import type { FigmaStatus } from '../core/import.ts';
import type { DetectedTokens, ExtractedTokens } from '../core/onboarding.ts';
import type { Settings } from '../core/settings.ts';
import type { Locale } from '../core/types.ts';
import { getEditMessages } from '../i18n-edit.ts';
import { editRequest } from './edit-request.ts';
import { useEdit } from './EditContext.tsx';
import { Label, LabelGroup, ToggleList, ToggleRow } from './form-parts.tsx';
import ImportForm from './ImportForm.tsx';
import { TokenbookLogo } from './Logo.tsx';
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
  connectedSource: 'starter' | string[];
  connectedThemes?: string[];
  starterColor?: string;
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
  connectedSource,
  connectedThemes,
  starterColor,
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
  const titleInput = useRef<HTMLInputElement>(null);
  const [missingTitle, setMissingTitle] = useState(false);
  const [title, setTitle] = useState(settings.title);
  const [language, setLanguage] = useState<Language>(
    settings.locales.length > 1 ? 'both' : settings.locale
  );
  const [connected, setConnected] = useState(count ? connectedSource : []);
  const [source, setSource] = useState<Source>(
    detected.length > 0 || (connected !== 'starter' && connected.length > 0)
      ? 'existing'
      : 'starter'
  );
  const [paths, setPaths] = useState(
    connected === 'starter' ? (detected[0]?.pattern ?? '') : connected.join(', ')
  );
  const patterns = splitList(paths);
  const themes =
    patterns.length === 1
      ? (detected.find(({ pattern }) => pattern === patterns[0])?.themes ?? [])
      : [];
  const [appliedThemes, setAppliedThemes] = useState(connectedThemes ?? []);
  const [excludedThemes, setExcludedThemes] = useState<string[]>(() =>
    connectedThemes
      ? themes.filter(({ file }) => !connectedThemes.includes(file)).map(({ file }) => file)
      : []
  );
  const themeFiles = themes
    .map(({ file }) => file)
    .filter((file) => !excludedThemes.includes(file));
  const filesConnected =
    connected !== 'starter' &&
    patterns.length > 0 &&
    patterns.length === connected.length &&
    themeFiles.length === appliedThemes.length &&
    themeFiles.every((file, i) => file === appliedThemes[i]) &&
    patterns.every((pattern, i) => connected[i] === pattern);
  const [color, setColor] = useState(
    starterColor && HEX.test(starterColor) ? starterColor : '#2563eb'
  );
  const [dark, setDark] = useState(() =>
    settings.themes.some((theme) => theme.files.includes('tokens/themes/dark.json'))
  );
  const [applied, setApplied] = useState({ color, dark });
  const starterChanged = color !== applied.color || dark !== applied.dark;
  const [codePaths, setCodePaths] = useState(codeFolders[0] ?? 'src');
  const [found, setFound] = useState<ExtractedTokens | null>(null);
  const [extracted, setExtracted] = useState<string>();
  const codeCreated = found !== null && extracted === JSON.stringify(found);
  const [tokens, setTokens] = useState(count);
  const [importedPlan, setImportedPlan] = useState<string>();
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
      let text = (error as Error).message;
      if (body.action === 'onboarding-source') text = t.existingFailed;
      if (body.action === 'onboarding-scan') text = t.codeScanFailed;
      if (body.action === 'onboarding-extract') text = t.codeCreateFailed;
      setNotice({ text, error: true });
      return null;
    } finally {
      setBusy(false);
    }
  };

  const saveProject = async () => {
    if (!title.trim()) {
      setMissingTitle(true);
      titleInput.current?.focus();
      return;
    }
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
    const data = await request({ action: 'onboarding-source', source: patterns, themeFiles });
    if (data) {
      setConnected(patterns);
      setAppliedThemes(themeFiles);
      setExtracted(undefined);
      setTokens(Number(data.tokens));
      setNotice({ text: t.connected(Number(data.tokens)) });
      router.refresh();
    }
  };

  const createStarter = async (advance = false) => {
    if (!HEX.test(color.trim())) return setNotice({ text: t.starterColorBad, error: true });
    const data = await request({
      action: 'onboarding-starter',
      color: color.trim().startsWith('#') ? color.trim() : `#${color.trim()}`,
      dark,
    });
    if (data) {
      setApplied({ color, dark });
      setConnected('starter');
      setAppliedThemes([]);
      setExtracted(undefined);
      setTokens(Number(data.tokens));
      setNotice({ text: t.connected(Number(data.tokens)) });
      if (advance) setStep(2);
      else router.refresh();
    }
  };

  const scanCode = async () => {
    setFound(null);
    const data = await request({ action: 'onboarding-scan', paths: splitList(codePaths) });
    if (data) setFound(data.found as ExtractedTokens);
  };

  const createFromCode = async () => {
    const data = await request({ action: 'onboarding-extract', paths: splitList(codePaths) });
    if (data) {
      setConnected([]);
      setAppliedThemes([]);
      setFound(data.found as ExtractedTokens);
      setExtracted(JSON.stringify(data.found));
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

  const continueWithTokens = () => {
    if (source === 'code' && !codeCreated) {
      if (!notice?.error && (!found || foundCount > 0)) {
        setNotice({ text: found ? t.codeCreateRequired : t.codeScanRequired, error: true });
      }
      return;
    }
    if (source === 'figma' && !importedPlan) {
      if (!notice?.error) setNotice({ text: t.importRequired, error: true });
      return;
    }
    if (source === 'existing' && !filesConnected) {
      if (!notice?.error) {
        setNotice({ text: patterns.length ? t.existingConnect : t.existingEmpty, error: true });
      }
      return;
    }
    if (source === 'starter') {
      if (connected !== 'starter') {
        if (!notice?.error) setNotice({ text: t.starterRequired, error: true });
        return;
      }
      if (starterChanged) return createStarter(true);
    }
    setNotice(null);
    setStep(2);
  };

  return (
    <div className='tb:fixed tb:inset-0 tb:z-50 tb:overflow-y-auto tb:bg-secondary-50'>
      <div className='tb:flex tb:min-h-full tb:items-center tb:justify-center tb:p-16 tb:desktop:p-40'>
        <article
          className={clsx(
            'tb:flex tb:w-full tb:min-w-0 tb:flex-col tb:gap-y-24 tb:rounded-16 tb:border tb:border-secondary-200 tb:bg-basic-0 tb:shadow-lg',
            step === 0
              ? 'tb:max-w-480 tb:p-20 tb:sm-min:p-32'
              : 'tb:max-w-600 tb:p-24 tb:desktop:p-40'
          )}
        >
          <header className='tb:flex tb:flex-col tb:gap-y-12'>
            {step === 0 && (
              <div className='tb:flex tb:items-center tb:justify-between tb:gap-x-12'>
                <TokenbookLogo />
                <span
                  className='tb:text-t12 tb:text-text-secondary'
                  aria-hidden
                >
                  {t.step(step + 1, STEPS)}
                </span>
              </div>
            )}
            <div
              className='tb:grid tb:grid-cols-3 tb:gap-4'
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
            {step === 0 ? (
              <div className='tb:mt-8 tb:flex tb:flex-col tb:gap-y-8'>
                <h1 className='tb:text-h24 tb:sm-min:text-h32 tb:text-text-primary tb:tracking-[-0.02em]'>
                  {t.projectTitle}
                </h1>
                <p className='tb:text-t14 tb:text-text-secondary'>{t.lead}</p>
              </div>
            ) : (
              <>
                <p className='tb:text-t14 tb:text-text-secondary'>
                  {t.step(step + 1, STEPS)} <span className='tb:ml-8'>{t.steps[step]}</span>
                </p>
                <h1 className='tb:text-h32 tb:text-text-primary tb:tracking-[-0.02em]'>
                  {t.title}
                </h1>
              </>
            )}
          </header>

          {step === 0 && (
            <form
              className='tb:flex tb:flex-col tb:gap-y-20'
              onSubmit={(event) => {
                event.preventDefault();
                if (!patcher.busy) void saveProject();
              }}
            >
              <Label
                text={t.name}
                description={
                  missingTitle ? (
                    <Status notice={{ text: t.nameRequired, error: true }} />
                  ) : (
                    t.projectLead
                  )
                }
              >
                <Input
                  size='m'
                  disabled={patcher.busy}
                  error={missingTitle}
                >
                  <Input.Control
                    ref={titleInput}
                    aria-label={t.name}
                    aria-invalid={missingTitle}
                    value={title}
                    onChange={(value) => {
                      setMissingTitle(false);
                      patcher.setError(null);
                      setTitle(value);
                    }}
                  />
                </Input>
              </Label>
              <LabelGroup text={t.language}>
                <InlineRadioGroup
                  size='m'
                  className='tb:w-full! tb:*:w-full'
                  disabled={patcher.busy}
                  value={language}
                  onChange={(value) => setLanguage(value as Language)}
                  aria-label={t.language}
                >
                  {(['ru', 'en', 'both'] as const).map((value) => (
                    <InlineRadio
                      key={value}
                      name='site-language'
                      className='tb:flex-1 tb:px-4!'
                      value={value}
                    >
                      {t.languages[value]}
                    </InlineRadio>
                  ))}
                </InlineRadioGroup>
              </LabelGroup>
              <Status notice={patcher.error ? { text: patcher.error, error: true } : null} />
              <Button
                type='submit'
                size='m'
                color='primary'
                disabled={patcher.busy}
                loading={patcher.busy}
                rightIcon={ArrowRightIcon}
                className='tb:w-full'
              >
                {t.chooseTokens}
              </Button>
            </form>
          )}

          {step === 1 && (
            <section className='tb:flex tb:flex-col tb:gap-y-16'>
              <h2 className='tb:text-h24 tb:text-text-primary'>{t.tokensLead}</h2>
              <ul className='tb:grid tb:grid-cols-1 tb:gap-8'>
                {SOURCES.map((item) => (
                  <li key={item}>
                    <button
                      type='button'
                      disabled={busy}
                      aria-pressed={source === item}
                      onClick={() => {
                        if (source !== item) setImportedPlan(undefined);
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
                            disabled={busy}
                            onClick={() => {
                              setPaths(item.pattern);
                              setNotice(null);
                            }}
                            className='tb:w-auto!'
                          >
                            {`${item.pattern} (${t.folderTokens(item.files, item.tokens)})`}
                          </Button>
                        ))}
                      </div>
                    </div>
                  ) : (
                    !filesConnected && (
                      <p className='tb:text-t14 tb:text-text-primary'>{t.existingNone}</p>
                    )
                  )}
                  <Label text={t.existingPath}>
                    <Input
                      size='s'
                      disabled={busy}
                    >
                      <Input.Control
                        value={paths}
                        placeholder='design/tokens/*.json'
                        onChange={(value) => {
                          setPaths(value);
                          setNotice(null);
                        }}
                      />
                    </Input>
                  </Label>
                  {themes.length > 0 && (
                    <LabelGroup text={all.settingsPage.themes}>
                      <ToggleList>
                        {themes.map(({ name, file }) => (
                          <ToggleRow
                            key={file}
                            title={name}
                            description={<span className='tb:break-all'>{file}</span>}
                            checked={themeFiles.includes(file)}
                            disabled={busy}
                            onChange={(checked) => {
                              setExcludedThemes((items) =>
                                checked ? items.filter((item) => item !== file) : [...items, file]
                              );
                              setNotice(null);
                            }}
                          />
                        ))}
                      </ToggleList>
                    </LabelGroup>
                  )}
                  {connected === 'starter' && (
                    <p className='tb:text-t14 tb:text-text-secondary'>{t.existingReplace}</p>
                  )}
                  <div>
                    <Button
                      size='s'
                      color='primary'
                      loading={busy}
                      disabled={busy || !patterns.length || filesConnected}
                      onClick={() => void connectExisting()}
                      className='tb:w-auto!'
                    >
                      {t.existingUse}
                    </Button>
                  </div>
                </div>
              )}

              {source === 'figma' && (
                <ImportForm
                  figma={figma}
                  onImport={(state) => {
                    setNotice(null);
                    if (state !== 'changed') setBusy(state === 'pending');
                    if (state === 'pending') return;
                    if (typeof state === 'string' || state.connectError) {
                      setImportedPlan(undefined);
                      return;
                    }
                    if (!state.written) {
                      // Повторный просмотр может только подтвердить уже записанный набор.
                      setImportedPlan((saved) =>
                        saved === state.planId && state.files.every((file) => file.exists)
                          ? saved
                          : undefined
                      );
                      return;
                    }
                    setImportedPlan(undefined);
                    if (!state.written.length) return;
                    if (state.catalogCount === undefined) {
                      setNotice({ text: t.importDetached, error: true });
                      return;
                    }
                    setTokens(state.catalogCount);
                    setImportedPlan(state.planId);
                  }}
                />
              )}

              {source === 'starter' && (
                <div className='tb:flex tb:flex-col tb:gap-y-12'>
                  <Label text={t.starterColor}>
                    <Input
                      size='s'
                      disabled={busy}
                    >
                      <Input.Control
                        value={color}
                        placeholder='#2563eb'
                        onChange={(value) => {
                          setColor(value);
                          setNotice(null);
                        }}
                      />
                    </Input>
                  </Label>
                  <ToggleList>
                    <ToggleRow
                      title={t.starterDark}
                      checked={dark}
                      disabled={busy}
                      onChange={(value) => {
                        setDark(value);
                        setNotice(null);
                      }}
                    />
                  </ToggleList>
                  <div>
                    <Button
                      size='s'
                      color='primary'
                      loading={busy}
                      disabled={busy || (connected === 'starter' && !starterChanged)}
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
                    <Input
                      size='s'
                      disabled={busy}
                    >
                      <Input.Control
                        value={codePaths}
                        placeholder='src'
                        onChange={(value) => {
                          setCodePaths(value);
                          setFound(null);
                          setExtracted(undefined);
                          setNotice(null);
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
                      disabled={busy || splitList(codePaths).length === 0}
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
                        disabled={busy || codeCreated}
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
              <div className='tb:flex tb:flex-wrap tb:items-center tb:gap-12'>
                <Button
                  size='m'
                  color='secondary'
                  theme='border'
                  disabled={busy}
                  onClick={() => setStep(0)}
                  className='tb:w-auto!'
                >
                  {t.back}
                </Button>
                <Button
                  size='m'
                  color='primary'
                  disabled={busy || patcher.busy}
                  loading={(busy && source !== 'figma') || patcher.busy}
                  onClick={() => void continueWithTokens()}
                  className='tb:w-auto!'
                >
                  {t.next}
                </Button>
              </div>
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
