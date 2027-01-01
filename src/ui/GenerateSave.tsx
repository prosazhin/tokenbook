'use client';

import { Badge, Button } from '@prosazhin/pbcomponents';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import type { GenerateWrite } from '../core/project-assets.ts';
import { DEFAULT_GENERATE_FORMAT, GENERATE_FORMATS } from '../core/features.ts';
import { getEditMessages } from '../i18n-edit.ts';
import { editRequest } from './edit-request.ts';
import { useEdit } from './EditContext.tsx';
import { GenerateFields, Group, type GenerateItem } from './form-parts.tsx';

const FORMATS = GENERATE_FORMATS;

/**
 * Режим правки: те же настройки файлов стилей, что на странице «Настройки», — включить формат,
 * указать путь и сохранить файлы прямо на странице «CSS».
 */
const GenerateSave = ({ items }: { items: GenerateItem[] }) => {
  const edit = useEdit();
  const router = useRouter();
  const [incoming, setIncoming] = useState(items);
  const [saved, setSaved] = useState(items);
  const [value, setValue] = useState(items);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<GenerateWrite | null>(null);
  const [error, setError] = useState<string | null>(null);
  if (!edit) return null;
  const all = getEditMessages(edit);
  const t = all.settingsPage;
  const clean = value
    .map((item) => ({ ...item, path: item.path.trim() }))
    .filter(
      ({ format, path }, index, list) =>
        list.findIndex((item) => item.format === format && item.path === path) === index
    );
  const dirty = JSON.stringify(clean) !== JSON.stringify(saved);
  const conflict = dirty && JSON.stringify(saved) !== JSON.stringify(items);
  if (incoming !== items && !conflict) {
    setIncoming(items);
    if (!dirty && JSON.stringify(saved) !== JSON.stringify(items)) {
      setValue(items);
      setSaved(items);
      setResult(null);
      setError(null);
    }
  }
  const filled = clean.some((item) => item.path !== '');

  /** Один проход без промежуточных состояний: кнопка в загрузке, пока пишутся настройки и файлы; страница обновляется один раз в конце. */
  const run = async () => {
    setBusy(true);
    setError(null);
    setResult(null);
    try {
      if (dirty && !filled) {
        await editRequest(edit.endpoint, {
          action: 'settings-patch',
          patch: { generate: clean },
          expected: { generate: saved },
        });
      }
      if (filled)
        setResult(
          await editRequest<GenerateWrite>(edit.endpoint, {
            action: 'generate',
            items: dirty ? clean : undefined,
            expectedItems: saved,
          })
        );
      if (!clean.length) clean.push({ format: DEFAULT_GENERATE_FORMAT, path: '' });
      setSaved(clean);
      setValue(clean);
      router.refresh();
    } catch (caught) {
      setError((caught as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const shownError = error;

  return (
    <Group
      title={t.generateGroup}
      hint={t.generateHint}
    >
      <div className='tb:flex tb:flex-col tb:gap-y-12'>
        {conflict && (
          <details className='tb:text-t14'>
            <summary className='tb:cursor-pointer'>
              {all.edit.external} {all.edit.compareDisk}
            </summary>
            <pre className='tb:my-8 tb:whitespace-pre-wrap tb:break-all'>
              {JSON.stringify(items, null, 2)}
            </pre>
            <Button
              size='s'
              theme='border'
              onClick={() => {
                setSaved(items);
                setValue(items);
                setError(null);
              }}
            >
              {all.edit.useDisk}
            </Button>
          </details>
        )}
        <GenerateFields
          formats={FORMATS}
          value={value}
          onChange={(next) => {
            if (busy) return;
            setValue(next);
            setResult(null);
            setError(null);
          }}
          text={{
            formats: t.generateFormats,
            hints: t.generateFormatHints,
            path: t.generatePath,
            examples: t.generatePathExample,
          }}
        />
        {result && (
          <div className='tb:flex tb:flex-wrap tb:gap-8'>
            {result.files.map((file) => (
              <Badge
                key={file.path}
                size='xs'
                color={file.changed ? 'success' : 'secondary'}
                theme='light'
              >
                {t.generateFormats[file.format as keyof typeof t.generateFormats]}:{' '}
                {file.changed ? all.edit.regenUpdated : all.edit.regenSame}
              </Badge>
            ))}
          </div>
        )}
        {shownError && (
          <span
            role='alert'
            className='tb:text-t14 tb:text-danger-300'
          >
            {shownError}
          </span>
        )}
        <div>
          <Button
            size='m'
            color='primary'
            loading={busy}
            disabled={busy || conflict || edit.stale || (!filled && !dirty)}
            onClick={() => void run()}
            className='tb:w-auto!'
          >
            {t.save}
          </Button>
        </div>
      </div>
    </Group>
  );
};

export default GenerateSave;
