import { useEffect, useRef, useState } from 'react';
import { ArrowRight, ShieldCheck } from 'lucide-react';
import { api } from '../../api/client';
import { friendly, stamp, factSource, type Linked, type Fact } from './data';
const tools = {
  watchlist:'我在跟踪什么', portfolio_risk:'仓位规则有触发吗', thesis:'当时设的条件',
  research_diff:'最近数据变了多少', evidence:'原始依据是什么', research_report:'研究报告覆盖了什么',
};
type Key = keyof typeof tools;
// This stays in the user's browser. The server receives only one fixed query name and a ticker.
function interpret(text:string,symbols:string[]):{name:Key;symbol:string}|string {
  const aliases:Record<string,string> = { 英伟达:'NVDA.US', 微软:'MSFT.US', 苹果:'AAPL.US', 特斯拉:'TSLA.US',
    腾讯:'0700.HK', 贵州茅台:'600519.SH', 宁德时代:'300750.SZ', 谷歌:'GOOGL.US', 博通:'AVGO.US' };
  const raw = text.toUpperCase();
  const named = [...new Set([...(raw.match(/\b[A-Z0-9]{1,6}\.(US|SH|SZ|HK|SG|HAS)\b/g) ?? []),
    ...Object.entries(aliases).filter(([s]) => text.includes(s)).map(([,ticker])=>ticker),
    ...symbols.filter(ticker => new RegExp('\\b'+ticker.split('.')[0]+'\\b(?!\\.)').test(raw))])];
  if (named.length > 1) return '一次可查一个标的，也可以不指定代码查看全部。';
  const symbol = named[0] || '';
  if (symbol && !symbols.includes(symbol)) return '授权快照没有这个代码。请回到桌面确认跟踪与共享状态。';
  if (/交易|帮我买|卖出|目标价|推荐|下单|修改|删除|创建|设定|设置提醒/.test(text))
    return '此入口只查已有记录。请在桌面创建或修改委托。';
  const pairs:[RegExp,Key][] = [
    [/风险|仓位|权重|持仓|集中度/,'portfolio_risk'],[/研报|研究报告|研究进度|覆盖/,'research_report'],
    [/条件|判断|标准|阈值|逻辑/,'thesis'],[/证据|原始|依据|来源|披露/,'evidence'],
    [/变化|差异|上次|最新|读数|变了|涨跌|毛利率|营收|价格/,'research_diff'],
    [/关注|自选|清单|跟踪|标的/,'watchlist'],
  ];
  const name = pairs.find(([rule]) => rule.test(text))?.[1];
  if (!name) return '暂时无法识别问题，请选择下面的查询方式。';
  if (symbol && name === 'portfolio_risk') return '仓位仅提供全部跟踪规则的汇总，不共享单一标的的持仓。';
  return { name,symbol };
}
type Result = { symbols:string[] } | {scope:string; watched:number; triggered:number; missing:number}
  | Array<{id?:string;ruleId?:string;symbol:string;gap?:boolean;metric?:string;unit?:string;
    version?:number;title?:string;operator?:'abs'|'gte'|'lte'|'gt'|'lt';threshold?:number;lastSuccess?:number;
    prior?:{at:number;value:number}; latest?:{at:number;value:number}; delta?:number|null;
    facts?:Fact[]; strategy?:string; generatedAt?:number; status?:string;
    sections?:{key:string;verdict:string;references:number}[];
    sources?:{capability:string;status:string;asOf?:number}[] }>;
type Answer = { asOf:number; data:Result };
function RenderAnswer({data,asOf}:Answer) {
  return <div className="inv-stack">
    <small>桌面快照 · {stamp(asOf)} · 不含完整报告或持仓明细</small>
    {'symbols' in data && <div className="inv-line">
      {data.symbols.map(x => <span className="inv-badge" key={x}>{x}</span>)}
      {!data.symbols.length && '没有匹配的公开跟踪标的'}
    </div>}
    {'watched' in data && <div className="inv-info inv-stack">
      <b>{data.watched} 项跟踪 · {data.triggered} 项达到条件 · {data.missing} 项缺数据</b>
      <small>{data.scope}</small>
    </div>}
    {Array.isArray(data) && !data.length && <p>快照里没有符合条件的记录，请在桌面端查看完整历史。</p>}
    {Array.isArray(data) && data.map((x,i) => <article key={x.id ?? x.ruleId ?? i} className="inv-panel inv-stack">
      <div className="inv-row"><b>{x.symbol} · {x.title ?? x.metric ?? '研究概况'}</b>
        <small>{x.gap ? '数据缺口' : x.version ? '版本 ' + x.version : ''}</small></div>
      {x.operator && <p>{ {gte:'≥',lte:'≤',gt:'>',lt:'<',abs:'绝对值 ≥'}[x.operator] } {x.threshold}{x.unit}</p>}
      {'delta' in x && <div>
        <span>{x.prior ? x.prior.value + (x.unit ?? '') : '缺少基准'} → {x.latest ? x.latest.value + (x.unit ?? '') : '暂无读数'}</span>
        <small>{x.delta == null ? '不足以计算变化' : '差值 ' + x.delta + (x.unit ?? '')}
          {x.latest && ' · 最后采集 ' + stamp(x.latest.at)}</small>
      </div>}
      {x.lastSuccess && <small>最近成功检查 · {stamp(x.lastSuccess)}</small>}
      {x.facts?.map(f => <div key={f.id} className="inv-fact">
        <b>{f.label} · {f.value}</b><small>{factSource(f)}</small>
      </div>)}
      {x.sections && <>
        <p>{x.strategy} · {x.status === 'complete' ? '完成' : '部分完成'} · {stamp(x.generatedAt)}</p>
        {x.sections.map(s => <div className="inv-row inv-fact" key={s.key}>
          <b>{s.key}</b><small>{s.verdict} · {s.references} 条依据</small>
        </div>)}
        <details><summary>数据来源</summary>{x.sources?.map((s,j) => <small key={j}>
          {s.capability} · {s.status} {s.asOf && ' · ' + stamp(s.asOf)}
        </small>)}</details>
      </>}
    </article>)}
  </div>;
}
export default function Query({state}:{state:Linked}) {
  const [which,select] = useState<Key>('research_diff');
  const [ticker,filter] = useState('');
  const [answer,render] = useState<Answer>();
  const [error,warn] = useState('');
  const [busy,set] = useState(false);
  const [text,write] = useState('');
  const seq = useRef(0);
  useEffect(() => {
    if (!state.canQuery) { seq.current++; render(undefined); set(false); }
  },[state.canQuery]);
  const ask = async (name:Key = which, symbol:string = ticker) => {
    set(true); warn(''); render(undefined);
    const n = ++seq.current;
    try {
      const value = await api.post<Answer>('/api/folio/query',{name:'folio_get_'+name,
        args:symbol && name !== 'portfolio_risk' ? {symbol} : {} });
      if (n === seq.current) render(value);
    } catch (e) { if (n === seq.current) warn(friendly(e)); }
    finally { if (n === seq.current) set(false); }
  };
  return <section className="inv-stack">
    <div className="inv-panel inv-stack">
      <h2><ShieldCheck size={17}/>只读投研查询</h2>
      {!state.canQuery ? <p>在桌面端的“偏好与连接”中开启公开指标共享和结构化查询后，可在此核对证据与变化。</p> : <>
        <form className="inv-question" onSubmit={e => {
          e.preventDefault();
          if (!text.trim() || busy) return;
          const q = interpret(text,state.symbols);
          if (typeof q === 'string') { warn(q);render(undefined);return; }
          select(q.name);filter(q.symbol);void ask(q.name,q.symbol);
        }}>
          <input aria-label="用中文查询跟踪快照" placeholder="例如，NVDA.US 最近有什么变化？" maxLength={240}
            value={text} onChange={e => write(e.target.value)}/>
          <button disabled={busy || !text.trim()} className="inv-cta">提问</button>
        </form>
        <div className="inv-line">{(Object.keys(tools) as Key[]).map(k =>
          <button key={k} disabled={busy} aria-pressed={which === k} onClick={() => { select(k);render(undefined);warn('');write(''); }}>{tools[k]}</button>)}</div>
        <div className="inv-delay">
          <select disabled={busy || which === 'portfolio_risk'} aria-label="标的" value={which === 'portfolio_risk' ? '' : ticker}
            onChange={e => {filter(e.target.value);render(undefined);}}>
            <option value="">全部标的</option>{state.symbols.map(x => <option key={x} value={x}>{x}</option>)}
          </select>
          <button disabled={busy} className="inv-cta" onClick={() => void ask()}>{busy ? '查询中' : '查快照'}<ArrowRight size={15}/></button>
        </div>
        <small>只在网页端读取已授权数据，无需模型。查询结果有采集时间，不能代替实时行情。</small>
      </>}
    </div>
    {error && <p className="inv-info" role="alert">{error}</p>}
    {state.canQuery && answer && <RenderAnswer {...answer}/>}
  </section>;
}
