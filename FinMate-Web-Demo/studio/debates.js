// Offline investment research. Only the simulated tape and local state are used.
const Debates = (() => {
  const state = demoStore('research', { rows: [], next: 0, threshold: 3, seeded: false });
  const atDay = () => lastDay + book.day;
  const symbol = id => holdings[id][0];
  const asPrice = v => S.hidden ? '••••' : '$' + money(v);
  const date = () => sessionDates[atDay()];
  const side = up => up ? '看多' : '看空';
  const waiting = r => r.status === '待观察';
  const limit = n => {
    if (Number.isInteger(n) && n >= 1 && n <= 20) {
      state.threshold = n;
      saveDemo();
    }
    return state.threshold;
  };
  const pending = () => state.rows.filter(waiting).map(r => r.id);
  let filter = 0, count = 5, report, timer;

  function observe(row, price, index, manual = false) {
    if (!waiting(row) || (!manual && index <= row.sample)) return;
    row.sample = index;
    row.latest = price;
    row.manual = manual;
    const direction = row.up ? 1 : -1;
    if (direction * (price - row.goal) >= 0) row.status = '命中';
    else if (direction * (price - row.floor) <= 0) row.status = '失效';
    if (!waiting(row)) row.closed = ++state.next;
  }

  function add({ id, up, note, source, target = 10, stop = 5, link, index = atDay(), sample = false }) {
    const initial = prices[id][index].c;
    const sign = up ? 1 : -1;
    const row = {
      key: ++state.next, id, up, note, source, target, stop, link, initial, index,
      sample: index, latest: initial, example: sample, status: '待观察',
      goal: round2(initial * (1 + sign * target / 100)),
      floor: round2(initial * (1 - sign * stop / 100)),
    };
    state.rows.unshift(row);
    return row;
  }

  function seed() {
    // Backfill only the labelled examples. User records never read future bars.
    const examples = [
      [1, true, 49, '模拟财报后，收入增长能否支撑趋势延续？'],
      [4, true, 37, '云业务增长假设能否在价格中得到验证？'],
      [0, false, 25, '权重股回调是否拖累指数表现？'],
      [3, false, 15, '盈利预期下修后，估值是否承压？'],
      [5, true, 8, '成长板块相对强势能否延续？'],
    ];
    for (const [id, up, days, note] of examples) {
      const row = add({ id, up, note, source: '历史示例', index: lastDay - days, sample: true, target: 1, stop: 1 });
      for (let i = row.index + 1; i <= atDay() && waiting(row); i++) observe(row, prices[id][i].c, i);
    }
    state.seeded = true;
  }
  if (!state.seeded) seed();
  function resetBook() {
    state.next = filter = 0;
    state.rows = [];
    seed();
    saveDemo();
  }
  function advance() {
    for (const row of state.rows) observe(row, quote(row.id).c, atDay());
    saveDemo();
  }
  function archive(link) {
    for (const r of state.rows) {
      if (r.link === link && waiting(r)) r.status = '已归档';
    }
  }
  function remove(id) {
    archive('alert-' + id);
    saveDemo();
  }
  function track(id, alert) {
    const link = 'alert-' + id;
    archive(link);
    const initial = quote(id).c;
    const distance = round2(Math.abs(alert.p / initial - 1) * 100);
    const directed = alert.op < 2 && (alert.op ? alert.p > initial : alert.p < initial);
    const target = directed && distance >= .01 && distance <= 99 ? distance : 10;
    const note = (alert.op === 2 ? '日涨跌幅绝对值达到 ' + alert.p + '%' :
      '收盘价' + (alert.op ? '不低于' : '不高于') + ' $' + money(alert.p)) +
      ' 时提醒。方向与目标为演示假设，可在复盘中调整。';
    add({ id, up: alert.op !== 0, target, link, source: '行情提醒', note });
    saveDemo();
  }
  function preference(n) {
    if (n !== 0 && n !== 1) return;
    const link = 'rule-' + n;
    archive(link);
    const id = n === 0 ? 1 : names.filter(k => holdings[k][7] === '股票').sort((a,b) => holdings[b][3]-holdings[a][3])[0];
    const note = n === 0 ? '跟踪英伟达毛利率低于 ' + S.threshold + '% 时的估值压力。' :
      '单股上限 ' + S.limit + '%，观察最大个股持仓的下行风险。';
    add({ id, up: false, link, note: note + '按防守假设记录，可调整。', source: '跟踪计划' });
    saveDemo();
  }

  function review() {
    const reveal = () => requestAnimationFrame(() =>
      document.getElementById('demoDebateReview')?.scrollIntoView({block:'start'}));
    if (location.hash !== '#research') window.addEventListener('hashchange', reveal, {once:true});
    go('research');
    reveal();
  }
  function item(row) {
    const { key, id, note, up, goal, floor, target, stop } = row;
    const style = row.status === '命中' ? '' : row.status === '失效' ? 'warm' : 'gray';
    return `<details class="dbRecord" data-rec="${key}">
      <summary>
        <span class="row">${logo(holdings[id][2])}<b>${symbol(id)} · ${side(up)}</b></span>
        <small>${sessionDates[row.index]}　${esc(row.source)}</small>
        <span class="num">${asPrice(row.initial)} → ${asPrice(row.latest)}</span>
        ${tag(esc(row.status),style)} ${I('chevron-down')}
      </summary>
      <div class="dbBody">
        <p>${S.hidden ? 'Zen 模式已隐藏判断内容' : esc(note)}</p>
        <div class="dbFlex num">
          <b>目标 ${up?'≥':'≤'} ${asPrice(goal)}（${target}%）</b>
          <b>止损 ${up?'≤':'≥'} ${asPrice(floor)}（${stop}%）</b>
          <small>${row.manual ? '手动推演' : '收盘采样'} · ${sessionDates[row.sample]}</small>
        </div>
        <div class="dbFlex">
        ${waiting(row) && !S.hidden ? btn('dTrial:'+key,'推演下一笔','subbtn sm','play') +
          btn('dRevise:'+key,'调整判断','plain sm','sliders-horizontal') : ''}
        ${btn('dOpen:'+id,'多空辩论','plain sm','scale')}
        ${row.link ? btn('plans','查看跟踪计划','plain sm','radar') : ''}
        </div>
      </div>
    </details>`;
  }
  function html() {
    const rows = state.rows.filter(row => !filter || !row.example);
    const cutoff = Date.parse(date()) - 90 * 86400000;
    const verified = rows.filter(r => r.closed && Date.parse(sessionDates[r.sample]) >= cutoff)
      .sort((a,b) => b.sample - a.sample || b.closed - a.closed);
    const n = verified.length;
    const hits = verified.filter(r => r.status === '命中').length;
    const first = verified.findIndex(r => r.status === '命中');
    const streak = first < 0 ? n : first;
    const watch = rows.filter(waiting).length;
    return `<section id="demoDebateReview" class="block pad">
      <div class="dbFlex">
        <h2 class="title">${I('history')} 判断复盘</h2>
        ${tag('模拟 · 近 90 天','warm')}
        <div class="push dbFlex">${tabs(['全部含示例','我的判断'],filter,'dFilter:')}${btn('dConfig','失效阈值 '+limit(),'plain sm','settings')}</div>
      </div>
      <div class="dbFacts">${[['命中率',n ? (100*hits/n).toFixed(1)+'%' : '—'],['已验证',n+' 条'],['待观察',watch+' 条'],['连续失效',streak+' 次']].map(([k,v])=>`<div>${k}<strong>${v}</strong></div>`).join('')}</div>
      ${streak >= limit() ? `<div class="dbWarning">连续失效 ${streak} 次，建议切换观察模式，复核目标和止损阈值。</div>` : ''}
      <p class="muted s13">截至 ${date()} · 命中 ${hits} 条。首次到达目标或止损即锁定结果，按模拟收盘价或手动推演价验证。${filter ? '已排除历史示例。' : '历史示例使用预设行情回放。'}</p>
      ${rows.slice(0,count).map(item).join('') || '<p>在研报中记录多空假设，或创建一条行情提醒。</p>'}
      <div class="dbFlex">
        ${btn('dOpen:'+book.id,'新建多空判断','subbtn sm','plus')}
        ${rows.length > count ? btn('dMore','查看更多（'+(rows.length-count)+'）','plain sm') : ''}
        ${btn(book.day < forwardDays ? 'nextDay' : 'resetK',book.day < forwardDays ? '下一交易日 · 撮合并验证' : '重置模拟盘','plain sm push','calendar-clock')}
      </div>
    </section>`;
  }
  function trial(row) {
    if (!row || !waiting(row) || S.hidden) return;
    modal(symbol(row.id)+' · 推演判断',`<div class="dbForm">
      <p>输入一笔假设价格，仅影响此条判断和演示统计。达到目标或止损后结果锁定，不会修改模拟账户和 K 线。</p>
      <div class="dbFlex">${btn('dPrice:'+row.goal,'目标 '+asPrice(row.goal),'subbtn sm') + btn('dPrice:'+row.floor,'止损 '+asPrice(row.floor),'linebtn sm')}</div>
      <label>下一笔模拟价格（美元）<input id="dbTrial" type="number" min="0.01" step="0.01" max="1000000" required value="${row.latest}"></label>
      ${btn('dSubmit:'+row.key,'验证判断','action','check')}</div>`);
  }

  // Three deterministic role outputs, built from one simulated snapshot.
  function analyze(id, model) {
    const bar = barsFor(id,0,book.day).at(-1);
    const { pe, pb } = Sources.valuation(id);
    const [ticker,name,,weight] = holdings[id];
    const [growth,margin,driver,downside,watch] = [
      [0,0,'覆盖美国大盘股，分散单一企业的经营风险','头部公司权重集中，可能放大同步下跌','前十大权重与指数跟踪偏差'],
      [37.1,72.4,'数据中心业务支撑营收增长','毛利率连续两季下滑，收入增长未必带来同等利润增长','下一季度毛利率与数据中心收入增速'],
      [],
      [6.1,46.8,'服务业务增长有望提高经常性收入占比','硬件换机需求走弱可能抵消服务业务的增量','服务收入增速与手机销量'],
      [15.2,68.1,'企业云需求有望改善基础设施利用率','算力折旧和资本开支可能挤压自由现金流','云收入增速与资本开支'],
      [0,0,'成长行业覆盖度高，有机会受益于盈利扩张','成长股相关性较高，估值对利率变化更敏感','指数盈利增速与行业集中度'],
    ][id];
    const etf = !growth;
    const delta = (bar.c/bar.ma[2]-1)*100;
    const stability = delta < -1 || pe >= 36 ? '偏空观察' : delta >= 1 && pe < 32 ? '偏多观察' : '继续观察';
    const bull = [
      driver + '。' + (etf ? '按样例持仓，该指数占组合 '+weight+'%。' : '模拟季度营收同比增长 '+growth+'%，毛利率 '+margin+'%。'),
      delta >= 0 ? '收盘高于 20 日均线 '+change(delta)+'，趋势有支撑。' : '收盘低于 20 日均线 '+Math.abs(delta).toFixed(2)+'%，若基本面未变，后续可验证修复力度。',
    ];
    const bear = [
      (model ? '回应多方的'+(etf?'指数覆盖':'增长')+'逻辑，' : '') + downside + '。',
      '当前市盈率 '+pe+' 倍。若盈利不变、估值倍数压缩 10%，按研究组合快照估算，净值将受拖累约 '+(weight/10).toFixed(2)+' 个百分点。',
    ];
    const growthCase = etf ? 6 : Math.min(15,round2(growth/2));
    const adjustment = round2((1 + growthCase / 100) * 90 - 100);
    const challenge = model
      ? ['多方追问 · 若每股盈利增加 '+growthCase+'%，能否消化部分估值下修？',
         '空方回应 · 若同时出现 10% 的市盈率收缩，按每股盈利乘估值倍数估算，股价变化为 '+change(adjustment)+'。需核实盈利增长的持续性。']
      : ['需要验证 '+watch+'，区分短期价格波动与长期盈利变化。'];
    const judge = (model ? '风控裁决' : '规则摘要')+' · '+stability;
    const summary = (model ? '估值收缩 10% 时，盈利需增长约 11.11% 才能维持原价。双方的盈利增幅均为假设。' : '') +
      '模拟价格相对 20 日均线 '+change(delta)+'，优先复核'+watch+'。';
    const facts = [
      ['模拟收盘价',asPrice(bar.c)],['单日涨跌',change(tapeDelta(id))],['市盈率',pe+' 倍'],['市净率',pb+' 倍'],
      ['20 日均线',asPrice(bar.ma[2])],['研究快照权重',weight+'%'],
      ...(etf ? [['估值口径','指数样例'],['跟踪范围',id === 0 ? '大盘股' : '成长股']] : [['营收同比','+'+growth+'%'],['季度毛利率',margin+'%']]),
    ];
    return { ticker,name,bull,bear,challenge,judge,summary,facts,watch };
  }
  const sourceLabel = () => report.source || '内置模拟行情';
  const modeLabel = () => report.model ? '模型辩论模拟 · 未调用真实模型' : '本地规则';
  const list = lines => '<ul>'+lines.map(l=>'<li>'+esc(l)+'</li>').join('')+'</ul>';
  function reportBody() {
    const {id,model,step} = report;
    const data = analyze(id,model);
    const {ticker,name,bull,bear,challenge,judge,summary,facts,watch} = data;
    const available = Sources.active();
    const actors = ['看多研究员','看空研究员','风控裁决'];
    const ready = step === 3;
    const choices = [ '',...available ].map(src => `<option value="${esc(src)}" ${src===report.source?'selected':''}>${src?'MCP · '+esc(src):'内置模拟行情'}</option>`).join('');
    return `<div id="dbReport" class="dbReport">
      <div class="dbFlex dbTop">
        <label>研究标的<select id="dbTicker">${names.map(k=>`<option value="${k}" ${k===id?'selected':''}>${symbol(k)} · ${holdings[k][1]}</option>`).join('')}</select></label>
        <label>报价来源<select id="dbSource">${choices}</select></label>
        <div class="push">${btn('dExport','导出 HTML','linebtn sm','arrow-down-to-line')}</div>
      </div>
      <div class="dbFlex">
        ${tabs(['本地规则','模型辩论 · 模拟'],Number(model),'dMode:')}
        ${model ? btn(ready?'dRun':'dCancel',ready?'重新辩论':'停止辩论','plain sm',ready?'refresh-cw':'pause') : ''}
        <span class="muted s13">${available.length?'可切换已连接的模拟数据源':'可在设置中模拟接入金融 MCP'}</span>
      </div>
      <div class="dbFlex">${logo(holdings[id][2])}<h3>${name} · ${ticker}</h3>${tag('模拟数据','warm')}<small>${date()}　${esc(sourceLabel())}</small></div>
      <div class="dbFacts">${facts.map(([key,v])=>`<div>${esc(key)}<strong>${esc(v)}</strong></div>`).join('')}</div>
      ${model?`<div class="dbSteps" role="status">${actors.map((a,i)=>`<span class="${step>i?'dbDone':step===i?'dbNow':''}">${step>i?'✓ ':i+1+' ' }${a}</span>`).join('')}</div>`:''}
      <div class="dbSides">
        <section><h4>${I('trending-up')} 看多论据</h4>${step>0?list(bull):'<p>正在整理盈利与趋势证据…</p>'}</section>
        <section><h4>${I('trending-down')} 看空风险</h4>${step>1?list(bear):'<p>等待看多结论，随后逐项反驳…</p>'}</section>
      </div>
      ${ready?`<section class="dbJudge">
        <h3>${esc(judge)}</h3>
        <p>${esc(summary)}</p>
        ${list(challenge)}
        <b>跟踪指标　${esc(watch)} · 20 日均线 · 市盈率</b>
      </section>
      <div class="dbFlex">
        ${btn('dSave:1','记录看多假设','action sm','trending-up')}
        ${btn('dSave:0','记录看空假设','linebtn sm','trending-down')}
        ${btn('alert:'+id,'跟踪价格','plain sm','bell')}
        ${id===1?btn('editmargin','跟踪毛利率','plain sm','radar'):''}
        ${btn('dReview','查看判断复盘','plain sm push','history')}
      </div>`:'<p role="status">演示三轮顺序分析 · '+(step+1)+' / 3</p>'}
      <small>${modeLabel()} · 财务、持仓与估值均为示例。模拟 MCP 与内置行情共用同一份报价，不会连接外部服务。</small>
    </div>`;
  }
  function draw() {
    const lastScroll = dlg.open && $('#dbReport') ? dlg.scrollTop : 0;
    modal('深度研报 · 多空辩论',reportBody());
    dlg.scrollTop = lastScroll;
    $('#dbTicker').onchange = event => run(+event.target.value,report.model,report.source);
    $('#dbSource').onchange = event => run(report.id,report.model,event.target.value);
    $('[data-go="dExport"]').disabled = report.step !== 3;
  }
  function run(id,model,source) {
    clearTimeout(timer);
    if (S.hidden) return modal('深度研报','<p>Zen 已隐藏报价和分析，请关闭隐私模式再查看与导出。</p>'+end('退出 Zen','mask'));
    report = { id:names.includes(id)?id:1, model, source, step:model?0:3 };
    draw();
    function progress() {
      if (!dlg.open || !$('#dbReport') || S.hidden) return;
      report.step++;
      draw();
      if (report.step < 3) timer = setTimeout(progress,950);
    }
    if (model) timer = setTimeout(progress,750);
  }
  const open = (id, source = '') => run(id,false,Sources.active().includes(source) ? source : '');
  function download() {
    if (!report || S.hidden || report.step !== 3) return;
    const { ticker,name,bull,bear,challenge,judge,summary,facts,watch } = analyze(report.id,report.model);
    const html = `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
      <meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'">
      <title>FinMate · ${esc(ticker)} · 演示研报</title><style>
      body{margin:auto;max-width:940px;padding:4vw;font:16px/1.8 system-ui,sans-serif;color:#173e34}
      header{border-bottom:2px solid #10745d;padding:12px 0 22px}header b{color:#057159;font-size:21px}h1{margin:10px 0}
      h2{font-size:19px}aside,article,dl>div{background:#f1f7f4;border-radius:12px;padding:12px 20px}
      section,dl{display:grid;grid-template-columns:repeat(2,1fr);gap:12px}dl{grid-template-columns:repeat(4,1fr)}
      dd{font-weight:bold;margin:0;font-size:18px}article:last-child{background:#fff4ee;color:#843d22}
      aside{margin:24px 0}li+li{margin-top:10px}small,dt,footer{font-size:14px;color:#526e63}
      @media(max-width:680px){section{display:block}dl{grid-template-columns:repeat(2,1fr)}}
      @media print{article,aside{break-inside:avoid}}
      </style></head><body>
      <header><b>FinMate</b>　/　个人投研简报　/　模拟数据<h1>${esc(name)} · ${esc(ticker)}</h1>
      模拟交易日 ${date()}　·　${esc(modeLabel())}　·　${esc(sourceLabel())}</header>
      <dl>${facts.map(([k,v])=>`<div><dt>${esc(k)}</dt><dd>${esc(v)}</dd></div>`).join('')}</dl>
      <section><article><h2>看多论据</h2>${list(bull)}</article><article><h2>看空风险</h2>${list(bear)}</article></section>
      <aside><h2>${esc(judge)}</h2><p>${esc(summary)}</p>${list(challenge)}
      <b>关键跟踪指标　${esc(watch)} · 20 日均线 · 市盈率</b></aside>
      <footer>全部行情、财务与研究组合数据均为虚构样例，分析使用浏览器本地模板。导出时刻 ${esc(new Date().toLocaleString('zh-CN'))}。本报告不自动更新，不构成投资建议。</footer>
      </body></html>`;
    const link = document.createElement('a');
    link.href = URL.createObjectURL(new Blob([html],{type:'text/html;charset=utf-8'}));
    link.download = 'FinMate-'+ticker+'-'+date()+'-'+(report.model?'debate':'rules')+'-demo.html';
    link.click();
    setTimeout(()=>URL.revokeObjectURL(link.href),60000);
  }

  function editor(up, prior) {
    if (S.hidden || prior && !waiting(prior)) return;
    const id = prior?.id ?? report.id;
    const data = !prior && analyze(id,report.model);
    const initial = quote(id).c;
    const source = prior?.source || (report.model ? '三轮模拟' : '本地规则');
    const note = prior?.note || (up ? data.bull : data.bear)[0];
    const existing = book.alerts[id];
    modal(symbol(id)+' · '+side(up)+'判断', `<form class="dbForm" id="dbEdit">
      <small>${date()}　模拟初始价 ${asPrice(initial)}　·　${esc(source)}</small>
      <label>待验证假设<textarea name="note" rows="3" required maxlength="500">${esc(note)}</textarea></label>
      <div class="dbFlex">
        <label>目标幅度 (%)<input name="target" type="number" required step=".01" min=".01" max="99" value="${prior?.target ?? 10}"></label>
        <label>止损幅度 (%)<input name="stop" type="number" required step=".01" min=".01" max="99" value="${prior?.stop ?? 5}"></label>
      </div>
      <div class="dbJudge" aria-live="polite" id="dbEstimate"></div>
      ${book.day < forwardDays ? `<label class="dbCheck"><input type="checkbox" name="alert">
      同时跟踪目标价${existing?'，替换该标的当前行情提醒':''}</label>` : ''}
      <small>${prior?'调整后原判断归档，原有提醒仅在勾选替换时更新。':''}达到目标即命中，触及止损即失效。只做模拟跟踪，不会交易。</small>
      <div class="dbFlex">
        ${btn(prior?'dReview':'dReturn',prior?'返回复盘':'返回研报','linebtn sm')}
        <button type="submit" class="action push">保存并查看复盘</button>
      </div>
    </form>`);
    const form = $('#dbEdit');
    const values = () => {
      const {target,stop} = form.elements;
      const goal = round2(initial * (1 + (up ? 1 : -1) * target.valueAsNumber/100));
      const floor = round2(initial * (1 - (up ? 1 : -1) * stop.valueAsNumber/100));
      return { target:target.valueAsNumber, stop:stop.valueAsNumber, goal, floor };
    };
    const update = () => {
      const { goal, floor } = values();
      $('#dbEstimate').textContent = floor > 0 && goal > 0 ?
        '目标 '+(up?'≥ ':'≤ ')+asPrice(goal)+'　·　止损 '+(up?'≤ ':'≥ ')+asPrice(floor) : '请填写正数，最大 99%。';
      form.elements.note.setCustomValidity('');
    };
    update();
    form.oninput = update;
    form.onsubmit = event => {
      event.preventDefault();
      const text = form.elements.note.value.trim();
      if (!text) {
        form.elements.note.setCustomValidity('请输入有效的判断');
        form.reportValidity();
        return;
      }
      const { target,stop,goal } = values();
      if (prior) prior.status = '已归档';
      let link;
      if (form.elements.alert?.checked) {
        link = 'alert-' + id;
        archive(link);
        replaceAlert(id,{op:up ? 1 : 0,p:goal});
      }
      add({id,up,target,stop,note:text,source,link});
      filter = 1;
      saveDemo();
      review();
    };
  }
  function act(cmd,arg) {
    const n = Number(arg);
    const row = () => state.rows.find(r => r.key === n);
    switch (cmd) {
      case 'dOpen': {
        const [ticker, source] = String(arg).split(',');
        open(Number(ticker),source);
        break;
      }
      case 'dMode': run(report.id,n===1,report.source); break;
      case 'dRun': run(report.id,true,report.source); break;
      case 'dCancel': run(report.id,false,report.source); break;
      case 'dReturn': draw(); break;
      case 'dExport': download(); break;
      case 'dReview': review(); break;
      case 'dFilter': filter=n; count=5; sync(); break;
      case 'dMore': count+=10; sync(); break;
      case 'dSave': editor(n===1); break;
      case 'dRevise': if (row()) editor(row().up,row()); break;
      case 'dPrice': $('#dbTrial').value=n; break;
      case 'dTrial': trial(row()); break;
      case 'dSubmit': {
        const input = $('#dbTrial');
        if (!input.reportValidity() || !row()) break;
        const record = row();
        observe(record,input.valueAsNumber,atDay(),true);
        saveDemo();
        sync('模拟判断 · '+record.status);
        const panel = $('[data-rec="'+n+'"]');
        if (panel) panel.open = true;
        break;
      }
      case 'dConfig':
        modal('连续失效提醒',`<div class="dbForm">
          <label>连续失效阈值（1 至 20 条）<input type="number" min="1" max="20" step="1" id="dbThreshold" required value="${limit()}"></label>
          <small>按当前筛选范围内最近 90 个自然日的验证结果统计，待观察与已归档记录不计入。</small>
          ${btn('dThreshold','保存阈值','action','check')}</div>`);
        break;
      case 'dThreshold':
        if ($('#dbThreshold').reportValidity()) {
          limit($('#dbThreshold').valueAsNumber);
          sync('连续失效阈值已更新');
        }
        break;
      default: return false;
    }
    return true;
  }
  return {html,act,open,advance,track,pending,preference,remove,resetBook,limit};
})();
