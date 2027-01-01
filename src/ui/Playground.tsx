'use client';

import { ChevronDownIcon, Squares2X2Icon } from '@heroicons/react/20/solid';
import { Button, Checkbox, Select } from '@prosazhin/pbcomponents';
import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { contrastRatio } from '../core/contrast.ts';
import type { Messages } from '../i18n.ts';
import type { ImpactView } from '../core/impact-view.ts';
import CopyButton from './CopyButton.tsx';
import { Label } from './form-parts.tsx';

type Data = NonNullable<ImpactView['playground']>;

const buttonLabels: Record<string, [string, string]> = {
  ru: ['Сохранить', 'Сохранить изменения и продолжить'],
  en: ['Save', 'Save changes and continue'],
  de: ['Speichern', 'Änderungen speichern und fortfahren'],
  es: ['Guardar', 'Guardar cambios y continuar'],
  fr: ['Enregistrer', 'Enregistrer les modifications et continuer'],
  pt: ['Salvar', 'Salvar alterações e continuar'],
  zh: ['保存', '保存更改并继续'],
};

function Preview({
  variables,
  title,
  mode,
  state,
  text,
  width,
  url,
  lang,
  labels: t,
}: {
  variables?: Record<string, string>;
  title: string;
  mode: string;
  state: string;
  text: string;
  width: number;
  url?: string;
  lang: string;
  labels: Messages['impact'];
}) {
  const frame = useRef<HTMLIFrameElement>(null);
  const [body, setBody] = useState<HTMLElement>();
  const [applied, setApplied] = useState<Record<string, string>>();
  const [clipped, setClipped] = useState(false);
  const [scrollable, setScrollable] = useState(false);
  useEffect(() => {
    const el = frame.current;
    const container = el?.parentElement;
    if (!el || !container) return;
    const button = body?.querySelector('button');
    const observer = new ResizeObserver(() => {
      setScrollable(el.offsetWidth > container.clientWidth + 1);
      if (button) {
        const rect = button.getBoundingClientRect();
        setClipped(
          rect.left < 0 ||
            rect.right > el.clientWidth + 1 ||
            [button, ...button.querySelectorAll('span')].some(
              (item) => item.clientWidth > 0 && item.scrollWidth > item.clientWidth + 1
            )
        );
      }
    });
    observer.observe(container);
    observer.observe(el);
    if (button) observer.observe(button);
    return () => observer.disconnect();
  }, [body, state, text, variables]);
  const ready = applied === variables;
  useEffect(() => {
    const el = frame.current;
    if (!el || !variables) return;
    if (url) {
      const origin = new URL(url).origin;
      let id: string;
      let timer: ReturnType<typeof setTimeout>;
      let delay: number;
      const send = () => {
        el.contentWindow?.postMessage({ type: 'tokenbook:preview', id, mode, variables }, origin);
        if (delay <= 4000) timer = setTimeout(send, delay);
        delay *= 2;
      };
      const start = () => {
        clearTimeout(timer);
        delay = 250;
        setApplied(undefined);
        id = crypto.randomUUID();
        send();
      };
      const receive = (e: MessageEvent) => {
        if (
          e.source === el.contentWindow &&
          e.origin === origin &&
          e.data?.type === 'tokenbook:applied' &&
          e.data.id === id &&
          e.data.mode === mode
        ) {
          clearTimeout(timer);
          setApplied(variables);
        }
      };
      window.addEventListener('message', receive);
      el.addEventListener('load', start);
      start();
      return () => {
        window.removeEventListener('message', receive);
        clearTimeout(timer);
        el.removeEventListener('load', start);
      };
    }
    const doc = el.contentDocument;
    if (!doc) return;
    const root = doc.documentElement;
    root.dataset.theme = mode;
    root.lang = lang;
    root.removeAttribute('style');
    for (const [key, value] of Object.entries(variables)) {
      if (key.startsWith('--color-')) root.style.setProperty('--theme-' + key.slice(2), value);
      if (key.startsWith('--rounded-'))
        root.style.setProperty('--pbc-radius-' + key.slice(10), value);
      if (key.startsWith('--size-')) root.style.setProperty('--pbc-spacing-' + key.slice(7), value);
    }
    if (!doc.head.childElementCount) {
      for (const node of document.querySelectorAll('link[rel="stylesheet"],style'))
        doc.head.append(node.cloneNode(true));
    }
    doc.body.className = 'tb-root';
    doc.body.style.cssText =
      'display:grid;place-items:center;padding:20px;min-height:100vh;margin:0';
    const render = requestAnimationFrame(() => setBody(doc.body));
    return () => cancelAnimationFrame(render);
  }, [variables, mode, url, lang]);
  const ratio =
    variables &&
    !url &&
    state === 'normal' &&
    variables['--color-text-contrast'] &&
    variables['--color-primary-300']
      ? contrastRatio(
          variables['--color-text-contrast'],
          variables['--color-primary-300'],
          variables['--color-basic-0']
        )
      : null;
  return (
    <section className='tb:min-w-0 tb:overflow-hidden tb:rounded-12 tb:border tb:border-secondary-200'>
      <div className='tb:flex tb:flex-wrap tb:items-center tb:justify-between tb:gap-8 tb:border-b tb:border-secondary-200 tb:bg-secondary-50 tb:px-12 tb:py-10'>
        <h3 className='tb:text-tm14 tb:wrap-anywhere'>{title}</h3>
        {typeof ratio === 'number' && (
          <span
            className={
              ratio < 4.5 ? 'tb:text-tm12 tb:text-danger-400' : 'tb:text-t12 tb:text-text-secondary'
            }
          >
            {t.contrast} {ratio.toFixed(2)}∶1
          </span>
        )}
      </div>
      {!variables ? (
        <p className='tb:p-16'>{t.noMode}</p>
      ) : (
        <>
          <div
            className='tb:overflow-x-auto'
            tabIndex={scrollable ? 0 : undefined}
            aria-label={scrollable ? title : undefined}
            role={scrollable ? 'region' : undefined}
          >
            <iframe
              ref={frame}
              data-verified={url ? ready : !!body}
              data-kind={url ? 'page' : 'button'}
              title={title}
              src={url}
              referrerPolicy='no-referrer'
              className='tb:mx-auto tb:block tb:border-0'
              style={{ width: width || '100%', height: url ? 440 : 128 }}
            />
          </div>
          {scrollable && !clipped && (
            <p className='tb:px-12 tb:py-8 tb:text-t12 tb:text-text-secondary'>{t.scroll}</p>
          )}
          {!url && clipped && (
            <p
              role='status'
              className='tb:px-12 tb:py-8 tb:text-tm14 tb:bg-danger-50 tb:text-danger-400'
            >
              {t.clipped}
            </p>
          )}
          {url && !ready && <p className='tb:p-12 tb:text-t12'>{t.unverified}</p>}
          {!url &&
            body &&
            createPortal(
              <Button
                key={state}
                disabled={state === 'disabled'}
                loading={state === 'loading'}
              >
                {text}
              </Button>,
              body
            )}
        </>
      )}
    </section>
  );
}

export default function Playground({
  data,
  labels: t,
  site,
  language,
  base,
  stale,
}: {
  stale: boolean;
  data: Data;
  labels: Messages['impact'];
  site: Pick<Messages, 'theme' | 'light' | 'dark' | 'before' | 'after'>;
  language: string;
  base: string;
}) {
  const [params] = useState(
    () => new URLSearchParams(typeof window === 'undefined' ? '' : window.location.search)
  );
  const [open, setOpen] = useState(params.get('preview') === '1');
  const [selected, setSelected] = useState(params.get('example') ?? '');
  const [theme, setTheme] = useState(params.get('mode') ?? '');
  const [state, setState] = useState(
    ['loading', 'disabled'].includes(params.get('state') ?? '') ? params.get('state')! : 'normal'
  );
  const [width, setWidth] = useState(
    ['320', '768', '1280'].includes(params.get('width') ?? '') ? params.get('width')! : '0'
  );
  const [long, setLong] = useState(params.has('long'));
  const [locale, setLocale] = useState(params.get('previewLang') ?? language);
  const previewLanguage = Object.hasOwn(buttonLabels, locale) ? locale : 'en';
  const examples = [
    ...(data.button ? [{ value: 'button', display: 'pbcomponents Button' }] : []),
    ...data.pages.map((page) => ({ value: page.url, display: page.title })),
  ];
  const modes = [...new Set(data.versions.flatMap((version) => Object.keys(version)))].map(
    (value) => ({
      value,
      display:
        value === 'light'
          ? site.light
          : value === 'dark'
            ? site.dark
            : value === 'default'
              ? t.defaultMode
              : value,
    })
  );
  if (!examples.length || !modes.length) return null;
  const mode = modes.find((item) => item.value === theme) ?? modes[0];
  const item = examples.find((example) => example.value === selected) ?? examples[0];
  const text = buttonLabels[previewLanguage][long ? 1 : 0];
  const states = [
    { value: 'normal', display: t.normal },
    { value: 'disabled', display: t.disabled },
    { value: 'loading', display: t.pending },
  ];
  const widths = ['0', '320', '768', '1280'].map((value) => ({
    value,
    display: value === '0' ? t.fit : value + ' px',
  }));
  const languages = Object.keys(buttonLabels).map((value) => ({
    value,
    display: value.toUpperCase(),
  }));
  const builtin = item.value === 'button';
  const fourControls = builtin && examples.length > 1 !== modes.length > 1;
  const query = new URLSearchParams({
    preview: '1',
    base: data.sha,
    example: item.value,
    mode: mode.value,
    width,
    ...(builtin ? { state, previewLang: previewLanguage, ...(long ? { long: '1' } : {}) } : {}),
  });
  const link =
    typeof window === 'undefined'
      ? ''
      : window.location.origin + window.location.pathname + '?' + query;

  return (
    <details
      open={open}
      data-playground
      data-revision={data.revision}
      data-base={data.sha}
      data-ref={base}
      data-stale={stale}
      id='playground'
      data-lang={builtin ? previewLanguage : undefined}
      data-long={builtin ? String(long) : undefined}
      data-mode={mode.value}
      data-state={builtin ? state : undefined}
      data-example={item.value}
      data-width={width}
      onToggle={(event) => setOpen(event.currentTarget.open)}
      className='tb:group tb:rounded-12 tb:border tb:border-secondary-200 tb:px-16 tb:open:pb-16'
    >
      <summary className='tb:flex tb:items-center tb:gap-10 tb:py-12 tb:cursor-pointer tb:list-none tb:text-tm14'>
        <Squares2X2Icon className='tb:size-20 tb:text-primary-300 tb:shrink-0' />
        {t.examples}
        <ChevronDownIcon className='tb:ml-auto tb:size-16 tb:shrink-0 tb:group-open:rotate-180 tb:text-text-secondary' />
      </summary>
      {stale && <p role='status'>{t.refresh}</p>}
      {examples.length === 1 && (
        <div className='tb:text-t12 tb:text-text-secondary tb:mb-8 tb:wrap-anywhere'>
          {item.display}
        </div>
      )}
      <div className='tb:mt-4 tb:grid tb:gap-12 tb:grid-cols-[repeat(auto-fit,minmax(min(100%,336px),1fr))]'>
        {open &&
          data.versions.map((version, i) => (
            <Preview
              key={item.value + i + mode.value}
              title={i ? site.after : site.before}
              variables={version[mode.value]}
              mode={mode.value}
              state={state}
              text={text}
              width={Number(width)}
              url={builtin ? undefined : item.value}
              lang={previewLanguage}
              labels={t}
            />
          ))}
      </div>
      <div
        data-preview-controls
        className={
          'tb:mt-16 tb:grid tb:grid-cols-2 tb:items-end tb:gap-12 ' +
          (fourControls
            ? 'tb:@min-[640px]:grid-cols-[minmax(0,2fr)_minmax(0,1.3fr)_minmax(0,1.5fr)_minmax(0,1fr)]'
            : 'tb:@min-[640px]:grid-cols-6')
        }
      >
        {[
          {
            label: t.example,
            options: examples,
            value: item.value,
            change: setSelected,
          },
          { label: site.theme, options: modes, value: mode.value, change: setTheme },
          { label: t.width, options: widths, value: width, change: setWidth },
          ...(builtin
            ? [
                {
                  label: t.state,
                  options: states,
                  value: state,
                  change: setState,
                },
                {
                  label: t.language,
                  options: languages,
                  value: previewLanguage,
                  change: setLocale,
                },
              ]
            : []),
        ]
          .filter(({ options }) => options.length > 1)
          .map(({ label, options, value, change }) => (
            <div
              key={label}
              className={
                fourControls
                  ? options === examples || options === modes || options === widths
                    ? 'tb:col-span-2 tb:min-w-0 tb:@min-[640px]:col-span-1'
                    : 'tb:min-w-0'
                  : options === examples || options === modes
                    ? examples.length > 1 && modes.length > 1
                      ? 'tb:col-span-2 tb:min-w-0 tb:@min-[640px]:col-span-3'
                      : 'tb:col-span-2 tb:min-w-0 tb:@min-[640px]:col-span-6'
                    : !builtin
                      ? 'tb:min-w-0 tb:col-span-full'
                      : options === widths
                        ? 'tb:min-w-0 tb:col-span-2'
                        : 'tb:min-w-0 tb:@min-[640px]:col-span-2'
              }
            >
              <Label text={label}>
                <Select
                  size='s'
                  options={options}
                  value={options.find((o) => o.value === value)}
                  onChange={(o) => change(o?.value ?? value)}
                />
              </Label>
            </div>
          ))}
      </div>
      <div className='tb:mt-8 tb:flex tb:items-center tb:justify-between tb:gap-8'>
        {builtin && (
          <div className='tb:py-8'>
            <Checkbox
              size='s'
              checked={long}
              onChange={setLong}
            >
              {t.long}
            </Checkbox>
          </div>
        )}

        <div className='tb:ml-auto tb:py-8'>
          <CopyButton
            value={link}
            label={t.copy}
            copiedLabel={t.copied}
            theme='border'
          />
        </div>
      </div>
      {builtin &&
        data.versions.some(
          (version) =>
            !version[mode.value]?.['--color-primary-300'] ||
            !version[mode.value]?.['--color-text-contrast']
        ) && (
          <p
            role='status'
            className='tb:mt-12 tb:text-t14'
          >
            {t.missingColors}
          </p>
        )}
      <p className='tb:mt-8 tb:text-t12 tb:text-text-secondary'>{t.coverage}</p>
    </details>
  );
}
