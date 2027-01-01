'use client';

import { TrashIcon } from '@heroicons/react/16/solid';
import {
  Badge,
  Button,
  InlineRadio,
  InlineRadioGroup,
  Input,
  Textarea,
  Checkbox,
  Tooltip,
} from '@prosazhin/pbcomponents';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import type { FigmaStatus, ImportFormat, ImportResult } from '../core/import.ts';
import { getEditMessages } from '../i18n-edit.ts';
import { editRequest } from './edit-request.ts';
import { useEdit } from './EditContext.tsx';
import FileDrop from './FileDrop.tsx';
import { Group, Groups, Label, LabelGroup } from './form-parts.tsx';

const FORMATS: ImportFormat[] = ['figma-variables', 'tokens-studio', 'css', 'yaml'];
/** Какие файлы предлагать в окне выбора для формата. */
const ACCEPT: Record<ImportFormat, string> = {
  'figma-variables': '.json,application/json',
  'tokens-studio': '.json,application/json',
  css: '.css,text/css',
  yaml: '.yaml,.yml',
};

type Notice = { text: string; error?: boolean } | null;

const Message = ({ notice }: { notice: Notice }) =>
  notice && (
    <span
      role={notice.error ? 'alert' : 'status'}
      className={
        notice.error ? 'tb:text-t12 tb:text-danger-300' : 'tb:text-t12 tb:text-text-primary'
      }
    >
      {notice.text}
    </span>
  );

/** Импорт из Figma (по API) и из файлов: показать результат, записать файлы, подключить к конфигу. */
const ImportForm = ({
  figma,
  onImport,
}: {
  figma: FigmaStatus;
  onImport?: (state: 'pending' | 'idle' | 'changed' | ImportResult) => void;
}) => {
  const edit = useEdit();
  const router = useRouter();
  const [format, setFormat] = useState<ImportFormat>('figma-variables');
  const [chosen, setChosen] = useState<{ name: string; text: string }[]>([]);
  const [pasted, setPasted] = useState('');
  const [out, setOut] = useState('tokens');
  const [connect, setConnect] = useState(true);
  const [preview, setPreview] = useState<{
    from: 'figma' | 'files';
    result?: ImportResult;
    notice?: Notice;
  } | null>(null);
  const { from, result, notice } = preview ?? {};
  const [pending, setPending] = useState<'preview' | 'write' | null>(null);
  const [reading, setReading] = useState(false);
  const [unreadable, setUnreadable] = useState('');
  const writing = pending === 'write';
  const busy = pending !== null || reading;
  if (!edit) return null;
  const t = getEditMessages(edit).importPage;

  const files = [...chosen, ...(pasted.trim() ? [{ name: 'tokens', text: pasted }] : [])];

  const run = async (source: 'figma' | 'files', write: boolean) => {
    const request = { from: source, result: write ? result : undefined };
    setPreview(request);
    setPending(write ? 'write' : 'preview');
    onImport?.('pending');
    try {
      const data = await editRequest<ImportResult>(edit.endpoint, {
        action: 'import',
        format: source === 'figma' ? 'figma-variables' : format,
        from: source,
        files: source === 'files' ? files : undefined,
        out,
        write,
        connect,
      });
      let notice: Notice = null;
      if (write) {
        const parts = data.connectError
          ? []
          : [t.written(data.written?.length ?? 0, data.skipped?.length ?? 0)];
        if (data.connectError) parts.push(t.connectFailed(data.connectError));
        else if (data.connected) {
          parts.push(
            data.connected.source || data.connected.themes.length > 0
              ? t.connected
              : t.connectedNothing
          );
        }
        if (data.changelogError) parts.push(t.changelogFailed(data.changelogError));
        notice = {
          text: parts.join('. '),
          error: Boolean(data.connectError || data.changelogError),
        };
        router.refresh();
      }
      // Смена папки или исходных данных отменяет и ещё не полученный результат.
      setPreview((current) =>
        current === request ? { from: source, result: data, notice } : current
      );
      onImport?.(data);
    } catch (error) {
      onImport?.('idle');
      setPreview((current) =>
        current === request
          ? { from: source, notice: { text: (error as Error).message, error: true } }
          : current
      );
    } finally {
      setPending(null);
    }
  };

  const readFiles = async (list: File[]) => {
    setPreview(null);
    setChosen([]);
    setUnreadable('');
    setReading(true);
    onImport?.('pending');
    const results = await Promise.allSettled(list.map(async (file) => file.text()));
    setReading(false);
    onImport?.('idle');
    const next = [];
    for (const [index, result] of results.entries()) {
      if (result.status === 'rejected') {
        setUnreadable(list[index].name);
        return;
      }
      next.push({ name: list[index].name, text: result.value });
    }
    setChosen(next);
  };

  const fresh = result?.files.filter((file) => !file.exists).length ?? 0;

  return (
    <Groups>
      <Button
        size='s'
        color='primary'
        disabled={!figma.configured || !figma.fileKey || busy}
        loading={pending === 'preview' && from === 'figma'}
        onClick={() => void run('figma', false)}
        className='tb:w-auto! tb:self-start'
      >
        {t.figmaLoad}
      </Button>
      <Group
        title={t.file}
        hint={t.fileHint}
      >
        <div className='tb:flex tb:flex-col tb:gap-y-20'>
          <LabelGroup text={t.format}>
            <InlineRadioGroup
              size='s'
              value={format}
              onChange={(value) => {
                setFormat(value as ImportFormat);
                setPreview(null);
                onImport?.('changed');
              }}
              aria-label={t.format}
            >
              {FORMATS.map((item) => (
                <InlineRadio
                  key={item}
                  disabled={writing}
                  value={item}
                >
                  {t.formats[item]}
                </InlineRadio>
              ))}
            </InlineRadioGroup>
          </LabelGroup>
          <FileDrop
            disabled={onImport ? busy : writing || reading}
            title={t.chooseFiles}
            drop={t.dropFiles}
            limits={t.dropFilesHint}
            accept={ACCEPT[format]}
            multiple
            path={chosen.map((file) => file.name).join(', ')}
            onFiles={(list) => void readFiles(list)}
            remove={
              <Tooltip content={t.removeFiles}>
                <Button
                  size='s'
                  color='secondary'
                  theme='border'
                  leftIcon={TrashIcon}
                  disabled={writing || reading}
                  aria-label={t.removeFiles}
                  onClick={() => {
                    setChosen([]);
                    setPreview(null);
                    onImport?.('changed');
                  }}
                  className='tb:w-auto!'
                />
              </Tooltip>
            }
          />
          {unreadable && (
            <span
              role='alert'
              className='tb:text-t12 tb:text-danger-300 tb:break-all'
            >
              {t.readFailed(unreadable)}
            </span>
          )}
          <Label text={t.paste}>
            <Textarea
              disabled={writing}
              value={pasted}
              onChange={(value) => {
                setPasted(value);
                setPreview(null);
                onImport?.('changed');
              }}
              rows={6}
            />
          </Label>
          <div>
            <Button
              size='s'
              color='primary'
              disabled={files.length === 0 || busy}
              loading={pending === 'preview' && from === 'files'}
              onClick={() => void run('files', false)}
              className='tb:w-auto!'
            >
              {t.preview}
            </Button>
          </div>
        </div>
      </Group>

      {from && (
        <Group title={t.result}>
          <div className='tb:flex tb:flex-col tb:gap-y-12'>
            {!result?.written && (
              <Label text={t.folder}>
                <Input
                  size='s'
                  disabled={writing}
                >
                  <Input.Control
                    value={out}
                    onChange={(value) => {
                      setOut(value);
                      setPreview({ from });
                      onImport?.('changed');
                    }}
                  />
                </Input>
              </Label>
            )}
            {!result && (
              <Button
                size='s'
                color='primary'
                disabled={busy}
                onClick={() => void run(from, false)}
                className='tb:w-auto! tb:self-start'
              >
                {t.refreshPreview}
              </Button>
            )}
            {result && (
              <>
                <ul className='tb:flex tb:flex-col tb:gap-y-4'>
                  {result.files.map((file) => (
                    <li
                      key={file.path}
                      className='tb:text-t12 tb:flex tb:flex-wrap tb:items-baseline tb:gap-x-12 tb:gap-y-4'
                    >
                      <code className='tb:break-all'>{file.path}</code>
                      <Badge
                        size='s'
                        color='secondary'
                        theme='light'
                        className='tb:w-fit tb:max-w-full tb:h-auto!'
                        textClassName='tb:min-w-0! tb:text-center tb:whitespace-normal tb:wrap-anywhere'
                      >
                        {t.tokens(file.tokens)}
                      </Badge>
                      <Badge
                        size='s'
                        color={file.exists ? 'warning' : 'success'}
                        theme='light'
                        className='tb:w-fit tb:max-w-full tb:h-auto!'
                        textClassName='tb:min-w-0! tb:text-center tb:whitespace-normal tb:wrap-anywhere'
                      >
                        {file.exists ? t.exists : t.isNew}
                      </Badge>
                    </li>
                  ))}
                </ul>
                {result.warnings.length > 0 && (
                  <ul className='tb:text-t12 tb:text-text-primary tb:flex tb:flex-col tb:gap-y-2'>
                    {result.warnings.slice(0, 10).map((warning) => (
                      <li key={warning}>{warning}</li>
                    ))}
                    {result.warnings.length > 10 && <li>… +{result.warnings.length - 10}</li>}
                  </ul>
                )}
                {!result.written && (
                  <>
                    <Checkbox
                      size='s'
                      disabled={writing}
                      checked={connect}
                      onChange={(value) => {
                        setConnect(value);
                        onImport?.('changed');
                      }}
                      description={t.connectHint}
                    >
                      {t.connect}
                    </Checkbox>
                    <div>
                      <Button
                        size='s'
                        color='primary'
                        disabled={fresh === 0 || busy}
                        loading={writing}
                        onClick={() => void run(from, true)}
                        className='tb:w-auto!'
                      >
                        {fresh === 0 ? t.nothing : t.write}
                      </Button>
                    </div>
                  </>
                )}
              </>
            )}
            <Message notice={notice ?? null} />
          </div>
        </Group>
      )}
    </Groups>
  );
};

export default ImportForm;
