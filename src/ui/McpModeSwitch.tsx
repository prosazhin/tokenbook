'use client';

import type { McpMode } from '../core/types.ts';
import { getEditMessages } from '../i18n-edit.ts';
import { useEdit } from './EditContext.tsx';
import { ToggleList, ToggleRow } from './form-parts.tsx';
import { useSettingsPatch } from './use-settings-patch.ts';

/** Включение MCP-сервера прямо на странице «Контекст для ИИ» (только `dev`): сохраняется сразу, в настройки ходить не нужно. */
const McpModeSwitch = ({ mode }: { mode: McpMode }) => {
  const edit = useEdit();
  const settings = useSettingsPatch();
  if (!edit) return null;
  const t = getEditMessages(edit).settingsPage;
  return (
    <section className='tb:flex tb:flex-col tb:gap-y-8'>
      <ToggleList>
        <ToggleRow
          title={t.mcpEnabled}
          description={t.mcpModeHints[mode]}
          checked={mode === 'public'}
          disabled={settings.busy}
          onChange={(on) => void settings.save({ mcp: on ? 'public' : 'off' })}
        />
      </ToggleList>
      {settings.error && (
        <span
          role='alert'
          className='tb:text-t14 tb:text-danger-300'
        >
          {settings.error}
        </span>
      )}
    </section>
  );
};

export default McpModeSwitch;
