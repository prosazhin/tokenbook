'use client';

import { ArrowDownTrayIcon } from '@heroicons/react/16/solid';
import { Badge, Button, Input } from '@prosazhin/pbcomponents';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import type { ContextWrite } from '../core/project-assets.ts';
import { getEditMessages } from '../i18n-edit.ts';
import { editRequest } from './edit-request.ts';
import { useEdit } from './EditContext.tsx';
import { Label } from './form-parts.tsx';

interface ContextRegenProps {
  /** Папка копий из настроек (`context.dir`); пусто — папка `output`. */
  dir: string;
  /** Папка `output`, в которую пишется копия, пока `dir` не задана. */
  fallbackDir: string;
}

/**
 * Режим правки: копии файлов контекста на диске. Сайт отдаёт файлы свежими сам — копия нужна для репозитория,
 * чтобы агент в редакторе читал токены. Папку можно задать здесь, не уходя в настройки.
 */
const ContextRegen = ({ dir, fallbackDir }: ContextRegenProps) => {
  const edit = useEdit();
  const router = useRouter();
  const [incoming, setIncoming] = useState(dir);
  const [saved, setSaved] = useState(dir);
  const [folder, setFolder] = useState(dir);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<ContextWrite | null>(null);
  const [error, setError] = useState<string | null>(null);
  if (!edit) return null;
  const t = getEditMessages(edit).edit;
  const dirty = folder.trim() !== saved;
  const conflict = dirty && saved !== dir;
  if (incoming !== dir && !conflict) {
    setIncoming(dir);
    // После собственной записи refresh подтверждает saved. Сохраняем список обновлённых копий.
    if (!dirty && saved !== dir) {
      setFolder(dir);
      setSaved(dir);
      setResult(null);
      setError(null);
    }
  }

  const run = async () => {
    setBusy(true);
    setResult(null);
    setError(null);
    try {
      setResult(
        await editRequest<ContextWrite>(edit.endpoint, {
          action: 'context',
          dir: dirty ? folder.trim() : undefined,
          expectedDir: saved,
        })
      );
      setSaved(folder.trim());
      if (dirty) router.refresh();
    } catch (caught) {
      setError((caught as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className='tb:border-secondary-200 tb:flex tb:flex-col tb:gap-y-16 tb:rounded-16 tb:border tb:p-16'>
      <div className='tb:flex tb:max-w-680 tb:min-w-0 tb:flex-col tb:gap-y-4'>
        <h2 className='tb:text-tm16 tb:text-text-primary'>{t.regenTitle}</h2>
        <p className='tb:text-t14 tb:text-text-primary'>{t.regenHint}</p>
      </div>
      {conflict && (
        <details className='tb:text-t14'>
          <summary className='tb:cursor-pointer'>
            {t.external} {t.compareDisk}
          </summary>
          <p className='tb:my-8'>{dir || fallbackDir}</p>
          <Button
            size='s'
            theme='border'
            onClick={() => {
              setSaved(dir);
              setFolder(dir);
              setError(null);
            }}
          >
            {t.useDisk}
          </Button>
        </details>
      )}
      <div className='tb:flex tb:flex-wrap tb:items-end tb:gap-x-12 tb:gap-y-12'>
        <div className='tb:min-w-0 tb:max-w-320 tb:grow tb:basis-240'>
          <Label text={t.regenDir}>
            <Input size='s'>
              <Input.Control
                value={folder}
                placeholder={fallbackDir}
                disabled={busy}
                onChange={(value) => {
                  setFolder(value);
                  setResult(null);
                  setError(null);
                }}
              />
            </Input>
          </Label>
        </div>
        <Button
          size='s'
          color='primary'
          disabled={conflict || edit.stale}
          leftIcon={ArrowDownTrayIcon}
          loading={busy}
          onClick={() => void run()}
          className='tb:w-auto!'
        >
          {t.regen}
        </Button>
      </div>
      {error && (
        <span
          role='alert'
          className='tb:text-t14 tb:text-danger-300'
        >
          {error}
        </span>
      )}
      {result && (
        <ul
          role='status'
          className='tb:text-t14 tb:flex tb:flex-col tb:gap-y-8'
        >
          {result.files.map((item) => (
            <li
              key={item.file}
              className='tb:flex tb:flex-wrap tb:items-center tb:gap-x-8'
            >
              <code className='tb:text-t12'>
                {result.dir}/{item.file}
              </code>
              <Badge
                size='xs'
                color={item.changed ? 'success' : 'secondary'}
                theme='light'
              >
                {item.changed ? t.regenUpdated : t.regenSame}
              </Badge>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
};

export default ContextRegen;
