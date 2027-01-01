// Тексты для клиентских компонентов (карточка токена, плитки): только нужные строки и только на языке
// страницы. Словари целиком в браузер не попадают — в них все языки сразу. Файл серверный.

import { AUDIT_CHECKS, type AuditCheckId } from '../core/features.ts';
import { getAuditMessages, type AuditMessages } from '../i18n-audit.ts';
import { serializeMessages, type MessageLocale } from '../i18n-custom.ts';
import { getMessages, type Messages } from '../i18n.ts';

const SITE_KEYS = [
  'close',
  'copied',
  'copyFailed',
  'copy',
  'dark',
  'deprecated',
  'definitionChanged',
  'resolvedValueChanged',
  'descriptionChanged',
  'goTo',
  'guidelines',
  'history',
  'historyAdded',
  'historyRenamed',
  'inCode',
  'light',
  'nextToken',
  'noLongerDeprecated',
  'nowDeprecated',
  'openToken',
  'cardLoading',
  'cardUnavailable',
  'cardLoadError',
  'cardRetry',
  'cardOutdated',
  'cardReload',
  'prevToken',
  'referencedBy',
  'references',
  'sample',
  'type',
  'usage',
  'value',
  'variable',
] as const satisfies readonly (keyof Messages)[];

export interface ClientText {
  site: Pick<Messages, (typeof SITE_KEYS)[number]>;
  audit: {
    levels: AuditMessages['levels'];
    findings: Pick<AuditMessages['findings'], 'title' | 'families' | 'kinds'>;
    /** Заголовки проверок: ссылка из находки на блок аудита. */
    checks: Record<AuditCheckId, string>;
  };
}

/** Тексты для браузера в виде данных (шаблоны с числами — объектами). */
export const clientText = (locale: MessageLocale) => {
  const t = getMessages(locale);
  const a = getAuditMessages(locale);
  const text: ClientText = {
    site: Object.fromEntries(SITE_KEYS.map((key) => [key, t[key]])) as ClientText['site'],
    audit: {
      levels: a.levels,
      findings: { title: a.findings.title, families: a.findings.families, kinds: a.findings.kinds },
      checks: Object.fromEntries(AUDIT_CHECKS.map((id) => [id, a.checks[id].title])) as Record<
        AuditCheckId,
        string
      >,
    },
  };
  return serializeMessages(text);
};
