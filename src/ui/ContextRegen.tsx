'use client';

import { ArrowDownTrayIcon } from '@heroicons/react/16/solid';
import { Badge, Button, Input } from '@prosazhin/pbcomponents';
import { useState } from 'react';
import type { ContextWrite } from '../core/project-assets.ts';
import { getEditMessages } from '../i18n-edit.ts';
import { editRequest } from './edit-request.ts';
import { useEdit } from './EditContext.tsx';
import { Label, ToggleList, ToggleRow } from './form-parts.tsx';
import { useSettingsPatch } from './use-settings-patch.ts';

interface ContextRegenProps {
  /** Папка копий из настроек (`context.dir`); пусто — папка `output`. */
  dir: string;
  /** Папка `output`, в которую пишется копия, пока `dir` не задана. */
  fallbackDir: string;
  /** Копии обновляются сами после каждой правки. */
  sync: boolean;
}

/**
 * Режим правки: копии файлов контекста на диске. Сайт отдаёт файлы свежими сам — копия нужна для репозитория,
 * чтобы агент в редакторе читал токены. Папку и автообновление можно задать здесь, не уходя в настройки.
 */
const ContextRegen = ({ dir, fallbackDir, sync }: ContextRegenProps) => {
  const edit = useEdit();
  const settings = useSettingsPatch();
  const [folder, setFolder] = useState(dir);
  const [auto, setAuto] = useState(sync);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<ContextWrite | null>(null);
  const [error, setError] = useState<string | null>(null);
  if (!edit) return null;
  const t = getEditMessages(edit).edit;
  const dirty = folder.trim() !== dir || auto !== sync;

  const run = async () => {
    setBusy(true);
    setError(null);
    try {
      if (dirty && !(await settings.save({ contextDir: folder.trim(), contextSync: auto }))) return;
      setResult(await editRequest<ContextWrite>(edit.endpoint, { action: 'context' }));
    } catch (caught) {
      setError((caught as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const shownError = error ?? settings.error;

  return (
    <section className='tb:border-secondary-200 tb:flex tb:flex-col tb:gap-y-16 tb:rounded-16 tb:border tb:p-16'>
      <div className='tb:flex tb:max-w-680 tb:min-w-0 tb:flex-col tb:gap-y-4'>
        <h2 className='tb:text-tm16 tb:text-text-primary'>{t.regenTitle}</h2>
        <p className='tb:text-t14 tb:text-text-primary'>{t.regenHint}</p>
      </div>
      <div className='tb:flex tb:flex-wrap tb:items-end tb:gap-x-12 tb:gap-y-12'>
        <div className='tb:min-w-0 tb:max-w-320 tb:grow tb:basis-240'>
          <Label text={t.regenDir}>
            <Input size='s'>
              <Input.Control
                value={folder}
                placeholder={fallbackDir}
                onChange={setFolder}
              />
            </Input>
          </Label>
        </div>
        <Button
          size='s'
          color='primary'
          leftIcon={ArrowDownTrayIcon}
          loading={busy || settings.busy}
          onClick={() => void run()}
          className='tb:w-auto!'
        >
          {t.regen}
        </Button>
      </div>
      <ToggleList>
        <ToggleRow
          title={t.regenSync}
          description={t.regenSyncHint}
          checked={auto}
          onChange={setAuto}
        />
      </ToggleList>
      {shownError && (
        <span
          role='alert'
          className='tb:text-t14 tb:text-danger-300'
        >
          {shownError}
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
