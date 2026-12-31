conversations.push('模拟账户复盘','个股 K 线解读');
questions.push('帮我复盘一下模拟账户，现在赚了多少？','解读一下英伟达最近的 K 线。');
// Match exact tickers, not pieces of English words. Unknown explicit instruments
// must not silently fall back to the current chart or the first named holding.
const demoAliases = new Map([
 ['英伟达',1],['苹果',3],['微软',4],['标普',0],['纳指',5],
 ...names.map(i=>[holdings[i][0],i])
]);
const supportedHint='演示行情支持 NVDA、AAPL、MSFT、VOO 和 QQQ。请使用代码、中文名、$ 前缀或 .US 后缀。';
function marketIntent(text){
 const ids=[];
 const tokens=text.matchAll(/英伟达|苹果|微软|标普|纳指|特斯拉|亚马逊|谷歌|贵州茅台|腾讯|(?<![\w.$@])\$?(?:[A-Z0-9][A-Z0-9_-]{0,18}\.(?:US|HK|SH|SZ|SG|JP)|[A-Z]{1,10})(?!\w|\.[A-Z0-9])/gi);
 for(const [raw] of tokens){
  const code=raw.toUpperCase().replace(/^\$/,'').replace(/\.US$/,'');
  const id=demoAliases.get(code);
  if(id!==undefined){
   if(!ids.includes(id))ids.push(id);
  }else if(/[.$\u4e00-\u9fff]/.test(raw)||/^(AMD|TSLA|AMZN|GOOG|GOOGL|META|SPY)$/.test(code)){
   return {error:supportedHint};
  }
 }
 if(/提醒|通知|预警|跟踪|推送/.test(text)&&/毛利/.test(text)&&ids.some(id=>id!==1))
  return {error:'本演示仅提供英伟达的毛利率提醒。其他标的可以跟踪收盘价或单日波动。'};
 const draft=parseRule(text,ids);
 if(draft?.error)return {error:draft.error};
 if(ids.length>1&&/多空|辩论|研报|估值/.test(text))return {error:'请一次选择一只标的发起多空辩论。需要对比时可以问「苹果、微软和英伟达都跌 10% 呢？」'};
 return {ids,draft};
}
function matchTopic(v,ids){
 if(/模拟|下单|交易|买入|卖出/.test(v))return 6;
 if(ids.length>1)return ids.length===2?2:4;
 if(/K\s*线|走势|日线|均线|行情|价格/i.test(v))return 7;
 if(/现金|缓冲/.test(v))return 5;
 if(/芯片|半导体/.test(v))return 3;
 if(ids.length){
  if(/跌|回撤|风险/.test(v))return 1;
  return ids[0]===1?0:7;
 }
 if(/两只|他俩|它们俩/.test(v))return 2;
 if(/集中|科技股|成长股|仓位|三只/.test(v))return 4;
 if(/跌|回撤|风险/.test(v))return 1;
 if(/财报|毛利|营收/.test(v))return 0
}
function onPrompt(s){
 const v=s.trim();if(!v)return askQuestions();
 const {ids,draft,error}=marketIntent(v);
 if(error)return modal('核对演示条件','<p>'+esc(error)+'</p>'+pick('查看模拟行情','market')+pick('管理跟踪条件','manage'));
 if(draft)return editAlert(draft.id,draft.op,draft.p);
 if(/多空|辩论|研报|估值/.test(v))return Debates.open(ids[0]??(view==='ask'&&S.selected===7?S.quoteId:book.id));
 if(/日历|除息日|财报日/.test(v))return act('calHome');
 if(/简报|晨报|盘后复盘/.test(v))return Schedule.preview(/盘后/.test(v)?'close':'morning');
 if(/胜率|判断复盘|命中率/.test(v))return act('dReview');
 if(/再平衡|财富看板|CSV|回撤/i.test(v))return go('portfolio');
 if(/MCP|数据源/i.test(v))return act('stdSources');
 if(/飞书|微信|\bQQ\b|发给我|推送/i.test(v)){
  const i=services.findIndex(t=>t[1]==='QQ'?/\bQQ\b/i.test(v):v.includes(t[1]));
  if(i>=0&&!chat.rooms[i].linked)return act('connect:'+i);
  if(view==='ask'&&/发送|发到|推送|分享|发给/.test(v))return shareAnalysis();
  if(i>=0)chat.selected=i;return go('channels')
 }
 if(/周报|上周|周日/.test(v))return act('weekly');
 if(/上限|提醒|跟踪|盯着|低于/.test(v)&&!/财报|芯片/.test(v)){
  if(!/毛利|单股|上限|仓位/.test(v))return act('manage');
  const k=/仓位|上限/.test(v)?1:0;editPlan(k);const m=v.match(/([+-]?\d+(?:\.\d+)?)\s*[%％]/);
  if(m)$('#threshold').value=m[1];return
 }
 let k=matchTopic(v,ids);
 const m=v.match(/(\d+(?:\.\d+)?)\s*[%％]/);
 const follow=view==='ask'&&[0,1,2,4,5].includes(S.selected)&&(k===1||k===undefined)&&(m||/再跌|都跌|同时下跌/.test(v))&&!ids.length;
 if(follow)k=S.selected;
 if(k===undefined)return askQuestions();
 if(m&&[0,1,2,4,5].includes(k)){
  if(+m[1]>30||+m[1]*10%1!==0)return toast('演示跌幅范围为 0% 到 30%，最多一位小数');
  S.drops[k]=+m[1]
 }
 if(k===7)S.quoteId=ids[0]??(view==='ask'&&S.selected===7?S.quoteId:book.id);
 if(!follow)S.selection=makeSelection(k,ids,/目标权重/.test(v));
 S.selected=k;S.ask=v;go('ask')
}
function makeSelection(k, ids, target=false){
 const valid=[...new Set(ids.filter(i=>names.includes(i)))];
 const fallback=k===2?[3,4]:k===4?[1,3,4]:[1];
 const exact=k===4?valid.length>=3:valid.length===fallback.length;
 return {ids:exact?valid:fallback,target:!!target&&(k===2||k===4)&&!!Wealth.researchTargets()};
}
function selectionFor(k){
 return makeSelection(k,k===S.selected&&Array.isArray(S.selection?.ids)?S.selection.ids:[],S.selection?.target);
}
function topicTitle(k,selection=selectionFor(k)){
 if(k===7)return holdings[S.quoteId][1]+' K 线解读';
 if([1,2,4].includes(k))return selection.ids.map(i=>holdings[i][0]).join(' · ')+(k===1?' 下跌的影响':' 持仓对比');
 return conversations[k];
}
function scenario(selection){
 const goals=selection.target?Wealth.researchTargets():null;
 const rows=selection.ids.map(i=>({
  id:i, name:holdings[i][1], weight:goals?goals[holdings[i][0]+'.US']??0:holdings[i][3]
 }));
 const total=round2(rows.reduce((sum,r)=>sum+r.weight,0));
 const max=Math.max(...rows.map(r=>r.weight));
 const leaders=rows.filter(r=>r.weight===max);
 const headline=leaders.length===rows.length?'各标的对组合净值的影响相同。':
  leaders.map(r=>r.name).join('、')+'对组合净值的影响'+(leaders.length>1?'并列':'')+'最大。';
 return {rows,total,headline};
}
function analysisJump(k,d,selection){
 return 'fromChat:'+ [k,d,Number(selection.target),...selection.ids].join(',');
}
const loss=(p,d)=>(p*d/100).toFixed(2);
function topicCopy(k,d=S.drops[k],selection=selectionFor(k)){
 const limit=S.limit;
 if(k===1||k===2||k===4){
  const {rows,total,headline}=scenario(selection);
  if(k===1)return [`${rows[0].name}若下跌 ${d}%，组合净值将回落约 ${loss(total,d)}%。`,`按 6 月 17 日收盘仓位 <b>${total}%</b> 测算，预计影响 ${amt(-12.864*total*d)}。左图为同期模拟日 K 线。`];
  const list=rows.map(r=>r.name+' <b>'+r.weight+'%</b>').join('，');
  return ['相同跌幅下，'+headline,(selection.target?'按目标权重测算':'按研究组合持仓测算')+'，'+list+'，合计 '+total+'%。若同时下跌 '+d+'%，组合整体将回落约 <b>'+loss(total,d)+'%</b>。'];
 }
 if(k===7){
  const id=S.quoteId,b=barsFor(id,0,book.day).at(-1),delta=(b.c/b.ma[2]-1)*100;
  return [`${holdings[id][1]}收在 20 日均线${delta>=0?'上':'下'}方 ${Math.abs(delta).toFixed(2)}%。`,`${b.date} 模拟收盘价 <b>${usd(b.c)}</b>，当日 ${change(tapeDelta(id))}。5 日均线 ${usd(b.ma[0])}，20 日均线 ${usd(b.ma[2])}。图中橙线为 5 日均线。`]
 }
 if(k===6){
  const n=names.filter(i=>shares(i)).length;
  return [n?`持有 ${n} 只标的，累计收益率 ${change(equity()/1000-100)}。`:'模拟账户目前空仓。',`从 10 万美元起步，当前资产为 <b>${usd(equity())}</b>，累计盈亏 ${amt(equity()-100000)}。另有 ${pending().length} 笔委托待成交。`]
 }
 return [
 ['营收创新高，但毛利率已连续两季回落。',`本季毛利率为 <b>72.4%</b>，比上季低 1.9 个百分点。英伟达占你组合的 <b>18.6%</b>，单股上限是 ${limit}%。`],
 null,
 null,
 ['英伟达的毛利率与同行中位数差距在缩小。',`近两季，英伟达毛利率从 76.1% 回落至 <b>72.4%</b>，模拟同行中位数从 65.8% 升至 67.3%，两者差距缩小了 <b>5.2 个百分点</b>。`],
 null,
 ['现金占 15.2%，其余 84.8% 是股票和基金。',`若非现金资产同时下跌 ${d}%，组合预计回落 <b>${loss(84.8,d)}%</b>。相比全部投入，现金可减轻约 ${loss(15.2,d)} 个百分点的跌幅。`]
 ][k]
}
function trendPlot(lines,labels,suffix='%'){
 const width=500,height=190,L=41,R=484,B=158,T=12,values=lines.flatMap(s=>s.data);
 let lo=Math.floor(Math.min(...values)-.5),hi=Math.ceil(Math.max(...values)+.5);
 const step=(R-L)/(labels.length-1),x=i=>L+step*i,y=v=>B-(v-lo)/(hi-lo)*(B-T);
 let svg='';
 for(let i=0;i<=4;i++){
  const v=lo+(hi-lo)*i/4;
  svg+=`<path d="M${L} ${y(v)}H${R}" stroke="#dbe6df" stroke-dasharray="4 4"/>`+txt(L-6,y(v)+4,Number(v.toFixed(1))+suffix,'end','#778980',11.6)
 }
 for(const a of lines){
  svg+=stroke(a.data.map((v,i)=>(i?'L':'M')+x(i)+' '+y(v)).join(' '),a.color,2.6);
  a.data.forEach((v,i)=>{if(i===labels.length-1||labels.length<10)svg+=`<circle cx="${x(i)}" cy="${y(v)}" r="3.5" fill="white" stroke="${a.color}" stroke-width="2.3"/>`})
 }
 labels.forEach((label,i)=>{
  if(i===labels.length-1||i%Math.ceil(labels.length/5)===0&&i<labels.length-1.6)svg+=txt(x(i),183,label,'middle','#788881',12);
  svg+=`<rect x="${x(i)-Math.min(step/2,i?step:12)}" y="0" width="${step/2+(i?step/2:Math.min(step/2,12))}" height="164" fill="transparent" data-tip="${label}&#10;${lines.map(a=>a.name+'　'+a.data[i].toFixed(2)+suffix).join('&#10;')}"/>`
 });
 return `<div class="topicKeys row">${lines.map(a=>`<span class="legend"><i style="background:${a.color}"></i>${a.name} <b class="num">${a.data.at(-1).toFixed(2)}${suffix}</b></span>`).join('')}</div><div class="graph topicPlot">${chart(width,height,svg,'模拟区间走势对比')}<div class="hint"></div></div>`
}
function comparePlot(){
 const len=[21,63,126][S.compare];
 const lines=selectionFor(2).ids.map((id,i)=>{
  const seq=prices[id].slice(lastDay-len,lastDay+1);
  return {name:holdings[id][1],color:i?'#6a79bf':'#0a876d',data:seq.map(b=>(b.c/seq[0].c-1)*100)}
 });
 return `<section class="block">${panelHead('区间涨跌幅',tabs(['近1月','近3月','近6月'],S.compare,'compare:'))}${trendPlot(lines,sessionDates.slice(lastDay-len,lastDay+1).map(d=>d.slice(5).replace('-','/')))}</section>`
}
function stressPanel(k){
 const d=S.drops[k],pair=k===2,group=k===4,cash=k===5,selection=selectionFor(k);
 const p=cash?84.8:scenario(selection).total;
 const amount=round2(-p*d*12.864);
 return `<section class="block riskPanel whatIf"><h3 class="title">${I('sliders-horizontal')}${pair?'双股压力测算':group?'组合压力测算':cash?'现金缓冲测算':'持仓影响测算'}${btn('portfolio','占比 '+p+'%','plain push s13')}</h3><div class="sp sliderText"><span class="s14">假设${pair||group?'所选标的同时':cash?'非现金资产':holdings[selection.ids[0]][1]+'股价'}下跌</span><b class="num" data-drop>${d}%</b></div>
 <input data-stress="${k}" aria-label="假设跌幅" type="range" min="0" max="30" step=".1" value="${d}" style="--percent:${d/30*100}%">
 <div class="sp ruler"><span>0%</span><span>15%</span><span>30%</span></div>
 <div class="riskout"><div class="s14 muted">${pair||group?'合计影响':'组合净值预计变化'}</div><div class="row g14"><strong class="num" data-impact>${change(-p*d/100)}</strong><span data-money class="amount num">${amt(amount)}</span></div>
 <small class="muted">假设其余资产价格和持仓数量不变</small></div></section>`
}
function breakdown(k){
 const cash=k===5,items=cash?[['非现金资产',84.8,'#13856e'],['现金',15.2,'#eda65e']]:scenario(selectionFor(k)).rows.map(({id,weight})=>[holdings[id][1],weight,holdings[id][6],holdings[id][2]]);
 const base=k===4?Math.max(20,...items.map(i=>i[1])):100;
 return `<section class="block mix"><h2 class="title">${cash?'现金与风险资产':selectionFor(k).target?'目标权重':'直接持仓权重'}</h2>${items.map(([label,val,col,ic])=>`<div class="mixLine row">${ic?logo(ic):''}<div class="grow"><div class="sp s14"><b>${label}</b><b>${val}%</b></div><div class="trackBar"><i style="width:${val/base*100}%;background:${col}"></i></div></div></div>`).join('')}<small class="muted">${cash?'现金余额 '+(S.hidden?'••••':usd(19553.28))+' · 未计入利息收入':'横轴最大值 '+base+'% · 不穿透 ETF 内部持仓'}</small></section>`
}
function positionRow(id){
 const seq=prices[id].slice(lastDay+book.day-24,lastDay+book.day+1).map(b=>b.c);
 const hi=Math.max(...seq),lo=Math.min(...seq),val=quote(id).c*shares(id),pnl=round2(val-book.positions[id].cost);
 const graph=stroke(seq.map((v,i)=>(i?'L':'M')+4*i+' '+(29-26*(v-lo)/(hi-lo||1))).join(' '),seq.at(-1)>=seq[0]?'#11896e':'#ce543d',1.7);
 return `<button class="row wfull simPos" data-go="trade:${id}">${logo(holdings[id][2])}<span><b>${holdings[id][0]}</b><small>${S.hidden?'••••':shares(id)} 股</small></span><span class="miniLine">${chart(96,32,graph,'近25日走势')}</span><span class="push num">${usd(val)}<small class="${signed(pnl)}">浮盈亏 ${amt(pnl)}</small></span></button>`
}
function accountSplit(ids){
 const keys=[...ids,2],nav=equity();
 return `<div class="splitNav"><div class="sp muted s13"><span>模拟持仓占比</span><b>${(100*marketValue()/nav).toFixed(1)}%</b></div><div class="cashSplit">${keys.map(i=>`<i style="width:${(i===2?book.cash:shares(i)*quote(i).c)/nav*100}%;background:${holdings[i][6]}"></i>`).join('')}</div><div class="row">${keys.map(i=>`<small><i class="bul" style="color:${holdings[i][6]}"></i>${i===2?'现金':holdings[i][0]}</small>`).join('')}</div></div>`
}
function detailsPanel(k){
 const id=k===7?S.quoteId:selectionFor(k).ids[0];
 if(k===0)return `<section class="block">${panelHead(`${logo('nv')} 英伟达 <span class="muted thin s14">NVDA</span>`,tabs(['近 8 季','近 4 季'],S.range===8?0:1,'q:'))}
 <div class="dual fl"><div class="row g8"><i class="squarekey"></i><small>营收</small><b class="num">480.0</b><small>亿美元</small></div><div class="row g8"><i class="linekey"></i><small>毛利率</small><b class="num">72.4%</b></div></div>
 <div class="nvgraph graph">${dualGraph(S.range)}</div></section>${stressPanel(k)}`;
 if(k===2)return comparePlot()+stressPanel(k);
 if(k===3){
  const peers=[62.1,63.6,64.2,63.8,64.2,65.8,66.6,67.3];
  return `<section class="block">${panelHead('芯片行业 · 毛利率',tabs(['近 8 季','近 4 季'],S.range===8?0:1,'q:'))}${trendPlot([{name:'英伟达',color:'#0a876d',data:gm.slice(-S.range)},{name:'同行中位数',color:'#e48c44',data:peers.slice(-S.range)}],quarters.slice(-S.range).map(s=>s.slice(2).replace(' ','')))}</section>
  <section class="block topicFacts">${panelHead('盈利质量观察',tag('按季'))}${desc('当前差距','5.1 个百分点')}${desc('上季差距','7.7 个百分点')}${desc('毛利率提醒线',S.threshold+'%')}${btn('editmargin','调整提醒条件','subbtn sm','sliders-horizontal')}</section>`
 }
 if(k===4||k===5)return breakdown(k)+stressPanel(k);
 if(k===6){
  const ids=names.filter(i=>shares(i));
  return `<section class="block paperPositions">${panelHead('模拟持仓',tag(quote(1).date,'gray'))}${ids.length?accountSplit(ids):''}${ids.map(positionRow).join('')||`<div class="stack g14 center blankBook">${I('wallet')}<b>暂无持仓</b>${btn('market','试一笔模拟买入','subbtn sm','chart-candlestick')}</div>`}</section><section class="block topicFacts">${panelHead('账户明细')}${desc('可用资金',usd(available()))}${desc('冻结资金',usd(book.cash-available()))}${desc('持仓市值',usd(marketValue()))}${desc('成交笔数',book.orders.filter(t=>t.fill).length)}</section>`
 }
 const b=quote(id);
 return `<section class="block">${panelHead(`${logo(holdings[id][2])}${holdings[id][0]} · 日 K`,btn('trade:'+id,'完整行情','plain sm','','arrow-up-right'))}${chartArea(id,true,k===7?book.day:0)}</section>`+(k===1?stressPanel(k):`<section class="block topicFacts">${panelHead('交易日摘要')}${desc('成交量',(b.v/1e6).toFixed(2)+' 百万股')}${desc('日内最高',usd(b.h))}${desc('日内最低',usd(b.l))}${desc('模拟持有',S.hidden?'••••':shares(id)+' 股')}</section>`)
}
function guidance(k){
 const [first,second=4]=selectionFor(k).ids;
 const a=[
 [S.watch?'已确认跟踪英伟达毛利率':'持续跟踪英伟达毛利率',`每季财报发布后检查，毛利率低于 ${S.threshold}% 时提醒你。`,'edit','调整条件',S.watch?'plan:0':'watch',S.watch?'查看计划':'确认跟踪','bell-ring'],
 ['用模拟资金观察股价波动','在独立账户中买入、卖出，推进交易日后查看盈亏。','plan:1','仓位提醒','trade:'+first,'模拟交易','chart-candlestick'],
 ['分别查看两只标的的走势','打开对应 K 线，在模拟盘中验证你的想法。','trade:'+first,holdings[first][0],'trade:'+second,holdings[second][0],'scale'],
 ['财报发布后，检查毛利率变化','触及提醒线时，通过你选定的私聊渠道通知你。','channels','选择渠道','plan:0','查看计划','radar'],
 ['按单股上限检查仓位',`单股超过 ${S.limit}% 时提醒，基金不计入本条规则。`,'editlimit','调整上限','plan:1','跟踪仓位','pie-chart'],
 ['把现金变化纳入每周复盘','每周日 '+(S.hour||'10:00')+' 查看组合摘要与资产分布。','portfolio','资产分布','plan:2','每周复盘','wallet'],
 ['继续推演下一交易日','模拟盘独立记账，研究组合保持不变。','channels','成交推送','market','回到模拟盘','wallet'],
 ['继续查看 '+holdings[S.quoteId][0],'切换日、周、月 K 线，对照成交量和 MACD。','ask:6','模拟复盘','trade:'+S.quoteId,'查看行情','chart-candlestick']
 ][k];
 return `<div class="planPrompt fl">${tile(a[6],'')}<div class="grow"><h3>${a[0]}</h3><p>${a[1]}</p></div><div class="row">${btn(a[2],a[3],'linebtn')}${btn(a[4],a[5],'action sm')}</div></div>`
}
const basis=['8 份财报 · 持仓与投资记忆','模拟日 K 线与当前仓位','双标的 · 行情与持仓','行业对照 · 8 季毛利率','多标的 · 权重测算','组合快照 · 现金占比','模拟账户 · 委托记录','模拟日 K 线 · 收盘均价'];
function renderAnswer(k){
 const [title,summary]=topicCopy(k);
 const selection=selectionFor(k),multi=k===2||k===4;
 const targets=k===7?[S.quoteId]:k===6?[names.find(id=>shares(id))??book.id]:k===5?[0]:selection.ids;
 const weights=multi&&Wealth.researchTargets()?tabs(['当前权重','目标权重'],Number(selection.target),'compareWeights:'):'';
 return `<div class="byline fl">${I('mark')}<strong>FinMate</strong><div class="sep"></div>${btn('basis',multi?'研究组合 · 权重与走势':basis[k],'sm','circle-check','chevron-down')}</div>
 <div class="askResearch row">${targets.map(id=>btn('dOpen:'+id,holdings[id][0]+' · 多空辩论','subbtn sm','scale')).join('')}${weights}${btn('dReview','判断复盘','plain sm','history')}</div><div class="answer"><h2>${title}</h2><div class="subtitle">${summary}</div>
 <div class="answerGrid" ${S.mode?'hidden':''}>${S.mode?'':detailsPanel(k)}</div>${guidance(k)}</div>
 <div class="sp threadtools"><div class="fl g6">${icon('copy','copy','复制摘要')}${icon('like','thumbs-up','有帮助')}${icon('bad','thumbs-down','需改进')}</div>
 <div class="row g16">${btn('share','发到私聊','plain sm','send')}${[0,3].includes(k)?btn('research','查看完整研报','plain sm','file-text','arrow-up-right'):btn('basis','分析依据','plain sm','database')}</div></div>`
}
function contextAction(cmd,n){
 const k=S.selected;
 switch(cmd){
 case 'compare':S.compare=n;sync();break;
 case 'compareWeights':S.selection=makeSelection(k,selectionFor(k).ids,n===1);sync();break;
 case 'basis':{
  if(k===0){act('sources');break}
  let details='';
  if(k===3)details='<p>将英伟达 8 个财季的毛利率与虚构样本中位数对比。差距按百分点计算。</p>'+desc('同行样本 · FY25','62.1%、63.6%、64.2%、63.8%')+desc('同行样本 · FY26','64.2%、65.8%、66.6%、67.3%')+pick('查看英伟达财报','sources');
  else if(k===6||k===7)details='<p>模拟账户按最新收盘价估值。均线取最近若干交易日收盘价的算术平均值。</p>'+pick('模拟交易规则','paperHelp')+pick('打开模拟盘','market');
  else details='<p>'+(selectionFor(k).target?'研究组合 · 已保存的目标权重':'6 月 17 日研究快照')+'。组合跌幅按各标的权重乘假设跌幅后相加，其他资产不变。</p>'+(k===5?desc('非现金资产','84.8%'):scenario(selectionFor(k)).rows.map(r=>desc(r.name,r.weight+'% × '+S.drops[k]+'% = '+loss(r.weight,S.drops[k])+'%')).join(''))+desc('组合初始资产',numval())+pick('查看资产分布','portfolio');
  modal(basis[k],details);break}
 default:return false
 }
 return true
}
document.addEventListener('input',e=>{
 const f=e.target;if(!f.matches('[data-stress]'))return;
 const k=Number(f.dataset.stress),d=S.drops[k]=f.valueAsNumber;
 const [a,b]=topicCopy(k),panel=f.closest('.riskPanel'),tmpl=document.createElement('template');
 tmpl.innerHTML=stressPanel(k);f.style.setProperty('--percent',d/30*100+'%');
 for(const attr of ['drop','impact','money'])panel.querySelector('[data-'+attr+']').textContent=tmpl.content.querySelector('[data-'+attr+']').textContent;
 $('.answer h2').textContent=a;$('.answer .subtitle').innerHTML=b
})
