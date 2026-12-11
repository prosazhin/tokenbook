'use client';

import { ArrowDownTrayIcon, ArrowUpTrayIcon, TrashIcon } from '@heroicons/react/16/solid';
import { Button, Input, Select, Textarea, Tooltip } from '@prosazhin/pbcomponents';
import clsx from 'clsx';
import { useRouter } from 'next/navigation';
import { useRef, useState, type ReactNode } from 'react';
import {
  AUDIT_CHECKS,
  BASE_PATH,
  CONTEXT_FILES,
  CONTEXT_PARTS,
  GENERATE_FORMATS,
  MCP_TOOLS,
  SITE_BLOCKS,
  CARD_BLOCKS,
} from '../core/features.ts';
import type { FigmaStatus } from '../core/import.ts';
import type { Settings } from '../core/settings.ts';
import type { Locale, PublishConfig } from '../core/types.ts';
import { languageName } from '../i18n-custom.ts';
import { BUILT_IN_LOCALES, BUNDLED_LOCALES } from '../i18n-locales.ts';
import { getEditMessages } from '../i18n-edit.ts';
import { editRequest, EditRequestError } from './edit-request.ts';
import { useEdit } from './EditContext.tsx';
import { useClientText } from './ClientText.tsx';
import FileDrop from './FileDrop.tsx';
import ItemList from './ItemList.tsx';
import {
  Cell,
  ExperimentalBadge,
  Label,
  LabelGroup,
  GenerateFields,
  KeyStatus,
  OptionCard,
  OptionGrid,
} from './form-parts.tsx';
import type { SettingsTab } from './settings-tabs.ts';

interface SettingsFormProps {
  settings: Settings;
  /** Импорт токенов: отдельная форма, стоит в блоке «Импорт». */
  importForm?: ReactNode;
  /** Разделы токенов: их можно не публиковать. */
  sections: { id: string; title: string; count: number }[];
  figma: FigmaStatus;
}

/** Встроенные языки; свои приходят из `form.translations`. */
const LOCALES: Locale[] = [...BUILT_IN_LOCALES, ...BUNDLED_LOCALES];

/** Запятая внутри {a,b} — часть глоба, а не разделитель. */
const splitGlobs = (value: string) => value.split(/,(?![^{}]*\})/).map((item) => item.trim());

type Notice = { text: string; error?: boolean } | null;

/**
 * Блок формы на общей странице настроек: один заголовок с якорем (меню ведёт сюда), пояснение и поля.
 * Внутри блока своих заголовков нет — только подписи полей.
 */
const Part = ({
  id,
  title,
  hint,
  badge,
  children,
}: {
  id: SettingsTab;
  title: string;
  hint?: string;
  badge?: string;
  children: ReactNode;
}) => (
  <section
    id={id}
    className='tb:border-secondary-200 tb:flex tb:scroll-mt-(--tb-top) tb:flex-col tb:gap-y-20 tb:border-t tb:pt-32 tb:first:border-t-0 tb:first:pt-0'
  >
    <div className='tb:flex tb:max-w-680 tb:flex-col tb:gap-y-4'>
      <div className='tb:flex tb:flex-wrap tb:items-center tb:gap-x-8 tb:gap-y-4'>
        <h2 className='tb:text-h20 tb:text-text-primary'>{title}</h2>
        {badge && <ExperimentalBadge label={badge} />}
      </div>
      {hint && <p className='tb:text-t14 tb:text-text-secondary'>{hint}</p>}
    </div>
    <div className='tb:flex tb:min-w-0 tb:flex-col tb:gap-y-20'>{children}</div>
  </section>
);

const SettingsForm = ({ settings, sections, figma, importForm }: SettingsFormProps) => {
  const edit = useEdit();
  const { audit } = useClientText();
  const router = useRouter();
  const [form, setForm] = useState(settings);
  const [original, setOriginal] = useState(settings);
  const [message, setMessage] = useState<Notice>(null);
  const [busy, setBusy] = useState(false);
  const [fileKey, setFileKey] = useState(figma.fileKey);
  const [logos, setLogos] = useState<{ logo?: string; logoDark?: string }>({});
  const [logoMessage, setLogoMessage] = useState<string | null>(null);
  const [newCode, setNewCode] = useState('');
  const [newName, setNewName] = useState('');
  const [langBusy, setLangBusy] = useState<'upload' | null>(null);
  const [langMessage, setLangMessage] = useState<Notice>(null);
  const translationInput = useRef<HTMLInputElement | null>(null);
  if (!edit) return null;
  const t = getEditMessages(edit).settingsPage;
  const importText = getEditMessages(edit).importPage;
  const tabs = getEditMessages(edit).settingsTabs;
  const formDirty = JSON.stringify(form) !== JSON.stringify(original);
  const figmaDirty = fileKey !== figma.fileKey;
  const dirty = formDirty || figmaDirty;

  const patch = (next: Partial<Settings>) => {
    setForm({ ...form, ...next });
    setMessage(null);
  };
  const setHidden = (id: string, published: boolean) =>
    patch({ hidden: published ? form.hidden.filter((item) => item !== id) : [...form.hidden, id] });
  /** Переключатель из карты «ключ → включено» (`audit`, `site`, `mcpTools`). */
  const flag = <K extends 'audit' | 'site' | 'card' | 'mcpTools'>(
    group: K,
    key: keyof Settings[K],
    on: boolean
  ) => patch({ [group]: { ...form[group], [key]: on } } as Partial<Settings>);
  const save = async () => {
    const basePath = form.basePath?.trim();
    if (formDirty && basePath && !BASE_PATH.test(basePath)) {
      setMessage({ text: t.basePathInvalid, error: true });
      return;
    }
    setBusy(true);
    try {
      if (formDirty) {
        const saved = await editRequest<{ settings: Settings }>(edit.endpoint, {
          action: 'settings',
          settings: form,
          expected: original,
        });
        setOriginal(saved.settings);
        setForm((current) => (current === form ? saved.settings : current));
      }
      if (figmaDirty) {
        await editRequest(edit.endpoint, {
          action: 'figma',
          fileKey,
        });
      }
      setMessage({ text: t.saved });
      router.refresh();
    } catch (error) {
      setMessage({
        text:
          error instanceof EditRequestError && error.status === 409
            ? t.conflict
            : (error as Error).message,
        error: true,
      });
    } finally {
      setBusy(false);
    }
  };

  /** Файл логотипа уходит на сервер режима правки и ложится рядом с конфигом; в конфиг путь попадёт по «Сохранить». */
  const uploadLogo = async (key: 'logo' | 'logoDark', file?: File) => {
    if (!file) return;
    setLogoMessage(null);
    try {
      const url = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result));
        reader.onerror = () => reject(reader.error);
        reader.readAsDataURL(file);
      });
      const data = await editRequest<{ path: string }>(edit.endpoint, {
        action: 'logo',
        variant: key === 'logo' ? 'light' : 'dark',
        name: file.name,
        data: url.slice(url.indexOf(',') + 1),
      });
      setLogos({ ...logos, [key]: url });
      patch({ brand: { ...form.brand, [key]: data.path } });
    } catch (error) {
      setLogoMessage((error as Error).message);
    }
  };

  const allLocales = [...new Set([...LOCALES, ...Object.keys(form.translations)])];
  const nameOf = (code: string) => languageName(code, t.languageNames, code);

  /** Новый язык подключается к форме: файл уже на диске, в конфиг он попадёт по «Сохранить». */
  const addLanguage = (code: string, path: string) =>
    patch({
      translations: { ...form.translations, [code]: path },
      locales: form.locales.includes(code) ? form.locales : [...form.locales, code],
    });
  const removeLanguage = (code: string) =>
    patch({
      translations: Object.fromEntries(
        Object.entries(form.translations).filter(([item]) => item !== code)
      ),
      locales: form.locales.filter((item) => item !== code),
      locale: form.locale === code ? 'en' : form.locale,
    });

  /** Шаблон (все английские строки) или файл языка с уже сделанным переводом — одним JSON. */
  const downloadTranslation = async (code: string) => {
    setLangMessage(null);
    try {
      const data = await editRequest<{
        template: Record<string, string>;
        translation: Record<string, string>;
      }>(edit.endpoint, undefined, { translation: code });
      const blob = new Blob(
        [`${JSON.stringify({ ...data.template, ...data.translation }, null, 2)}\n`],
        { type: 'application/json' }
      );
      const link = document.createElement('a');
      link.href = URL.createObjectURL(blob);
      link.download = `tokenbook-${code || 'template'}.json`;
      link.click();
      URL.revokeObjectURL(link.href);
    } catch (error) {
      setLangMessage({ text: (error as Error).message, error: true });
    }
  };

  const sendTranslation = async (body: Record<string, unknown>, kind: 'upload', code: string) => {
    setLangBusy(kind);
    setLangMessage(null);
    try {
      const data = await editRequest<{ path: string; done: number; total: number }>(
        edit.endpoint,
        body
      );
      addLanguage(code, data.path);
      setLangMessage({ text: t.languageSaved(data.done, data.total) });
      setNewCode('');
      setNewName('');
    } catch (error) {
      setLangMessage({ text: (error as Error).message, error: true });
    } finally {
      setLangBusy(null);
    }
  };

  const uploadTranslation = async (file?: File) => {
    const code = newCode.trim();
    if (!file) return;
    if (!code) {
      setLangMessage({ text: t.languageNeedCode, error: true });
      return;
    }
    try {
      const strings = JSON.parse(await file.text()) as unknown;
      await sendTranslation({ action: 'translation', code, strings }, 'upload', code);
    } catch (error) {
      setLangMessage({ text: (error as Error).message, error: true });
    }
  };

  const pages: { id: keyof PublishConfig; title: string }[] = [
    { id: 'rules', title: t.pageRules },
    { id: 'changelog', title: t.pageChangelog },
    { id: 'agents', title: t.pageAgents },
    { id: 'css', title: t.pageCss },
    { id: 'audit', title: t.pageAudit },
  ];

  const removeButton = (onClick: () => void) => (
    <Tooltip content={t.remove}>
      <Button
        size='s'
        color='secondary'
        theme='border'
        leftIcon={TrashIcon}
        aria-label={t.remove}
        onClick={onClick}
        className='tb:w-auto!'
      />
    </Tooltip>
  );

  /** Подпись блока в меню и на странице — одна строка из `settingsTabs`. */
  const part = (id: SettingsTab) => ({ id, title: tabs[id] });

  return (
    <div className='tb:flex tb:flex-col tb:gap-y-32'>
      <Part {...part('project')}>
        <Label text={t.name}>
          <Input size='m'>
            <Input.Control
              value={form.title}
              onChange={(title) => patch({ title })}
            />
          </Input>
        </Label>
        <Label text={t.description}>
          <Textarea
            value={form.description}
            onChange={(description) => patch({ description })}
            rows={3}
          />
        </Label>
        <Label
          text={t.basePath}
          description={t.basePathHint}
        >
          <Input size='m'>
            <Input.Control
              value={form.basePath ?? ''}
              placeholder='/docs'
              onChange={(basePath) => patch({ basePath })}
              onBlur={() => {
                const basePath = form.basePath?.trim();
                if (basePath !== form.basePath) patch({ basePath });
              }}
            />
          </Input>
        </Label>
        <div className='tb:flex tb:flex-col tb:gap-y-8'>
          <div className='tb:sm-min:grid-cols-2 tb:grid tb:grid-cols-1 tb:gap-16'>
            {(['logo', 'logoDark'] as const).map((key) => (
              <FileDrop
                key={key}
                title={key === 'logo' ? t.brandLogo : t.brandLogoDark}
                drop={t.brandDrop}
                limits={t.brandLogoHint}
                accept='.svg,.png,.jpg,.jpeg,.webp,.gif'
                path={form.brand[key]}
                preview={logos[key]}
                dark={key === 'logoDark'}
                onFiles={([file]) => void uploadLogo(key, file)}
                remove={removeButton(() => {
                  setLogos({ ...logos, [key]: undefined });
                  patch({ brand: { ...form.brand, [key]: '' } });
                })}
              />
            ))}
          </div>
          {logoMessage && (
            <span
              role='alert'
              className='tb:text-t12 tb:text-danger-300'
            >
              {logoMessage}
            </span>
          )}
        </div>
        <LabelGroup text={t.links}>
          <ItemList
            items={form.links}
            onChange={(links) => patch({ links })}
            title={(link) => link.title}
            hint={(link) => link.url}
            newItem={{ title: '', url: '' }}
            isHidden={(link) => Boolean(link.hidden)}
            setHidden={(link, hidden) => ({ ...link, hidden })}
            fields={[
              {
                label: t.linkTitle,
                get: (link) => link.title,
                set: (link, title) => ({ ...link, title }),
              },
              {
                label: t.linkUrl,
                placeholder: 'https://',
                get: (link) => link.url,
                set: (link, url) => ({ ...link, url }),
              },
            ]}
            labels={{
              add: t.addLink,
              edit: t.editLink,
              remove: t.remove,
              removeAsk: t.removeAsk,
              hide: t.linkHide,
              show: t.linkShow,
              save: t.save,
              cancel: t.cancel,
              empty: t.noLinks,
            }}
          />
        </LabelGroup>
      </Part>

      <Part
        {...part('languages')}
        hint={t.customLanguagesHint}
      >
        <Label text={t.defaultLanguage}>
          <Select
            size='m'
            options={allLocales.map((locale) => ({
              display: nameOf(locale),
              value: locale,
            }))}
            value={{ display: nameOf(form.locale), value: form.locale }}
            onChange={(option) => {
              const locale = option?.value;
              if (!locale) return;
              patch({
                locale,
                locales: form.locales.includes(locale) ? form.locales : [...form.locales, locale],
              });
            }}
          />
        </Label>
        <LabelGroup text={t.enabledLanguages}>
          <OptionGrid columns={3}>
            {allLocales.map((locale) => (
              <OptionCard
                key={locale}
                title={nameOf(locale)}
                description={
                  form.translations[locale] ? (
                    <span className='tb:flex tb:items-center tb:gap-x-8'>
                      <code>{locale}</code>
                      <button
                        type='button'
                        className='tb-link tb:text-t12'
                        onClick={(event) => {
                          event.preventDefault();
                          void downloadTranslation(locale);
                        }}
                      >
                        {t.languageDownload}
                      </button>
                      <button
                        type='button'
                        className='tb-link tb:text-t12'
                        onClick={(event) => {
                          event.preventDefault();
                          removeLanguage(locale);
                        }}
                      >
                        {t.remove}
                      </button>
                    </span>
                  ) : (
                    <code>{locale}</code>
                  )
                }
                checked={form.locales.includes(locale)}
                disabled={locale === form.locale}
                onChange={(on) =>
                  patch({
                    locales: allLocales.filter((code) =>
                      code === locale ? on : form.locales.includes(code)
                    ),
                  })
                }
              />
            ))}
          </OptionGrid>
        </LabelGroup>
        <div className='tb:flex tb:flex-col tb:gap-y-8'>
          <div className='tb:flex tb:flex-wrap tb:gap-8'>
            <Cell>
              <Label text={t.languageCode}>
                <Input size='m'>
                  <Input.Control
                    value={newCode}
                    onChange={setNewCode}
                  />
                </Input>
              </Label>
            </Cell>
            <Cell>
              <Label text={t.languageTitle}>
                <Input size='m'>
                  <Input.Control
                    value={newName}
                    onChange={setNewName}
                  />
                </Input>
              </Label>
            </Cell>
          </div>
          <div className='tb:flex tb:flex-wrap tb:items-center tb:gap-8'>
            <input
              ref={translationInput}
              type='file'
              accept='.json,application/json'
              className='tb:sr-only'
              tabIndex={-1}
              onChange={(event) => {
                void uploadTranslation(event.target.files?.[0]);
                event.target.value = '';
              }}
            />
            <Button
              size='s'
              color='secondary'
              theme='border'
              leftIcon={ArrowDownTrayIcon}
              onClick={() => void downloadTranslation('')}
              className='tb:w-auto!'
            >
              {t.languageDownloadTemplate}
            </Button>
            <Button
              size='s'
              color='secondary'
              theme='border'
              leftIcon={ArrowUpTrayIcon}
              loading={langBusy === 'upload'}
              disabled={langBusy !== null}
              onClick={() => translationInput.current?.click()}
              className='tb:w-auto!'
            >
              {t.languageUpload}
            </Button>
          </div>
          {langMessage && (
            <span
              role={langMessage.error ? 'alert' : 'status'}
              className={
                langMessage.error
                  ? 'tb:text-t14 tb:text-danger-300'
                  : 'tb:text-t14 tb:text-text-primary'
              }
            >
              {langMessage.text}
            </span>
          )}
        </div>
      </Part>

      <Part {...part('themes')}>
        <ItemList
          items={form.themes}
          onChange={(themes) => patch({ themes })}
          title={(theme) => theme.name}
          hint={(theme) => theme.files.join(', ')}
          newItem={{ name: '', files: [], surface: '' }}
          fields={[
            {
              label: t.themeName,
              get: (theme) => theme.name,
              set: (theme, name) => ({ ...theme, name }),
            },
            {
              label: t.themeFiles,
              get: (theme) => theme.files.join(', '),
              set: (theme, files) => ({ ...theme, files: splitGlobs(files) }),
            },
            {
              label: t.themeSurface,
              placeholder: 'color.basic.0',
              get: (theme) => theme.surface,
              set: (theme, surface) => ({ ...theme, surface }),
            },
          ]}
          labels={{
            add: t.addTheme,
            edit: t.editTheme,
            remove: t.remove,
            removeAsk: t.removeAsk,
            save: t.save,
            cancel: t.cancel,
            empty: t.noThemes,
          }}
        />
        {form.themes.length > 1 && (
          <OptionGrid>
            <OptionCard
              title={t.siteBlocks.theme[0]}
              description={t.siteBlocks.theme[1]}
              checked={form.site.theme}
              onChange={(on) => flag('site', 'theme', on)}
            />
          </OptionGrid>
        )}
      </Part>

      <Part
        {...part('generate')}
        hint={t.generateHint}
      >
        <GenerateFields
          formats={GENERATE_FORMATS}
          value={form.generate}
          onChange={(generate) => patch({ generate: generate as Settings['generate'] })}
          text={{
            formats: t.generateFormats,
            hints: t.generateFormatHints,
            path: t.generatePath,
            examples: t.generatePathExample,
          }}
        />
      </Part>

      <Part
        {...part('sections')}
        hint={t.sectionsHint}
      >
        <OptionGrid columns={3}>
          {sections.map((section) => (
            <OptionCard
              key={section.id}
              title={section.title}
              description={<code>{section.id}</code>}
              checked={!form.hidden.includes(section.id)}
              onChange={(on) => setHidden(section.id, on)}
            />
          ))}
        </OptionGrid>
      </Part>

      <Part {...part('pages')}>
        <OptionGrid columns={3}>
          {pages.map((page) => (
            <OptionCard
              key={page.id}
              title={page.title}
              checked={form.publish[page.id as keyof typeof form.publish]}
              onChange={(on) => patch({ publish: { ...form.publish, [page.id]: on } })}
            />
          ))}
        </OptionGrid>
        <Label text={t.pagesFiles}>
          <Input size='m'>
            <Input.Control
              value={form.pages.join(', ')}
              placeholder='pages/*.md'
              onChange={(value) => patch({ pages: splitGlobs(value) })}
            />
          </Input>
        </Label>
      </Part>

      <Part {...part('card')}>
        <OptionGrid>
          {CARD_BLOCKS.map((id) => (
            <OptionCard
              key={id}
              title={t.cardBlocks[id][0]}
              description={t.cardBlocks[id][1]}
              checked={form.card[id]}
              onChange={(on) => flag('card', id, on)}
            />
          ))}
        </OptionGrid>
      </Part>

      <Part {...part('site')}>
        <OptionGrid>
          {SITE_BLOCKS.filter((id) => id !== 'theme').map((id) => (
            <OptionCard
              key={id}
              title={t.siteBlocks[id][0]}
              description={t.siteBlocks[id][1]}
              checked={form.site[id]}
              onChange={(on) => flag('site', id, on)}
            />
          ))}
        </OptionGrid>
      </Part>

      <Part {...part('audit')}>
        <OptionGrid>
          {AUDIT_CHECKS.map((id) => (
            <OptionCard
              key={id}
              title={audit.checks[id]}
              checked={form.audit[id]}
              onChange={(on) => flag('audit', id, on)}
            />
          ))}
        </OptionGrid>
      </Part>

      <Part
        {...part('versions')}
        hint={t.versionsHint}
      >
        <ItemList
          items={form.versions}
          onChange={(versions) => patch({ versions })}
          title={(version) => version.name}
          hint={(version) => version.url}
          newItem={{ name: '', url: '' }}
          fields={[
            {
              label: t.versionName,
              get: (version) => version.name,
              set: (version, name) => ({ ...version, name }),
            },
            {
              label: t.versionUrl,
              placeholder: '/v1.2.0/',
              get: (version) => version.url,
              set: (version, url) => ({ ...version, url }),
            },
          ]}
          labels={{
            add: t.addVersion,
            edit: t.editVersion,
            remove: t.remove,
            removeAsk: t.removeAsk,
            save: t.save,
            cancel: t.cancel,
            empty: t.noVersions,
          }}
        />
      </Part>

      <Part
        {...part('import')}
        hint={importText.figmaHint}
      >
        <KeyStatus
          configured={figma.configured}
          connected={importText.figmaConnected(figma.hint ?? '')}
          missing={importText.figmaMissing}
          label={importText.figmaTokenVar}
          env={figma.env}
        />
        <p className='tb:text-t12 tb:text-text-primary'>{importText.figmaHowTo}</p>
        <Label text={importText.figmaFile}>
          <Input size='m'>
            <Input.Control
              value={fileKey}
              placeholder='https://www.figma.com/design/…'
              onChange={setFileKey}
            />
          </Input>
        </Label>
        {importForm}
      </Part>

      <Part
        {...part('usage')}
        hint={t.usageHint}
      >
        <Label text={t.usagePaths}>
          <Input size='m'>
            <Input.Control
              value={form.usage.join(', ')}
              placeholder='src'
              onChange={(value) => patch({ usage: splitGlobs(value) })}
            />
          </Input>
        </Label>
      </Part>

      <Part {...part('context')}>
        <LabelGroup text={t.contextFilesTitle}>
          <OptionGrid>
            {CONTEXT_FILES.map((file) => (
              <OptionCard
                key={file}
                title={file}
                description={t.contextFileHints[file]}
                checked={form.context.files[file]}
                onChange={(on) =>
                  patch({
                    context: { ...form.context, files: { ...form.context.files, [file]: on } },
                  })
                }
              />
            ))}
          </OptionGrid>
        </LabelGroup>
        <LabelGroup text={t.contextPartsTitle}>
          <OptionGrid>
            {CONTEXT_PARTS.map((item) => (
              <OptionCard
                key={item}
                title={t.contextParts[item][0]}
                description={t.contextParts[item][1]}
                checked={form.context.include[item]}
                onChange={(on) =>
                  patch({
                    context: {
                      ...form.context,
                      include: { ...form.context.include, [item]: on },
                    },
                  })
                }
              />
            ))}
          </OptionGrid>
        </LabelGroup>
        <Label text={t.contextDir}>
          <Input size='m'>
            <Input.Control
              value={form.contextDir}
              placeholder='tokenbook-static'
              onChange={(contextDir) => patch({ contextDir })}
            />
          </Input>
        </Label>
        <OptionGrid>
          <OptionCard
            title={t.contextSync}
            checked={form.contextSync}
            onChange={(contextSync) => patch({ contextSync })}
          />
        </OptionGrid>
      </Part>

      <Part
        {...part('mcp')}
        hint={t.mcpEnabledHint}
        badge={getEditMessages(edit).edit.experimental}
      >
        <OptionGrid>
          <OptionCard
            title={t.mcpEnabled}
            checked={form.mcp === 'public'}
            onChange={(on) => patch({ mcp: on ? 'public' : 'off' })}
          />
        </OptionGrid>
        {form.mcp === 'public' && (
          <LabelGroup text={t.mcpToolsTitle}>
            <OptionGrid>
              {MCP_TOOLS.map((tool) => (
                <OptionCard
                  key={tool}
                  title={tool}
                  description={t.mcpToolHints[tool]}
                  checked={form.mcpTools[tool]}
                  onChange={(on) => flag('mcpTools', tool, on)}
                />
              ))}
            </OptionGrid>
          </LabelGroup>
        )}
      </Part>

      {/* Одна кнопка на всю форму, всегда на виду; липнет к низу экрана, когда есть что сохранять. */}
      <div
        className={clsx(
          'tb:flex tb:flex-wrap tb:items-center tb:gap-x-12 tb:gap-y-8 tb:py-16',
          dirty &&
            'tb:bg-basic-0 tb:sticky tb:bottom-0 tb:z-10 tb:shadow-[0_-16px_12px_-4px_var(--theme-color-basic-0)]'
        )}
      >
        <Button
          size='m'
          color='primary'
          disabled={!dirty}
          loading={busy}
          onClick={() => void save()}
          className='tb:w-auto!'
        >
          {t.save}
        </Button>
        {dirty && (
          <Button
            size='m'
            color='secondary'
            theme='border'
            onClick={() => {
              setForm(settings);
              setOriginal(settings);
              setFileKey(figma.fileKey);
              setMessage(null);
            }}
            className='tb:w-auto!'
          >
            {t.reset}
          </Button>
        )}
        {message ? (
          <span
            role={message.error ? 'alert' : 'status'}
            className={
              message.error ? 'tb:text-t14 tb:text-danger-300' : 'tb:text-t14 tb:text-text-primary'
            }
          >
            {message.text}
          </span>
        ) : (
          dirty && <span className='tb:text-t14 tb:text-text-primary'>{t.unsaved}</span>
        )}
      </div>
    </div>
  );
};

export default SettingsForm;
