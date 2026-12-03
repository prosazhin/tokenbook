import type { FigmaStatus } from '../core/import.ts';
import type { Settings } from '../core/settings.ts';
import type { TokenbookModel } from '../core/types.ts';
import type { Messages } from '../i18n.ts';
import ImportForm from './ImportForm.tsx';
import PageHeader from './PageHeader.tsx';
import SettingsForm from './SettingsForm.tsx';

interface SettingsPageProps {
  model: TokenbookModel;
  settings: Settings;
  /** Статус токена Figma: нужен блоку «Импорт». */
  figma: FigmaStatus;
  t: Messages;
}

/**
 * Страница «Настройки» (`tokenbook dev`): все блоки подряд, меню ведёт к ним по якорям.
 * Форма одна и сохраняется в tokenbook.config.json, файл Figma — отдельно, в .tokenbook/.
 */
const SettingsPage = ({ model, settings, figma, t }: SettingsPageProps) => (
  <article className='tb:flex tb:flex-col tb:gap-y-40'>
    <PageHeader
      title={t.settings}
      help={{ topic: 'settings' }}
    />
    <SettingsForm
      settings={settings}
      figma={figma}
      importForm={<ImportForm figma={figma} />}
      sections={model.sections.map((section) => ({
        id: section.id,
        title: section.title,
        count: section.count,
      }))}
    />
  </article>
);

export default SettingsPage;
