'use client';

import { DraftAssistant } from './Assistant.tsx';
import { PencilIcon, PlusIcon } from '@heroicons/react/16/solid';
import { Button, Dialog, Search, Textarea, Tooltip } from '@prosazhin/pbcomponents';
import clsx from 'clsx';
import { useRouter } from 'next/navigation';
import {
  createContext,
  useContext,
  useEffect,
  useState,
  useRef,
  useSyncExternalStore,
  type ReactNode,
} from 'react';
import type { RuleData } from '../core/edit.ts';
import { getEditMessages } from '../i18n-edit.ts';
import { editRequest, EditRequestError } from './edit-request.ts';
import { RuleDialogVisible, useEdit } from './EditContext.tsx';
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
  const [ruleKey, setRuleKey] = useState('');
  const [choices, setChoices] = useState<RuleRequest['choices']>();
  const [open, setOpen] = useState(false);
  // Карточку возвращаем только после окончания анимации закрытия редактора.
  const [created, setCreated] = useState(false);
  const [text, setText] = useState('');
  const [original, setOriginal] = useState<RuleData>();
  const [busy, setBusy] = useState<'save' | 'load' | null>(null);
  const requestId = useRef(0);
  const [message, setMessage] = useState<{ text: string; read?: boolean } | null>(null);
  const [conflicts, setConflicts] = useState(0);
  // Dialog pbcomponents выбирает начальные стили по window.innerWidth: до гидрации окна нет.
  const mounted = useSyncExternalStore(
    () => () => {},
    () => true,
    () => false
  );
  const [disk, setDisk] = useState<RuleData>();
  const endpoint = edit?.endpoint;
  useEffect(() => {
    if (!endpoint || !open || !original) return;
    let active = true;
    editRequest<RuleData>(endpoint, undefined, { rule: ruleKey }).then(
      (next) => {
        if (!active) return;
        setMessage((current) => (current?.read ? null : current));
        setDisk(
          next.exists === original.exists &&
            next.file === original.file &&
            next.content === original.content
            ? undefined
            : next
        );
      },
      (error: Error) => {
        if (active)
          setMessage((current) =>
            current && !current.read ? current : { text: error.message, read: true }
          );
      }
    );
    return () => {
      active = false;
    };
  }, [endpoint, edit?.revision, open, original, ruleKey, conflicts]);
  if (disk && original && text === original.content.trim() && !busy) {
    setOriginal(disk);
    setText(disk.content.trim());
    setDisk(undefined);
  }
  if (!edit) return children;
  const t = getEditMessages(edit).edit;

  // Окно открывается, когда текст уже загружен: иначе ответ затёр бы то, что успели набрать.
  const close = () => {
    if (busy === 'save') return;
    requestId.current++;
    setBusy(null);
    setOpen(false);
  };
  const start = async (key: string, next?: RuleRequest['choices']) => {
    if (busy === 'save' || (open && busy)) return;
    if (open && original && text !== original.content.trim() && !window.confirm(t.ruleDiscard))
      return;
    const id = ++requestId.current;
    setBusy('load');
    setMessage(null);
    try {
      const data = await editRequest<RuleData>(edit.endpoint, undefined, { rule: key });
      if (id !== requestId.current) return;
      setDisk(undefined);
      setConflicts(0);
      setRuleKey(key);
      setChoices(next);
      setText(data.content.trim());
      setOriginal(data);
    } catch (error) {
      if (id !== requestId.current) return;
      setMessage({ text: (error as Error).message });
      // Открытое окно остаётся на прежнем правиле: иначе «Сохранить» записало бы его текст в файл нового.
      if (open) return;
      setOriginal(undefined);
      setRuleKey(key);
      setChoices(next);
      setDisk(undefined);
      setText('');
    } finally {
      if (id === requestId.current) setBusy(null);
    }
    setCreated(true);
    setOpen(true);
  };

  const save = async () => {
    if (!original || busy || disk || edit.stale) return;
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
      if (error instanceof EditRequestError && error.status === 409) {
        // Запрашиваем версию для сравнения, не дожидаясь обновления всей страницы.
        setMessage(null);
        setConflicts((count) => count + 1);
      } else {
        setMessage({ text: (error as Error).message });
      }
    } finally {
      setBusy(null);
    }
  };

  const dialog = mounted && created && (
    <Dialog
      id='tb-rule'
      open={open}
      onClose={() => setCreated(false)}
      onOpenChange={(value) => {
        if (!value) close();
      }}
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
                if (option?.value && option.value !== ruleKey) void start(option.value, choices);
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
              readOnly={busy !== null || !original}
              spellCheck={false}
              rows={Math.min(20, Math.max(10, text.split('\n').length + 1))}
              style={{ fontFamily: 'var(--tb-font-mono)' }}
              autoFocus
            />
          </Label>
          {open && original && !busy && (
            <DraftAssistant
              key={ruleKey}
              task='rule'
              target={ruleKey}
              draft={text}
              insert={setText}
            />
          )}
          {edit.stale && <p role='status'>{t.stale}</p>}
          {disk && !busy && (
            <details className='tb:text-t14'>
              <summary className='tb:cursor-pointer'>
                {t.external} {t.compareDisk}
              </summary>
              <p>{t.ruleChoose}</p>
              <pre className='tb:my-8 tb:whitespace-pre-wrap tb:break-all'>
                {disk.content || '—'}
              </pre>
              <div className='tb:flex tb:flex-wrap tb:gap-8'>
                <Button
                  size='s'
                  theme='border'
                  onClick={() => {
                    setOriginal(disk);
                    setDisk(undefined);
                    setConflicts(0);
                    setMessage(null);
                  }}
                >
                  {t.keepDraft}
                </Button>
                <Button
                  size='s'
                  theme='border'
                  onClick={() => {
                    setOriginal(disk);
                    setText(disk.content.trim());
                    setDisk(undefined);
                    setConflicts(0);
                    setMessage(null);
                  }}
                >
                  {t.useDisk}
                </Button>
              </div>
            </details>
          )}
          {message && (
            <span
              role='alert'
              className='tb:text-t14 tb:text-danger-300'
            >
              {message.text}
              {conflicts > 0 && !disk && message.read && ` ${t.ruleConflict}`}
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
            disabled={!!busy || !original || !!disk || edit.stale}
            onClick={() => void save()}
            className='tb:w-auto!'
          >
            {t.save}
          </Button>
          <Button
            size='m'
            color='secondary'
            theme='border'
            disabled={busy === 'save'}
            onClick={close}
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
      <RuleDialogVisible value={created}>{children}</RuleDialogVisible>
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
