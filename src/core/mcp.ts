import { impactPage, impactTool, readImpact } from './mcp-impact.ts';
import { AUDIT_CHECKS, AUDIT_TITLES, auditEntries, auditFindings, auditTokens } from './audit.ts';
import { nearestByValue } from './nearest.ts';
import { contrastRatio, wcag } from './contrast.ts';
import { cssUsage } from './usage.ts';
import { publishedModel } from './context.ts';
import { isObject } from './json.ts';
import { searchIndex, searchTokens } from './search.ts';
import { allTokens, modelTokens, ruleKeysFor, ruleTargets } from './tree.ts';
import type { McpToolId } from './features.ts';
import type { TokenbookModel } from './types.ts';

type Args = Record<string, unknown>;

const TOOLS = [
  {
    name: 'list_sections',
    description:
      'Sections of the token documentation (color, typography, spacing…): id, title, token count and themes. Start here to see what exists.',
    inputSchema: { type: 'object', properties: {} },
  },
  {
    name: 'list_tokens',
    description:
      'List tokens page by page, optionally of one section, of one group (id prefix, e.g. "color.text") or of one type. Use find_tokens to search, this to read everything.',
    inputSchema: {
      type: 'object',
      properties: {
        section: { type: 'string', description: 'Section id from list_sections' },
        group: { type: 'string', description: 'Token id prefix, e.g. color.text' },
        type: { type: 'string', description: 'DTCG type, e.g. color or dimension' },
        limit: { type: 'integer', description: 'Default 100, at most 500' },
        offset: { type: 'integer', description: 'Default 0' },
      },
    },
  },
  {
    name: 'find_tokens',
    description:
      'Find design tokens by name, CSS variable or value (e.g. "primary", "--color-bg", "#2563eb", "16px").',
    inputSchema: {
      type: 'object',
      properties: {
        query: { type: 'string' },
        limit: { type: 'integer', description: 'Default 20' },
      },
      required: ['query'],
    },
  },
  {
    name: 'nearest_token',
    description:
      'Tokens closest to a raw value: a CSS colour (#2563eb, rgb()) or a size (14px, 0.875rem). Use it to replace a hardcoded value with a token; "exact" marks a token with the same value.',
    inputSchema: {
      type: 'object',
      properties: {
        value: { type: 'string', description: 'CSS colour or size' },
        mode: { type: 'string', description: 'Theme to compare in; default the first' },
        limit: { type: 'integer', description: 'Default 5, at most 20' },
      },
      required: ['value'],
    },
  },
  {
    name: 'get_token',
    description:
      'One token: type, description, CSS variable and usage, names in code, deprecation, value per theme with reference chain, tokens it references and tokens that reference it.',
    inputSchema: {
      type: 'object',
      properties: { id: { type: 'string', description: 'Token id, e.g. color.action.default' } },
      required: ['id'],
    },
  },
  {
    name: 'get_rules',
    description:
      'Usage rules (Markdown) that apply to a token: general rules, section, group and token rules. Without id, the general rules.',
    inputSchema: { type: 'object', properties: { id: { type: 'string' } } },
  },
  {
    name: 'list_rules',
    description:
      'All usage rules (Markdown) at once, or only those of one section: general, section, group and token rules.',
    inputSchema: {
      type: 'object',
      properties: { section: { type: 'string', description: 'Section id from list_sections' } },
    },
  },
  {
    name: 'get_audit',
    description: `Accessibility and consistency audit of the tokens: ${AUDIT_CHECKS.join(', ')}. Returns the level and the findings of every check, or of one check, or only the findings about the tokens of one section.`,
    inputSchema: {
      type: 'object',
      properties: {
        check: { type: 'string', enum: [...AUDIT_CHECKS], description: 'One check; default all' },
        section: { type: 'string', description: 'Only findings about this section' },
      },
    },
  },
  {
    name: 'check_contrast',
    description:
      'WCAG 2.x contrast of a foreground on a background in every theme. Each side is a token id or a CSS colour (#rrggbb, rgb()). Translucent colours are laid over the theme surface.',
    inputSchema: {
      type: 'object',
      properties: {
        foreground: { type: 'string' },
        background: { type: 'string' },
        mode: { type: 'string', description: 'One theme; default all' },
      },
      required: ['foreground', 'background'],
    },
  },
  {
    name: 'resolve_reference',
    description:
      'Follow a token reference ("{color.primary}" or "color.primary") to its final value: the chain of tokens and the CSS value per theme.',
    inputSchema: {
      type: 'object',
      properties: { id: { type: 'string' }, mode: { type: 'string', description: 'Default all' } },
      required: ['id'],
    },
  },
  {
    name: 'get_changelog',
    description:
      'Recent token changes, newest first: additions, removals and before/after values and references by theme. Filter by token id to trace its history, including removed tokens.',
    inputSchema: {
      type: 'object',
      properties: {
        id: { type: 'string', description: 'Exact token id; omit to get all changes' },
        limit: { type: 'integer', description: 'Default 10 entries, at most 50' },
        offset: { type: 'integer', description: 'Default 0' },
      },
    },
  },
];

/** Результат инструмента или `Error` с текстом для агента. */
function callTool(model: TokenbookModel, name: string, args: Args): unknown {
  if (name === 'get_changelog') {
    const id = String(args.id ?? '').trim();
    const limit = Math.min(Math.max(Math.trunc(Number(args.limit)) || 10, 1), 50);
    const offset = Math.max(Math.trunc(Number(args.offset)) || 0, 0);
    const entries = id
      ? model.changelog.flatMap((entry) => {
          const added = entry.added.filter((token) => token.id === id || token.replaces === id);
          const removed = entry.removed.filter(
            (token) => token.id === id || added.some((item) => item.replaces === token.id)
          );
          const changed = entry.changed.filter((token) => token.id === id);
          return added.length + removed.length + changed.length > 0
            ? [{ ...entry, added, removed, changed }]
            : [];
        })
      : model.changelog;
    return { total: entries.length, offset, items: entries.slice(offset, offset + limit) };
  }
  const tokens = new Map(modelTokens(model).map(({ token }) => [token.id, token]));
  const find = (value: unknown) => {
    const id = String(value ?? '')
      .trim()
      .replace(/^\{|\}$/g, '');
    const token = tokens.get(id);
    if (!token) throw new Error(`Token not found: ${id}. Try find_tokens.`);
    return token;
  };
  /** CSS-цвет стороны пары: токен (в теме) или сам цвет. */
  const colorIn = (side: unknown, mode: string) => {
    const value = String(side ?? '').trim();
    const token = tokens.get(value.replace(/^\{|\}$/g, ''));
    if (token) return token.modes[mode]?.css;
    // Похоже на id токена (`color.txt.primary`), а токена нет: опечатка, а не «не тот формат цвета».
    if (/^\{?[\w$-]+(\.[\w$-]+)+\}?$/.test(value) || /^\{.*\}$/.test(value)) {
      throw new Error(`Token not found: ${value}. Try find_tokens.`);
    }
    return value;
  };

  /** Раздел по id или ошибка со списком доступных. */
  const sectionOf = (value: unknown) => {
    const id = String(value ?? '').trim();
    const section = model.sections.find((item) => item.id === id);
    if (!section) {
      throw new Error(
        `Section not found: ${id}. Available: ${model.sections.map((item) => item.id).join(', ')}`
      );
    }
    return section;
  };

  if (name === 'list_sections') {
    return {
      themes: model.modes,
      sections: model.sections.map((section) => ({
        id: section.id,
        title: section.title,
        description: section.description,
        tokens: section.count,
      })),
    };
  }

  if (name === 'list_tokens') {
    const group = String(args.group ?? '').trim();
    const type = String(args.type ?? '').trim();
    const limit = Math.min(Math.max(Math.trunc(Number(args.limit)) || 100, 1), 500);
    const offset = Math.max(Math.trunc(Number(args.offset)) || 0, 0);
    const pool = modelTokens(
      args.section ? { ...model, sections: [sectionOf(args.section)] } : model
    );
    const matching = pool.filter(
      ({ token }) =>
        (!group || token.id === group || token.id.startsWith(`${group}.`)) &&
        (!type || token.type === type)
    );

    return {
      total: matching.length,
      offset,
      items: matching.slice(offset, offset + limit).map(({ token, section }) => ({
        id: token.id,
        type: token.type,
        cssVar: token.cssVar,
        value: Object.values(token.modes)[0]?.css,
        section: section.id,
      })),
    };
  }

  if (name === 'list_rules') {
    const section = args.section ? sectionOf(args.section) : undefined;
    const keys = section
      ? [
          ...new Set([
            'index',
            ...section.groups.flatMap((group) => ruleKeysFor(group.path)),
            ...ruleTargets(section),
          ]),
        ].filter((key) => Object.hasOwn(model.rules, key))
      : Object.keys(model.rules);
    return keys.map((key) => ({ key, markdown: model.rules[key] }));
  }

  if (name === 'get_audit') {
    const audit = auditTokens(model);
    const check = args.check ? String(args.check) : undefined;
    if (check && !AUDIT_CHECKS.includes(check as (typeof AUDIT_CHECKS)[number])) {
      throw new Error(`Unknown check. Available: ${AUDIT_CHECKS.join(', ')}`);
    }
    const ids = args.section
      ? new Set(
          sectionOf(args.section)
            .groups.flatMap(allTokens)
            .map((token) => token.id)
        )
      : null;
    return auditEntries(audit)
      .filter((entry) => !check || entry.id === check)
      .map(({ id, level }) => ({
        check: id,
        title: AUDIT_TITLES[id],
        level,
        findings: auditFindings(id, audit, model)
          .filter((item) => !ids || item.tokens.some((token) => ids.has(token)))
          .map((item) => item.line),
      }));
  }

  if (name === 'find_tokens') {
    const found = searchTokens(
      searchIndex(model),
      String(args.query ?? ''),
      Math.max(1, Math.trunc(Number(args.limit)) || 20)
    );
    return found.map((item) => ({
      id: item.id,
      type: item.type,
      cssVar: item.cssVar,
      value:
        Object.values(tokens.get(item.id)!.modes).find((mode) => mode.css === item.matchedValue)
          ?.css ?? item.value,
      section: item.section,
    }));
  }

  if (name === 'nearest_token') {
    const value = String(args.value ?? '').trim();
    const mode = args.mode ? String(args.mode) : model.modes[0];
    if (args.mode && !model.modes.includes(mode)) {
      throw new Error(`Unknown theme. Available: ${model.modes.join(', ')}`);
    }
    const limit = Math.min(Math.max(Math.trunc(Number(args.limit)) || 5, 1), 20);
    const surface = Object.hasOwn(model.surfaces, mode)
      ? colorIn(model.surfaces[mode], mode)
      : undefined;
    const near = nearestByValue(
      [...tokens.values()].flatMap((token) => {
        const css = token.modes[mode]?.css;
        return css ? [{ id: token.id, type: token.modes[mode].type ?? token.type, css }] : [];
      }),
      value,
      { surface, limit }
    );
    if (!near) {
      throw new Error(
        `Not a colour (#hex, rgb()) or a size (px, rem): ${value}. Try find_tokens for other values.`
      );
    }
    return near.items.map((item) => ({
      id: item.id,
      cssVar: tokens.get(item.id)!.cssVar,
      value: item.css,
      exact: item.exact,
      // Цвет — расстояние в OKLab (от ≈0,02 разница заметна), размер — разница в px.
      ...(near.kind === 'color'
        ? { distance: Number(item.distance.toFixed(3)) }
        : { differencePx: Number(Math.abs(item.distance).toFixed(2)) }),
    }));
  }

  if (name === 'get_token') {
    const token = find(args.id);
    return {
      id: token.id,
      type: token.type,
      description: token.description,
      cssVar: token.cssVar,
      usage: cssUsage(token),
      deprecated: token.deprecated,
      code: Object.fromEntries(token.code.map((item) => [item.label, item.name])),
      values: Object.fromEntries(
        Object.entries(token.modes).map(([mode, value]) => [
          mode,
          {
            type: value.type !== token.type ? value.type : undefined,
            css: value.css,
            aliases: value.aliases,
            usage:
              token.type === 'typography' || value.type === 'typography'
                ? cssUsage(token, mode)
                : undefined,
          },
        ])
      ),
      references: token.references,
      referencedBy: token.referencedBy,
    };
  }

  if (name === 'get_rules') {
    const token = args.id ? find(args.id) : undefined;
    const sections = token
      ? model.sections
          .filter((section) =>
            section.groups.some((group) => allTokens(group).some((item) => item.id === token.id))
          )
          .map((section) => section.id)
      : [];
    return ['index', ...sections, ...(token ? ruleKeysFor(token.path) : [])]
      .filter((key, index, list) => list.indexOf(key) === index && Object.hasOwn(model.rules, key))
      .map((key) => ({ key, markdown: model.rules[key] }));
  }

  if (name === 'check_contrast') {
    const modes = args.mode ? [String(args.mode)] : model.modes;
    if (modes.some((mode) => !model.modes.includes(mode))) {
      throw new Error(`Unknown theme. Available: ${model.modes.join(', ')}`);
    }
    return Object.fromEntries(
      modes.map((mode) => {
        const [fg, bg] = [colorIn(args.foreground, mode), colorIn(args.background, mode)];
        const surface = Object.hasOwn(model.surfaces, mode) ? model.surfaces[mode] : undefined;
        const ratio =
          fg && bg ? contrastRatio(fg, bg, surface ? colorIn(surface, mode) : undefined) : null;
        return [
          mode,
          ratio === null
            ? {
                error:
                  fg === undefined || bg === undefined
                    ? `Token has no value in theme ${mode}`
                    : 'Not an sRGB colour (hex or rgb()), cannot compute',
                foreground: fg,
                background: bg,
              }
            : { foreground: fg, background: bg, ratio: Number(ratio.toFixed(2)), ...wcag(ratio) },
        ];
      })
    );
  }

  if (name === 'resolve_reference') {
    const token = find(args.id);
    const modes = args.mode ? [String(args.mode)] : Object.keys(token.modes);
    return Object.fromEntries(
      modes.map((mode) => {
        const value = Object.hasOwn(token.modes, mode) ? token.modes[mode] : undefined;
        if (!value)
          throw new Error(
            `Unknown theme: ${mode}. Available: ${Object.keys(token.modes).join(', ')}`
          );
        return [mode, { chain: [token.id, ...value.aliases], css: value.css }];
      })
    );
  }

  throw new Error(`Unknown tool: ${name}`);
}

/**
 * Обрабатывает одно сообщение JSON-RPC. Ответ — объект, а для уведомлений — `null`.
 * Токены читаются из `getModel` на каждый вызов, чтобы правки файлов были видны без перезапуска.
 */
export async function handleMcpMessage(
  getModel: () => Promise<TokenbookModel>,
  message: { id?: string | number | null; method?: string; params?: Args },
  localImpact?: (model: TokenbookModel) => ReturnType<typeof readImpact>
): Promise<object | null> {
  const { id, method, params } = message;
  if (id === undefined) return null;
  const reply = (result: object) => ({ jsonrpc: '2.0', id, result });
  const fail = (code: number, text: string) => ({
    jsonrpc: '2.0',
    id,
    error: { code, message: text },
  });

  if (method === 'initialize') {
    return reply({
      protocolVersion: String(params?.protocolVersion ?? '2025-06-18'),
      capabilities: { tools: {} },
      serverInfo: { name: 'tokenbook', version: (await getModel()).version },
    });
  }
  if (method === 'ping') return reply({});
  if (method === 'tools/list') {
    const { mcpTools, publish } = await getModel();
    const available = localImpact && publish.changelog ? [...TOOLS, impactTool] : TOOLS;
    return reply({ tools: available.filter((tool) => mcpTools[tool.name as McpToolId] !== false) });
  }
  if (method === 'tools/call') {
    try {
      const model = await getModel();
      const tool = String(params?.name);
      if (model.mcpTools[tool as McpToolId] === false) {
        throw new Error(`The tool ${tool} is switched off in the config (mcpTools)`);
      }
      const args = params?.arguments ?? {};
      if (!isObject(args)) throw new Error('Expected an object of tool arguments.');
      const current = publishedModel(model);
      const result =
        tool === 'get_impact' && localImpact && model.publish.changelog
          ? await impactPage(
              args,
              () => localImpact(current),
              model.publish.audit && model.mcpTools.get_audit !== false
            )
          : callTool(current, tool, args);
      return reply({ content: [{ type: 'text', text: JSON.stringify(result, null, 2) }] });
    } catch (error) {
      return reply({
        content: [{ type: 'text', text: error instanceof Error ? error.message : String(error) }],
        isError: true,
      });
    }
  }
  return fail(-32601, `Method not found: ${method}`);
}

/**
 * Тело POST-запроса MCP по HTTP (Streamable HTTP без сессий): одно сообщение или пакет.
 * Для уведомлений ответа нет — статус 202.
 */
export async function handleMcpHttp(
  getModel: () => Promise<TokenbookModel>,
  body: unknown,
  local?: { config: string; host?: string | null; origin?: string | null }
): Promise<{ status: number; body?: object | object[] }> {
  const messages = Array.isArray(body) ? body : [body];
  const invalid = { jsonrpc: '2.0', id: null, error: { code: -32600, message: 'Invalid Request' } };
  if (messages.length === 0) return { status: 400, body: invalid };
  const replies: object[] = [];
  let model: Promise<TokenbookModel> | undefined;
  // Git доступен только локальному клиенту. Адрес проекта задаёт сервер.
  let impact: ReturnType<typeof readImpact> | undefined;
  const localImpact =
    local && !local.origin && /^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/.test(local.host ?? '')
      ? (current: TokenbookModel) => (impact ??= readImpact(local.config, current))
      : undefined;
  for (const message of messages) {
    if (
      !isObject(message) ||
      typeof message.method !== 'string' ||
      (message.jsonrpc !== undefined && message.jsonrpc !== '2.0') ||
      (message.id != null &&
        typeof message.id !== 'string' &&
        !(typeof message.id === 'number' && Number.isFinite(message.id)))
    ) {
      if (!Array.isArray(body)) return { status: 400, body: invalid };
      replies.push(invalid);
      continue;
    }
    const reply = await handleMcpMessage(
      () => (model ??= getModel()),
      message as Parameters<typeof handleMcpMessage>[1],
      localImpact
    ).catch((error: Error) => ({
      jsonrpc: '2.0',
      id: message.id ?? null,
      error: { code: -32603, message: error.message },
    }));
    if (reply) replies.push(reply);
  }
  if (replies.length === 0) return { status: 202 };
  return { status: 200, body: Array.isArray(body) ? replies : replies[0] };
}
