import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import { get, list, put, remove, type Row } from './store.js';
import { getPreset, publicPresets, hasCredential } from './mcp-presets.js';
import { MarketAuthorization } from './mcp-oauth.js';
import {
  readServer,
  ReadError,
  type PublicTool,
  type ReadRequest,
} from './mcp-client.js';

type Server = { id: string; preset: string; name: string; enabled: boolean };
type Catalog = {
  tools: PublicTool[];
  blocked: number;
  checkedAt: number;
  issue?: string;
};
const kind = 'financialMcp';
const cache = new Map<string, Catalog>();
const grants = new Map<string, MarketAuthorization>();
const keyOf = (owner: string, id: string) => owner + '/' + id;
const inFlight = new Set<string>();
const id = z.uuid();
const choose = z.strictObject({ id });
function server(owner: string, serverId: string, active = true) {
  const item = get<Server>(owner, kind, serverId);
  if (!item || (active && !item.enabled)) throw Error('扩展不存在或已停用');
  return item;
}
function view(owner: string, item: Server) {
  const key = keyOf(owner, item.id);
  const preset = getPreset(item.preset);
  const auth = grants.get(key);
  const catalog = cache.get(key);
  let status = 'idle';
  let issue = catalog?.issue;
  if (!item.enabled) status = 'disabled';
  else if (!preset) {
    status = 'error';
    issue = '本机缺少此预设，请检查配置。';
  } else if (preset.oauth && !auth?.tokens()) status = 'auth';
  else if (issue) status = 'error';
  else if (catalog) status = preset.transport === 'demo' ? 'demo' : 'connected';
  return {
    ...item,
    status,
    issue,
    tools: catalog?.tools ?? [],
    blocked: catalog?.blocked ?? 0,
    checkedAt: catalog?.checkedAt,
  };
}

async function query(owner: string, item: Server, request?: ReadRequest) {
  const key = keyOf(owner, item.id);
  if (inFlight.has(key)) throw Error('该扩展正在查询，请稍后重试');
  const preset = getPreset(item.preset);
  if (!preset) throw Error('本机缺少此预设');
  const auth = grants.get(key);
  if (preset.oauth && !auth?.tokens()) {
    if (request) throw Error('请先在数据源中完成长桥授权');
    return;
  }
  if (request && !cache.get(key)?.tools.some((t) => t.name === request.tool))
    throw Error('请先刷新并选择已发现的只读工具。');
  inFlight.add(key);
  try {
    const { tools, blocked, result } = await readServer(preset, auth, request);
    const current = server(owner, item.id);
    if (current.preset !== item.preset || grants.get(key) !== auth)
      throw Error();
    cache.set(key, { tools, blocked, checkedAt: Date.now() });
    return result;
  } catch (e) {
    if (e instanceof ReadError) throw e;
    const issue = '连接或读取失败，请检查本机预设、服务权限及授权状态。';
    if (get<Server>(owner, kind, item.id)?.enabled)
      cache.set(key, { tools: [], blocked: 0, checkedAt: Date.now(), issue });
    if (request) throw Error(issue);
  } finally {
    inFlight.delete(key);
  }
}

export async function mcpAction(
  owner: string,
  op: string,
  args: Row,
  origin: string,
) {
  if (op === 'mcpList') {
    return {
      ...publicPresets(),
      servers: list(owner, kind).map((row) => view(owner, row as Server)),
    };
  }
  if (op === 'mcpAdd') {
    const input = z
      .strictObject({
        preset: z.string().min(1).max(48),
        name: z
          .string()
          .trim()
          .min(1)
          .max(60)
          .regex(/^[\p{L}\p{N} ._·()（）-]+$/u),
      })
      .parse(args);
    if (!getPreset(input.preset) || hasCredential(input.name))
      throw Error('请选择本机预设并填写普通名称');
    const existing = list(owner, kind);
    if (existing.some((s) => s.preset === input.preset))
      throw Error('已添加同一预设，请在列表中启用或刷新。');
    if (existing.length >= 20) throw Error('最多配置 20 个扩展');
    const item: Server = { ...input, id: randomUUID(), enabled: true };
    put(owner, kind, item, item.id);
    await query(owner, item);
    return view(owner, item);
  }
  if (op === 'mcpFinish') {
    const { state, code } = z
      .strictObject({ state: z.uuid(), code: z.string().min(1).max(4096) })
      .parse(args);
    for (const item of list(owner, kind)) {
      const key = keyOf(owner, item.id);
      const auth = grants.get(key);
      if (
        !item.enabled ||
        !auth?.matches(state) ||
        new URL(auth.redirectUrl).origin !== origin
      )
        continue;
      try {
        await auth.finish(state, code);
      } catch {
        grants.delete(key);
        throw Error('授权未完成，请重新连接长桥。');
      }
      cache.delete(key);
      return true;
    }
    throw Error('授权已过期或账号不匹配');
  }
  const item = server(owner, id.parse(args.id), false);
  const key = keyOf(owner, item.id);
  if (op === 'mcpRemove' || op === 'mcpToggle') {
    if (inFlight.has(key)) throw Error('请等待当前查询结束后再操作。');
    if (op === 'mcpToggle') {
      item.enabled = choose
        .extend({ enabled: z.boolean() })
        .parse(args).enabled;
    } else {
      choose.parse(args);
    }
    cache.delete(key);
    grants.delete(key);
    if (op === 'mcpRemove') {
      remove(owner, kind, item.id);
      return true;
    }
    put(owner, kind, item, item.id);
    if (item.enabled) await query(owner, item);
    return view(owner, item);
  }
  if (!item.enabled) throw Error('该扩展已停用');
  if (op === 'mcpRefresh') {
    choose.parse(args);
    await query(owner, item);
    return view(owner, item);
  }
  if (op === 'mcpAuthorize') {
    choose.parse(args);
    const preset = getPreset(item.preset);
    if (!preset?.oauth || !preset.url || inFlight.has(key))
      throw Error('当前扩展无法发起授权');
    const auth = new MarketAuthorization(
      origin + '/api/finmate/oauth/callback',
      preset.url,
    );
    cache.delete(key);
    grants.set(key, auth);
    try {
      return await auth.start();
    } catch {
      grants.delete(key);
      throw Error('无法启动长桥授权，请检查网络与服务地址。');
    }
  }
  if (op === 'mcpCall') {
    const input = choose
      .extend({
        tool: z.string().min(1).max(80),
        args: z.record(z.string(), z.unknown()),
        jq: z.string().max(1024).optional(),
      })
      .parse(args);
    const { _jq, ...params } = input.args;
    if (_jq != null && input.jq != null) throw Error('请只填写一个过滤条件。');
    const jq = z
      .string()
      .max(1024)
      .optional()
      .parse(_jq ?? input.jq);
    return {
      result: await query(owner, item, { tool: input.tool, args: params, jq }),
    };
  }
  throw Error('未知扩展操作');
}

export async function researchQuote(
  owner: string,
  serverId: string,
  symbol: string,
) {
  const item = server(owner, id.parse(serverId));
  const catalog = view(owner, item);
  const tool = catalog.tools.find((t) =>
    ['quote', 'get_quote'].includes(t.name),
  );
  if (catalog.status !== 'connected' || !tool)
    throw Error('请先连接支持行情的只读扩展');
  const args = tool.fields.includes('symbols')
    ? { symbols: [symbol] }
    : tool.fields.includes('ticker')
      ? { ticker: symbol }
      : { symbol };
  const jq =
    getPreset(item.preset)?.oauth &&
    tool.name === 'quote' &&
    tool.fields.includes('_jq')
      ? 'map({symbol,last_done,prev_close,timestamp,pe_ttm_ratio,pb_ratio})'
      : undefined;
  const result = await query(owner, item, { tool: tool.name, args, jq });
  const rows = Array.isArray(result) ? result : [result];
  const row = rows.find(
    (x) => String(x?.symbol ?? x?.ticker ?? '').toUpperCase() === symbol,
  );
  const price = Number(row?.last_done ?? row?.last_price ?? row?.price);
  if (!Number.isFinite(price) || price <= 0) throw Error('无可核实的标的报价');
  const prev = Number(row.prev_close ?? row.prevClose);
  const stamp = row.timestamp ?? row.at;
  const timestamp = Number.isFinite(+stamp)
    ? +stamp < 1e11
      ? +stamp * 1000
      : +stamp
    : Date.parse(stamp);
  const at =
    timestamp > 0 && timestamp <= Date.now() + 60000 ? timestamp : undefined;
  const ratio = (v: unknown) =>
    v != null && v !== '' && Number.isFinite(Number(v)) ? Number(v) : undefined;
  return {
    quote: {
      price,
      move: prev > 0 ? (price / prev - 1) * 100 : undefined,
      at,
      provider: 'MCP · ' + item.name,
      stale: !at || Date.now() - at > 345600000,
    },
    pe: ratio(row.pe_ttm_ratio ?? row.pe_ttm ?? row.pe),
    pb: ratio(row.pb_ratio ?? row.pb),
  };
}
