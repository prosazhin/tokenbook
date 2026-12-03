'use client';

import { EyeIcon, EyeSlashIcon, PencilIcon, PlusIcon, XMarkIcon } from '@heroicons/react/16/solid';
import { Button, ConfirmPopover, Dialog, Input, Tooltip } from '@prosazhin/pbcomponents';
import clsx from 'clsx';
import { useId, useState, useSyncExternalStore } from 'react';
import { Label } from './form-parts.tsx';

export interface ItemField<T> {
  label: string;
  placeholder?: string;
  get: (item: T) => string;
  set: (item: T, value: string) => T;
}

export interface ItemListLabels {
  add: string;
  edit: string;
  remove: string;
  /** Вопрос в окне подтверждения; название элемента добавляется после него. */
  removeAsk: string;
  hide?: string;
  show?: string;
  save: string;
  cancel: string;
  empty: string;
}

/**
 * Список настроек одного вида (ссылки, темы, версии): строка с названием и подсказкой, справа — скрыть, изменить, удалить.
 * Добавление и правка идут в окне; список меняется сразу, а в файл всё уходит общей кнопкой «Сохранить».
 */
const ItemList = <T,>({
  items,
  onChange,
  fields,
  title,
  hint,
  newItem,
  labels,
  isHidden,
  setHidden,
}: {
  items: T[];
  onChange: (items: T[]) => void;
  fields: ItemField<T>[];
  /** Главный текст строки. */
  title: (item: T) => string;
  /** Второй, приглушённый текст строки. */
  hint?: (item: T) => string;
  newItem: T;
  labels: ItemListLabels;
  isHidden?: (item: T) => boolean;
  setHidden?: (item: T, hidden: boolean) => T;
}) => {
  // Окно закрывается с анимацией: значения остаются в `draft`, пока оно не скрылось, поэтому «открыто» — отдельное состояние.
  const [draft, setDraft] = useState<{ index: number | null; item: T } | null>(null);
  const [open, setOpen] = useState(false);
  const dialogId = `tb-item-${useId().replace(/:/g, '')}`;
  // Dialog pbcomponents выбирает начальные стили по window.innerWidth: до гидрации окна нет.
  const mounted = useSyncExternalStore(
    () => () => {},
    () => true,
    () => false
  );
  const close = () => setOpen(false);
  const start = (next: { index: number | null; item: T }) => {
    setDraft(next);
    setOpen(true);
  };
  const commit = () => {
    if (!draft) return;
    onChange(
      draft.index === null
        ? [...items, draft.item]
        : items.map((item, i) => (i === draft.index ? draft.item : item))
    );
    close();
  };
  const canHide = Boolean(isHidden && setHidden);

  return (
    <div className='tb:flex tb:flex-col tb:gap-y-8'>
      {items.length === 0 ? (
        <p className='tb:text-t14 tb:text-text-secondary'>{labels.empty}</p>
      ) : (
        <ul className='tb:border-secondary-200 tb:divide-secondary-200 tb:divide-y tb:overflow-hidden tb:rounded-12 tb:border'>
          {items.map((item, index) => {
            const hidden = Boolean(isHidden?.(item));
            return (
              <li
                key={index}
                className='tb:flex tb:items-center tb:gap-x-12 tb:px-12 tb:py-8'
              >
                <div
                  className={clsx(
                    'tb:flex tb:min-w-0 tb:flex-1 tb:flex-col',
                    hidden && 'tb:opacity-50'
                  )}
                >
                  <span className='tb:text-t14 tb:text-text-primary tb:truncate'>
                    {title(item) || '—'}
                  </span>
                  {hint && (
                    <span className='tb:text-t12 tb:text-text-secondary tb:truncate'>
                      {hint(item)}
                    </span>
                  )}
                </div>
                <div className='tb:flex tb:shrink-0 tb:gap-4'>
                  {canHide && (
                    <Tooltip content={hidden ? labels.show : labels.hide}>
                      <Button
                        size='s'
                        color='secondary'
                        theme='border'
                        leftIcon={hidden ? EyeSlashIcon : EyeIcon}
                        aria-label={hidden ? labels.show : labels.hide}
                        onClick={() =>
                          onChange(
                            items.map((it, i) => (i === index ? setHidden!(it, !hidden) : it))
                          )
                        }
                        className='tb:w-auto!'
                      />
                    </Tooltip>
                  )}
                  <Tooltip content={labels.edit}>
                    <Button
                      size='s'
                      color='secondary'
                      theme='border'
                      leftIcon={PencilIcon}
                      aria-label={labels.edit}
                      onClick={() => start({ index, item })}
                      className='tb:w-auto!'
                    />
                  </Tooltip>
                  {/* Тултип на обёртке: ConfirmPopover сам ставит свои обработчики на кнопку. */}
                  <Tooltip content={labels.remove}>
                    <span className='tb:inline-flex'>
                      <ConfirmPopover
                        title={labels.removeAsk}
                        description={title(item) || undefined}
                        color='danger'
                        confirmText={labels.remove}
                        cancelText={labels.cancel}
                        placement='bottom-end'
                        portal
                        onConfirm={() => onChange(items.filter((_, i) => i !== index))}
                      >
                        <Button
                          size='s'
                          color='secondary'
                          theme='border'
                          leftIcon={XMarkIcon}
                          aria-label={labels.remove}
                          className='tb:w-auto!'
                        />
                      </ConfirmPopover>
                    </span>
                  </Tooltip>
                </div>
              </li>
            );
          })}
        </ul>
      )}
      <div>
        <Button
          size='s'
          color='secondary'
          theme='border'
          leftIcon={PlusIcon}
          onClick={() => start({ index: null, item: newItem })}
          className='tb:w-auto!'
        >
          {labels.add}
        </Button>
      </div>
      {mounted && (
        <Dialog
          id={dialogId}
          open={open}
          onOpenChange={(open) => {
            if (!open) close();
          }}
          aria-label={draft?.index === null ? labels.add : labels.edit}
        >
          <Dialog.Header className='tb-root tb:pb-8'>
            <h2 className='tb:text-h24 tb:text-text-primary tb:tracking-[-0.02em]'>
              {draft?.index === null ? labels.add : labels.edit}
            </h2>
          </Dialog.Header>
          <Dialog.Body className='tb-root tb:py-8'>
            <div className='tb:flex tb:flex-col tb:gap-y-20'>
              {draft &&
                fields.map((field) => (
                  <Label
                    key={field.label}
                    text={field.label}
                  >
                    <Input size='m'>
                      <Input.Control
                        value={field.get(draft.item)}
                        placeholder={field.placeholder}
                        onChange={(value) =>
                          setDraft({ ...draft, item: field.set(draft.item, value) })
                        }
                      />
                    </Input>
                  </Label>
                ))}
            </div>
          </Dialog.Body>
          <Dialog.Footer className='tb-root'>
            <div className='tb:flex tb:flex-wrap tb:items-center tb:gap-x-12 tb:gap-y-8'>
              <Button
                size='m'
                color='primary'
                onClick={commit}
                className='tb:w-auto!'
              >
                {labels.save}
              </Button>
              <Button
                size='m'
                color='secondary'
                theme='border'
                onClick={close}
                className='tb:w-auto!'
              >
                {labels.cancel}
              </Button>
            </div>
          </Dialog.Footer>
        </Dialog>
      )}
    </div>
  );
};

export default ItemList;
