'use client';

import { PencilIcon, PlusIcon } from '@heroicons/react/16/solid';
import { Button, Dialog, Search, Textarea, Tooltip } from '@prosazhin/pbcomponents';
import clsx from 'clsx';
import { usePathname, useRouter } from 'next/navigation';
import { createContext, useContext, useState, useSyncExternalStore, type ReactNode } from 'react';
import type { RuleData } from '../core/edit.ts';
import { getEditMessages } from '../i18n-edit.ts';
import { editRequest, EditRequestError } from './edit-request.ts';
import { useEdit } from './EditContext.tsx';
import { Label } from './form-parts.tsx';

interface RuleRequest {
  /** Ключ правила — имя файла: `index`, id раздела, группы или токена. */
  key: string;
  /** Куда можно добавить правило (раздел, группы, токены): в окне появляется выбор, `key` — выбран сначала. */
  choices?: { key: string; title: string }[];
}

const RuleEditorContext = createContext<((request: RuleRequest) => void) | null>(null);

/**
 * Окно правки правила — одно на страницу, вне карточки токена и других окон: когда его открывают из
 * карточки, она закрывается, а окно остаётся. Текст правится в окне: имя файла, что в нём уже есть,
 * подсказка по Markdown и крупные «Сохранить» и «Отменить». Сохраняет в `rules/<ключ>.md`; ИИ (если
 * есть ключ) только предлагает черновик в поле — сохраняет человек.
 */
export const RuleEditorProvider = ({ children }: { children: ReactNode }) => {
  const edit = useEdit();
  const router = useRouter();
  const pathname = usePathname();
  const [ruleKey, setRuleKey] = useState('');
  const [choices, setChoices] = useState<RuleRequest['choices']>();
  const [open, setOpen] = useState(false);
  // Окно создаётся при первом открытии. Закрываясь, оно не сбрасывает ни текст, ни ключ: пока идёт анимация, всё остаётся на месте.
  const [created, setCreated] = useState(false);
  const [text, setText] = useState('');
  const [original, setOriginal] = useState<RuleData>();
  const [busy, setBusy] = useState<'save' | null>(null);
  const [message, setMessage] = useState<{ text: string; error?: boolean } | null>(null);
  // Dialog pbcomponents выбирает начальные стили по window.innerWidth: до гидрации окна нет.
  const mounted = useSyncExternalStore(
    () => () => {},
    () => true,
    () => false
  );
  if (!edit) return children;
  const t = getEditMessages(edit).edit;

  // Окно открывается, когда текст уже загружен: иначе ответ затёр бы то, что успели набрать.
  const start = async (key = ruleKey, next = choices) => {
    setMessage(null);
    try {
      const data = await editRequest<RuleData>(edit.endpoint, undefined, { rule: key });
      setRuleKey(key);
      setChoices(next);
      setText(data.content.trim());
      setOriginal(data);
    } catch (error) {
      setMessage({ text: (error as Error).message, error: true });
      // Открытое окно остаётся на прежнем правиле: иначе «Сохранить» записало бы его текст в файл нового.
      if (open) return;
      setOriginal(undefined);
    }
    // Карточка токена, из которой открыли правило, закрывается: два окна друг на друге не нужны.
    const params = new URLSearchParams(window.location.search);
    if (params.has('token')) {
      params.delete('token');
      router.replace(`${pathname}${params.size ? `?${params}` : ''}${window.location.hash}`, {
        scroll: false,
      });
    }
    setCreated(true);
    setOpen(true);
  };

  const save = async () => {
    if (!original) return;
    setBusy('save');
    try {
      await editRequest(edit.endpoint, {
        action: 'rule',
        key: ruleKey,
        content: text,
        expected: original,
      });
      setOpen(false);
      setMessage(null);
      router.refresh();
    } catch (error) {
      setMessage({
        text:
          error instanceof EditRequestError && error.status === 409
            ? t.ruleConflict
            : (error as Error).message,
        error: true,
      });
    } finally {
      setBusy(null);
    }
  };

  const dialog = mounted && created && (
    <Dialog
      id='tb-rule'
      open={open}
      onOpenChange={setOpen}
      aria-label={`${t.ruleEditTitle}: ${ruleKey}`}
    >
      <Dialog.Header className='tb-root'>
        <h2 className='tb:text-h24 tb:text-text-primary tb:tracking-[-0.02em]'>
          {t.ruleEditTitle}
        </h2>
      </Dialog.Header>
      <Dialog.Body className='tb-root'>
        <div className='tb:flex tb:flex-col tb:gap-y-16'>
          <Label
            text={t.ruleTarget}
            description={t.ruleFile(original?.file || `${ruleKey}.md`)}
          >
            <Search
              size='m'
              disabled={busy !== null || !choices || choices.length < 2}
              options={(choices ?? [{ key: ruleKey, title: ruleKey }]).map((choice) => ({
                display: choice.title,
                value: choice.key,
              }))}
              value={{
                display: choices?.find((choice) => choice.key === ruleKey)?.title ?? ruleKey,
                value: ruleKey,
              }}
              onChange={(option) => {
                if (option?.value && option.value !== ruleKey) void start(option.value);
              }}
            />
          </Label>
          <Label
            text={original?.file || `${ruleKey}.md`}
            description={t.ruleHow}
          >
            <Textarea
              value={text}
              onChange={setText}
              readOnly={busy !== null}
              spellCheck={false}
              rows={Math.min(20, Math.max(10, text.split('\n').length + 1))}
              style={{ fontFamily: 'var(--tb-font-mono)' }}
              autoFocus
            />
          </Label>
          {message && (
            <span
              role={message.error ? 'alert' : 'status'}
              className={clsx(
                'tb:text-t14',
                message.error ? 'tb:text-danger-300' : 'tb:text-text-primary'
              )}
            >
              {message.text}
            </span>
          )}
        </div>
      </Dialog.Body>
      <Dialog.Footer className='tb-root'>
        <div className='tb:flex tb:flex-wrap tb:items-center tb:gap-x-12 tb:gap-y-8'>
          <Button
            size='m'
            color='primary'
            loading={busy === 'save'}
            disabled={!original}
            onClick={() => void save()}
            className='tb:w-auto!'
          >
            {t.save}
          </Button>
          <Button
            size='m'
            color='secondary'
            theme='border'
            onClick={() => setOpen(false)}
            className='tb:w-auto!'
          >
            {t.cancel}
          </Button>
        </div>
      </Dialog.Footer>
    </Dialog>
  );

  return (
    <RuleEditorContext value={(request) => void start(request.key, request.choices)}>
      {children}
      {dialog}
    </RuleEditorContext>
  );
};

interface RuleSlotProps {
  /** Ключ правила — имя файла: `index`, id раздела, группы или токена. */
  ruleKey: string;
  /** Готовая плашка правила; без неё — кнопка «Добавить правило». */
  children?: ReactNode;
  className?: string;
  /** Куда можно добавить правило (раздел, группы, токены): в окне появляется выбор, `ruleKey` — выбран сначала. */
  choices?: { key: string; title: string }[];
}

/**
 * Правило на месте: у плашки кнопка «Редактировать», у раздела без правила — «Добавить». Само окно
 * правки открывает `RuleEditorProvider`. Вне режима правки показывает плашку как есть.
 */
const RuleSlot = ({ ruleKey, children, className, choices }: RuleSlotProps) => {
  const edit = useEdit();
  const openEditor = useContext(RuleEditorContext);
  if (!edit || !openEditor) return children ?? null;
  const t = getEditMessages(edit).edit;
  const start = () => openEditor({ key: ruleKey, choices });

  if (!children) {
    return (
      <div className={clsx('tb:shrink-0', className)}>
        <Button
          size='xs'
          color='primary'
          theme='border'
          leftIcon={PlusIcon}
          onClick={start}
          aria-label={`${t.ruleAdd}: ${ruleKey}`}
          className='tb:w-auto!'
        >
          {t.ruleAdd}
        </Button>
      </div>
    );
  }

  return (
    <div className={clsx('tb-rule-slot tb:relative', className)}>
      {children}
      <div className='tb:absolute tb:top-8 tb:right-8'>
        <Tooltip content={t.ruleEditTooltip}>
          <Button
            size='xs'
            color='primary'
            theme='light'
            leftIcon={PencilIcon}
            onClick={start}
            aria-label={`${t.ruleEditTooltip}: ${ruleKey}`}
            className='tb:w-auto!'
          />
        </Tooltip>
      </div>
    </div>
  );
};

export default RuleSlot;
