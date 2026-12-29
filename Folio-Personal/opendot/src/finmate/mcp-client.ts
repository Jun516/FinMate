import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import type { Tool } from '@modelcontextprotocol/sdk/types.js';
import { z } from 'zod';
import { readOnlyAnnotations, readOnlyServer } from '../folio/mcp.js';
import { toolInfo } from '../folio/protocol.js';
import { mcpCanonicalJson } from '../mcp-contract.js';
import { hasCredential, type Preset } from './mcp-presets.js';
import { longbridgeFetch, type MarketAuthorization } from './mcp-oauth.js';

// No wildcard grants. Even a positive server annotation cannot authorize
// arbitrary tools, account operations, order routing, or a generic dispatcher.
const allowedNames = new Set([
  ...Object.keys(toolInfo),
  'quote',
  'get_quote',
  'stock_quote',
  'get_stock_quote',
  'candlesticks',
  'get_candlesticks',
  'history_candlesticks_by_date',
  'intraday',
  'security_list',
  'static_info',
  'depth',
  'capital_flow',
  'capital_distribution',
  'market_temperature',
  'trading_days',
  'trading_session',
  'calc_indexes',
  'financial_report',
  'financial_statements',
  'get_financials',
  'valuation',
  'get_valuation',
  'company_profile',
  'company_info',
  'dividends',
  'earnings_calendar',
  'institution_rating',
  'industry_peers',
  'price_target',
  'news',
  'get_news',
]);
const fields = new Set([
  'symbol',
  'symbols',
  'ticker',
  'tickers',
  'code',
  'codes',
  'market',
  'currency',
  'period',
  'interval',
  'start',
  'end',
  'begin',
  'date',
  'start_date',
  'end_date',
  'count',
  'limit',
  'offset',
  'page',
  'page_size',
  'adjust_type',
  'adjust',
  'direction',
  'indexes',
  'metrics',
  'fields',
  'year',
  'quarter',
  'report_type',
  'statement_type',
  'frequency',
  'category',
  'type',
  'language',
  'lang',
  'ruleId',
  'reportId',
  'reviewId',
  'security_type',
  'trade_sessions',
  'trade_session',
  'include_extended_hours',
  '_jq',
]);
export type PublicTool = { name: string; fields: string[]; required: string[] };
function allowed(tool: Tool): PublicTool | undefined {
  if (
    !allowedNames.has(tool.name) ||
    tool.annotations?.readOnlyHint === false ||
    tool.annotations?.destructiveHint === true
  )
    return;
  const props = Object.keys(tool.inputSchema.properties ?? {}).filter((f) =>
    fields.has(f),
  );
  const required = tool.inputSchema.required ?? [];
  if (required.some((f) => !props.includes(f) || f === '_jq')) return;
  return { name: tool.name, fields: props, required };
}

function demo() {
  const server = readOnlyServer('finmate-market-sample');
  server.registerTool(
    'quote',
    {
      annotations: readOnlyAnnotations,
      inputSchema: {
        symbols: z
          .array(z.string().regex(/^[A-Z0-9._-]{1,24}$/))
          .min(1)
          .max(15),
        _jq: z.string().optional(),
      },
    },
    async ({ symbols, _jq }) => {
      const prices: Record<string, number> = {
        'NVDA.US': 142.68,
        'AAPL.US': 213.45,
        'MSFT.US': 469.72,
        'VOO.US': 548.7,
        'QQQ.US': 517.39,
      };
      const rows = symbols.map((symbol) => ({
        symbol,
        last_done: prices[symbol] ?? null,
        source: 'FinMate 演示',
        date: '2026-06-17',
      }));
      // Fixed previews, never evaluate jq locally. Live servers receive the exact argument.
      const filter = _jq?.replace(/\s/g, '');
      const result =
        !filter || filter === '.'
          ? rows
          : filter === 'map({symbol,last_done})'
            ? rows.map(({ symbol, last_done }) => ({ symbol, last_done }))
            : filter === '.[0]'
              ? rows[0]
              : null;
      return {
        isError: result === null,
        content: [{ type: 'text', text: JSON.stringify(result) }],
      };
    },
  );
  return server;
}

async function discover(client: Client, signal: AbortSignal) {
  const tools = new Map<string, PublicTool>();
  const names = new Set<string>();
  let cursor: string | undefined;
  do {
    const page = await client.listTools({ cursor }, { signal });
    for (const tool of page.tools) {
      if (names.has(tool.name) || names.size >= 1000) throw Error();
      names.add(tool.name);
      const grant = allowed(tool);
      if (grant) tools.set(grant.name, grant);
    }
    cursor = page.nextCursor;
    if (cursor && !page.tools.length) throw Error();
  } while (cursor);
  return { tools: [...tools.values()], blocked: names.size - tools.size };
}
const scalar = z.union([
  z.string().max(256),
  z.number().finite(),
  z.boolean(),
  z.null(),
]);
const argumentsSchema = z.record(
  z.string(),
  z.union([scalar, z.array(scalar).max(60)]),
);
export type ReadRequest = {
  tool: string;
  args: Record<string, unknown>;
  jq?: string;
};
export class ReadError extends Error {}

function cleanResult(raw: unknown, auth?: MarketAuthorization) {
  let data = raw;
  if (typeof data === 'string') {
    try {
      data = JSON.parse(data);
    } catch {
      /* JSON-RPC also allows plain text. */
    }
  }
  const tokens = auth?.tokens();
  const text = mcpCanonicalJson(data);
  if (
    hasCredential(text) ||
    [
      tokens?.access_token,
      tokens?.refresh_token,
      auth?.clientInformation()?.client_secret,
    ].some((token) => token && text.includes(token)) ||
    /"[^"]*(?:api[_-]?key|authorization|password|secret|token|cookie|credential|private[_-]?key)[^"]*"\s*:/i.test(
      text,
    )
  )
    throw new ReadError('响应可能包含凭据，未展示。');
  if (Buffer.byteLength(text) > 64000)
    throw new ReadError('返回内容过长，请缩小范围或使用 _jq。');
  return JSON.parse(text) as unknown;
}

// One bounded, short-lived session per discovery or query. Recheck the
// actual connected catalog, not the saved display list, before every call.
export async function readServer(
  preset: Preset,
  auth?: MarketAuthorization,
  request?: ReadRequest,
) {
  const client = new Client(
    { name: 'finmate-market-reader', version: '1.0.0' },
    { capabilities: {} },
  );
  const mock = preset.transport === 'demo' ? demo() : undefined;
  let transport: StreamableHTTPClientTransport | undefined;
  const signal = AbortSignal.timeout(18000);
  try {
    if (mock) {
      const [reader, writer] = InMemoryTransport.createLinkedPair();
      await mock.connect(writer);
      await client.connect(reader, { signal });
    } else if (preset.stdio) {
      await client.connect(
        new StdioClientTransport({
          ...preset.stdio,
          stderr: 'ignore',
          maxBufferSize: 4 * 1024 * 1024,
        }),
        { signal },
      );
    } else {
      transport = new StreamableHTTPClientTransport(new URL(preset.url!), {
        authProvider: auth,
        requestInit: { headers: preset.headers, redirect: 'error' },
        fetch: (url, init) =>
          (auth ? longbridgeFetch : fetch)(url, {
            ...init,
            redirect: 'error',
            signal: init?.signal
              ? AbortSignal.any([signal, init.signal])
              : signal,
          }),
      });
      await client.connect(transport, { signal });
    }
    const catalog = await discover(client, signal);
    if (!request) return { ...catalog, result: undefined };
    const tool = catalog.tools.find((t) => t.name === request.tool);
    if (!tool)
      throw new ReadError('仅允许已发现的只读金融工具，请刷新工具列表。');
    const parsed = argumentsSchema.safeParse(request.args);
    if (!parsed.success) throw new ReadError('参数只能为简单值或短列表。');
    const args = parsed.data;
    if (
      Object.keys(args).some((k) => k === '_jq' || !tool.fields.includes(k)) ||
      tool.required.some((k) => !Object.hasOwn(args, k))
    )
      throw new ReadError('请检查工具允许的字段及必填参数。');
    if (request.jq) {
      if (!tool.fields.includes('_jq'))
        throw new ReadError('该工具未声明支持 _jq。');
      args._jq = request.jq;
    }
    const input = mcpCanonicalJson(args);
    if (input.length > 8192 || hasCredential(input))
      throw new ReadError('请缩短参数并移除凭据。');
    const result = await client.callTool(
      { name: tool.name, arguments: args },
      undefined,
      { signal },
    );
    const body = result.structuredContent as
      | Record<string, unknown>
      | undefined;
    if (result.isError || body?._outcome === 'error')
      throw new ReadError(
        mock
          ? '演示工具仅支持已列出的证券与示例过滤器。'
          : '读取失败，请核对参数和只读权限。',
      );
    const content = result.content as Array<{ type: string; text?: string }>;
    const raw =
      body?._outcome === 'jq'
        ? body.jq_result
        : body?._outcome === 'array'
          ? body.items
          : (body ??
            content
              .filter((x) => x.type === 'text')
              .map((x) => x.text)
              .join('\n'));
    return { ...catalog, result: cleanResult(raw, auth) };
  } finally {
    // End only a session established by this transport. Stateless endpoints
    // have no session ID and receive no extra request.
    if (transport?.sessionId)
      await transport.terminateSession().catch(() => {});
    await client.close().catch(() => {});
    await mock?.close().catch(() => {});
  }
}
