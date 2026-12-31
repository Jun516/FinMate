// The static site adapts the same wealth and CSV functions used by FinMate.
const Wealth = (() => {
  const core = __FINMATE_WEALTH_CORE__;
  const state = demoStore('wealth', {
    source: 0, range: 3, index: 0, group: 0, currency: 'USD', rows: [],
    plans: { '0-USD': { 'NVDA.US': 16, 'AAPL.US': 15, 'MSFT.US': 12, 'VOO.US': 30, 'QQQ.US': 12, CASH: 15 } },
  });
  const sources = ['研究组合','模拟账户','CSV 账本'];
  const ranges = [31, 93, 183, 366, 0];
  const labels = ['近 1 月','近 3 月','近半年','近 1 年','全部'];
  const indexes = [0,5];
  const dates = t => new Date(t).toISOString().slice(0,10);
  const format = n => S.hidden ? '••••••' : n == null ? '—' : money(n);
  const percent = n => n == null ? '—' : change(Math.abs(n)<.005 ? 0 : n);
  const shortName = key => key==='CASH'?'现金':key.replace(/\.US$/, '');
  const benchmark = () => holdings[indexes[state.index]][0];
  const demo = core.demoBook();
  const charts = new Map();
  let perf, preview, planRows, planKey, pinned = -1;
  let fileVersion = 0;

  function returns(data, index, days) {
    const bars = prices[index].slice(lastDay-261,lastDay+book.day+1);
    return core.performance(data.history, bars.map(b=>({t:Date.parse(b.date),c:b.c})), days);
  }

  function snapshot(range, compact) {
    const cost = compact ? '' : '<div class="legendset fl" id="snapshotLegend"></div>';
    return cost+'<div id="snapshotChart" data-range="'+range+'" class="'+(compact?'indexGraph':'balGraph')+'" aria-label="研究组合累计收益率走势"></div>';
  }

  // Recreate day-end equity from actual fills. Pending and cancelled orders leave cash unchanged.
  function paper() {
    const fills = book.orders.filter(o=>o.fill && o.filledOn).map(o=>({
      status:'filled', filledAt: Date.parse(o.filledOn), symbol:holdings[o.id][0]+'.US',
      price:o.fill, qty:o.qty, side:o.side?'sell':'buy', reason:'FinMate 模拟委托 #'+o.no,
    }));
    const byDay = new Map();
    for(const o of book.orders) if(o.fill && o.filledOn) {
      if(!byDay.has(o.filledOn)) byDay.set(o.filledOn, []);
      byDay.get(o.filledOn).push(o);
    }
    const held = new Map();
    let cash = 100000;
    const ledger = sessionDates.slice(lastDay,lastDay+book.day+1).map((date,j)=>{
      for(const o of byDay.get(date) || []) {
        const q = o.qty*(o.side?-1:1);
        held.set(o.id,(held.get(o.id)||0)+q);
        cash=round2(cash-o.fill*q);
      }
      const balance = names.reduce((total,id)=>total+(held.get(id)||0)*prices[id][lastDay+j].c,cash);
      return {at:Date.parse(date),equity:round2(balance)};
    });
    return core.paperBook({
      cash:book.cash, equity:equity(), ledger, orders:fills,
      positions:names.filter(i=>shares(i)>0).map(i=>({
        qty:shares(i),symbol:holdings[i][0]+'.US',value:round2(shares(i)*quote(i).c)
      })),
    });
  }

  function stat(label, value, note, delta) {
    const color = delta ? signed(delta) : '';
    return `<div class="block"><span>${label}</span><strong class="num ${color}">${value}</strong><small>${note}</small></div>`;
  }

  function stats(data) {
    const a = data.activity;
    const count = data.holdings.filter(r=>r.symbol!=='CASH' && r.value>0).length;
    const main = stat((a?'持仓参考市值':'总资产')+' · '+esc(data.base),format(data.total),sources[state.source]+' · '+count+' 只持仓');
    const extra = a ?
      stat('参考净盈亏',format(a.net),'含分配及费用',S.hidden?0:a.net) +
      stat('股息与利息',format(a.income),'按单价 × 数量统计') +
      stat('交易费用',format(a.fees),a.count+' 笔本币流水') :
      stat('累计收益率',percent(perf?.gain),'相对区间首个收盘',perf?.gain) +
      stat('相对基准',perf?.relative == null ? '—' : percent(perf.relative).replace('%',' pp'),benchmark()+' · 百分点',perf?.relative) +
      stat('最大回撤',percent(perf?.drawdown),'区间内从峰值到谷底',perf?.drawdown);
    return '<div class="wdStats">'+main+extra+'</div>';
  }

  function performanceCard() {
    return `<section class="block wdPanel">
      <div class="wdRow"><h2 class="title">收益对比</h2>
        <div class="wdRow wdControls">${tabs(['标普 500 · VOO','纳指 100 · QQQ'],state.index,'wIndex:')}
          ${tabs(labels,state.range,'wRange:')}</div></div>
      ${perf ? '<div id="wdLegend" class="num" aria-live="off"></div><div id="wdChart" aria-label="组合与基准的模拟累计收益率走势"></div>' :
        '<div class="wdEmpty">至少需要两个收盘日的记录。可前往模拟账户买入并推进交易日。'+btn('market','前往模拟交易','subbtn sm','wallet')+'</div>'}
      <div class="wdRow muted s12"><span>模拟基准使用 ETF 收盘价，不含分红。可拖动、缩放或悬停查看区间收益。</span>${state.source===1 ? btn('nextDay','下一交易日','plain sm','play') : ''}</div>
    </section>`;
  }

  function mount() {
    const chart = $('#wdChart');
    if(chart && perf) drawChart(chart, perf, sources[state.source], benchmark(), $('#wdLegend'));
    const host = $('#snapshotChart');
    if(host && !charts.has(host) && host.clientWidth) {
      drawChart(host, returns(demo,0,ranges[+host.dataset.range]), '研究组合', 'VOO', $('#snapshotLegend'));
    }
  }

  function drawChart(host, seriesData, label, reference, box) {
    if(!seriesData || charts.has(host)) return;
    const compact = !box;
    const token = key=>getComputedStyle(host).getPropertyValue('--'+key).trim();
    const colors = [token('mint'),token('orange')];
    const { createChart,LineSeries,ColorType }=LightweightCharts;
    const api = createChart(host, {
      autoSize:true,layout:{background:{type:ColorType.Solid,color:token('panel')},textColor:token('gray'),fontSize:11,attributionLogo:true},
      rightPriceScale:{borderVisible:false},timeScale:{borderColor:token('line'),lockVisibleTimeRangeOnResize:true,minBarSpacing:.1},
      grid:{vertLines:{visible:false},horzLines:{color:token('line')}},
      localization:{locale:'zh-CN',priceFormatter:n=>n.toFixed(2)+'%'},
      handleScroll:{vertTouchDrag:false},
    });
    charts.set(host, api);
    const datasets = compact ? [seriesData.portfolio] : [seriesData.portfolio, seriesData.comparison];
    const series=datasets.map((data,i)=>{
      const style = compact ? {lineColor:colors[i],topColor:colors[i]+'42',bottomColor:colors[i]+'02'} : {color:colors[i]};
      const curve=api.addSeries(compact?LightweightCharts.AreaSeries:LineSeries,{...style,lineWidth:2,lastValueVisible:false,priceLineVisible:false});
      curve.setData(data.map(p=>({time:p.t/1000,value:p.c})));
      return curve;
    });
    function legend(event) {
      if(!box || charts.get(host)!==api) return;
      const values=series.map((curve,i)=>event?.time ? event.seriesData.get(curve)?.value : datasets[i].at(-1)?.c);
      const t=event?.time ? event.time*1000 : seriesData.portfolio.at(-1).t;
      const detail=box.id==='wdLegend' ? '<time>'+dates(t)+'</time>' : '';
      box.innerHTML=detail+values.map((v,i)=>`<span class="legend"><i style="background:${colors[i]}"></i>${i?reference:label} <b>${percent(v)}</b></span>`).join('');
    }
    api.subscribeCrosshairMove(legend);
    api.timeScale().fitContent();
    legend();
  }
  function dispose() {
    for (const api of charts.values()) api.remove();
    charts.clear();
  }

  function allocation(data) {
    if(data.issue || !(data.total>0)) return '<div class="block wdPanel muted">'+esc(data.issue||'缺少可估值的资产。')+'</div>';
    const groups=new Map();
    const dimension=['symbol','sector','currency'][state.group];
    const positions=data.holdings.slice();
    const target=state.plans[planKey];
    if(!positions.some(r=>r.symbol==='CASH')) positions.push({symbol:'CASH',value:0,currency:data.base,sector:'现金'});
    for(const r of positions) {
      if(!r.value) continue;
      const key=r[dimension];
      if(!groups.has(key))groups.set(key,{name:dimension==='symbol'?shortName(key):key,items:[],value:0});
      const g=groups.get(key); g.value+=r.value;g.items.push(r);
    }
    const rows=[...groups.values()].sort((a,b)=>b.value-a.value);
    if(pinned>=rows.length)pinned=-1;
    const focus=rows[Math.max(0,pinned)];
    const colors=['#19937d','#e29051','#728ad4','#93a8a1','#c085ac','#4daac1'];
    const exposure = `<div class="wdExposure">
        <div class="wdRow"><h3>资产配置</h3>${tabs(['标的','行业','币种'],state.group,'wGroup:')}</div>
        <div class="wdStack">${rows.map((g,i)=>`<button data-go="wPin:${i}" title="${esc(g.name)}" aria-label="${esc(g.name)} 占比 ${(100*g.value/data.total).toFixed(2)}%" style="width:${100*g.value/data.total}%;background:${colors[i%colors.length]}"></button>`).join('')}</div>
        <div class="wdList">${rows.map((g,i)=>`<button data-go="wPin:${i}" aria-pressed="${g===focus}"><i style="background:${colors[i%colors.length]}"></i>${esc(g.name)}<span class="push num">${(100*g.value/data.total).toFixed(2)}%</span></button>`).join('')}</div>
        <div class="wdFocus"><b>${esc(focus.name)} · ${format(focus.value)} ${esc(data.base)}</b>
        <small>${esc(focus.items.map(r=>shortName(r.symbol)+(dimension==='symbol'?' · '+r.sector+' · '+r.currency:'')).join('、'))}</small></div>
      </div>`;
    const current=new Set(positions.map(r=>r.symbol));
    for(const [symbol,pct] of Object.entries(target||{})) if(!current.has(symbol)&&pct>0) positions.push({symbol,value:0});
    planRows=positions.map(r=>({...r, weight:100*r.value/data.total}));
    const table = planRows.map(r=>{
      const goal=target?.[r.symbol]??0;
      const gap=r.weight-goal;
      const amount=goal*data.total/100-r.value;
      const notice=target && Math.abs(gap)>=1;
      const item=names.find(i=>holdings[i][0]===shortName(r.symbol));
      const name=item!==undefined && state.source!==2 ? btn('trade:'+item,esc(shortName(r.symbol)),'plain sm','','arrow-up-right') : esc(shortName(r.symbol));
      return `<tr class="${notice?'wdDrift':''}"><td>${name}</td>
        <td>${r.weight.toFixed(2)}%</td><td>${target?goal.toFixed(2)+'%':'—'}</td>
        <td>${target?percent(gap).replace('%',''):'—'}</td>
        <td class="${target && !S.hidden && Math.abs(amount)>=.005?signed(amount):''}">${!target?'—':S.hidden?'••••••':(amount>=.005?'+':'')+money(Math.abs(amount)<.005?0:amount)}</td></tr>`;
    }).join('');
    return `<section class="block wdPanel wdAllocation">
      ${exposure}<div class="wdPlan"><div class="wdRow"><h3>再平衡参考</h3>${btn('wEdit',target?'调整目标权重':'设置目标权重','subbtn sm','sliders-horizontal')}</div>
      <div class="wdTable"><table class="num"><thead><tr><th>标的</th><th>当前</th><th>目标</th><th>偏离 pp</th><th>参考金额 · ${esc(data.base)}</th></tr></thead><tbody>${table}</tbody></table></div>
      <p class="muted s12">${target?'偏离达到 1 个百分点时高亮。正值表示需增加的金额，负值表示需减少的金额。':'设置权重后即可查看偏离和调配金额。'}仅作模拟计算，不执行交易。</p></div></section>`;
  }

  // Round by largest remainder so the default editor always totals exactly 100.00%.
  function copyWeights() {
    const parts=planRows.map((r,i)=>({i,bp:Math.floor(r.weight*100),rem:r.weight*100%1}));
    const add=10000-parts.reduce((v,p)=>v+p.bp,0);
    const result=[];
    parts.sort((a,b)=>b.rem-a.rem).forEach((x,j)=>result[x.i]=(x.bp+(j<add?1:0))/100);
    return result;
  }
  function editPlan(copy=false) {
    const targets=state.plans[planKey],weights=copyWeights();
    modal('设置目标权重',`<div class="wdEdit">
      <p>${sources[state.source]} · 输入各标的目标百分比，含现金合计 100%。</p>
      <div class="wdFields">${planRows.map((r,i)=>`<label><span>${esc(shortName(r.symbol))}</span><small>当前 ${r.weight.toFixed(2)}%</small><input class="wdWeight" type="number" aria-label="${esc(shortName(r.symbol))} 目标权重" required min="0" max="100" step=".01" value="${copy||!targets?weights[i]:Number(targets[r.symbol]||0)}">%</label>`).join('')}</div>
      <div class="wdRow">${btn('wCopy','复制当前占比','plain sm')}${btn('wCash','余额分配给现金','plain sm')}</div>
      <p id="wdTotal" role="status"></p><div class="wdRow">${targets?btn('wClear','清除目标','plain sm'):''}${btn('wSave','保存权重','action push','check')}</div></div>`);
    $$('.wdWeight').forEach(el=>el.oninput=validateWeights);
    validateWeights();
  }
  function validateWeights() {
    const values=$$('.wdWeight').map(el=>el.checkValidity()?Math.round(el.valueAsNumber*100):NaN);
    const total=values.reduce((a,b)=>a+b,0);
    const label=$('#wdTotal');
    label.textContent=Number.isFinite(total)?'合计 '+(total/100).toFixed(2)+'%'+(total!==10000?' · 还需'+(total>10000?'减少 ':'增加 ')+(Math.abs(10000-total)/100).toFixed(2)+'%':' · 可保存'):'请为每项输入 0 到 100 的数字，最多两位小数。';
    label.className=total===10000?'pos':'neg';
    $('[data-go="wSave"]').disabled=total!==10000;
    return total===10000?Object.fromEntries(values.map((bp,i)=>[planRows[i].symbol,bp/100])):null;
  }

  const sampleCsv=core.tradeColumns.join(',')+'\n'+[
    '2026-03-06,NVDA,MANUAL,USD,124.7,60,BUY,1.2,演示建仓',
    '2026-04-02,AAPL,MANUAL,USD,210,40,BUY,1,演示建仓',
    '2026-04-14,00700.HK,MANUAL,HKD,432,100,BUY,18,港股样例',
    '2026-05-01,AAPL,MANUAL,USD,0.25,40,DIVIDEND,0,模拟分红',
    '2026-06-17,NVDA,MANUAL,USD,142.68,15,SELL,1,模拟减持'
  ].join('\n');
  function openCsv(text='') {
    preview=null;fileVersion++;
    modal('导入交易流水',`<div class="wdCsv">
      <p>Ghostfolio 九列格式 · UTF-8 CSV，每次最多 2 MB。确认后仅写入当前浏览器的独立账本。请使用脱敏样例数据。</p>
      <code>${core.tradeColumns.join(', ')}</code>
      <div class="wdRow"><label class="wdFile linebtn sm">${I('folder-open')} 选择文件<input type="file" accept=".csv,text/csv" id="wdFile"></label>${btn('wExample','填入示例','plain sm','file-text')}</div>
      <textarea id="wdPaste" rows="6" placeholder="也可以粘贴含表头的 CSV 内容" aria-label="流水 CSV 内容">${esc(text)}</textarea>
      <p id="wdError" class="neg" role="alert"></p>
      ${btn('wParse','预览导入','action wfull')}</div>`);
    $('#wdFile').onchange=e=>{const file=e.target.files[0];if(file) readPreview(file)};
  }
  async function readPreview(file) {
    const id=++fileVersion;
    const box=$('#wdError');
    box.textContent='';
    try {
      const parsed=await core.readTrades(file);
      if(id!==fileVersion || !dlg.open || !box.isConnected || S.hidden) return;
      preview={...core.reviewTrades(parsed,state.rows),extra:parsed.extraColumns};
      showRecords(true);
    } catch(e) { if(id===fileVersion) box.textContent=e.message; }
  }
  function showRecords(importing,page=0) {
    const rows=importing?preview.rows:state.rows.map((trade,i)=>({trade,index:i+1}));
    const width=30, start=page*width;
    const title=importing?'确认导入 · 本地预览':'CSV 账本 · 全部流水';
    const table=rows.slice(start,start+width).map(r=>{
      const columns=r.trade?core.tradeColumns.map(k=>'<td>'+esc(r.trade[k])+'</td>').join(''):'<td colspan="9">'+esc(r.error)+'</td>';
      return `<tr class="${r.error?'neg':''}"><td>${r.index}</td>${importing?'<td>'+(r.error?'无效':r.duplicate?'重复':'新增')+'</td>':''}${columns}</tr>`;
    }).join('');
    const over=importing&&state.rows.length+preview.added.length>core.maxTrades;
    const eligible=importing&&!preview.invalid&&!over&&preview.added.length>0;
    const prefix=importing?'wPreview:':'wInspect:';
    modal(title,`<div class="wdCsv wdPreview">
      <p>${importing?'待添加 '+preview.added.length+' 笔 · 自动跳过 '+preview.duplicates+' 笔重复 · '+preview.invalid+' 笔无效'+(preview.extra?' · 忽略 '+preview.extra+' 个额外字段':''):'共 '+rows.length+' 笔交易，按币种独立核算。'}</p>
      ${importing&&preview.invalid?'<p class="neg">请更正错误后重新导入。本次尚未写入任何流水。</p>':''}
      ${over?'<p class="neg">导入后超过账本上限 5000 笔，请减少行数。</p>':''}
      <div class="wdTable"><table><thead><tr><th>行</th>${importing?'<th>状态</th>':''}${core.tradeColumns.map(k=>'<th>'+k+'</th>').join('')}</tr></thead><tbody>${table}</tbody></table></div>
      <div class="wdRow muted s13">${page?btn(prefix+(page-1),'上一页','plain sm','chevron-left'):''}<span>第 ${page+1} / ${Math.ceil(rows.length/width)} 页</span>${start+width<rows.length?btn(prefix+(page+1),'下一页','plain sm','','chevron-right'):''}</div>
      <div class="wdRow">${importing?btn('wImport','重新选择','linebtn sm')+(eligible?btn('wConfirm','确认导入 '+preview.added.length+' 笔','action sm','check'):''):btn('wRemove','清空账本','linebtn sm')+btn('wExport','导出 CSV','action sm','arrow-down-to-line')}</div>
      </div>`);
  }

  function current() {
    if(state.source===0) return demo;
    if(state.source===1) return paper();
    if(!state.rows.length) return null;
    if(!state.rows.some(r=>r.Currency===state.currency)) state.currency=state.rows[0].Currency;
    return core.csvBook(state.rows,state.currency);
  }
  function html() {
    const data=current();
    const control = `<div class="wdRow wdHeader">
      ${tabs(sources,state.source,'wSource:')}
      <div class="wdRow">${S.hidden?'<span class="muted s13">Zen 已隐藏金额和流水操作</span>':
        btn('wImport','导入 CSV','linebtn sm','folder-open')+
        (data?.trades.length?btn('wExport','导出 CSV','subbtn sm','arrow-down-to-line'):'')}</div></div>`;
    if(!data) return `<div class="wd">${control}<div class="block wdEmpty">${I('receipt-text')}<b>独立 CSV 账本</b>
      <span>导入交易流水，查看持仓估值、净盈亏与再平衡参考。</span>
      ${S.hidden?'':btn('wExample','用样例流水体验','action sm','file-text')}</div></div>`;
    planKey=state.source+'-'+data.base;
    perf=data.activity?null:returns(data,indexes[state.index],ranges[state.range]);
    const currencies=[...new Set(state.rows.map(r=>r.Currency))];
    const ledgerTools=data.activity ? `<div class="wdRow"><label>账本币种　<select id="wdCurrency">${currencies.map(c=>`<option ${c===data.base?'selected':''}>${esc(c)}</option>`).join('')}</select></label>
      ${S.hidden?'':btn('wInspect:0','全部流水 · '+state.rows.length,'plain sm','receipt-text','chevron-right')}</div>`:'';
    return `<div class="wd">${control}${ledgerTools}${stats(data)}${data.activity?'':performanceCard()}${allocation(data)}
      <small class="muted">${esc(data.note)}</small></div>`;
  }
  document.addEventListener('change',e=>{
    if(e.target.id==='wdCurrency'){ state.currency=e.target.value; pinned=-1; sync(); }
  });
  function act(cmd,arg) {
    if(S.hidden&&['wImport','wExample','wExport','wParse','wPreview','wInspect','wConfirm','wRemove','wErase'].includes(cmd)) {
      toast('请关闭 Zen 隐私模式后操作流水');return true;
    }
    switch(cmd) {
      case 'wSource':state.source=+arg;pinned=-1;break;
      case 'wRange':state.range=+arg;break;
      case 'wIndex':state.index=+arg;break;
      case 'wGroup':state.group=+arg;pinned=-1;break;
      case 'wPin':pinned=pinned===+arg?-1:+arg;break;
      case 'wEdit':editPlan();return true;
      case 'wCopy':editPlan(true);return true;
      case 'wCash':{
        const fields=$$('.wdWeight'),cash=planRows.findIndex(r=>r.symbol==='CASH');
        const sum=fields.reduce((s,field,i)=>s+(i===cash?0:Math.round(field.valueAsNumber*100)),0);
        if(sum>10000 || !Number.isFinite(sum)) {
          $('#wdTotal').textContent='请先确认其他目标均有效且合计不超过 100%。';return true;
        }
        fields[cash].value=(10000-sum)/100;
        validateWeights();return true;
      }
      case 'wClear':delete state.plans[planKey];sync('已清除当前组合目标');return true;
      case 'wSave':{
        const target=validateWeights();if(!target)return true;
        state.plans[planKey]=target;sync('已更新目标权重和再平衡参考');return true;
      }
      case 'wImport':openCsv();return true;
      case 'wExample':openCsv(sampleCsv);return true;
      case 'wParse':readPreview(new Blob([$('#wdPaste').value]));return true;
      case 'wPreview':showRecords(true,+arg);return true;
      case 'wInspect':showRecords(false,+arg);return true;
      case 'wConfirm':{
        if(!preview?.added.length || preview.invalid || state.rows.length+preview.added.length>core.maxTrades)return true;
        const {added}=preview;
        preview=null;
        state.rows.push(...added);state.source=2;state.currency=added[0].Currency;pinned=-1;
        const ok=saveDemo();
        sync('已导入 '+added.length+' 笔'+(ok?' · 保存在当前浏览器':' · 空间不足，仅在当前页面有效，请导出备份'));
        return true;
      }
      case 'wRemove':
        modal('清空 CSV 账本？','<p>将删除全部币种的 '+state.rows.length+' 笔导入流水及对应目标权重。研究组合和模拟账户会保留。</p>'+end('确认清空','wErase'));return true;
      case 'wErase':
        state.rows=[];pinned=-1;
        Object.keys(state.plans).filter(k=>k.startsWith('2-')).forEach(k=>delete state.plans[k]);sync('已清空 CSV 账本');return true;
      case 'wExport':{
        const data=current(); if(!data?.trades.length)return true;
        core.downloadTrades(data.trades,'FinMate-'+['demo','paper','book'][state.source]+'-'+quote(book.id).date);
        toast('已生成 '+data.trades.length+' 笔交易的 CSV');return true;
      }
      default:return false;
    }
    sync();return true;
  }
  const researchTargets=()=>state.plans['0-USD'];
  return {html,act,mount,dispose,snapshot,researchTargets};
})();
