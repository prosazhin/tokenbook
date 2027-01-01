'use client';

import { Button, Dialog, Input, Select, Textarea } from '@prosazhin/pbcomponents';
import { useEffect, useState } from 'react';
import type { tokenCreateOptions } from '../core/edit.ts';
import { getEditMessages } from '../i18n-edit.ts';
import { modeTitle } from '../i18n.ts';
import { useEdit } from './EditContext.tsx';
import { editRequest, EditRequestError } from './edit-request.ts';
import { Label } from './form-parts.tsx';

const TokenCreate = ({ open, onClose }: { open: boolean; onClose: (id?: string) => void }) => {
  const edit = useEdit();
  const endpoint = edit?.endpoint;
  const [options, setOptions] = useState<Awaited<ReturnType<typeof tokenCreateOptions>> | null>(
    null
  );
  const [id, setId] = useState('');
  const [type, setType] = useState('');
  const [file, setFile] = useState('');
  const [value, setValue] = useState('');
  const [description, setDescription] = useState('');
  const [status, setStatus] = useState<'saving' | 'saved'>();
  const busy = Boolean(status);
  const [message, setMessage] = useState<string | null>(null);

  useEffect(() => {
    if (!open || !endpoint) return;
    let active = true;
    editRequest<Awaited<ReturnType<typeof tokenCreateOptions>>>(endpoint, undefined, {
      'token-create': '1',
    })
      .then((data) => {
        if (!active) return;
        setOptions(data);
        setFile(data.files.length === 1 ? data.files[0].path : '');
      })
      .catch((error: Error) => {
        if (active) setMessage(error.message);
      });
    return () => {
      active = false;
    };
  }, [open, endpoint]);

  if (!edit) return null;
  const t = getEditMessages(edit).edit;
  const files =
    options?.files.map(({ path, mode }) => ({
      display: mode === null ? path : `${path} (${modeTitle(mode, edit)})`,
      value: path,
    })) ?? [];
  const ready = Boolean(id.trim() && type && file && value.trim());
  const save = async () => {
    if (!ready || busy) return;
    setStatus('saving');
    setMessage(null);
    try {
      const saved = await editRequest<{ id: string }>(edit.endpoint, {
        action: 'token-create',
        id: id.trim(),
        type,
        file,
        value,
        description,
      });
      setStatus('saved');
      onClose(saved.id);
    } catch (error) {
      if (error instanceof EditRequestError && error.code === 'token-exists') {
        setMessage(t.tokenExists);
      } else if (error instanceof EditRequestError && error.code === 'unreadable-value') {
        setMessage(type === 'dimension' ? t.tokenDimension : t.tokenInvalidValue(type));
      } else {
        setMessage((error as Error).message);
      }
      setStatus(undefined);
    }
  };

  return (
    <Dialog
      id='tb-token-create'
      open={open}
      onOpenChange={(next) => {
        if (!next && status !== 'saving') onClose();
      }}
      onClose={() => {
        setOptions(null);
        setStatus(undefined);
        setId('');
        setType('');
        setFile('');
        setValue('');
        setDescription('');
        setMessage(null);
      }}
      aria-label={t.tokenCreate}
    >
      <Dialog.Header className='tb-root'>
        <h2 className='tb:text-h24 tb:text-text-primary tb:tracking-[-0.02em]'>{t.tokenCreate}</h2>
      </Dialog.Header>
      <Dialog.Body className='tb-root tb:pb-24'>
        <fieldset
          disabled={busy}
          className='tb:m-0 tb:flex tb:min-w-0 tb:flex-col tb:gap-y-16 tb:border-0 tb:p-0'
        >
          {options && files.length === 0 && <p className='tb:text-t14'>{t.tokenNoFiles}</p>}
          {options && files.length > 0 && (
            <>
              <Label
                text={t.tokenPath}
                description={t.tokenPathHint}
              >
                <Input>
                  <Input.Control
                    value={id}
                    onChange={setId}
                    spellCheck={false}
                  />
                </Input>
              </Label>
              <Label text={t.tokenType}>
                <Select
                  size='m'
                  placeholder={t.tokenType}
                  options={options.types.map((type) => ({ display: type, value: type }))}
                  value={type ? { display: type, value: type } : undefined}
                  onChange={(option) => setType(option?.value ?? '')}
                />
              </Label>
              <Label text={t.tokenFile}>
                <Select
                  size='m'
                  placeholder={t.tokenFile}
                  options={files}
                  value={files.find((item) => item.value === file)}
                  onChange={(option) => setFile(option?.value ?? '')}
                />
              </Label>
              <Label
                text={t.tokenBase}
                description={t.tokenHint}
              >
                <Textarea
                  value={value}
                  onChange={setValue}
                  rows={Math.min(14, value.split('\n').length + 1)}
                  spellCheck={false}
                  style={{ fontFamily: 'var(--tb-font-mono)' }}
                />
              </Label>
              <Label text={t.description}>
                <Textarea
                  value={description}
                  onChange={setDescription}
                  rows={2}
                />
              </Label>
            </>
          )}
          {message && (
            <span
              role='alert'
              className='tb:text-t14 tb:text-danger-300'
            >
              {message}
            </span>
          )}
        </fieldset>
      </Dialog.Body>
      <Dialog.Footer className='tb-root'>
        <div className='tb:flex tb:flex-wrap tb:items-center tb:gap-x-12 tb:gap-y-8'>
          {status === 'saved' ? (
            <p role='status'>{t.tokenCreated}</p>
          ) : (
            <Button
              size='m'
              color='primary'
              loading={busy}
              disabled={!ready || busy}
              onClick={() => void save()}
              className='tb:w-auto!'
            >
              {t.tokenCreate}
            </Button>
          )}
          <Button
            size='m'
            color='secondary'
            theme='border'
            disabled={status === 'saving'}
            onClick={() => onClose()}
            className='tb:w-auto!'
          >
            {status === 'saved' ? t.close : t.cancel}
          </Button>
        </div>
      </Dialog.Footer>
    </Dialog>
  );
};

export default TokenCreate;
