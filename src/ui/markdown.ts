import { Marked, type Tokens } from 'marked';
import { TOKENS_PAGE } from '../core/features.ts';
import { replaceReferences, setHeadingLevel } from '../core/rules.ts';
import { modelTokens } from '../core/tree.ts';
import type { TokenbookModel } from '../core/types.ts';
import { href } from './utils.ts';

const DO = /^(do|можно|хорошо|правильно)$/i;
const DONT = /^(don[’']?t|нельзя|плохо|неправильно)$/i;

/** Заголовки «Можно» / «Нельзя» получают класс — список под ними красится в зелёный или красный. */
const marked = new Marked({
  gfm: true,
  renderer: {
    heading(this: { parser: { parseInline: (tokens: Tokens.Generic[]) => string } }, token) {
      const { tokens, depth, text } = token as Tokens.Heading;
      const plain = text.replace(/[:.!\s]+$/, '').trim();
      const kind = DO.test(plain) ? 'tb-rule-do' : DONT.test(plain) ? 'tb-rule-dont' : '';
      const attr = kind ? ` class="${kind}"` : '';
      return `<h${depth}${attr}>${this.parser.parseInline(tokens)}</h${depth}>\n`;
    },
  },
});

const links = new WeakMap<TokenbookModel, Map<string, Map<string, string>>>();

/** Токены сайта: id → путь общей страницы токенов (кэш на модель и маршрут). */
const tokenLinks = (model: TokenbookModel, route: string) => {
  const byRoute = links.get(model) ?? new Map<string, Map<string, string>>();
  links.set(model, byRoute);
  let map = byRoute.get(route);
  if (!map) {
    map = new Map(modelTokens(model).map(({ token }) => [token.id, href(route, TOKENS_PAGE)]));
    byRoute.set(route, map);
  }
  return map;
};

/**
 * Как строить обычные ссылки (не `next/link`): Next не добавит к ним `basePath`
 * и завершающий слэш сам.
 */
export interface LinkOptions {
  basePath?: string;
  trailingSlash?: boolean;
}

/** HTML своей страницы: `{id}` → ссылка на карточку, крупнейший заголовок — h2 (h1 — заголовок страницы). */
export const renderPage = (
  markdown: string,
  model: TokenbookModel,
  route: string,
  links: LinkOptions = {}
) => {
  const hrefs = tokenLinks(model, route);
  const text = replaceReferences(markdown, (id) => {
    const path = hrefs.get(id);
    if (!path) return null;
    const slash = links.trailingSlash && !path.endsWith('/') ? '/' : '';
    return `[\`${id}\`](${links.basePath ?? ''}${path}${slash}?token=${encodeURIComponent(id).replaceAll('(', '%28').replaceAll(')', '%29')})`;
  });
  return marked.parse(setHeadingLevel(text, 2), { async: false });
};

/** HTML правила: `{id}` → ссылка на карточку, крупнейший заголовок — h3. */
export const renderRule = (
  markdown: string,
  model: TokenbookModel,
  route: string,
  links: LinkOptions = {}
) => {
  const hrefs = tokenLinks(model, route);
  const text = replaceReferences(markdown, (id) => {
    const path = hrefs.get(id);
    if (!path) return null;
    const slash = links.trailingSlash && !path.endsWith('/') ? '/' : '';
    return `[\`${id}\`](${links.basePath ?? ''}${path}${slash}?token=${encodeURIComponent(id).replaceAll('(', '%28').replaceAll(')', '%29')})`;
  });
  return marked.parse(setHeadingLevel(text, 3), { async: false });
};
