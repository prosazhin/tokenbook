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
const ImportForm = ({ figma }: { figma: FigmaStatus }) => {
  const edit = useEdit();
  const router = useRouter();
  const [format, setFormat] = useState<ImportFormat>('figma-variables');
  const [chosen, setChosen] = useState<{ name: string; text: string }[]>([]);
  const [pasted, setPasted] = useState('');
  const [out, setOut] = useState('tokens');
  const [connect, setConnect] = useState(true);
  const [from, setFrom] = useState<'figma' | 'files'>('files');
  const [result, setResult] = useState<ImportResult | null>(null);
  const [notice, setNotice] = useState<Notice>(null);
  const [busy, setBusy] = useState(false);
  if (!edit) return null;
  const t = getEditMessages(edit).importPage;

  const files = [...chosen, ...(pasted.trim() ? [{ name: 'tokens', text: pasted }] : [])];

  const run = async (source: 'figma' | 'files', write: boolean) => {
    setBusy(true);
    setNotice(null);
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
      setFrom(source);
      setResult(data);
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
        setNotice({
          text: parts.join('. '),
          error: Boolean(data.connectError || data.changelogError),
        });
        router.refresh();
      }
    } catch (error) {
      setResult(null);
      setNotice({ text: (error as Error).message, error: true });
    } finally {
      setBusy(false);
    }
  };

  const readFiles = async (list: File[]) => {
    const next = await Promise.all(
      list.map(async (file) => ({ name: file.name, text: await file.text() }))
    );
    setChosen(next);
    setResult(null);
  };

  const fresh = result?.files.filter((file) => !file.exists).length ?? 0;

  return (
    <Groups>
      <Group
        title={t.figmaImport}
        badge={getEditMessages(edit).edit.experimental}
      >
        <div className='tb:flex tb:flex-wrap tb:items-center tb:gap-x-8 tb:gap-y-8'>
          <Button
            size='s'
            color='primary'
            disabled={!figma.configured || !figma.fileKey || busy}
            loading={busy && from === 'figma'}
            onClick={() => void run('figma', false)}
            className='tb:w-auto!'
          >
            {t.figmaLoad}
          </Button>
        </div>
      </Group>

      <Group
        title={t.file}
        hint={t.fileHint}
      >
        <div className='tb:flex tb:flex-col tb:gap-y-12'>
          <LabelGroup text={t.format}>
            <InlineRadioGroup
              size='s'
              value={format}
              onChange={(value) => {
                setFormat(value as ImportFormat);
                setResult(null);
              }}
              aria-label={t.format}
            >
              {FORMATS.map((item) => (
                <InlineRadio
                  key={item}
                  value={item}
                >
                  {t.formats[item]}
                </InlineRadio>
              ))}
            </InlineRadioGroup>
          </LabelGroup>
          <FileDrop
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
                  aria-label={t.removeFiles}
                  onClick={() => {
                    setChosen([]);
                    setResult(null);
                  }}
                  className='tb:w-auto!'
                />
              </Tooltip>
            }
          />
          <Label text={t.paste}>
            <Textarea
              value={pasted}
              onChange={(value) => {
                setPasted(value);
                setResult(null);
              }}
              rows={6}
            />
          </Label>
          <div>
            <Button
              size='s'
              color='primary'
              disabled={files.length === 0 || busy}
              loading={busy && from === 'files'}
              onClick={() => void run('files', false)}
              className='tb:w-auto!'
            >
              {t.preview}
            </Button>
          </div>
        </div>
      </Group>

      {(result || notice) && (
        <Group title={t.result}>
          <div className='tb:flex tb:flex-col tb:gap-y-12'>
            {result && (
              <>
                <ul className='tb:flex tb:flex-col tb:gap-y-4'>
                  {result.files.map((file) => (
                    <li
                      key={file.path}
                      className='tb:text-t12 tb:flex tb:flex-wrap tb:items-baseline tb:gap-x-12'
                    >
                      <code className='tb:break-all'>{file.path}</code>
                      <Badge
                        size='s'
                        color='secondary'
                        theme='light'
                      >
                        {t.tokens(file.tokens)}
                      </Badge>
                      <Badge
                        size='s'
                        color={file.exists ? 'warning' : 'success'}
                        theme='light'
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
                    <Label text={t.folder}>
                      <Input size='s'>
                        <Input.Control
                          value={out}
                          onChange={setOut}
                        />
                      </Input>
                    </Label>
                    <Checkbox
                      size='s'
                      checked={connect}
                      onChange={setConnect}
                      description={t.connectHint}
                    >
                      {t.connect}
                    </Checkbox>
                    <div>
                      <Button
                        size='s'
                        color='primary'
                        disabled={fresh === 0 || busy}
                        loading={busy}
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
            <Message notice={notice} />
          </div>
        </Group>
      )}
    </Groups>
  );
};

export default ImportForm;
