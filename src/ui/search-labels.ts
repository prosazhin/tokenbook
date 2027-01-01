import type { MessageLocale } from '../i18n-custom.ts';
import { getUiMessages } from '../i18n-ui.ts';
import type { Messages } from '../i18n.ts';

/** Подписи поиска для клиентского компонента: собираются на сервере. */
export const searchLabels = (t: Messages, locale: MessageLocale) => ({
  search: t.search,
  placeholder: t.searchPlaceholder,
  empty: t.searchEmpty,
  loadError: t.searchLoadError,
  retry: t.cardRetry,
  nearest: t.searchNearest,
  clear: t.searchClear,
  start: getUiMessages(locale).searchStart,
  close: t.close,
});
