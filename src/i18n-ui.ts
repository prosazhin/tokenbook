import { pickMessages, type MessageLocale } from './i18n-custom.ts';

// Тексты каркаса сайта: поиск, меню языка и темы, логотип. Отдельно от i18n.ts, чтобы словарь не разрастался.
const dictionary = {
  ru: {
    searchStart: 'Начните вводить',
    searchResults: 'Результаты поиска',
    language: 'Язык',
    languagesTitle: 'Поддерживаемые языки',
    theme: 'Тема',
    version: 'Версия',
    languageNames: { ru: 'Русский', en: 'English' } as Record<string, string>,
    menuSettings: 'Настройки сайта',
    builtWith: 'Собрано с помощью',
    brandLabel: 'tokens',
  },
  en: {
    searchStart: 'Start typing',
    searchResults: 'Search results',
    language: 'Language',
    languagesTitle: 'Supported languages',
    theme: 'Theme',
    version: 'Version',
    languageNames: { ru: 'Русский', en: 'English' } as Record<string, string>,
    menuSettings: 'Site settings',
    builtWith: 'Built with',
    brandLabel: 'tokens',
  },
};

export type UiMessages = (typeof dictionary)['ru'];
export const uiEnglish = dictionary.en;

export const getUiMessages = (locale: MessageLocale): UiMessages =>
  pickMessages('ui', dictionary as Record<string, UiMessages>, locale);
