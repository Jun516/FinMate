import { kernel } from './kernel.js';
import { bars, finances, quote } from './finance.js';
import { researchQuote } from './financial-mcp.js';
import type { Row } from './store.js';

type Reader = { id: string; enabled: boolean; capabilities: string[] };

// A report is a read-only projection. Do not pass remote prose, tool descriptions,
// account information, prompts, or raw MCP results to the model or HTML exporter.
export async function reportFacts(
  owner: string,
  symbol: string,
  serverId?: string,
) {
  const sources: string[] = [],
    issues: string[] = [];
  const readers = await kernel<Reader[]>(owner, 'researchSkills').catch(
    () => undefined,
  );
  if (!readers)
    issues.push(
      '未能读取技能状态，请重启本机投研引擎；本次仅使用可用的基础查询。',
    );
  const supports = (id: string, capability: string) => {
    if (!readers) return true;
    const reader = readers.find((x) => x.id === id);
    return reader?.enabled && reader.capabilities.includes(capability);
  };
  const technical = 'longbridge-technical',
    fundamental = 'longbridge-fundamentals';
  const [market, history, reports, index] = await Promise.allSettled([
    serverId
      ? researchQuote(owner, serverId, symbol)
      : supports(technical, 'market.quote')
        ? quote(owner, symbol).then((q) => ({
            quote: { ...q, provider: 'Folio' },
            pe: undefined,
            pb: undefined,
          }))
        : undefined,
    supports(technical, 'market.kline') ? bars(owner, symbol) : undefined,
    supports(fundamental, 'company.financials')
      ? finances(owner, symbol)
      : undefined,
    supports(fundamental, 'company.valuation')
      ? kernel<Row>(owner, 'valuation', { symbol })
      : undefined,
  ]);
  const q = market.status === 'fulfilled' ? market.value : undefined;
  const prices = history.status === 'fulfilled' ? history.value : undefined;
  const statements = reports.status === 'fulfilled' ? reports.value : undefined;
  const valuation =
    index.status === 'fulfilled' && index.value?.symbol === symbol
      ? index.value
      : undefined;
  const pe = Number.isFinite(valuation?.pe) ? valuation?.pe : q?.pe;
  const pb = Number.isFinite(valuation?.pb) ? valuation?.pb : q?.pb;
  if (!q)
    issues.push(
      serverId ? '所选 MCP 未返回匹配该标的的有效报价。' : '缺少报价快照。',
    );
  if (prices?.length) sources.push('Folio · 日线行情');
  else issues.push('缺少日线行情，暂不推断技术趋势。');
  if (statements?.length) sources.push('Folio · 季度利润表');
  else issues.push('缺少可用的季度财务披露。');
  if (Number.isFinite(valuation?.pe) || Number.isFinite(valuation?.pb))
    sources.push('Folio · 估值指标');
  if (
    (Number.isFinite(q?.pe) && !Number.isFinite(valuation?.pe)) ||
    (Number.isFinite(q?.pb) && !Number.isFinite(valuation?.pb))
  )
    sources.push('MCP · 报价附带估值');
  for (const r of readers ?? []) {
    if (!r.enabled) issues.push(r.id + ' 未启用，已跳过对应 Folio 查询。');
  }
  const snapshot = q?.quote;
  return {
    symbol,
    sources,
    issues,
    pe,
    pb,
    quote: snapshot && {
      price: snapshot.price,
      move: snapshot.move,
      at: snapshot.at,
      provider: snapshot.provider,
      stale: snapshot.stale,
    },
    bars: (prices ?? []).slice(-260).map(({ t, c }) => ({ t, c })),
    statement: (statements ?? []).map(
      ({ t, period, margin, revenue, currency }) => ({
        t,
        margin,
        revenue,
        period: typeof period === 'string' ? period.slice(0, 25) : undefined,
        currency:
          typeof currency === 'string' && /^[A-Z]{3}$/.test(currency)
            ? currency
            : undefined,
      }),
    ),
  };
}
