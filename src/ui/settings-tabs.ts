import type { EditMessages } from '../i18n-edit.ts';

/** Якоря блоков настроек сохраняются при переносе между вкладками. */
export type SettingsTab = keyof EditMessages['settingsTabs'];
