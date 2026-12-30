import { analysisSource, stanceLabels, type DebateReport } from './debate';

const entities: Record<string, string> = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;',
};
const esc = (text: string) => text.replace(/[&<>"']/g, (ch) => entities[ch]);
const items = (rows: string[]) =>
  '<ol>' + rows.map((text) => '<li>' + esc(text) + '</li>').join('') + '</ol>';

const style = `
:root{color-scheme:light dark;--paper:#f5f6f1;--card:#fff;--ink:#162f2b;--muted:#566d66;--rule:#dce5de;--accent:#076557;--risk:#b34e35;--mint:#e9f5ef;--peach:#fbf1ed}
*{box-sizing:border-box}
body{margin:0;background:var(--paper);color:var(--ink);font:15px/1.7 "Segoe UI","PingFang SC","Microsoft YaHei",sans-serif;overflow-wrap:anywhere;font-variant-numeric:tabular-nums}
main{max-width:1030px;margin:auto;padding:34px clamp(16px,5vw,60px)}
header,footer,.brand{display:flex;justify-content:space-between;gap:10px;align-items:center;flex-wrap:wrap}
header{border-bottom:2px solid var(--accent);padding-bottom:18px}
.brand{font-weight:750;font-size:24px;color:var(--accent);letter-spacing:-1px}
.brand i{width:10px;height:10px;border-radius:50%;background:#f48247}
h1,h2,h3,p,ol{margin:0}
h1{font-size:clamp(32px,5vw,52px);font-weight:680;line-height:1.35;letter-spacing:-1px;margin:14px 0 8px}
h1 small{letter-spacing:0;font-size:.43em;color:var(--muted)}
h2{font-size:20px;font-weight:650;margin:29px 0 12px;break-after:avoid}
h2 b{color:var(--accent);font-size:13px;margin-right:10px}
h3{font:inherit;font-weight:650;margin-bottom:4px}
article,li,.note,.card,.plan{break-inside:avoid}
article,.card,.plan,.note{padding:18px;border-radius:14px;border:1px solid var(--rule);background:var(--card)}
.info,.card small,.plan p,footer{font-size:13px;color:var(--muted)}
.status{font-size:13px;color:var(--accent);background:var(--mint);padding:4px 12px;border-radius:20px;font-weight:650}
.sample,.bear{background:var(--peach);color:var(--risk)}
.lead{font-size:18px;max-width:44em}
.intro{margin:26px 0}
.grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(215px,100%),1fr));gap:12px}
.split{grid-template-columns:1fr 1fr}
.card{padding:15px 18px}
.card strong{display:block;font-size:22px;letter-spacing:-.4px;line-height:1.4;margin:4px 0}
.card small{display:block}
.bull{background:var(--mint);color:var(--accent)}
article h3{font-size:18px}
article ol{color:var(--ink)}
ol{padding-left:1.4em}
li+li,.plan+.plan{margin-top:10px}
li::marker{color:var(--muted);font-weight:600}
.plan h3{color:var(--accent)}
.plan p{margin-top:4px}
footer{border-top:1px solid var(--rule);margin-top:28px;padding-top:16px}
@media(max-width:660px){.split{grid-template-columns:1fr}.grid{gap:8px}}
@media(prefers-color-scheme:dark){:root{--paper:#101c1a;--card:#162a26;--ink:#edf6f1;--muted:#afc4bb;--rule:#30463f;--accent:#7ddcbd;--risk:#ffab90;--mint:#1b382e;--peach:#3c2924}}
@page{size:A4;margin:14mm}
@media print{
  :root{color-scheme:light;--ink:#111;--muted:#444;--paper:#fff;--card:#fff;--rule:#bbb;--accent:#054d43;--risk:#85311c;--mint:#fff;--peach:#fff}
  main{padding:0}body{font-size:10pt}h1{font-size:25pt}h2{margin:14px 0 6px}.lead{font-size:12pt}
  .grid{grid-template-columns:repeat(3,minmax(0,1fr))}.split{grid-template-columns:1fr 1fr}
  .card,article,.note,.plan{padding:10px}.card strong{font-size:14pt}
}
`;

// Embed only escaped text and a fixed stylesheet. Source URLs remain plain text
// so opening a saved report never contacts a provider or sends a referrer.
export function exportReport(report: DebateReport): void {
  const stamp = new Date(report.generatedAt).toISOString();
  const identity = esc(report.name) + ' · ' + esc(report.symbol);
  const counters = report.facts
    .map(
      (f) =>
        `<div class="card"><span class="info">${esc(f.label)}</span><strong>${esc(f.value)}</strong><small>${esc(f.detail)}</small></div>`,
    )
    .join('');
  const plans = report.indicators
    .map(
      (i) =>
        `<div class="plan"><h3>${esc(i.label)}</h3>${esc(i.reason)}<p>待验证的判断　${esc(i.draft.hypothesis)}</p></div>`,
    )
    .join('');
  const mode = report.demo
    ? '演示报告 · 全部行情、财务与估值均为模拟样例'
    : '数据源快照 · 以各项数据的截止时间为准';
  const html = `<!doctype html>
<html lang="zh-CN"><head>
<meta charset="UTF-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="referrer" content="no-referrer">
<title>FinMate · ${identity} · 双边研报</title>
<style>${style}</style>
</head>
<body><main>
<header><div class="brand">FinMate<i></i></div><div class="info">深度研报　/　生成于 ${stamp.slice(0, 19).replace('T', ' ')} UTC</div></header>
<section class="intro">
<span class="status${report.demo ? ' sample' : ''}">${analysisSource(report)} · ${mode}</span>
<h1>${esc(report.name)} <small>${esc(report.symbol)}</small></h1>
<p class="lead">${report.judge ? '风控裁决 · ' + stanceLabels[report.judge.stance] + '　' + esc(report.judge.summary) : esc(report.summary)}</p>
</section>
<h2><b>01</b>行情与财务快照</h2>
<div class="grid">${counters || '当前没有可核对的数据。'}</div>
<h2><b>02</b>同一组证据，两种判断</h2>
<div class="grid split"><article class="bull"><h3>看多依据</h3>${items(report.bull)}</article>
<article class="bear"><h3>看空依据</h3>${items(report.bear)}</article></div>
<h2><b>03</b>相互质疑</h2>
<div class="note">${items(report.challenge)}</div>
${
  report.judge
    ? `<article><h3>风控裁决 · ${stanceLabels[report.judge.stance]}</h3>
<p>${esc(report.summary)}</p><p>关键风险　${esc(report.judge.risk)}</p>
<p>下一步核查　${esc(report.judge.check)}</p></article>`
    : ''
}
<h2><b>04</b>跟踪指标草稿</h2>
${plans}
<p class="info">阈值仅供复核。导出报告不会创建跟踪计划，也不会触发交易。</p>
<h2><b>05</b>数据来源与限制</h2>
<div class="grid split">
<article><h3>来源与时间</h3>${items(report.sources.length ? report.sources : ['快照未附来源信息。'])}</article>
<article><h3>待核信息</h3>${items(report.issues.length ? report.issues : ['当前快照未标记额外缺口，引用前仍需核对原始披露。'])}</article></div>
<footer><p>${report.judge ? '多空论据与裁决由模型生成，可能有误。跟踪指标草稿由本地规则生成。' : '多空论据由本地规则生成。'}本报告保存后不会自动更新。情景推算仅用于比较假设，不构成投资建议、收益承诺或买卖指令。</p><span>FinMate　/　${identity}</span></footer>
</main></body></html>`;
  const url = URL.createObjectURL(
    new Blob([html], { type: 'text/html;charset=utf-8' }),
  );
  const anchor = document.createElement('a');
  try {
    anchor.href = url;
    anchor.download = `FinMate-${report.symbol.replace(/[^A-Za-z0-9._-]/g, '_').slice(0, 40)}-${stamp.slice(0, 10)}${report.demo ? '-demo' : ''}.html`;
    anchor.hidden = true;
    document.body.append(anchor);
    anchor.click();
  } finally {
    anchor.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 30000);
  }
}
