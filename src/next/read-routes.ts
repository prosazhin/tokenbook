import { createHash } from 'node:crypto';
import { auditTokens, tokenFindings } from '../core/audit.ts';
import { contextFile, type ContextFile } from '../core/context.ts';
import { tokenHistory } from '../core/history.ts';
import { handleMcpHttp } from '../core/mcp.ts';
import { searchIndex } from '../core/search.ts';
import { modelTokens } from '../core/tree.ts';
import type { Locale, TokenbookModel, TokenModel } from '../core/types.ts';
import type { LinkOptions } from '../ui/markdown.ts';
import { tokenCardData } from '../ui/TokensPage.tsx';

const CONTENT_TYPES: Record<ContextFile, string> = {
  'llms.txt': 'text/plain; charset=utf-8',
  'llms-full.txt': 'text/plain; charset=utf-8',
  'tokens.md': 'text/markdown; charset=utf-8',
  'tokens.json': 'application/json; charset=utf-8',
  'DESIGN.md': 'text/markdown; charset=utf-8',
};

export function createReadRoutes(
  getModel: (locale?: Locale) => Promise<TokenbookModel>,
  {
    route,
    links,
    siteUrl,
    contextUrl,
    edit,
    localConfig,
  }: {
    localConfig?: string;
    route: string;
    links: LinkOptions;
    siteUrl: string;
    contextUrl?: string;
    edit: boolean;
  }
) {
  const cardRevisions = new WeakMap<TokenbookModel, string>();
  const cardRevision = (model: TokenbookModel) => {
    let revision = cardRevisions.get(model);
    if (!revision) {
      revision = createHash('sha256')
        .update(JSON.stringify([model, route, links]))
        .digest('hex')
        .slice(0, 20);
      cardRevisions.set(model, revision);
    }
    return revision;
  };
  /**
   * Route handler публичного MCP-сервера (`app/mcp/route.ts` → `export const POST = tokenbook.mcpRoute.POST`).
   * Отвечает, только если в конфиге `"mcp": "public"`; нужен сервер на Node, статичная сборка его не отдаёт.
   */
  const mcpCors = {
    'access-control-allow-origin': '*',
    'access-control-allow-methods': 'POST, OPTIONS',
    'access-control-allow-headers': 'content-type, mcp-protocol-version, mcp-session-id',
  };
  const mcpRoute = {
    async POST(request: Request) {
      const model = await getModel();
      if (model.mcp !== 'public') return new Response(null, { status: 404 });
      let body: unknown;
      let reader: ReadableStreamDefaultReader<Uint8Array> | undefined;
      try {
        reader = request.body?.getReader();
        const decoder = new TextDecoder();
        let bytes = 0;
        let raw = '';
        while (reader) {
          const { done, value } = await reader.read();
          if (done) break;
          bytes += value.byteLength;
          if (bytes > 1024 * 1024) {
            void reader.cancel().catch(() => undefined);
            return new Response(null, { status: 413, headers: mcpCors });
          }
          raw += decoder.decode(value, { stream: true });
        }
        body = JSON.parse(raw + decoder.decode());
      } catch {
        return Response.json(
          { jsonrpc: '2.0', id: null, error: { code: -32700, message: 'Parse error' } },
          { status: 400, headers: mcpCors }
        );
      } finally {
        reader?.releaseLock();
      }
      const result = await handleMcpHttp(
        async () => model,
        body,
        localConfig
          ? {
              config: localConfig,
              host: request.headers.get('host'),
              origin: request.headers.get('origin'),
            }
          : undefined
      );
      const headers = model.devRevision
        ? { ...mcpCors, 'x-tokenbook-revision': model.devRevision }
        : mcpCors;
      return result.body === undefined
        ? new Response(null, { status: result.status, headers })
        : Response.json(result.body, { status: result.status, headers });
    },
    OPTIONS() {
      return new Response(null, { status: 204, headers: mcpCors });
    },
  };

  /**
   * Индекс поиска отдельным файлом на язык: `app/tokenbook-search/[file]/route.ts` →
   * `export const GET = tokenbook.searchRoute.GET` и `generateStaticParams` оттуда же. Адрес папки — `searchUrl`.
   */
  const searchRoute = {
    async generateStaticParams() {
      return (await getModel()).locales.map((locale) => ({ file: `${locale}.json` }));
    },
    async GET(_request: Request, context: { params: Promise<{ file: string }> }) {
      const base = await getModel();
      const locale = (await context.params).file.replace(/\.json$/, '') as Locale;
      if (!base.locales.includes(locale)) return new Response(null, { status: 404 });
      const model = locale === base.locale ? base : await getModel(locale);
      return Response.json(searchIndex(model));
    },
  };

  const cardIndexes = new WeakMap<
    TokenbookModel,
    {
      byId: Map<string, TokenModel>;
      bySection: Map<string, TokenModel[]>;
      findings: ReturnType<typeof tokenFindings>;
      history: ReturnType<typeof tokenHistory>;
    }
  >();

  /** GET и generateStaticParams для `[locale]/[file]/route.ts` в папке `cardUrl`. */
  const cardRoute = {
    async generateStaticParams() {
      const base = await getModel();
      return (
        await Promise.all(
          base.locales.map(async (locale) => {
            const model = locale === base.locale ? base : await getModel(locale);
            const revision = cardRevision(model);
            return model.sections.map((_, index) => ({
              locale,
              file: `${index}-${revision}.json`,
            }));
          })
        )
      ).flat();
    },
    async GET(_request: Request, context: { params: Promise<{ locale: string; file: string }> }) {
      const { locale, file } = await context.params;
      const base = await getModel();
      const match = /^(0|[1-9]\d*)-([a-f0-9]{20})\.json$/.exec(file);
      if (!base.locales.includes(locale as Locale) || !match) {
        return new Response(null, { status: 404 });
      }
      const model = locale === base.locale ? base : await getModel(locale as Locale);
      const section = model.sections[Number(match[1])];
      if (!section || match[2] !== cardRevision(model)) return new Response(null, { status: 404 });
      let index = cardIndexes.get(model);
      if (!index) {
        const byId = new Map<string, TokenModel>();
        const bySection = new Map<string, TokenModel[]>();
        for (const { token, section } of modelTokens(model)) {
          byId.set(token.id, token);
          const tokens = bySection.get(section.id);
          if (tokens) tokens.push(token);
          else bySection.set(section.id, [token]);
        }
        index = {
          byId,
          bySection,
          findings: tokenFindings(auditTokens(model), model),
          history: model.publish.changelog || model.preview ? tokenHistory(model.changelog) : {},
        };
        cardIndexes.set(model, index);
      }
      return Response.json(
        tokenCardData(
          model,
          locale === base.locale ? route : `${route}/${locale}`,
          links,
          index.bySection.get(section.id) ?? [],
          index.findings,
          index
        )
      );
    },
  };

  /**
   * GET-обработчик для route handler: `app/tokens/llms.txt/route.ts` →
   * `export const GET = tokenbook.contextRoute('llms.txt')`.
   */
  function contextRoute(file: ContextFile) {
    return async function GET() {
      const model = await getModel();
      if (model.context.files[file] === false || (!model.publish.agents && !edit)) {
        return new Response(null, { status: 404 });
      }
      const body = contextFile(model, file, { baseUrl: contextUrl ?? siteUrl, siteUrl });
      return new Response(body, {
        headers: {
          'content-type': CONTENT_TYPES[file],
          ...(model.devRevision
            ? { 'x-tokenbook-revision': model.devRevision, 'cache-control': 'no-store' }
            : {}),
        },
      });
    };
  }

  return { cardRevision, contextRoute, searchRoute, cardRoute, mcpRoute };
}
