'use client';

import { Button, Input } from '@prosazhin/pbcomponents';
import { useState } from 'react';
import type { AuditMessages } from '../../i18n-audit.ts';
import { useEdit } from '../EditContext.tsx';
import { Label } from '../form-parts.tsx';
import { useSettingsPatch } from '../use-settings-patch.ts';

/** Запятая внутри {a,b} — часть глоба, а не разделитель. */
const splitGlobs = (value: string) =>
  value
    .split(/,(?![^{}]*\})/)
    .map((item) => item.trim())
    .filter(Boolean);

/**
 * Режим правки: проверка «Использование в коде» не настроена — пути к коду задаются прямо в блоке проверки,
 * без захода в настройки. После сохранения страница сама покажет отчёт.
 */
const UsageSetup = ({
  text,
  paths,
  suggest,
  failed,
}: {
  /** Только строки: весь словарь с функциями в клиентский компонент передать нельзя. */
  text: AuditMessages['checks']['usage']['setup'];
  paths: string[];
  suggest: string[];
  /** Пути уже заданы, но прочитать по ним код не вышло. */
  failed: boolean;
}) => {
  const edit = useEdit();
  const settings = useSettingsPatch();
  const [value, setValue] = useState(paths.join(', '));
  if (!edit) return null;
  return (
    <div className='tb:flex tb:max-w-680 tb:flex-col tb:gap-y-12'>
      <p className='tb:text-t14 tb:text-text-primary'>{failed ? text.failed : text.text}</p>
      <Label text={text.label}>
        <Input size='s'>
          <Input.Control
            value={value}
            placeholder={suggest[0] ?? 'src'}
            onChange={setValue}
          />
        </Input>
      </Label>
      {suggest.length > 0 && (
        <div className='tb:text-t14 tb:text-text-primary tb:flex tb:flex-wrap tb:items-center tb:gap-8'>
          <span>{text.suggest}</span>
          {suggest.map((item) => (
            <Button
              key={item}
              size='xs'
              color='secondary'
              theme='border'
              onClick={() => setValue(item)}
              className='tb:w-auto!'
            >
              {item}
            </Button>
          ))}
        </div>
      )}
      {settings.error && (
        <span
          role='alert'
          className='tb:text-t14 tb:text-danger-300'
        >
          {settings.error}
        </span>
      )}
      <div>
        <Button
          size='s'
          color='primary'
          loading={settings.busy}
          disabled={splitGlobs(value).length === 0}
          onClick={() => void settings.save({ usage: splitGlobs(value) })}
          className='tb:w-auto!'
        >
          {text.save}
        </Button>
      </div>
    </div>
  );
};

export default UsageSetup;
