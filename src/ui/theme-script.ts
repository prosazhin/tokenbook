export const THEME_STORAGE_KEY = 'tokenbook-theme';

/** Выполняется до гидрации, чтобы тема сайта не мигала. */
export const themeScript = `try{var d=document.documentElement,t=localStorage.getItem('${THEME_STORAGE_KEY}');if(t)d.dataset.theme=t}catch(e){}`;

/** Метка элемента, относящегося к одной теме токенов (для разметки и тестов). */
export const modeItem = (mode: string | null | undefined) =>
  mode ? { 'data-tb-mode-item': mode } : {};
