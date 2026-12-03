'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';
import type { Settings } from '../core/settings.ts';
import { editRequest } from './edit-request.ts';
import { useEdit } from './EditContext.tsx';

/**
 * Режим правки: сохранить часть настроек прямо со страницы, где они нужны (пути, режим MCP, папка копий).
 * Остальные настройки не трогаются; после записи страница обновляется. Ошибка приходит текстом.
 */
export function useSettingsPatch() {
  const edit = useEdit();
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const save = async (patch: Partial<Settings>) => {
    if (!edit) return false;
    setBusy(true);
    setError(null);
    try {
      await editRequest(edit.endpoint, { action: 'settings-patch', patch });
      router.refresh();
      return true;
    } catch (caught) {
      setError((caught as Error).message);
      return false;
    } finally {
      setBusy(false);
    }
  };

  return { save, busy, error, setError };
}
