import type { ReactNode } from 'react';
import type { HelpTopicId } from '../i18n-help.ts';
import HelpLink from './HelpLink.tsx';

interface PageHeaderProps {
  title: string;
  /** Вводный абзац под заголовком. */
  description?: string;
  /** Кнопка у правого края строки заголовка. */
  action?: ReactNode;
  /** Страница «Помощь» про эту страницу (только `tokenbook dev`). */
  help?: { topic: HelpTopicId; block?: string };
  /** Элементы управления страницей: переключатель тем и т. п. */
  children?: ReactNode;
}

/** Шапка страницы: заголовок, вводный текст — одинаковая на всех страницах. */
const PageHeader = ({ title, description, action, help, children }: PageHeaderProps) => (
  <header className='tb:flex tb:flex-col tb:gap-y-12'>
    <div className='tb:flex tb:flex-col tb:gap-y-8'>
      <div className='tb:flex tb:flex-wrap tb:items-center tb:justify-between tb:gap-x-12 tb:gap-y-8'>
        <h1 className='tb:text-h24 tb:sm-min:text-h32 tb:text-text-primary tb:tracking-[-0.02em] tb:wrap-anywhere'>
          {title}
        </h1>
        {(action || help) && (
          <div className='tb:flex tb:items-center tb:gap-x-8'>
            {action}
            {help && <HelpLink {...help} />}
          </div>
        )}
      </div>
      {description && (
        <p className='tb:text-t16 tb:text-text-primary tb:max-w-680'>{description}</p>
      )}
    </div>
    {children}
  </header>
);

export default PageHeader;
