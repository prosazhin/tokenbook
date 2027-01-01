'use client';

import { DraftAssistant } from './Assistant.tsx';
import { ArrowPathIcon } from '@heroicons/react/20/solid';
import { Button, Checkbox, Dialog, Input, Textarea } from '@prosazhin/pbcomponents';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import type { TokenEdit as TokenEditData } from '../core/edit.ts';
import { getEditMessages } from '../i18n-edit.ts';
import { modeTitle } from '../i18n.ts';
import { EditRequestError, editRequest } from './edit-request.ts';
import { useEdit } from './EditContext.tsx';
import { Label } from './form-parts.tsx';
import { forgetTokenEdit, loadTokenEdit, peekTokenEdit } from './token-edit-data.ts';

interface TokenEditProps {
  /** Токен, который правим; `null` — окно закрыто. */
  id: string | null;
  /** Новый id при переименовании, `null` при удалении. */
  onClose: (nextId?: string | null) => void;
}

/**
 * Правка токена в своём окне: значение там, где оно задано (в базовом файле или в файле темы),
 * описание и «устарел». Пишет в файлы токенов точечно, остальной JSON не трогает.
 */
const TokenEdit = ({ id, onClose }: TokenEditProps) => {
  const edit = useEdit();
  const router = useRouter();
  const [data, setData] = useState<TokenEditData | null>(null);
  const [disk, setDisk] = useState<TokenEditData | null>();
  const [name, setName] = useState('');
  const [values, setValues] = useState<Record<string, string>>({});
  const [description, setDescription] = useState('');
  const [deprecated, setDeprecated] = useState<{ on: boolean; note: string }>({
    on: false,
    note: '',
  });
  const [busy, setBusy] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const endpoint = edit?.endpoint;
  // Пока окно закрывается с анимацией, `id` уже `null`, а заголовок и поля остаются прежними.
  const [shownId, setShownId] = useState(id);
  if (id && id !== shownId) setShownId(id);

  const apply = (next: TokenEditData) => {
    setDisk(undefined);
    setData(next);
    setName(next.id.split('.').at(-1) ?? '');
    setValues(Object.fromEntries(next.sources.map((item) => [item.path, item.input.text])));
    setDescription(next.description);
    setDeprecated({
      on: next.deprecated !== '',
      note: typeof next.deprecated === 'string' ? next.deprecated : '',
    });
  };

  // Прочитано заранее (наведение на кнопку «Править») — поля заполнены до первого кадра окна.
  const [opened, setOpened] = useState<{ id: string; endpoint: string; preloaded: boolean } | null>(
    null
  );
  if (id && endpoint && (id !== opened?.id || endpoint !== opened?.endpoint)) {
    const ready = peekTokenEdit(endpoint, id);
    setDisk(undefined);
    setOpened({ id, endpoint, preloaded: Boolean(ready) });
    setMessage(null);
    setDeleting(false);
    if (ready) apply(ready);
    else setData(null);
  }

  // Данные читаются при каждом открытии окна: файлы могли поменяться руками.
  useEffect(() => {
    if (!id || !endpoint || opened?.preloaded) return;
    let cancelled = false;
    loadTokenEdit(endpoint, id)
      .then((next) => {
        if (!cancelled) apply(next);
      })
      .catch((error: Error) => {
        if (!cancelled) setMessage(error.message);
      });
    return () => {
      cancelled = true;
    };
  }, [id, endpoint, opened]);

  // Перечитываем только при смене версии проекта. Ответ не должен сбрасывать ввод,
  // который пользователь успел начать, пока шёл запрос.
  const [loadedRevision, setLoadedRevision] = useState(edit?.revision);
  useEffect(() => {
    if (!id || !endpoint || !data || data.id !== id || loadedRevision === edit?.revision) return;
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout>;
    let delay = 750;
    const refresh = async () => {
      try {
        const next = await editRequest<TokenEditData>(
          endpoint,
          undefined,
          { token: id },
          AbortSignal.any([controller.signal, AbortSignal.timeout(15000)])
        );
        if (controller.signal.aborted) return;
        if (next.id !== id || !next.revision) throw new Error();
        setDisk(next.revision === data.revision ? undefined : next);
      } catch (error) {
        if (controller.signal.aborted) return;
        if (!(error instanceof EditRequestError && error.status === 404)) {
          timer = setTimeout(refresh, delay);
          delay = Math.min(delay * 2, 15000);
          return;
        }
        setDisk(null);
      }
      setLoadedRevision(edit?.revision);
    };
    void refresh();
    return () => {
      controller.abort();
      clearTimeout(timer);
    };
  }, [id, endpoint, data, loadedRevision, edit?.revision]);

  const last = data?.id.split('.').at(-1);
  const dirty =
    data &&
    (name !== last ||
      description !== data.description ||
      deprecated.on !== (data.deprecated !== '') ||
      deprecated.note !== (typeof data.deprecated === 'string' ? data.deprecated : '') ||
      data.sources.some((item) => values[item.path] !== item.input.text));
  if (disk && !dirty && !busy && !deleting) apply(disk);
  if (!edit) return null;
  const t = getEditMessages(edit).edit;

  // Забываем загруженное, только когда окно уже закрылось: до этого содержимое должно оставаться на месте.
  const reset = () => {
    if (endpoint && shownId) forgetTokenEdit(endpoint, shownId);
    setData(null);
    setOpened(null);
    setDisk(undefined);
    setDeleting(false);
    setMessage(null);
  };

  const save = async () => {
    if (!data || !id || busy) return;
    setBusy(true);
    setMessage(null);
    const changed = Object.fromEntries(
      data.sources
        .filter((item) => values[item.path] !== item.input.text)
        .map((item) => [item.path, values[item.path]])
    );
    const flag = deprecated.on ? deprecated.note.trim() || true : false;

    try {
      const saved = await editRequest<{ id: string }>(edit.endpoint, {
        action: 'token',
        id,
        revision: data.revision,
        name: name.trim() && name.trim() !== last ? name.trim() : undefined,
        values: changed,
        description: description !== data.description ? description.trim() || null : undefined,
        deprecated: (flag || '') !== data.deprecated ? flag : undefined,
      });
      forgetTokenEdit(edit.endpoint, id);
      onClose(saved.id !== id ? saved.id : undefined);
      router.refresh();
    } catch (error) {
      if (error instanceof EditRequestError && error.status === 409) {
        forgetTokenEdit(edit.endpoint, id);
        setLoadedRevision(undefined);
        setMessage(t.tokenConflict);
      } else if (
        error instanceof EditRequestError &&
        error.code === 'unknown-reference' &&
        error.ref
      ) {
        setMessage(t.tokenUnknownReference(error.ref));
      } else {
        setMessage((error as Error).message);
      }
    } finally {
      setBusy(false);
    }
  };

  const remove = async () => {
    if (!data || !id || busy) return;
    setBusy(true);
    setMessage(null);
    try {
      await editRequest(edit.endpoint, { action: 'token-delete', id, revision: data.revision });
      forgetTokenEdit(edit.endpoint, id);
      onClose(null);
      router.refresh();
    } catch (error) {
      if (error instanceof EditRequestError && error.status === 409) {
        forgetTokenEdit(edit.endpoint, id);
        setLoadedRevision(undefined);
        setMessage(t.tokenConflict);
      } else {
        setMessage((error as Error).message);
      }
    } finally {
      setBusy(false);
    }
  };

  const title = deleting ? t.tokenDelete : t.tokenTitle;
  const themed = data?.sources.some((item) => item.mode !== null) ?? false;
  const prefix = data ? data.id.split('.').slice(0, -1).join('.') : '';
  const differences =
    disk && data
      ? [
          ...[...new Set([...data.sources, ...disk.sources].map((source) => source.path))].map(
            (path) => {
              const previous = data.sources.find((source) => source.path === path);
              const next = disk.sources.find((source) => source.path === path);
              return {
                label: path,
                mine: values[path],
                theirs: next?.input.text,
                modeChanged: previous?.mode !== next?.mode,
                oldMode: previous?.mode,
                newMode: next?.mode,
              };
            }
          ),
          { label: t.tokenType, mine: data.type, theirs: disk.type },
          { label: t.tokenName, mine: name, theirs: last },
          { label: t.description, mine: description, theirs: disk.description },
          {
            label: t.deprecated,
            mine: deprecated.on ? deprecated.note || '✓' : '',
            theirs: disk.deprecated === true ? '✓' : disk.deprecated,
          },
        ].filter((row) => row.mine !== row.theirs || ('modeChanged' in row && row.modeChanged))
      : [];
  return (
    <Dialog
      id='tb-token-edit'
      open={id !== null}
      onOpenChange={(open) => {
        if (!open && !busy) onClose();
      }}
      onClose={reset}
      aria-label={`${title} ${shownId ?? ''}`}
    >
      <Dialog.Header className='tb-root'>
        <h2 className='tb:text-h24 tb:text-text-primary tb:tracking-[-0.02em]'>{title}</h2>
      </Dialog.Header>
      <Dialog.Body className='tb-root tb:pb-24'>
        <fieldset
          disabled={busy}
          className='tb:m-0 tb:flex tb:min-w-0 tb:flex-col tb:gap-y-16 tb:border-0 tb:p-0'
        >
          {edit.stale && <p role='status'>{t.stale}</p>}
          {disk === null && <p role='alert'>{t.missing}</p>}
          {disk && data && (
            <div className='tb:flex tb:flex-col tb:gap-12 tb:rounded-12 tb:bg-warning-50 tb:p-16 tb:text-t14 tb:wrap-anywhere'>
              <div
                role='status'
                className='tb:flex tb:items-start tb:gap-8 tb:text-tm14'
              >
                <ArrowPathIcon className='tb:size-20 tb:shrink-0' />
                {t.external}
              </div>
              {differences.length > 0 && (
                <div className='tb:divide-y tb:divide-secondary-200 tb:rounded-8 tb:bg-basic-0 tb:px-12'>
                  {differences.map((row, index) => (
                    <div
                      key={index}
                      className='tb:py-10'
                    >
                      <div className='tb:text-t12 tb:text-text-secondary'>{row.label}</div>
                      <div className='tb:mt-8 tb:grid tb:grid-cols-2 tb:divide-x tb:divide-secondary-200'>
                        <div className='tb:pr-12'>
                          <p className='tb:text-t12 tb:text-text-secondary'>{t.myDraft}</p>
                          {'oldMode' in row && row.modeChanged && row.oldMode && (
                            <p>{modeTitle(row.oldMode, edit)}</p>
                          )}
                          <code className='tb:block tb:max-h-120 tb:overflow-auto tb:whitespace-pre-wrap tb:text-tm16'>
                            {row.mine || '—'}
                          </code>
                        </div>
                        <div className='tb:pl-12'>
                          <p className='tb:text-t12 tb:text-text-secondary'>{t.inFile}</p>
                          {'newMode' in row && row.modeChanged && row.newMode && (
                            <p>{modeTitle(row.newMode, edit)}</p>
                          )}
                          <code className='tb:block tb:max-h-120 tb:overflow-auto tb:whitespace-pre-wrap tb:text-tm16'>
                            {row.theirs || '—'}
                          </code>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
              <div className='tb:flex tb:flex-wrap tb:gap-8'>
                {!deleting &&
                  data.type === disk.type &&
                  data.sources.every(
                    (old) =>
                      values[old.path] === old.input.text ||
                      disk.sources.some((next) => next.path === old.path && next.mode === old.mode)
                  ) && (
                    <Button
                      size='s'
                      onClick={() => {
                        apply(disk);
                        if (name !== last) setName(name);
                        if (description !== data.description) setDescription(description);
                        if (
                          deprecated.on !== (data.deprecated !== '') ||
                          deprecated.note !==
                            (typeof data.deprecated === 'string' ? data.deprecated : '')
                        )
                          setDeprecated(deprecated);
                        setValues((current) => ({
                          ...current,
                          ...Object.fromEntries(
                            data.sources
                              .filter((old) => values[old.path] !== old.input.text)
                              .map((old) => [old.path, values[old.path]])
                          ),
                        }));
                        setMessage(null);
                      }}
                    >
                      {t.keepMine}
                    </Button>
                  )}
                <Button
                  size='s'
                  theme='border'
                  onClick={() => {
                    apply(disk);
                    setMessage(null);
                    setDeleting(false);
                  }}
                >
                  {t.takeFile}
                </Button>
              </div>
            </div>
          )}
          {deleting && (
            <p className='tb:text-t16 tb:text-text-primary tb:break-words'>
              {t.tokenDeleteNote(shownId ?? '')}
            </p>
          )}
          {!deleting && data && (
            <Label
              text={t.tokenName}
              description={name !== last ? t.tokenNameNote : undefined}
            >
              <Input size='s'>
                {prefix && (
                  <Input.LeftAddon>
                    <span className='tb:text-text-secondary'>{prefix}.</span>
                  </Input.LeftAddon>
                )}
                <Input.Control
                  value={name}
                  onChange={setName}
                  spellCheck={false}
                  style={{ fontFamily: 'var(--tb-font-mono)' }}
                />
              </Input>
            </Label>
          )}
          {!deleting &&
            data?.sources.map((item, index) => (
              <Label
                key={item.path}
                text={item.mode === null ? t.tokenBase : modeTitle(item.mode, edit)}
                description={
                  index === 0 && !values[item.path]
                    ? t.tokenHint
                    : item.mode === null && themed
                      ? t.tokenBaseNote
                      : undefined
                }
              >
                {item.input.json ? (
                  <Textarea
                    value={values[item.path]}
                    onChange={(value) => setValues({ ...values, [item.path]: value })}
                    rows={Math.min(14, (values[item.path] ?? '').split('\n').length + 1)}
                    spellCheck={false}
                    style={{ fontFamily: 'var(--tb-font-mono)' }}
                  />
                ) : (
                  <Input size='s'>
                    <Input.Control
                      value={values[item.path]}
                      onChange={(value) => setValues({ ...values, [item.path]: value })}
                      spellCheck={false}
                      style={{ fontFamily: 'var(--tb-font-mono)' }}
                    />
                  </Input>
                )}
              </Label>
            ))}
          {!deleting && data && (
            <>
              <Label text={t.description}>
                <Textarea
                  value={description}
                  onChange={setDescription}
                  rows={2}
                />
              </Label>
              {id && !busy && (
                <DraftAssistant
                  key={id}
                  task='description'
                  target={id}
                  draft={description}
                  insert={setDescription}
                />
              )}
              <div className='tb:flex tb:flex-wrap tb:items-center tb:gap-x-12 tb:gap-y-8'>
                <Checkbox
                  size='m'
                  checked={deprecated.on}
                  onChange={(on) => setDeprecated({ ...deprecated, on })}
                >
                  {t.deprecated}
                </Checkbox>
                {deprecated.on && (
                  <div className='tb:max-w-360 tb:min-w-0 tb:flex-1'>
                    <Input size='m'>
                      <Input.Control
                        value={deprecated.note}
                        onChange={(note) => setDeprecated({ ...deprecated, note })}
                        placeholder={t.deprecatedNote}
                      />
                    </Input>
                  </div>
                )}
              </div>
            </>
          )}
          {message && (
            <span
              role='alert'
              className='tb:text-t14 tb:text-danger-300 tb:wrap-anywhere'
            >
              {message}
            </span>
          )}
        </fieldset>
      </Dialog.Body>
      <Dialog.Footer className='tb-root'>
        <div className='tb:flex tb:flex-wrap tb:items-center tb:gap-x-12 tb:gap-y-8'>
          <Button
            size='m'
            color={deleting ? 'danger' : 'primary'}
            loading={busy}
            disabled={
              busy || edit.stale || disk !== undefined || (!deleting && (!data || !name.trim()))
            }
            onClick={() => void (deleting ? remove() : save())}
            className='tb:w-auto!'
          >
            {deleting ? t.tokenDelete : t.save}
          </Button>
          <Button
            size='m'
            color='secondary'
            theme='border'
            disabled={busy}
            onClick={() => {
              if (!deleting) onClose();
              else {
                setDeleting(false);
                setMessage(null);
              }
            }}
            className='tb:w-auto!'
          >
            {t.cancel}
          </Button>
          {!deleting && data && (
            <Button
              size='m'
              color='danger'
              theme='ghost'
              disabled={busy}
              onClick={() => {
                setMessage(null);
                setDeleting(true);
              }}
              className='tb:ml-auto tb:w-auto!'
            >
              {t.tokenDelete}
            </Button>
          )}
        </div>
      </Dialog.Footer>
    </Dialog>
  );
};

export default TokenEdit;
