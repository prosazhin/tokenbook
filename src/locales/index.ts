import de from './de.ts';
import es from './es.ts';
import fr from './fr.ts';
import pt from './pt.ts';
import zh from './zh.ts';

/** Готовые переводы пакета: код языка → плоский набор «ключ → текст». */
const bundled: Record<string, Record<string, string>> = { de, fr, es, pt, zh };

export default bundled;
