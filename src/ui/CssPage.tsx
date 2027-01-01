import { basename } from 'node:path';
import { cssBlocks, GENERATE_FILES, generateFile, TailwindConflictError } from '../core/css.ts';
import type { TokenbookModel } from '../core/types.ts';
import { modeTitle, type Messages } from '../i18n.ts';
import ContextTabs from './ContextTabs.tsx';
import PageHeader from './PageHeader.tsx';

interface CssPageProps {
  model: TokenbookModel;
  route: string;
  t: Messages;
}

/**
 * Страница «CSS»: файлы стилей из токенов. Какие форматы собираются (CSS-переменные, Tailwind, SCSS, Less)
 * и куда их сохранять — в настройках, ключ `generate`.
 */
const CssPage = async ({ model, t }: CssPageProps) => {
  // Запись на диск нужна только в `dev`: в статичный сайт её код не попадает.
  const GenerateSave =
    process.env.TOKENBOOK_BUILD === '1' ? null : (await import('./GenerateSave.tsx')).default;
  const blocks = cssBlocks(model);
  let conflict: string | undefined;
  const files: { name: string; content: string }[] = [];
  for (const item of model.generate) {
    const path = item.path?.trim();
    const name = path && !/[\\/]$/.test(path) ? basename(path) : GENERATE_FILES[item.format];
    try {
      files.push({ name, content: generateFile(model, item.format) });
    } catch (error) {
      if (!(error instanceof TailwindConflictError)) throw error;
      conflict = error.message;
      continue;
    }
    // CSS с несколькими темами — ещё и по одной теме: блок можно скопировать отдельно.
    if (item.format === 'css' && blocks.length > 1) {
      for (const block of blocks) {
        files.push({ name: modeTitle(block.mode, model), content: block.css });
      }
    }
  }

  return (
    <article className='tb:flex tb:flex-col tb:gap-y-32'>
      <PageHeader
        title={t.cssPage}
        help={{ topic: 'settings', block: 'generate' }}
      />
      {GenerateSave && model.preview && (
        <GenerateSave
          items={model.generate.map((item) => ({ format: item.format, path: item.path ?? '' }))}
        />
      )}
      {conflict && (
        <p
          role='alert'
          className='tb:text-t14 tb:text-danger-300 tb:break-words'
        >
          {conflict}
        </p>
      )}
      <ContextTabs
        files={files}
        labels={{ open: t.openFile, copy: t.copy, copied: t.copied, files: t.cssPage }}
      />
    </article>
  );
};

export default CssPage;
