'use client';
import { Button, Dialog, Input, Toggle, usePopover, Tooltip } from '@prosazhin/pbcomponents';
import {
  createContext,
  useCallback,
  useContext,
  useState,
  useRef,
  useEffect,
  useEffectEvent,
  useLayoutEffect,
  type ReactNode,
} from 'react';
import {
  ChevronDownIcon,
  CheckIcon,
  CheckCircleIcon,
  ExclamationCircleIcon,
  ArrowUpIcon,
  ArrowDownIcon,
  DocumentArrowDownIcon,
  DocumentArrowUpIcon,
  EyeSlashIcon,
  GlobeAltIcon,
  LanguageIcon,
  LinkIcon,
  MagnifyingGlassIcon,
  PlusCircleIcon,
  CodeBracketIcon,
  BookOpenIcon,
  SwatchIcon,
  ListBulletIcon,
  ArrowsRightLeftIcon,
  ArrowPathIcon,
  PencilSquareIcon,
  XMarkIcon,
  StopIcon,
  ChatBubbleLeftRightIcon,
} from '@heroicons/react/16/solid';
import { AssistantAnswer } from './AssistantAnswer.tsx';
import Link from './Link.tsx';
import CopyButton from './CopyButton.tsx';
import { usePathname } from 'next/navigation';
import type { Answer, AssistantStatus, Review, Suggestion } from '../core/assistant.ts';
import { assistantScreen } from '../core/features.ts';
import {
  defaultEffort,
  effortChoices,
  modelEfforts,
  type Effort,
  type Reasoning,
} from '../core/assistant-effort.ts';
import { modelOptions, modelShortlist } from './assistant-models.ts';
import { modeTitle } from '../i18n.ts';
import { assistantText } from '../i18n-assistant.ts';
import { useEdit } from './EditContext.tsx';
import { editRequest } from './edit-request.ts';
import { clearTokenEdits } from './token-edit-data.ts';
import { Label } from './form-parts.tsx';
import { ValueSwatch } from './parts.tsx';

type Scope = {
  revision?: string;
  check?: string;
  label?: string;
  summary?: string;
  pairs?: {
    mode: string;
    text: string;
    background: string;
    ratio: number;
    fg: string;
    bg: string;
  }[];
  target?: string;
  changes?: { id: string; mode: string; before?: string; after?: string }[];
};
type ChatItem = {
  help?: Answer['help'];
  revision?: string;
  limited?: boolean;
  role: 'user' | 'assistant';
  content: string;
};
// При переходе между страницами редактора чат монтируется заново.
// В памяти вкладки остаётся только набранный текст, без истории и прикреплённых данных.
let chatDraft: { recipient: string; text: string } | undefined;

const Context = createContext<{
  status?: AssistantStatus | null;
  setStatus: (value: AssistantStatus) => void;
  readStatus: (background?: boolean, signal?: AbortSignal) => Promise<AssistantStatus | undefined>;
  request: <T>(action: string, data?: Record<string, unknown>, signal?: AbortSignal) => Promise<T>;
  open: (scope?: Scope) => void;
} | null>(null);

export function AssistantProvider({ children }: { children: ReactNode }) {
  const edit = useEdit();
  const endpoint = edit?.endpoint;
  const page = usePathname()?.split('/').filter(Boolean).at(-1);
  const [status, setStatus] = useState<AssistantStatus | null>();
  const [scope, setScope] = useState<Scope>({});
  const [opened, setOpened] = useState(false);
  const t = assistantText(edit?.locale ?? 'en');
  const reading = useRef<AbortController | null>(null);
  const channel = useRef<BroadcastChannel | null>(null);
  const readStatus = useCallback(
    async (background = false, signal?: AbortSignal) => {
      if (!endpoint || signal?.aborted || (background && reading.current)) return;
      reading.current?.abort();
      const controller = new AbortController();
      reading.current = controller;
      try {
        const data = await editRequest<AssistantStatus>(
          endpoint,
          { action: 'ai-status' },
          undefined,
          AbortSignal.any([
            controller.signal,
            AbortSignal.timeout(15000),
            ...(signal ? [signal] : []),
          ])
        );
        if (controller.signal.aborted || signal?.aborted) return;
        setStatus((old) => (JSON.stringify(old) === JSON.stringify(data) ? old : data));
        return data;
      } catch {
        if (!controller.signal.aborted && !signal?.aborted) setStatus((old) => old ?? null);
      } finally {
        if (reading.current === controller) reading.current = null;
      }
    },
    [endpoint]
  );
  useEffect(() => {
    const timer = window.setTimeout(() => void readStatus(), 0);
    const refresh = () => {
      if (!document.hidden && !document.querySelector('#ai[data-page-tab]:not([hidden])'))
        void readStatus(true);
    };
    window.addEventListener('focus', refresh);
    document.addEventListener('visibilitychange', refresh);
    if (typeof BroadcastChannel !== 'undefined') {
      channel.current = new BroadcastChannel('tokenbook:assistant:' + endpoint);
      channel.current.onmessage = () => void readStatus();
    }
    return () => {
      channel.current?.close();
      channel.current = null;
      window.removeEventListener('focus', refresh);
      document.removeEventListener('visibilitychange', refresh);
      window.clearTimeout(timer);
      reading.current?.abort();
    };
  }, [endpoint, readStatus]);
  // Черновик принадлежит поставщику. Временная потеря доступа только закрывает панель.
  const recipient =
    status?.model && status.enabled !== false
      ? JSON.stringify([endpoint, status.company, status.provider, status.session])
      : '';
  useLayoutEffect(() => {
    if (status && !recipient) chatDraft = undefined;
  }, [status, recipient]);
  const [previousRecipient, setPreviousRecipient] = useState(recipient);
  if (recipient !== previousRecipient) {
    setPreviousRecipient(recipient);
    setOpened(false);
    setScope({});
  } else if (opened && !status?.ready) setOpened(false);
  if (!edit || !endpoint) return children;
  async function request<T>(action: string, data?: Record<string, unknown>, signal?: AbortSignal) {
    try {
      return await editRequest<T>(
        endpoint!,
        {
          action,
          company: status?.company,
          provider: status?.provider,
          session: status?.session,
          model: status?.model,
          effort: status?.effort,
          locale: edit!.locale,
          screen: assistantScreen(page),
          ...data,
        },
        undefined,
        signal
      );
    } catch (e) {
      const code = (e as Error).message;
      if (code === 'changed' || code === 'disabled') void readStatus();
      throw new Error(
        (
          {
            changed: t.changed,
            disabled: t.disabled,
            auth: t.auth,
            model: t.invalidModel,
            effort: t.invalidEffort,
            address: t.statusError,
            limit: t.limit,
            invalid: t.invalid,
            source: t.source,
            long: t.long,
            key: t.key,
            excluded: t.excluded,
            credential: t.credential,
          } as Record<string, string>
        )[code] ?? (action === 'ai-models' ? t.checkFailed : t.error)
      );
    }
  }
  const open = (next: Scope = {}) => {
    setScope({ ...next, revision: edit.revision });
    setOpened(true);
  };
  return (
    <Context
      value={{
        status,
        setStatus: (value) => {
          reading.current?.abort();
          setStatus(value);
          channel.current?.postMessage(null);
        },
        readStatus,
        request,
        open,
      }}
    >
      {children}
      {status?.ready && recipient && (
        <div className='tb-assistant-launcher tb:fixed tb:right-16 tb:bottom-16 tb:z-30 tb:rounded-12 tb:shadow-lg'>
          <Tooltip content={t.ask}>
            <Button
              size='m'
              aria-label={t.ask}
              leftIcon={ChatBubbleLeftRightIcon}
              leftIconClassName='tb:size-24!'
              onClick={() => setOpened(true)}
            />
          </Tooltip>
        </div>
      )}
      {recipient && (
        <Chat
          key={recipient}
          recipient={recipient}
          opened={opened}
          scope={scope}
          clearScope={() => setScope({})}
          close={() => setOpened(false)}
        />
      )}
    </Context>
  );
}

// Select открывается при фокусе. В диалоге Tab должен проходить мимо закрытых списков.
type SettingOption = { display: string; value: string };
function SettingSelect({
  quiet,
  options,
  value,
  onChange,
  placeholder,
  disabled,
  text,
}: {
  quiet?: boolean;
  options: SettingOption[];
  value?: SettingOption;
  onChange: (item: SettingOption) => void;
  disabled: boolean;
  placeholder?: string;
  text: string;
}) {
  const [active, setCursor] = useState<number>();
  const {
    open,
    setOpen,
    refs: { setReference, setFloating, floating },
    floatingStyles,
    context,
    getFloatingProps,
    getReferenceProps,
  } = usePopover({
    role: 'listbox',
    openOn: 'manual',
    matchTriggerWidth: true,
    disabled,
    open: active !== undefined,
    onOpenChange: (show) =>
      setCursor(
        show
          ? Math.max(
              0,
              options.findIndex((item) => item.value === value?.value)
            )
          : undefined
      ),
  });
  useLayoutEffect(() => {
    const list = floating.current;
    if (!list || !context.isPositioned) return;
    // usePopover оставляет минимум 120 px. У нижнего края окна места бывает меньше.
    const fit = () => {
      const room = window.innerHeight - list.getBoundingClientRect().top - 8;
      list.style.setProperty('height', room < 120 ? room + 'px' : '');
    };
    fit();
    window.addEventListener('resize', fit);
    return () => window.removeEventListener('resize', fit);
  }, [floating, context.isPositioned, context.y]);
  useEffect(() => {
    const list = floating.current;
    if (!list || active === undefined) return;
    // Размер выпадающего списка устанавливается после расчёта свободного места.
    const observer = new ResizeObserver(() => {
      const row = list.children[active];
      if (!row) return;
      const bounds = list.getBoundingClientRect();
      const rect = row.getBoundingClientRect();
      if (rect.top < bounds.top) list.scrollTop += rect.top - bounds.top - 4;
      else if (rect.bottom > bounds.bottom) list.scrollTop += rect.bottom - bounds.bottom + 4;
    });
    observer.observe(list);
    return () => observer.disconnect();
  }, [active, floating]);
  return (
    <>
      <Label text={text}>
        <Input
          size='m'
          disabled={disabled}
        >
          <Input.Control
            {...getReferenceProps()}
            ref={setReference}
            readOnly
            value={value?.display ?? ''}
            placeholder={placeholder}
            rightIcon={ChevronDownIcon}
            textClassName={
              quiet
                ? 'tb:cursor-pointer tb:bg-secondary-100! tb:inset-ring-0!'
                : 'tb:cursor-pointer'
            }
            aria-activedescendant={open ? context.floatingId + '-' + active : undefined}
            onClick={() => setOpen(!open)}
            onBlur={() => setOpen(false)}
            onKeyDown={(event) => {
              const key = event.key;
              if (key === 'Tab' || key === 'Escape') {
                setOpen(false);
                return;
              }
              if (key === 'Enter' || key === ' ') {
                event.preventDefault();
                if (active !== undefined) onChange(options[active]);
                setOpen(!open);
              } else if (
                key === 'ArrowDown' ||
                key === 'ArrowUp' ||
                key === 'Home' ||
                key === 'End'
              ) {
                event.preventDefault();
                setOpen(true);
                if (key === 'Home') setCursor(0);
                else if (key === 'End') setCursor(options.length - 1);
                else if (active !== undefined)
                  setCursor(
                    Math.max(
                      0,
                      Math.min(options.length - 1, active + (key === 'ArrowDown' ? 1 : -1))
                    )
                  );
              }
            }}
          />
        </Input>
      </Label>
      {open && (
        <div
          {...getFloatingProps()}
          ref={setFloating}
          style={floatingStyles}
          className='tb:z-50 tb:overflow-y-auto tb:overscroll-contain tb:rounded-12 tb:border tb:border-secondary-200 tb:bg-basic-0 tb:p-4 tb:shadow-lg'
          onMouseDown={(event) => event.preventDefault()}
        >
          {options.map((item, index) => (
            <div
              key={item.value}
              id={context.floatingId + '-' + index}
              role='option'
              aria-selected={value?.value === item.value}
              className={
                'tb:flex tb:cursor-pointer tb:items-center tb:gap-8 tb:min-h-44 tb:rounded-8 tb:px-12 tb:py-8 tb:hover:bg-secondary-100' +
                (index === active ? ' tb:bg-secondary-100' : '')
              }
              onClick={() => {
                onChange(item);
                setOpen(false);
              }}
            >
              <span className='tb:min-w-0 tb:grow tb:wrap-anywhere tb:text-t14'>
                {item.display}
              </span>
              {value?.value === item.value && (
                <CheckIcon
                  aria-hidden
                  className='tb:size-16 tb:shrink-0 tb:text-primary-400'
                />
              )}
            </div>
          ))}
        </div>
      )}
    </>
  );
}

function useCatalog(
  configuring: boolean,
  selected?: AssistantStatus['companies'][number] | null,
  onEfforts?: (levels: Record<string, string[]>) => void
) {
  const ai = useContext(Context);
  const t = assistantText(useEdit()?.locale ?? 'en');
  const [retry, setRetry] = useState(0);
  const [catalog, setCatalog] = useState<{
    key: string;
    models: string[];
    efforts?: Record<string, string[]>;
    error?: string;
  }>();
  const catalogKey =
    configuring && selected?.ready
      ? JSON.stringify([selected.company, selected.provider, selected.keyVersion, retry])
      : '';
  const loadCatalog = useEffectEvent(async (key: string, signal: AbortSignal) => {
    if (!ai || !selected || signal.aborted) return;
    try {
      const result = await ai.request<{ models: string[]; efforts?: Record<string, string[]> }>(
        'ai-models',
        {
          includeEfforts: true,
          targetCompany: selected.company,
          targetProvider: selected.provider,
          targetKeyVersion: selected.keyVersion,
        },
        AbortSignal.any([signal, AbortSignal.timeout(30000)])
      );
      if (signal.aborted) return;
      const verified = await ai.readStatus(false, signal);
      if (!verified) throw new Error(t.statusError);
      const target = verified.companies.find((item) => item.company === selected.company);
      if (
        !signal.aborted &&
        target?.ready &&
        target.provider === selected.provider &&
        target.keyVersion === selected.keyVersion
      ) {
        setCatalog({ ...result, key });
        if (result.efforts) onEfforts?.(result.efforts);
      }
    } catch (e) {
      if (!signal.aborted) setCatalog({ key, models: [], error: (e as Error).message });
    }
  });
  useEffect(() => {
    if (!catalogKey) return;
    const controller = new AbortController();
    const timer = window.setTimeout(() => void loadCatalog(catalogKey, controller.signal), 150);
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [catalogKey]);
  return {
    checked: catalog?.key === catalogKey ? catalog : undefined,
    setCatalog,
    retryCatalog: () => setRetry((r) => r + 1),
  };
}

export function AssistantSettings() {
  const ai = useContext(Context);
  const edit = useEdit();
  const t = assistantText(edit?.locale ?? 'en');
  const [configuring, setConfiguring] = useState(false);
  const [company, setCompany] = useState<string>();
  const [next, setNext] = useState<string>();
  const [effort, setEffort] = useState<Reasoning>();
  const [busy, setBusy] = useState(false);
  const closeSettings = () => {
    if (busy) return;
    setMessage('');
    setConfiguring(false);
  };
  const [message, setMessage] = useState('');
  const settings = useRef<HTMLDivElement>(null);
  const readStatus = ai?.readStatus;
  const selected = ai?.status?.companies.find((item) => item.company === company) ?? ai?.status;
  const { checked, setCatalog, retryCatalog } = useCatalog(configuring, selected);
  useEffect(() => {
    const panel = settings.current?.closest<HTMLElement>('[data-page-tab]');
    if (!panel || !readStatus || busy) return;
    // Во вкладках скрытые панели остаются смонтированными. Читаем только локальный статус.
    let active = true;
    const update = async () => {
      if (document.hidden || panel.hidden) return;
      const fresh = await readStatus(true);
      if (!active || !fresh) return;
      const target = fresh.companies.find((item) => item.company === company) ?? fresh;
      if (
        target.provider !== selected?.provider ||
        target.ready !== selected?.ready ||
        target.keyVersion !== selected?.keyVersion
      ) {
        setCatalog(undefined);
        setNext(undefined);
        setEffort(undefined);
        setMessage('');
      }
    };
    const observer = new MutationObserver(update);
    observer.observe(panel, { attributes: true, attributeFilter: ['hidden'] });
    window.addEventListener('focus', update);
    document.addEventListener('visibilitychange', update);
    const timer = window.setInterval(update, 4000);
    return () => {
      active = false;
      observer.disconnect();
      window.removeEventListener('focus', update);
      document.removeEventListener('visibilitychange', update);
      window.clearInterval(timer);
    };
  }, [
    readStatus,
    setCatalog,
    busy,
    company,
    selected?.provider,
    selected?.ready,
    selected?.keyVersion,
  ]);
  if (!ai || !edit || !readStatus) return null;
  const { status, request, setStatus } = ai;
  const companies = {
    openai: {
      display: 'OpenAI',
      key: 'OPENAI_API_KEY',
      href: 'https://platform.openai.com/api-keys',
    },
    gemini: {
      display: 'Google Gemini',
      key: 'GEMINI_API_KEY',
      href: 'https://aistudio.google.com/apikey',
    },
    groq: { display: 'Groq', key: 'GROQ_API_KEY', href: 'https://console.groq.com/keys' },
    anthropic: {
      display: 'Anthropic',
      key: 'ANTHROPIC_API_KEY',
      href: 'https://console.anthropic.com/settings/keys',
    },
    xai: { display: 'xAI', key: 'XAI_API_KEY', href: 'https://console.x.ai/team/default/api-keys' },
    mistral: {
      display: 'Mistral AI',
      key: 'MISTRAL_API_KEY',
      href: 'https://console.mistral.ai/api-keys',
    },
    deepseek: {
      display: 'DeepSeek',
      key: 'DEEPSEEK_API_KEY',
      href: 'https://platform.deepseek.com/api_keys',
    },
    openrouter: {
      display: 'OpenRouter',
      key: 'OPENROUTER_API_KEY',
      href: 'https://openrouter.ai/settings/keys',
    },
    custom: { display: t.server, key: '', href: '' },
  };
  const template =
    selected &&
    (selected.company === 'custom'
      ? 'AI_BASE_URL=http://127.0.0.1:11434/v1'
      : companies[selected.company].key + '=');
  const current = selected?.company === status?.company ? status?.model : '';
  const options = selected ? modelShortlist(checked?.models ?? [], selected.company, current) : [];
  const id = options.find((item) => item.value === next)?.value ?? current ?? '';
  const option = options.find((item) => item.value === id);
  const levels = modelEfforts(
    selected?.company ?? '',
    id,
    checked?.efforts?.[id] ?? (id === current ? status?.efforts : undefined)
  );
  const choices = effortChoices(levels);
  const preferred = effort ?? (id === current ? status?.effort : undefined);
  const changed = id === current && status?.effortChanged && !effort;
  const incompatible = !!preferred && !choices.includes(preferred);
  const choice =
    preferred && !incompatible
      ? preferred
      : (changed || incompatible) && choices.length > 1
        ? null
        : defaultEffort(levels);
  const dirty = Boolean(id && (id !== current || choice !== status?.effort || changed));
  const run = async (nextEnabled?: boolean) => {
    if (busy || !status) return;
    setBusy(true);
    setMessage('');
    try {
      const saved = await request<AssistantStatus>(
        'ai-select',
        nextEnabled === undefined
          ? {
              targetCompany: selected?.company,
              targetProvider: selected?.provider,
              next: id,
              nextEffort: choice,
              targetKeyVersion: selected?.keyVersion,
            }
          : { nextEnabled }
      );
      setStatus(saved);
      setCompany(undefined);
      setConfiguring(false);
    } catch (e) {
      setMessage(nextEnabled === undefined ? (e as Error).message : t.toggleError);
    } finally {
      setBusy(false);
    }
  };
  return (
    <section className='tb:flex tb:min-w-0 tb:flex-col tb:gap-16'>
      <h2 className='tb:text-h20 tb:text-text-primary'>{t.title}</h2>
      <div
        ref={settings}
        className='tb:min-w-0 tb:text-t14 tb:wrap-anywhere'
      >
        <div
          className={
            'tb:bg-secondary-100 tb:flex tb:items-center tb:gap-12 tb:rounded-12 tb:p-16' +
            (status?.model
              ? ' tb:max-[460px]:gap-8 tb:max-[460px]:p-10 tb:max-[460px]:text-t12 tb:max-[360px]:-mx-8 tb:max-[360px]:p-8'
              : ' tb:flex-wrap')
          }
        >
          {status?.model ? (
            <div className='tb:min-w-0 tb:grow'>
              <strong className='tb:text-tm16 tb:max-[460px]:text-tm14 tb:text-text-primary'>
                {modelOptions([status.model], status.company)[0].display}
              </strong>
              <p className='tb:mt-4 tb:flex tb:flex-wrap tb:gap-x-12 tb:gap-y-4 tb:max-[460px]:gap-y-0 tb:text-text-primary/70'>
                <span>{companies[status.company].display}</span>
                {status.effort && <span>{t.effortLabel[status.effort]}</span>}
                {status.effortChanged && <span role='alert'>{t.changedEffort}</span>}
              </p>
              {status.model && !status.ready && (
                <span
                  role='status'
                  className='tb:mt-4 tb:inline-flex tb:items-center tb:gap-4 tb:text-danger-400'
                >
                  <ExclamationCircleIcon
                    aria-hidden
                    className='tb:size-16 tb:shrink-0'
                  />
                  {status.company === 'custom' ? t.serverMissing : t.keyMissing}
                </span>
              )}
            </div>
          ) : (
            <p
              role='status'
              className='tb:text-text-primary/70 tb:grow tb:basis-240'
            >
              {status === undefined ? t.busy : status ? t.setup : t.statusError}
            </p>
          )}
          {!!status?.model && (
            <Toggle
              size='s'
              role='switch'
              labelPlace='left'
              aria-label={t.title}
              aria-disabled={busy}
              wrapperClassName='tb:shrink-0 tb:min-h-44 tb:justify-center tb:mr-8 tb:max-[460px]:mr-4'
              textClassName='tb:max-[460px]:text-t12!'
              checked={status.enabled !== false}
              onChange={(on) => void run(on)}
            >
              {status.enabled === false ? t.off : t.on}
            </Toggle>
          )}
          {status && (
            <Button
              size='s'
              color='primary'
              theme='light'
              disabled={busy}
              className='tb:ml-auto tb:shrink-0 tb:w-auto! tb:max-[460px]:px-8!'
              textClassName='tb:max-[460px]:text-t12!'
              onClick={() => {
                setCompany(status.company);
                setNext(undefined);
                setEffort(undefined);
                setMessage('');
                setCatalog(undefined);
                setConfiguring(true);
                void readStatus(true);
              }}
            >
              {status.model ? t.configure : t.connect}
            </Button>
          )}
          {status === null && (
            <Button
              size='s'
              theme='border'
              className='tb:w-auto!'
              onClick={() => void readStatus()}
            >
              {t.retryStatus}
            </Button>
          )}
        </div>
        {!configuring && message && (
          <p
            role='alert'
            className='tb:mt-8 tb:text-danger-300'
          >
            {message}
          </p>
        )}
        {status && (
          <Dialog
            id='tb-ai-settings'
            className='tb:desktop:w-[512px]!'
            onKeyDownCapture={(event) => {
              if (
                event.key === 'Escape' &&
                event.currentTarget.querySelector('[aria-expanded="true"]')
              )
                event.preventDefault();
            }}
            open={configuring}
            aria-label={t.settings}
            onOpenChange={(open) => {
              if (!open) closeSettings();
            }}
          >
            <Dialog.Close
              aria-label={t.close}
              disabled={busy}
            />
            <Dialog.Header className='tb-root tb-ai-title'>
              <h2 className='tb:text-h24 tb:text-text-primary tb:tracking-[-0.02em]'>
                {t.settings}
              </h2>
            </Dialog.Header>
            <Dialog.Body className='tb-root'>
              <div className='tb:flex tb:min-w-0 tb:flex-col tb:gap-16 tb:text-t14 tb:wrap-anywhere'>
                {selected && status && (
                  <div className='tb:relative tb:min-w-0'>
                    {selected.ready && (
                      <span
                        role='status'
                        className='tb:absolute tb:top-0 tb:right-0 tb:text-t12 tb:text-text-primary/70'
                      >
                        {selected.company === 'custom' ? t.serverReady : t.keyFound}
                      </span>
                    )}
                    <SettingSelect
                      quiet
                      text={t.company}
                      disabled={busy}
                      options={status.companies.map(({ company }) => ({
                        display: companies[company].display,
                        value: company,
                      }))}
                      value={{
                        display: companies[selected.company].display,
                        value: selected.company,
                      }}
                      onChange={(option) => {
                        if (selected.company === option.value) return;
                        setCompany(option.value);
                        setCatalog(undefined);

                        setNext(undefined);
                        setEffort(undefined);
                        setMessage('');
                      }}
                    />
                  </div>
                )}
                {selected && !selected.ready && (
                  <div className='tb:flex tb:flex-col tb:gap-8 tb:rounded-12 tb:bg-secondary-100 tb:p-16'>
                    <div className='tb:flex tb:flex-wrap tb:items-center tb:justify-between tb:gap-8'>
                      <span
                        role='status'
                        className='tb:text-tm14'
                      >
                        {selected.company === 'custom' ? t.serverMissing : t.keyMissing}
                      </span>
                      {selected.company !== 'custom' && (
                        <a
                          className='tb-link'
                          href={companies[selected.company].href}
                          target='_blank'
                          rel='noreferrer'
                        >
                          {t.getKey}
                        </a>
                      )}
                    </div>
                    <p className='tb:text-text-secondary'>
                      {selected.company === 'custom' ? t.customKey : t.credentials}
                    </p>
                    <div className='tb:flex tb:items-center tb:justify-between tb:gap-8 tb:rounded-8 tb:bg-basic-0 tb:px-12 tb:py-4'>
                      <code className='tb:min-w-0'>{template}</code>
                      <CopyButton
                        label={t.copyTemplate}
                        copiedLabel={t.templateCopied}
                        value={template ?? ''}
                      />
                    </div>
                  </div>
                )}
                {selected?.ready && (
                  <>
                    {(!checked || options.length > 0) && (
                      <SettingSelect
                        text={t.model}
                        disabled={busy || !checked}
                        placeholder={checked ? t.noModel : t.loadingModels}
                        options={options}
                        value={option}
                        onChange={(item) => {
                          setNext(item.value);
                          setEffort(
                            item.value === id
                              ? effort
                              : item.value !== current && (choice === 'none' || effort === 'none')
                                ? 'none'
                                : undefined
                          );
                          setMessage('');
                        }}
                      />
                    )}
                    {checked &&
                      (checked.error || !options.some((o) => checked.models.includes(o.value))) && (
                        <div className='tb:flex tb:flex-wrap tb:items-center tb:gap-8'>
                          <span
                            className='tb:min-w-0 tb:grow tb:basis-156 tb:text-t14 tb:text-danger-400'
                            role='alert'
                          >
                            {checked.error || t.empty}
                          </span>
                          <Button
                            size='s'
                            theme='border'
                            disabled={busy}
                            className='tb:w-auto!'
                            onClick={retryCatalog}
                          >
                            {t.retryStatus}
                          </Button>
                        </div>
                      )}
                    {id && (changed || incompatible) && (
                      <p
                        role='alert'
                        className='tb:text-t14 tb:text-danger-400'
                      >
                        {choices.length > 1 ? t.invalidEffort : t.reviewEffort}
                      </p>
                    )}
                    {id &&
                      (choices.length > 1 ? (
                        <label className='tb:flex tb:flex-col tb:gap-4'>
                          <span className='tb:flex tb:flex-wrap tb:justify-between tb:gap-x-8 tb:text-tm14'>
                            {t.reasoning}
                            <span className='tb:text-primary-400'>
                              {choice ? t.levels[choice] : t.chooseEffort}
                            </span>
                          </span>
                          <input
                            type='range'
                            min={choice ? 0 : -1}
                            max={choices.length - 1}
                            step={1}
                            aria-label={t.reasoning}
                            aria-valuetext={choice ? t.levels[choice] : t.chooseEffort}
                            value={choice ? choices.indexOf(choice) : -1}
                            disabled={busy}
                            className='tb:w-full tb:h-32 tb:accent-primary-300 tb:cursor-pointer'
                            onChange={(event) => {
                              setEffort(choices[event.currentTarget.valueAsNumber]);
                              setMessage('');
                            }}
                          />
                          <span
                            aria-hidden
                            className='tb:flex tb:justify-between tb:text-t12 tb:text-text-secondary'
                          >
                            <span>{t.levels[choices[0]]}</span>
                            <span>{t.levels[choices[choices.length - 1]]}</span>
                          </span>
                        </label>
                      ) : (
                        <p className='tb:text-t14 tb:text-text-primary/80'>
                          {choice ? t.fixedEffort + ': ' + t.levels[choice] : t.noControl}
                        </p>
                      ))}
                    {selected.company === 'mistral' && choice === 'none' && (
                      <p className='tb:text-t14'>{t.minimalThinking}</p>
                    )}
                  </>
                )}
                {message && (
                  <p
                    role='alert'
                    className='tb:text-danger-300'
                  >
                    {message}
                  </p>
                )}
              </div>
              <p className='tb:text-t12 tb:text-text-secondary tb:mt-16'>
                {status.model && status.enabled === false && <>{t.keepOff} </>}
                {t.privacy}
              </p>
            </Dialog.Body>
            <Dialog.Footer className='tb-root'>
              <div className='tb:flex tb:flex-wrap tb:items-center tb:gap-8'>
                {selected?.ready && (
                  <Button
                    size='m'
                    className='tb:w-auto!'
                    disabled={
                      busy || !dirty || !option || !checked || (choices.length > 1 && !choice)
                    }
                    onClick={() => void run()}
                  >
                    {t.save}
                  </Button>
                )}
                <Button
                  size='m'
                  theme='border'
                  color='secondary'
                  className='tb:w-auto!'
                  disabled={busy}
                  onClick={closeSettings}
                >
                  {t.cancelSetup}
                </Button>
              </div>
            </Dialog.Footer>
          </Dialog>
        )}
      </div>
    </section>
  );
}

export function AskAssistant(scope: Scope) {
  const ai = useContext(Context);
  const t = assistantText(useEdit()?.locale ?? 'en');
  if (!ai?.status?.model || !ai.status.ready || ai.status.enabled === false) return null;
  return (
    <div>
      <Button
        size='s'
        theme='border'
        onClick={() => ai.open(scope)}
      >
        {scope.target ? t.ask : scope.check ? t.audit : t.changes}
      </Button>
    </div>
  );
}

export function DraftAssistant({
  task,
  target,
  draft,
  insert,
}: {
  task: 'rule' | 'description';
  target: string;
  draft: string;
  insert: (s: string) => void;
}) {
  const ai = useContext(Context);
  const edit = useEdit();
  const t = assistantText(edit?.locale ?? 'en');
  const [result, setResult] = useState<{
    before: string;
    after: string;
    inserted?: boolean;
    connection: string;
    revision?: string;
    target: string;
  }>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const controller = useRef<AbortController | null>(null);
  const connection =
    ai?.status?.ready && ai.status.enabled !== false
      ? JSON.stringify([ai.status.provider, ai.status.model, ai.status.session])
      : '';
  useLayoutEffect(
    () => () => controller.current?.abort(),
    [draft, target, task, connection, edit?.revision, edit?.stale]
  );
  if (
    result &&
    (edit?.stale ||
      result.revision !== edit?.revision ||
      result.target !== target ||
      result.connection !== connection ||
      draft !== (result.inserted ? result.after : result.before))
  )
    setResult(undefined);
  if (!ai?.status?.model || !ai.status.ready || ai.status.enabled === false) return null;
  const prompt = task === 'rule' ? (draft ? t.improve : t.rule) : t.description;
  const generate = async () => {
    if (controller.current) return;
    const abort = new AbortController();
    controller.current = abort;
    setBusy(true);
    setError('');
    try {
      const res = await ai.request<Answer>(
        'ai-chat',
        {
          task,
          target,
          draft,
          prompt,
          revision: edit?.revision,
        },
        abort.signal
      );
      if (abort.signal.aborted) return;
      if (res.revision !== edit?.revision) setError(t.changed);
      else
        setResult({ before: draft, after: res.answer, revision: res.revision, target, connection });
    } catch (e) {
      if (!abort.signal.aborted) setError((e as Error).message);
    } finally {
      controller.current = null;
      setBusy(false);
    }
  };
  return (
    <div className='tb:flex tb:flex-col tb:items-start tb:gap-8 tb:text-t14'>
      {result && !result.inserted ? (
        <div className='tb:bg-secondary-50 tb:w-full tb:rounded-12 tb:p-12'>
          <p className='tb:mb-12 tb:max-h-240 tb:overflow-y-auto tb:whitespace-pre-wrap tb:wrap-anywhere'>
            {result.after}
          </p>

          <div className='tb:flex tb:flex-wrap tb:gap-8'>
            <Button
              size='s'
              onClick={() => {
                insert(result.after);
                setResult({ ...result, inserted: true });
              }}
            >
              {t.insert}
            </Button>
            <Button
              theme='border'
              size='s'
              onClick={() => setResult(undefined)}
            >
              {t.cancel}
            </Button>
          </div>
        </div>
      ) : (
        <div className='tb:flex tb:flex-wrap tb:gap-8'>
          <Button
            size='s'
            theme='border'
            disabled={busy || edit?.stale}
            onClick={generate}
          >
            {busy ? t.busy : prompt}
          </Button>
          {busy && (
            <Button
              size='s'
              theme='ghost'
              onClick={() => controller.current?.abort()}
            >
              {t.stop}
            </Button>
          )}
          {result?.inserted && !busy && (
            <Button
              size='s'
              theme='border'
              onClick={() => {
                insert(result.before);
                setResult(undefined);
              }}
            >
              {t.revert}
            </Button>
          )}
        </div>
      )}
      {error && <p role='alert'>{error}</p>}
    </div>
  );
}
type ChatChoice = { model: string; effort: Reasoning | null; levels: Effort[]; confirm?: boolean };

function ChatPicker({
  status,
  choice,
  choose,
  disabled,
}: {
  status: AssistantStatus;
  choice: ChatChoice;
  choose: (choice: ChatChoice) => void;
  disabled: boolean;
}) {
  const t = assistantText(useEdit()!.locale);
  const panel = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement | null>(null);
  const [open, setOpen] = useState<'model' | 'effort'>();
  const depth = open === 'effort';
  const { checked, retryCatalog } = useCatalog(open === 'model', status, (catalog) => {
    const advertised = catalog[choice.model];
    if (
      !Array.isArray(advertised) ||
      (choice.model === status.model && choice.effort === status.effort)
    )
      return;
    const levels = modelEfforts(status.company, choice.model, advertised);
    const valid = choice.effort
      ? effortChoices(levels).includes(choice.effort)
      : levels.length === 0;
    choose({
      model: choice.model,
      levels,
      effort: valid ? choice.effort : defaultEffort(levels),
      confirm: choice.confirm || !valid,
    });
  });
  const options = modelShortlist(checked?.models ?? [], status.company, status.model, choice.model);
  const levels = choice.levels;
  const name = modelOptions([choice.model], status.company)[0].display;
  const rows = depth
    ? effortChoices(levels).map((level) => ({
        value: level,
        display: t.levels[level],
      }))
    : options;
  if (open && disabled) setOpen(undefined);
  useLayoutEffect(() => {
    if (!open) return;
    const outside = (event: Event) => {
      if (!panel.current?.contains(event.target as Node)) setOpen(undefined);
    };
    document.addEventListener('pointerdown', outside, true);
    document.addEventListener('focusin', outside);
    return () => {
      document.removeEventListener('pointerdown', outside, true);
      document.removeEventListener('focusin', outside);
    };
  }, [open]);
  useLayoutEffect(() => {
    if (!open) return;
    const selected =
      panel.current?.querySelector<HTMLElement>('[aria-checked=true]') ??
      panel.current?.querySelector<HTMLElement>('[role=radio]');
    if (!panel.current?.querySelector('[role=dialog] :focus'))
      selected?.focus({ preventScroll: true });
    selected?.scrollIntoView({ block: 'nearest' });
  }, [open, checked]);
  return (
    <div
      ref={panel}
      className='tb:flex tb:min-w-0 tb:items-center tb:gap-6'
      onKeyDown={(event) => {
        if (event.key === 'Tab' && open) {
          trigger.current?.focus();
          setOpen(undefined);
        } else if (event.key === 'Escape' && open) {
          event.preventDefault();
          event.stopPropagation();
          setOpen(undefined);
          trigger.current?.focus();
        }
      }}
    >
      {(['model', 'effort'] as const).map((field) => {
        const model = field === 'model';
        if (!model && levels.length < 2)
          return (
            <span
              key={field}
              className='tb:shrink-0 tb:px-4 tb:text-t12 tb:text-text-primary/80'
            >
              <span className='tb:sr-only'>{levels.length ? t.fixedEffort : t.noControl} </span>
              {levels.length === 1 ? t.levels[levels[0]] : t.providerEffort}
            </span>
          );
        const label = model ? name : choice.effort ? t.levels[choice.effort] : t.chooseEffort;
        return (
          <button
            key={field}
            type='button'
            disabled={disabled}
            aria-haspopup='dialog'
            aria-expanded={open === field}
            aria-label={(model ? t.model : t.reasoning) + ': ' + label}
            onClick={(event) => {
              trigger.current = event.currentTarget;
              setOpen(open === field ? undefined : field);
            }}
            onKeyDown={(event) => {
              if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
                event.preventDefault();
                trigger.current = event.currentTarget;
                setOpen(field);
              }
            }}
            className={
              'tb:relative tb:flex tb:items-center tb:gap-4 tb:h-30 tb:min-w-44 tb:text-t12 tb:rounded-8 tb:px-10 tb:pointer-coarse:after:absolute tb:pointer-coarse:after:inset-x-0 tb:pointer-coarse:after:-inset-y-7 tb:focus-visible:outline-2 tb:focus-visible:outline-primary-300 tb:hover:bg-secondary-200 tb:aria-expanded:bg-secondary-200 tb:disabled:text-text-secondary' +
              (model ? '' : ' tb:shrink-0 tb:text-text-primary/80')
            }
          >
            <span className='tb:truncate'>
              {model && name.startsWith('Claude ') ? (
                <>
                  <span className='tb:max-[410px]:hidden'>Claude </span>
                  {name.slice(7)}
                </>
              ) : model ? (
                name
              ) : choice.effort === 'max' ? (
                t.maxShort
              ) : (
                label
              )}
            </span>
            <ChevronDownIcon
              aria-hidden
              className='tb:size-12 tb:shrink-0'
            />
          </button>
        );
      })}
      {open && (
        <div
          role='dialog'
          aria-label={depth ? t.reasoning : t.chatChoice}
          className='tb:absolute tb:bottom-full tb:-inset-x-8 tb:z-10 tb:mb-12 tb:max-h-[calc(100cqh-136px-max(16px,env(safe-area-inset-bottom)))] tb:overflow-y-auto tb:rounded-16 tb:bg-basic-0 tb:text-text-primary tb:border tb:border-secondary-200 tb:overscroll-contain tb:p-6 tb:wrap-anywhere'
          onKeyDown={(event) => {
            if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) return;
            event.preventDefault();
            const buttons = Array.from(event.currentTarget.querySelectorAll('button'));
            const pos = buttons.indexOf(document.activeElement as HTMLButtonElement);
            buttons[
              event.key === 'Home'
                ? 0
                : event.key === 'End'
                  ? buttons.length - 1
                  : (pos + (event.key === 'ArrowDown' ? 1 : -1) + buttons.length) % buttons.length
            ]?.focus();
          }}
        >
          <div
            role='radiogroup'
            aria-label={depth ? t.reasoning : t.model}
          >
            {rows.map((item) => {
              const selected = item.value === (depth ? choice.effort : choice.model);
              return (
                <button
                  type='button'
                  role='radio'
                  aria-checked={selected}
                  key={item.value}
                  className={
                    'tb:flex tb:w-full tb:min-h-44 tb:items-center tb:gap-8 tb:rounded-12 tb:px-12 tb:py-8 tb:text-left tb:focus-visible:outline-2 tb:hover:bg-secondary-100' +
                    (selected ? ' tb:bg-secondary-100' : '')
                  }
                  onClick={() => {
                    if (depth)
                      choose({ ...choice, effort: item.value as Reasoning, confirm: false });
                    else if (!selected) {
                      const levels = modelEfforts(
                        status.company,
                        item.value,
                        checked?.efforts?.[item.value] ??
                          (item.value === status.model ? status.efforts : undefined)
                      );
                      const effort =
                        item.value === status.model
                          ? status.effort
                          : choice.effort === 'none' && levels.includes('none')
                            ? 'none'
                            : defaultEffort(levels);
                      choose({
                        model: item.value,
                        effort,
                        levels,
                        confirm:
                          ((choice.effort === 'none' || choice.confirm) && effort !== 'none') ||
                          (item.value !== status.model &&
                            (effort === 'high' || effort === 'max' || effort === 'xhigh')),
                      });
                    }
                    setOpen(undefined);
                    trigger.current?.focus();
                  }}
                >
                  <span className='tb:min-w-0 tb:grow tb:text-t14'>{item.display}</span>
                  {selected && (
                    <CheckIcon
                      aria-hidden
                      className='tb:size-16 tb:shrink-0 tb:text-primary-400'
                    />
                  )}
                </button>
              );
            })}
          </div>
          {!depth &&
            (!checked ? (
              <p
                role='status'
                className='tb:p-12 tb:text-t14'
              >
                {t.loadingModels}
              </p>
            ) : checked.error || !checked.models.length ? (
              <div className='tb:p-12 tb:text-t14'>
                <span role='alert'>{checked.error || t.empty}</span>{' '}
                <button
                  type='button'
                  className='tb-link'
                  onClick={retryCatalog}
                >
                  {t.retryStatus}
                </button>
              </div>
            ) : null)}
        </div>
      )}
    </div>
  );
}

function Chat({
  recipient,
  opened,
  scope,
  close,
  clearScope,
}: {
  recipient: string;
  opened: boolean;
  scope: Scope;
  close: () => void;
  clearScope: () => void;
}) {
  const ai = useContext(Context)!;
  const edit = useEdit()!;

  const t = assistantText(edit.locale);
  const dialog = useRef<HTMLDialogElement>(null);
  const screen = usePathname()?.split('/').filter(Boolean).at(-1);
  const start = scope.target
    ? {
        title: t.tokenIntro,
        rows: [
          [ArrowsRightLeftIcon, t.dependencies],
          [SwatchIcon, t.themesPrompt],
        ] as const,
      }
    : screen === 'settings'
      ? {
          title: t.settingsIntro,
          rows: [
            [DocumentArrowDownIcon, t.settingsPrompt],
            [LanguageIcon, t.languagePrompt],
            [EyeSlashIcon, t.hidePrompt],
          ] as const,
        }
      : screen === 'css'
        ? {
            title: t.cssIntro,
            rows: [
              [DocumentArrowDownIcon, t.saveStyles],
              [MagnifyingGlassIcon, t.findVariable],
              [CodeBracketIcon, t.usagePrompt],
            ] as const,
          }
        : screen === 'tokens'
          ? {
              title: t.catalogIntro,
              rows: [
                [PlusCircleIcon, t.createPrompt],
                [LinkIcon, t.referencePrompt],
                [SwatchIcon, t.themePrompt],
              ] as const,
            }
          : screen === 'help'
            ? {
                title: t.helpIntro,
                rows: [
                  [DocumentArrowUpIcon, t.connectPrompt],
                  [CheckCircleIcon, t.checkPrompt],
                  [GlobeAltIcon, t.helpPrompt],
                ] as const,
              }
            : {
                title: t.intro,
                rows: [
                  [MagnifyingGlassIcon, t.searchPrompt],
                  [SwatchIcon, t.themePrompt],
                  [ListBulletIcon, t.priority],
                ] as const,
              };
  const log = useRef<HTMLDivElement>(null);
  const backdrop = useRef(false);
  const reading = useRef(false);
  const [below, setBelow] = useState(false);
  const [closing, setClosing] = useState(false);
  const [history, setHistory] = useState<ChatItem[]>([]);
  const [draft, setPrompt] = useState(() =>
    chatDraft?.recipient === recipient ? chatDraft.text : undefined
  );
  useLayoutEffect(() => {
    chatDraft = draft ? { recipient, text: draft } : undefined;
  }, [recipient, draft]);
  const [draftScope, setDraftScope] = useState(scope);
  const [result, setResult] = useState<Answer>();
  const [review, setReview] = useState<{ item: Suggestion; plan: Review }>();
  const [change, setChange] = useState<{
    item: Suggestion;
    index: number;
    receipt?: string;
    revision?: string;
  }>();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');

  const [pending, setPending] = useState('');
  const [failed, setFailed] = useState<{
    question: string;
    scope: Scope;
    regenerate: boolean;
  }>();
  const [regenerating, setRegenerating] = useState(false);
  const status = ai.status!;
  const [override, setOverride] = useState<ChatChoice>();
  const choice: ChatChoice = override ?? {
    model: status.model,
    effort: status.effort,
    levels: status.efforts ?? modelEfforts(status.company, status.model),
  };
  const staleEffort =
    choice.model === status.model &&
    status.effortChanged &&
    (!override?.effort || !effortChoices(status.efforts).includes(override.effort));
  const [lastScope, setLastScope] = useState(scope);
  const controller = useRef<AbortController | null>(null);
  const scopeName =
    scope.target ??
    scope.label ??
    (scope.changes ? t.changes + ' (' + scope.changes.length + ')' : '');
  const suggestion = scope.target
    ? t.explain
    : scope.check
      ? scope.pairs?.length
        ? t.fixContrast
        : t.priority
      : scope.changes
        ? t.working
        : '';
  const changedScope = scope !== lastScope;
  if (scope !== draftScope) {
    setDraftScope(scope);
    if (!draft) setPrompt(undefined);
  }
  const prompt = draft ?? suggestion;
  const excess = prompt.length - 4000;
  const focusInput = () =>
    dialog.current?.querySelector('textarea')?.focus({ preventScroll: true });
  useEffect(() => () => controller.current?.abort(), []);
  useLayoutEffect(() => {
    const panel = dialog.current!;
    if (!opened) {
      panel.close();
      return;
    }
    const viewport = window.visualViewport;
    const resize = () => {
      if (!viewport || viewport.scale !== 1) return;
      panel.style.height = viewport.height + 'px';
      panel.style.top = viewport.offsetTop + 'px';
    };
    resize();
    viewport?.addEventListener('resize', resize);
    viewport?.addEventListener('scroll', resize);
    const gutter = window.innerWidth - document.documentElement.clientWidth;
    const previousPadding = document.body.style.paddingRight;
    if (gutter) document.body.style.paddingRight = gutter + 'px';
    panel.showModal();
    focusInput();
    return () => {
      document.body.style.paddingRight = previousPadding;
      viewport?.removeEventListener('resize', resize);
      viewport?.removeEventListener('scroll', resize);
      panel.close();
    };
  }, [opened]);
  const finishClose = useEffectEvent(() => {
    setClosing(false);
    close();
  });
  useEffect(() => {
    if (!closing) return;
    const timeout = window.setTimeout(() => finishClose(), 200);
    return () => window.clearTimeout(timeout);
  }, [closing]);
  const dismiss = () => {
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) close();
    else setClosing(true);
  };
  const empty = !history.length && !pending && !failed;
  const measure = useEffectEvent(() => {
    const el = log.current;
    if (!el || !opened) return;
    const remaining = el.scrollHeight - el.scrollTop - el.clientHeight;
    setBelow(!empty && remaining > 32);
  });
  useLayoutEffect(() => {
    const el = log.current!;
    if (!opened) return;
    const observer = new ResizeObserver(() => measure());
    observer.observe(el);
    measure();
    return () => observer.disconnect();
  }, [opened]);
  useLayoutEffect(() => {
    const el = log.current!;
    if (empty) {
      reading.current = false;
      el.scrollTop = 0;
      measure();
      return;
    }
    if (!el.clientHeight || reading.current) {
      measure();
      return;
    }
    // Оставляем начало длинного ответа на экране, даже если его конец ниже поля ввода.
    const start = el.querySelector<HTMLElement>('[data-answer]');
    if (!pending && !failed && (review || change?.index === history.length - 1)) {
      const card = el.querySelector<HTMLElement>(review ? '[data-review]' : '[data-edit-status]');
      if (card) el.scrollTop = Math.min(el.scrollHeight - el.clientHeight, card.offsetTop - 12);
    } else if (pending || failed || !start) el.scrollTop = el.scrollHeight;
    else el.scrollTop = Math.min(el.scrollHeight - el.clientHeight, start.offsetTop - 12);
    measure();
  }, [empty, history, pending, failed, review, change]);
  const cardFocus = useRef<string>('');
  // Быстрая отмена может завершиться до обновления страницы после записи.
  const refreshAfterUndo = useRef(false);
  useEffect(() => {
    if (refreshAfterUndo.current && !edit.refreshing) {
      refreshAfterUndo.current = false;
      edit.refresh();
    }
  }, [change, edit]);
  useLayoutEffect(() => {
    const selector = cardFocus.current;
    cardFocus.current = '';
    if (!selector || !opened || closing || !dialog.current?.open) return;
    const target = log.current?.querySelector<HTMLElement>(selector);
    target?.focus({ preventScroll: true });
    target?.scrollIntoView({ block: 'nearest' });
  }, [review, change, opened, closing]);
  const run = async (action: string, item?: Suggestion, retry?: string, regenerate = false) => {
    if (
      busy ||
      controller.current ||
      (action === 'ai-chat' && (choice.confirm || staleEffort || (!retry && excess > 0)))
    )
      return;
    const trigger = document.activeElement;
    setBusy(true);
    setMessage('');
    try {
      if (action === 'ai-chat') {
        const question = retry ?? prompt.trim();
        if (!question) return;
        const abort = new AbortController();
        controller.current = abort;
        reading.current = false;
        setRegenerating(regenerate);
        setPending(question);
        setFailed(undefined);
        if (!retry) setPrompt('');
        const previous = regenerate ? history.slice(0, -2) : history;
        focusInput();
        const answer = await ai.request<Answer>(
          action,
          {
            check: scope.check,
            changes: scope.changes,
            revision: scope.changes ? scope.revision : edit.revision,
            target: scope.target,
            prompt: question,
            history: previous
              .slice(-8)
              .map(({ role, content, revision }) => ({ role, content, revision })),
            chatModel: choice.model,
            chatEffort: choice.effort,
            targetKeyVersion: status.keyVersion,
          },
          abort.signal
        );
        if (abort.signal.aborted) throw new Error();
        setLastScope(scope);
        setHistory([
          ...previous,
          { role: 'user', content: question, revision: answer.revision },
          {
            role: 'assistant',
            content: answer.answer,
            limited: answer.limited,
            help: answer.help,
            revision: answer.revision,
          },
        ]);
        setResult(answer);
        setReview(undefined);
      } else if (action === 'ai-review' && item) {
        const plan = await ai.request<Review>(action, { ...item, revision: result?.revision });
        if (trigger === document.activeElement && log.current?.contains(trigger)) {
          cardFocus.current = '[data-review] summary';
          reading.current = false;
        }
        setReview({ item, plan });
      } else if (action === 'ai-apply' || action === 'ai-undo') {
        const data = await ai.request<Review>(
          action,
          action === 'ai-apply'
            ? { ...review?.item, revision: result?.revision, plan: review?.plan.revision }
            : { receipt: change?.receipt, revision: change?.revision }
        );
        if (trigger === document.activeElement && log.current?.contains(trigger)) {
          cardFocus.current = '[data-edit-status] [role=status]';
          reading.current = false;
        }
        if (action === 'ai-apply' && review) {
          setChange({
            item: { ...review.item, before: review.plan.before },
            index: history.length - 1,
            receipt: data.receipt,
            revision: data.savedRevision,
          });
          if (scope.changes) clearScope();
          setReview(undefined);
          setResult(undefined);
        } else {
          refreshAfterUndo.current = true;
          setChange((old) => old && { ...old, receipt: undefined });
        }
        clearTokenEdits();
        if (action === 'ai-apply') edit.refresh();
      }
    } catch (e) {
      if (action === 'ai-chat') setFailed({ question: retry ?? prompt.trim(), scope, regenerate });
      setMessage(controller.current?.signal.aborted ? t.stopped : (e as Error).message);
    } finally {
      controller.current = null;
      setRegenerating(false);
      setPending('');
      setBusy(false);
    }
  };
  const stale =
    !!result?.suggestions.length &&
    (edit.stale || message === t.changed || result.revision !== edit.revision);
  const undoStale =
    change?.receipt &&
    !edit.refreshing &&
    (!change.revision || change.revision !== edit.revision || edit.stale);
  return (
    <dialog
      ref={dialog}
      onCancel={(event) => {
        event.preventDefault();
        dismiss();
      }}
      onKeyDown={(event) => event.stopPropagation()}
      onPointerDown={(event) => {
        backdrop.current = event.target === event.currentTarget && event.button === 0;
      }}
      onPointerUp={(event) => {
        backdrop.current = backdrop.current && event.target === event.currentTarget;
      }}
      onClick={(event) => {
        if (backdrop.current && event.target === event.currentTarget) dismiss();
        backdrop.current = false;
      }}
      onAnimationEnd={(event) => {
        if (event.animationName === 'tb-chat-out' && closing) {
          setClosing(false);
          close();
        }
      }}
      data-closing={closing || undefined}
      aria-label={t.title}
      className='tb-chat tb:fixed tb:inset-y-0 tb:right-0 tb:left-auto tb:m-0 tb:h-dvh tb:max-h-dvh tb:w-full tb:max-w-[480px] tb:bg-basic-0 tb:text-text-primary tb:overflow-hidden tb:overscroll-contain'
    >
      <div className='tb:flex tb:h-full tb:flex-col tb:text-t14'>
        <header className='tb:flex tb:shrink-0 tb:items-center tb:gap-4 tb:border-b tb:border-secondary-200 tb:pl-16 tb:pr-8 tb:desktop:pl-24 tb:desktop:pr-16 tb:min-h-56'>
          <h2 className='tb:grow tb:min-w-0 tb:text-tm16 tb:truncate'>{t.title}</h2>
          {!empty && below && (
            <Tooltip content={t.latest}>
              <Button
                size='s'
                theme='ghost'
                color='secondary'
                leftIcon={ArrowDownIcon}
                aria-label={t.latest}
                className='tb:size-44! tb:p-0!'
                leftIconClassName='tb:size-24!'
                onClick={() => {
                  const el = log.current!;
                  el.scrollTop = el.scrollHeight;
                  focusInput();
                }}
              />
            </Tooltip>
          )}
          {(history.length > 0 || failed) && (
            <Tooltip content={t.reset}>
              <Button
                size='s'
                theme='ghost'
                color='secondary'
                className='tb:size-44! tb:p-0!'
                leftIconClassName='tb:size-24!'
                aria-label={t.reset}
                leftIcon={PencilSquareIcon}
                disabled={busy}
                onClick={() => {
                  setHistory([]);
                  setOverride(undefined);
                  setChange(undefined);
                  setResult(undefined);
                  setReview(undefined);
                  setFailed(undefined);
                  setMessage('');
                  setPrompt('');
                  clearScope();
                  focusInput();
                }}
              />
            </Tooltip>
          )}
          <Tooltip content={t.close}>
            <Button
              size='s'
              theme='ghost'
              color='secondary'
              className='tb:size-44! tb:p-0!'
              leftIconClassName='tb:size-24!'
              aria-label={t.close}
              leftIcon={XMarkIcon}
              onClick={dismiss}
            />
          </Tooltip>
        </header>
        <div
          ref={log}
          onScroll={(event) => {
            const el = event.currentTarget;
            if (empty || !el.clientHeight) return;
            reading.current = el.scrollHeight - el.clientHeight - el.scrollTop > 32;
            setBelow(reading.current);
          }}
          className='tb:relative tb:flex tb:min-h-0 tb:grow tb:flex-col tb:gap-20 tb:overflow-y-auto tb:overscroll-contain tb:p-16 tb:desktop:px-24 tb:wrap-anywhere tb:[overflow-anchor:none]'
          role='log'
          aria-live='polite'
        >
          {empty && (
            <div className='tb-chat-empty tb:mt-auto tb:flex tb:shrink-0 tb:flex-col tb:gap-16'>
              <h3 className='tb:text-h24 tb:tracking-[-0.02em]'>
                {scope.check ? t.auditIntro : scope.changes ? t.changesIntro : start.title}
              </h3>
              {scope.pairs?.length ? (
                <div className='tb:divide-y tb:divide-secondary-200'>
                  {scope.pairs.map((pair, i) => (
                    <div
                      key={i}
                      className='tb:flex tb:items-center tb:gap-12 tb:py-12'
                    >
                      <div className='tb:min-w-0 tb:grow tb:flex tb:flex-col tb:gap-4'>
                        {pair.mode !== 'default' && (
                          <p className='tb:text-t12 tb:text-text-secondary'>{pair.mode}</p>
                        )}
                        <div className='tb:flex tb:gap-8 tb:items-center'>
                          <ValueSwatch
                            type='color'
                            css={pair.fg}
                          />
                          <code>{pair.text}</code>
                        </div>
                        <div className='tb:flex tb:gap-8 tb:items-center'>
                          <ValueSwatch
                            type='color'
                            css={pair.bg}
                          />
                          <code>{pair.background}</code>
                        </div>
                      </div>
                      <strong className='tb:text-danger-400 tb:text-tm16'>
                        {pair.ratio.toFixed(2)}∶1
                      </strong>
                    </div>
                  ))}
                </div>
              ) : (
                scope.summary && <p className='tb:text-t16'>{scope.summary}</p>
              )}
              {scope.changes && (
                <div>
                  {scope.changes.slice(0, 4).map((c, i) => (
                    <div
                      key={i}
                      className='tb:py-8 tb:border-b tb:border-secondary-200'
                    >
                      <strong>{c.id}</strong> {c.mode !== 'default' && c.mode}
                      <code className='tb:block'>
                        {c.before ?? '—'} → {c.after ?? '—'}
                      </code>
                    </div>
                  ))}
                </div>
              )}
              {(!suggestion || scope.target) && (
                <div className='tb:-mx-8 tb:flex tb:flex-col tb:gap-4'>
                  {start.rows.map(([Icon, q]) => (
                    <button
                      type='button'
                      key={q}
                      className='tb:flex tb:w-full tb:items-center tb:gap-12 tb:min-h-44 tb:rounded-12 tb:px-8 tb:py-8 tb:text-left tb:text-t16 tb:leading-[1.5] tb:enabled:hover:bg-secondary-100 tb:focus-visible:bg-secondary-100 tb:focus-visible:outline-2 tb:disabled:text-text-secondary'
                      disabled={!!draft?.trim()}
                      onClick={() => {
                        setPrompt(q);
                        focusInput();
                      }}
                    >
                      <Icon
                        aria-hidden
                        className='tb:size-20 tb:shrink-0 tb:text-primary-400'
                      />
                      {q}
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}
          {history.map((m, i) =>
            m.role === 'user' ? (
              <p
                key={i}
                className='tb:bg-secondary-100 tb:text-t16 tb:leading-[1.5] tb:self-end tb:max-w-[90%] tb:rounded-16 tb:px-14 tb:py-10 tb:whitespace-pre-wrap'
              >
                {m.content}
              </p>
            ) : (
              <div
                key={i}
                data-answer={i === history.length - 1 ? 'latest' : undefined}
              >
                <AssistantAnswer text={m.content} />
                {m.help && (
                  <Link
                    href={edit.helpHref + '#' + m.help.anchor}
                    onNavigate={close}
                    className='tb-link tb:mt-8 tb:inline-flex tb:items-center tb:gap-6 tb:text-t14'
                  >
                    <BookOpenIcon
                      aria-hidden
                      className='tb:size-16 tb:shrink-0'
                    />
                    {m.help.title}
                  </Link>
                )}
                {m.limited && (
                  <p className='tb:mt-8 tb:text-t12 tb:text-text-primary/70'>{t.partial}</p>
                )}
                <div className='tb:flex tb:items-center tb:mt-4 tb:gap-4'>
                  <CopyButton
                    value={m.content}
                    label={t.copy}
                    copiedLabel={t.copied}
                  />
                  {i === history.length - 1 &&
                    !busy &&
                    !failed &&
                    change?.index !== i &&
                    !changedScope && (
                      <>
                        <Tooltip content={t.again}>
                          <Button
                            size='xs'
                            theme='ghost'
                            color='secondary'
                            className='tb:w-auto!'
                            aria-label={t.again}
                            leftIcon={ArrowPathIcon}
                            onClick={() =>
                              void run('ai-chat', undefined, history[i - 1].content, true)
                            }
                          />
                        </Tooltip>
                        <Tooltip content={t.edit}>
                          <Button
                            size='xs'
                            theme='ghost'
                            color='secondary'
                            className='tb:w-auto!'
                            disabled={!!prompt.trim()}
                            aria-label={t.edit}
                            leftIcon={PencilSquareIcon}
                            onClick={() => {
                              setPrompt(history[i - 1].content);
                              focusInput();
                            }}
                          />
                        </Tooltip>
                      </>
                    )}
                </div>
                {change?.index === i && (
                  <section
                    data-edit-status=''
                    className='tb:mt-12 tb:flex tb:flex-col tb:items-start tb:gap-8 tb:rounded-16 tb:bg-secondary-50 tb:p-16'
                  >
                    <p
                      role='status'
                      tabIndex={-1}
                      className='tb:flex tb:items-center tb:gap-6 tb:text-tm14 tb:rounded-4 tb:focus-visible:outline-2 tb:focus-visible:outline-offset-2 tb:focus-visible:outline-primary-400'
                    >
                      <CheckCircleIcon
                        aria-hidden
                        className='tb:size-16 tb:text-success-400'
                      />
                      {change.receipt ? t.saved : t.undone}
                    </p>
                    <p className='tb:text-tm16'>
                      {change.item.id}{' '}
                      <span className='tb:text-t14 tb:text-text-primary/70'>
                        {change.item.mode ? modeTitle(change.item.mode, edit) : t.base}
                      </span>
                    </p>
                    <code className='tb:text-t14'>
                      {change.receipt ? change.item.before : change.item.value} →{' '}
                      {change.receipt ? change.item.value : change.item.before}
                    </code>
                    {undoStale ? (
                      <p className='tb:text-t14'>{t.undoChanged}</p>
                    ) : (
                      change.receipt && (
                        <Button
                          size='s'
                          theme='border'
                          aria-disabled={busy}
                          onClick={() => void run('ai-undo')}
                        >
                          {t.undo}
                        </Button>
                      )
                    )}
                  </section>
                )}
              </div>
            )
          )}
          {((pending && !regenerating) || (failed && !failed.regenerate)) && (
            <p className='tb:bg-secondary-100 tb:text-t16 tb:leading-[1.5] tb:self-end tb:max-w-[90%] tb:rounded-16 tb:px-14 tb:py-10 tb:whitespace-pre-wrap'>
              {pending || failed?.question}
            </p>
          )}
          {pending && (
            <p
              role='status'
              className='tb:flex tb:items-center tb:gap-8 tb:text-text-secondary'
            >
              <span
                aria-hidden
                className='tb:size-8 tb:rounded-full tb:bg-primary-300 tb:motion-safe:animate-[tb-chat-pulse_1.6s_ease-in-out_infinite]'
              />{' '}
              {t.waiting}
            </p>
          )}
          {failed && (
            <div className='tb:flex tb:flex-wrap tb:gap-8 tb:rounded-12 tb:bg-secondary-50 tb:p-12'>
              <p
                role='alert'
                className='tb:w-full'
              >
                {message}
              </p>
              <Button
                size='s'
                theme='border'
                disabled={failed.scope !== scope}
                onClick={() => void run('ai-chat', undefined, failed.question, failed.regenerate)}
              >
                {t.retry}
              </Button>
              <Button
                size='s'
                theme='ghost'
                disabled={!!prompt.trim()}
                onClick={() => {
                  setPrompt(failed.question);
                  setFailed(undefined);
                  setMessage('');
                  focusInput();
                }}
              >
                {t.edit}
              </Button>
            </div>
          )}

          {!changedScope && !pending && !failed && !!result?.suggestions.length && (
            <>
              {stale && (
                <div
                  role='alert'
                  className='tb:rounded-12 tb:bg-warning-50 tb:p-12 tb:text-t14'
                >
                  {t.expired}
                </div>
              )}
              {!stale &&
                result.suggestions.map((item, i) => {
                  if (review && review.item !== item) return null;
                  const plan = review?.plan;
                  const before = plan?.before ?? item.before;
                  return (
                    <section
                      key={i}
                      data-suggestion={i}
                      data-review={plan ? '' : undefined}
                      className='tb:flex tb:flex-col tb:gap-12 tb:rounded-16 tb:border tb:border-secondary-200 tb:p-16'
                    >
                      <header className='tb:flex tb:flex-wrap tb:items-baseline tb:gap-x-8 tb:gap-y-4'>
                        <h3 className='tb:min-w-0 tb:text-tm16'>{item.id}</h3>
                        <span className='tb:text-t14 tb:text-text-primary/70'>
                          {item.mode ? modeTitle(item.mode, edit) : t.base}
                        </span>
                      </header>
                      <div className='tb:grid tb:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] tb:gap-8 tb:rounded-12 tb:bg-secondary-100 tb:p-12'>
                        {[before, item.value].map((value, index) => (
                          <div
                            className={
                              index
                                ? 'tb:col-start-3 tb:row-start-1'
                                : 'tb:col-start-1 tb:row-start-1'
                            }
                            key={index}
                          >
                            <span className='tb:text-t12 tb:text-text-primary/70'>
                              {index ? t.after : t.before}
                            </span>
                            <div className='tb:flex tb:items-center tb:gap-6 tb:mt-4'>
                              {value && /^#[a-f0-9]{3,8}$/i.test(value) && (
                                <ValueSwatch
                                  type='color'
                                  css={value}
                                />
                              )}
                              <code className='tb:min-w-0 tb:text-tm14'>{value ?? '—'}</code>
                            </div>
                            {value && /^\d+(?:\.\d+)?(?:px|rem)$/.test(value) && (
                              <span
                                aria-hidden
                                className='tb:block tb:max-w-full tb:h-4 tb:rounded-full tb:mt-6 tb:bg-primary-300'
                                style={{ width: value }}
                              />
                            )}
                          </div>
                        ))}
                        <span
                          aria-hidden
                          className='tb:col-start-2 tb:row-start-1 tb:self-center tb:text-text-primary/70'
                        >
                          →
                        </span>
                      </div>
                      {!plan ? (
                        <Button
                          className='tb:w-auto! tb:self-start'
                          size='m'
                          theme='border'
                          aria-disabled={busy}
                          onClick={() => void run('ai-review', item)}
                        >
                          {t.preview}
                        </Button>
                      ) : (
                        <>
                          <details className='tb:text-t14'>
                            <summary className='tb:cursor-pointer'>
                              {t.details} ({plan.changes.length})
                            </summary>
                            {plan.changes.map((c, i) => (
                              <p
                                key={i}
                                className='tb:mt-8'
                              >
                                <strong>{c.id}</strong> {c.mode !== 'default' && c.mode}
                                <code className='tb:block'>
                                  {c.before?.css} → {c.after?.css}
                                </code>
                              </p>
                            ))}
                          </details>

                          {!plan.findings.length && (
                            <p className='tb:text-t14 tb:text-text-primary/70'>{t.none}</p>
                          )}
                          {plan.findings.map((f, i) => (
                            <p
                              key={i}
                              className='tb:grid tb:text-t14 tb:grid-cols-[minmax(0,1fr)_auto] tb:items-center tb:gap-x-8 tb:gap-y-4'
                            >
                              <span className='tb:text-tm14'>
                                {f.kind === 'text' || f.kind === 'nonText' ? t.contrast : f.kind}
                              </span>
                              <span
                                className={
                                  f.status === 'new'
                                    ? 'tb:text-danger-400'
                                    : f.status === 'resolved' && f.after?.level !== 'info'
                                      ? 'tb:text-success-400'
                                      : 'tb:text-text-secondary'
                                }
                              >
                                {f.status === 'new'
                                  ? t.new
                                  : f.status === 'existing'
                                    ? t.remaining
                                    : f.status === 'resolved'
                                      ? f.after?.level === 'info'
                                        ? t.remaining
                                        : t.resolved
                                      : t.uncompared}
                              </span>
                              <span className='tb:text-t12 tb:text-text-secondary'>
                                {f.tokens.join(' / ')} {f.mode !== 'default' && f.mode}
                              </span>
                              {f.before?.value !== undefined && f.after?.value !== undefined && (
                                <span className='tb:text-tm14 tb:tabular-nums tb:whitespace-nowrap'>
                                  {f.before.value.toFixed(2)}
                                  {['text', 'nonText'].includes(f.kind) && '∶1'} →{' '}
                                  {f.after.value.toFixed(2)}
                                  {['text', 'nonText'].includes(f.kind) && '∶1'}
                                </span>
                              )}
                            </p>
                          ))}
                          <code className='tb:text-t12 tb:text-text-primary/70'>{plan.source}</code>
                          <div className='tb:flex tb:flex-wrap tb:gap-8'>
                            <Button
                              className='tb:w-full! tb:min-[370px]:w-auto!'
                              size='m'
                              aria-disabled={busy}
                              onClick={() => void run('ai-apply')}
                            >
                              {t.apply}
                            </Button>
                            <Button
                              className='tb:w-full! tb:min-[370px]:w-auto!'
                              size='m'
                              theme='border'
                              disabled={busy}
                              onClick={() => {
                                cardFocus.current = '[data-suggestion="' + i + '"] button';
                                setReview(undefined);
                              }}
                            >
                              {t.cancel}
                            </Button>
                          </div>
                        </>
                      )}
                    </section>
                  );
                })}
            </>
          )}
        </div>

        <footer className='tb:relative tb:shrink-0 tb:flex tb:flex-col tb:gap-8 tb:px-16 tb:desktop:px-24 tb:pb-[max(16px,env(safe-area-inset-bottom))] tb:pt-8'>
          {!failed && message && !(stale && message === t.changed) && (
            <p role='status'>{message}</p>
          )}
          {staleEffort ? (
            <p
              role='alert'
              className='tb:text-t14'
            >
              {t.changedEffort}
            </p>
          ) : choice.confirm ? (
            <div
              role='status'
              className='tb:flex tb:items-center tb:gap-8 tb:text-t14'
            >
              <span className='tb:min-w-0 tb:flex-1'>
                {choice.effort ? t.effortLabel[choice.effort] : t.noControl}
              </span>
              <Button
                size='s'
                theme='light'
                className='tb:w-auto!'
                onClick={() => {
                  setOverride({ ...choice, confirm: false });
                  focusInput();
                }}
              >
                {t.confirmEffort}
              </Button>
            </div>
          ) : (
            status.company === 'mistral' &&
            choice.effort === 'none' && <p className='tb:text-t12'>{t.minimalThinking}</p>
          )}
          {scopeName && (
            <div className='tb:flex tb:items-center tb:gap-4 tb:self-start tb:max-w-full tb:rounded-8 tb:bg-secondary-50 tb:pl-10 tb:text-t12'>
              <span className='tb:truncate'>{scopeName}</span>
              <Tooltip content={t.dismiss}>
                <Button
                  size='xs'
                  className='tb:w-auto!'
                  theme='ghost'
                  color='secondary'
                  aria-label={t.dismiss}
                  leftIcon={XMarkIcon}
                  onClick={() => {
                    clearScope();
                    if (draft === undefined) setPrompt('');
                  }}
                  disabled={busy}
                />
              </Tooltip>
            </div>
          )}
          <div className='tb:flex tb:flex-col tb:gap-4 tb-chat-input tb:rounded-16 tb:bg-secondary-100 tb:pl-8 tb:pt-8 tb:pr-6 tb:pb-6 tb:has-[textarea:focus]:outline-1 tb:has-[textarea:focus]:outline-primary-300'>
            <textarea
              rows={1}
              aria-invalid={excess > 0}
              aria-describedby={excess > 0 ? 'tb-chat-limit' : undefined}
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
              onKeyDown={(e) => {
                if (
                  e.key === 'Enter' &&
                  !e.shiftKey &&
                  !e.nativeEvent.isComposing &&
                  !busy &&
                  prompt.trim()
                ) {
                  e.preventDefault();
                  if (excess <= 0) void run('ai-chat');
                }
              }}
              className='tb:w-full tb:resize-none tb:[field-sizing:content] tb:min-h-[1lh] tb:max-h-[max(1lh,round(down,25cqh,1lh))] tb:px-8 tb:my-8 tb:text-t16 tb:leading-[1.5] tb:caret-primary-400 tb:outline-none tb:bg-transparent'
              placeholder={t.question}
              aria-label={t.question}
            />
            {excess > 0 && (
              <p
                id='tb-chat-limit'
                role='alert'
                className='tb:px-8 tb:text-t12 tb:text-danger-400'
              >
                {t.overflow(excess)}
              </p>
            )}
            <div className='tb:relative tb:flex tb:items-center tb:justify-between tb:gap-4'>
              <ChatPicker
                status={status}
                choice={choice}
                disabled={busy || !opened || !status.ready}
                choose={setOverride}
              />
              <Tooltip
                disabled={!pending && !prompt.trim()}
                content={pending ? t.stop : t.send}
              >
                <Button
                  className='tb:size-36! tb:p-0! tb:shrink-0 tb:rounded-full!'
                  leftIconClassName='tb:size-20!'
                  size='m'
                  aria-label={pending ? t.stop : t.send}
                  leftIcon={pending ? StopIcon : ArrowUpIcon}
                  disabled={
                    !pending &&
                    (busy || !prompt.trim() || excess > 0 || choice.confirm || staleEffort)
                  }
                  onClick={() => (pending ? controller.current?.abort() : void run('ai-chat'))}
                />
              </Tooltip>
            </div>
          </div>
        </footer>
      </div>
    </dialog>
  );
}
