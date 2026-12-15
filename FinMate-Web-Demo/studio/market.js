/* One deterministic daily tape per ticker. The research snapshot stays on day zero. */
const names=[1,3,4,0,5], close0=[548.7,142.68,1,213.45,469.72,517.39], lastDay=1370, forwardDays=60;
const round2=n=>Math.round(n*100)/100, usd=n=>'$'+money(n), signed=n=>n<0?'neg':'pos';
const sessionDates=(()=>{
 const a=[],d=new Date('2026-06-17T00:00:00Z');
 for(let i=0;i<=lastDay+forwardDays;i++) {
  if(i===lastDay+1)d.setTime(Date.parse('2026-06-17T00:00:00Z'));
  if(i){do{d.setUTCDate(d.getUTCDate()+(i<=lastDay?-1:1))}while([0,6].includes(d.getUTCDay()))}
  a[i<=lastDay?lastDay-i:i]=d.toISOString().slice(0,10);
 }return a;
})();
function tape(id){
 let seed=313+id*321,rand=()=>((seed=Math.imul(1664525,seed)+1013904223>>>0)/4294967296);
 const series=[],volatility=[.017,.048,0,.033,.031,.024][id];
 let prev=100;
 for(let i=0;i<sessionDates.length;i++){
  const o=prev*(1+volatility*(rand()-.5)*.32);
  const c=i===lastDay?prev*(1+holdings[id][5]/100):o*(1+volatility*(rand()-.477+.123*Math.sin(i*.26+id)));
  const h=Math.max(o,c)*(1+rand()*volatility*.29),l=Math.min(o,c)*(1-rand()*volatility*.29);
  const v=Math.round((.31+rand()*.95+Math.abs(c/o-1)*22)*[5,123,0,58,21,39][id]*1e6);
  series.push({date:sessionDates[i],o,c,h,l,v});prev=c;
 }
 const scale=close0[id]/series[lastDay].c;
 for(const bar of series)for(const k of ['o','h','l','c'])bar[k]=round2(scale*bar[k]);
 return series
}
const prices=Object.fromEntries(names.map(i=>[i,tape(i)]));
function newBook(){return {id:1,day:0,span:0,zoom:1,ma:[true,true,true],indicator:0,qty:10,side:0,limit:0,price:close0[1],cash:100000,positions:{},orders:[],ledger:0,alerts:{}}}
let book=newBook();
const quote=i=>prices[i][lastDay+book.day], shares=i=>book.positions[i]?.qty||0;
const marketValue=()=>round2(names.reduce((s,i)=>s+shares(i)*quote(i).c,0));
const equity=()=>round2(book.cash+marketValue());
const pending=()=>book.orders.filter(o=>o.status==='挂单中');
const available=()=>round2(book.cash-pending().reduce((v,o)=>v+(o.side?0:o.qty*o.limit),0));
const sellable=i=>shares(i)-pending().filter(o=>o.id===i&&o.side).reduce((s,o)=>s+o.qty,0);
function barsFor(id,period,day){
 const out=[];
 for(const b of prices[id].slice(0,lastDay+day+1)){
  const group=period===2?b.date.slice(0,7):period===1?Math.floor((Date.parse(b.date)/86400000+3)/7):b.date;
  let a=out.at(-1);
  if(a&&a.group===group){a.c=b.c;a.h=Math.max(b.h,a.h);a.l=Math.min(b.l,a.l);a.date=b.date;a.v+=b.v}
  else out.push({...b,group});
 }
 let fast=out[0].c,slow=fast,signal=0;
 out.forEach((b,i)=>{
  fast+=(b.c-fast)*2/13;slow+=(b.c-slow)*2/27;b.dif=fast-slow;
  signal+=(b.dif-signal)*.2;b.dea=signal;b.macd=2*(b.dif-signal);
  b.ma=[5,10,20].map(n=>i<n-1?null:out.slice(i+1-n,i+1).reduce((a,x)=>a+x.c,0)/n);
 });
 return out;
}
const maColors=['#d57a25','#6976ca','#2586a5'];
function chartArea(id,mini=false,day=book.day){
 return `<div class="candleBox ${mini?'compactK':''}" data-id="${id}" data-day="${day}"><div class="ohlc num"></div><div class="kplot" tabindex="0" role="group" aria-label="模拟 K 线，用方向键查看每期行情"></div></div>`
}
function drawCandles(box){
 const mini=box.classList.contains('compactK'),el=box.querySelector('.kplot'),legend=box.querySelector('.ohlc');
 const w=el.clientWidth,h=el.clientHeight;if(!w||!h)return;
 const index=Number(box.dataset.id),day=Number(box.dataset.day),period=mini?0:book.span;
 const tape=barsFor(index,period,day),num=mini?32:Math.floor((w-48)/[18,12,8,5][book.zoom]);
 const bars=tape.slice(-Math.max(12,num)),n=bars.length,xEnd=w-(mini?42:54),step=xEnd/n,x=i=>step*(i+.5);
 const indicators=mini?0:book.indicator;
 const values=bars.flatMap(b=>[b.h,b.l,...b.ma.filter((v,i)=>v&&(mini?i===0:book.ma[i]))]);
 const lo=Math.min(...values),hi=Math.max(...values),unit=(hi-lo)*.075||1,cap=hi+unit,floor=lo-unit;
 const bottom=mini?h-24:h-111,top=7,y=v=>top+(cap-v)*(bottom-top)/(cap-floor),vEnd=h-25,vStart=bottom+31;
 const maxV=Math.max(...bars.map(b=>indicators?Math.max(Math.abs(b.dif),Math.abs(b.dea),Math.abs(b.macd)):b.v))||1;
 const vy=v=>vEnd-(indicators?.5+v/(2*maxV):v/maxV)*(vEnd-vStart);
 const fs=mini?10.5:11.8,up='#0c9679',down='#dc634d',color=b=>b.c>=b.o?up:down;
 const path=(value,scale,col)=>stroke(bars.map((b,i)=>value(b)==null?'':`${!i||value(bars[i-1])==null?'M':'L'}${x(i).toFixed(2)} ${scale(value(b)).toFixed(2)}`).join(' '),col,1.4);
 let html='';
 for(let i=0;i<=(mini?3:5);i++){
  const v=floor+(cap-floor)*i/(mini?3:5);
  html+=`<path d="M0 ${y(v)}H${xEnd}" stroke="#e5eae5" stroke-dasharray="3 3"/>`+txt(w-1,y(v)+4,v.toFixed(2),'end','#768780',fs);
 }
 if(!mini)html+=`<path d="M0 ${vy(0)}H${xEnd}" stroke="#d9e1db"/>`+txt(w-1,vStart+9,indicators?maxV.toFixed(2):(maxV/1e6).toFixed(0)+'M','end','#798782',11);
 const ticks=Math.max(2,Math.floor(xEnd/(mini?80:112)));
 for(let i=0;i<=ticks;i++){
  const j=Math.round(i*(n-1)/ticks),s=bars[j].date;
  html+=`<path d="M${x(j)} ${top}V${mini?bottom:vEnd}" stroke="#e9eeea" stroke-dasharray="3 4"/>`+txt(x(j),h-4,period===2?s.slice(0,7):s.slice(5).replace('-','/'),i===0?'start':i===ticks?'end':'middle','#7b8981',fs);
 }
 bars.forEach((b,i)=>{
  const bw=step*.64,xx=x(i)-bw/2,v=indicators?b.macd:b.v;
  html+=`<g fill="${color(b)}"><path d="M${x(i)} ${y(b.h)}V${y(b.l)}" stroke="${color(b)}" stroke-width="1.13"/><rect x="${xx}" y="${y(Math.max(b.c,b.o))}" width="${bw}" height="${Math.max(1.1,Math.abs(y(b.c)-y(b.o)))}"/></g>`;
  if(!mini)html+=`<rect x="${xx}" y="${Math.min(vy(v),vy(0))}" width="${bw}" height="${Math.abs(vy(0)-vy(v))}" fill="${indicators?v>=0?up:down:color(b)}" opacity=".65"/>`
 });
 if(indicators)html+=path(b=>b.dif,vy,maColors[0])+path(b=>b.dea,vy,maColors[1]);
 maColors.forEach((c,i)=>{if(mini?i===0:book.ma[i])html+=path(b=>b.ma[i],y,c)});
 if(!mini&&period===0){
  const marks=new Map();
  for(const o of book.orders)if(o.id===index&&o.fill){
   const flag=o.side?'S':'B';marks.set(o.filledOn,(marks.get(o.filledOn)||flag)===flag?flag:'↕')
  }
  bars.forEach((b,i)=>{if(marks.has(b.date)){
   const yy=Math.min(bottom-5,y(b.l)+13);
   html+='<circle cx="'+x(i)+'" cy="'+yy+'" r="7.5" fill="#153f36" stroke="#fff"/>'+txt(x(i),yy+3.5,marks.get(b.date),'middle','#fff',10,630)
  }})
 }
 const last=bars.at(-1),ly=y(last.c);
 html+=`<path d="M0 ${ly}H${xEnd}" stroke="${color(last)}" stroke-opacity=".65" stroke-dasharray="4 4"/><rect fill="${color(last)}" x="${xEnd+1}" y="${ly-9}" width="${w-xEnd-1}" height="18" rx="3"/>`+txt(w-3,ly+4,last.c.toFixed(2),'end','white',fs,580);
 html+=`<g class="cursorK" visibility="hidden"><path stroke="#3f6058" stroke-dasharray="4 3"/><circle r="4" fill="#07584c" stroke="white" stroke-width="1.5"/></g>`;
 el.innerHTML=chart(w,h,html,'模拟开高低收与均线')+(mini?'':'<div class="subIndicator num"></div>');
 let j=n-1;
 function highlight(i,visible=true){
  j=Math.max(0,Math.min(n-1,i));const b=bars[j],xx=x(j),yy=y(b.c),g=el.querySelector('g.cursorK');
  g.setAttribute('visibility',visible?'visible':'hidden');
  g.firstChild.setAttribute('d',`M${xx} ${top}V${mini?bottom:vEnd} M0 ${yy}H${xEnd}`);
  g.lastChild.setAttribute('cx',xx);g.lastChild.setAttribute('cy',yy);
  legend.innerHTML=`<b>${mini?b.date.slice(5):b.date}</b>`+['开','高','低','收'].map((s,t)=>`<span>${s} <b style="color:${color(b)}">${b[['o','h','l','c'][t]].toFixed(2)}</b></span>`).join('')+(mini?'':b.ma.map((v,t)=>book.ma[t]?`<span style="color:${maColors[t]}">MA${[5,10,20][t]} ${v?.toFixed(2)??'—'}</span>`:'').join(''));
  if(!mini){const sub=el.querySelector('.subIndicator');sub.style.top=bottom+5+'px';sub.textContent=indicators?`MACD (12,26,9)　DIF ${b.dif.toFixed(2)}　DEA ${b.dea.toFixed(2)}　柱 ${b.macd.toFixed(2)}`:`VOL　${(b.v/1e6).toFixed(2)} M 股`;}
 }
 el.onpointermove=el.onpointerdown=e=>highlight(Math.floor((e.clientX-el.getBoundingClientRect().left)/step));
 el.onpointerleave=e=>{if(e.pointerType==='mouse')highlight(n-1,false)};
 el.onkeydown=e=>{if(['ArrowLeft','ArrowRight'].includes(e.key)){e.preventDefault();highlight(j+(e.key==='ArrowLeft'?-1:1))}};
 highlight(n-1,false)
}
const tapeDelta=id=>book.day?(quote(id).c/prices[id][lastDay+book.day-1].c-1)*100:holdings[id][5];
function market(){
 const {id,span,day,indicator,ma}=book,[ticker,name,key]=holdings[id],b=quote(id),diff=tapeDelta(id);
 return `<div class="limit trading"><div class="pageLine"><h1 class="pageTitle">行情交易</h1>${tag('模拟盘','warm')}<span class="smallnote">${b.date}　美股 · USD</span>
 <div class="row push">${btn('paperHelp','模拟规则','plain sm','circle-help')}${btn('nextDay',day===forwardDays?'本轮结束':'下一交易日','action sm','play')}</div></div>
 <div class="quotes block">${names.map(i=>`<button class="ticker ${id===i?'chosen':''}" data-go="trade:${i}">${logo(holdings[i][2])}<span><b>${holdings[i][0]}</b><small>${holdings[i][1]}</small></span><span class="num"><b>${quote(i).c.toFixed(2)}</b><small class="${signed(tapeDelta(i))}">${change(tapeDelta(i))}</small></span></button>`).join('')}</div>
 <div class="mgrid"><section class="block kpanel">
 <div class="row kname"><h2 class="title">${name}</h2><span class="s14 muted">${ticker}</span><strong class="num ${signed(diff)}">${b.c.toFixed(2)}</strong><b class="num ${signed(diff)}">${change(diff)}</b><div class="row g16 push marketBtns">${btn('alert:'+id,book.alerts[id]?(book.alerts[id].done?'已触发':'已跟踪'):'提醒','plain sm','bell')}${btn('kAsk','解读走势','plain sm','sparkles')}</div></div>
 <div class="row ktools">${tabs(['日 K','周 K','月 K'],span,'spanK:')}${tabs(['成交量','MACD'],indicator,'indK:')}<div class="row g12">${ma.map((on,i)=>btn('maK:'+i,`<i style="background:${on?maColors[i]:'#b2bdb7'}"></i>MA${[5,10,20][i]}`,'maKey '+(on?'':'off'))).join('')}</div><div class="fl push">${icon('zoomK:1','zoom-out','缩小 K 线')}${icon('zoomK:-1','zoom-in','放大 K 线')}</div></div>
 ${chartArea(id)}</section>${orderTicket()}</div>
 ${paperLedger()}${note()}</div>`
}
function orderTicket(){
 const {side,id,limit,qty,price}=book;
 return `<section class="block ticket stack"><div class="sp"><h2 class="title">模拟委托</h2>${tag(holdings[id][0],'gray')}</div>
 <div class="sp s14 muted">可用资金 <b class="num">${usd(available())}</b></div>
 <div class="sp s14 muted">可卖数量 <b>${sellable(id)} 股</b></div>
 <div class="side${side}">${tabs(['买入','卖出'],side,'sideK:')}</div>
 <div class="sp s14">委托方式 ${tabs(['市价','限价'],limit,'kindK:')}</div>
 <label class="fieldK">委托价格 <span><input id="orderPrice" type="number" min=".01" step=".01" ${limit?'':'disabled'} value="${limit?price:quote(id).c.toFixed(2)}"> USD</span></label>
 <label class="fieldK">委托数量 <span><input id="orderQty" type="number" min="1" max="100000" step="1" value="${qty}"> 股</span></label>
 <div class="quickLots row">${[25,50,75,100].map(p=>btn('portion:'+p,p+'%')).join('')}</div>
 <div class="sp s14">预计金额 <strong id="orderAmount" class="num s18"></strong></div>
 <button class="action submitK ${side?'sell':''}" data-go="previewK">模拟${side?'卖出':'买入'} ${holdings[id][0]}</button><small id="ticketNote" class="muted center"></small></section>`
}
function paperLedger(){
 const pos=names.filter(i=>shares(i)),nav=equity(),kind=book.ledger;
 const row=(i,inside)=>`<div class="bookRow"><button class="row" data-go="trade:${i}">${logo(holdings[i][2])}${holdings[i][0]}</button>${inside}</div>`;
 return `<section class="block ledger"><div class="row ledgerTop"><h2 class="title">模拟账户</h2>${tag('独立资金 · USD','gray')}<div class="row push">${btn('ask:6','复盘模拟账户','plain sm','sparkles')}${icon('resetK','rotate-ccw','重置模拟账户')}</div></div>
 <div class="accountVals">${[['总资产',usd(nav)],['现金余额',usd(book.cash)],['持仓市值',usd(marketValue())],['累计盈亏',amt(nav-100000),signed(nav-100000)],['累计收益率',change(nav/1000-100),signed(nav-100000)]].map(([l,v,c])=>`<div><small>${l}</small><b class="num ${c||''}">${v}</b></div>`).join('')}</div>
 <div class="sp">${tabs(['持仓 '+pos.length,'挂单 '+pending().length,'全部委托 '+book.orders.length],kind,'ledgerK:')}${btn('channels','成交推送','plain sm','bell','chevron-right')}</div>
 <div class="bookTable">${kind?(kind===1?pending():book.orders).map(o=>row(o.id,`<span>${o.date}　${o.side?'卖出':'买入'} ${o.qty} 股</span><span>${o.limit?'限价 '+usd(o.limit):'市价'}</span><span>${o.status} ${o.fill?usd(o.fill):''}</span>${o.status==='挂单中'?btn('cancelK:'+o.no,'撤单','plain'):btn('receipt:'+o.no,'详情','plain')}`)).join('')||'<p>暂无委托记录</p>':pos.map(i=>row(i,`<span>${shares(i)} 股</span><span>成本 ${usd(book.positions[i].cost/shares(i))}</span><span>市值 ${usd(shares(i)*quote(i).c)}</span><span class="${signed(shares(i)*quote(i).c-book.positions[i].cost)}">浮盈亏 ${amt(shares(i)*quote(i).c-book.positions[i].cost)}</span>`)).join('')||'<p>当前空仓。模拟买入后，持仓和盈亏会在这里更新。</p>'}</div></section>`
}
function tradePrice(){return book.limit?Number(book.price):quote(book.id).c}
function validateOrder(){
 const {id,qty,side,limit}=book,p=tradePrice();
 if(!(p>0&&p<=1000000&&round2(p)===p))return '价格须为正数，最多两位小数，上限 100 万';
 if(!Number.isInteger(qty)||qty<1||qty>100000)return '请输入 1 至 100000 的整数股数';
 if(side&&qty>sellable(id))return '可卖数量不足，请先买入或撤销挂单';
 if(!side&&round2(p*qty)>available())return '可用资金不足，请调低数量或撤销挂单';
 if(limit&&book.day===forwardDays&&!canFill(side,p,quote(id).c))return '已到最后一期，无法继续挂单';
 return ''
}
function refreshOrder(){
 if(!$('#orderAmount'))return;
 $('#orderAmount').textContent=usd(Math.max(0,tradePrice()*book.qty));
 const error=validateOrder(),el=$('#ticketNote');
 el.classList.toggle('neg',!!error);el.textContent=error||'仅使用虚拟资金 · 不会真实下单';
}
document.addEventListener('input',e=>{
 const f=e.target;
 if(f.id==='orderPrice')book.price=Number(f.value);
 else if(f.id==='orderQty')book.qty=Number(f.value);
 else return;
 refreshOrder()
});
const canFill=(side,limit,p)=>!limit||(side?p>=limit:p<=limit);
function fillOrder(o,p){
 const {id,side,qty}=o,v=round2(qty*p),pos=book.positions[id]??={qty:0,cost:0};
 book.cash=round2(book.cash+(side?v:-v));pos.cost=side?pos.cost*(1-qty/pos.qty):pos.cost+v;
 pos.qty+=side?-qty:qty;
 o.status='已成交';o.fill=p;o.filledOn=quote(id).date;
 return broadcast('trade',`模拟${side?'卖出':'买入'} · ${holdings[id][0]}`,`${o.filledOn}　${qty} 股 × ${usd(p)}，成交金额 ${usd(v)}。`,'ask:6','查看模拟账户复盘')
}
function orderDetail(o){
 return desc('方向与数量',`${o.side?'卖出':'买入'} ${holdings[o.id][0]}　${o.qty} 股`)+desc('委托价格',o.limit?usd(o.limit)+' 限价':'市价')+desc('委托日期',o.date)+(o.fill?desc('成交日期',o.filledOn)+desc('成交均价',usd(o.fill))+desc('成交金额',usd(o.fill*o.qty)):'')
}
function selectTicker(i){
 book.id=i;book.price=quote(i).c;book.qty=10;book.side=0;book.limit=0
}
function marketAction(cmd,n){
 switch(cmd){
 case 'trade':selectTicker(n);go('market');return true;
 case 'kAsk':S.quoteId=book.id;act('ask:7');return true;
 case 'spanK':book.span=n;break;
 case 'maK':book.ma[n]=!book.ma[n];break;
 case 'indK':book.indicator=n;break;
 case 'zoomK':book.zoom=Math.max(0,Math.min(3,book.zoom+n));break;
 case 'sideK':book.side=n;break;
 case 'kindK':book.limit=n;book.price=quote(book.id).c;break;
 case 'portion':{
  const max=book.side?sellable(book.id):tradePrice()>0?Math.min(100000,Math.floor((available()+.000001)/tradePrice())):0;
  book.qty=Math.floor(max*n/100);break}
 case 'ledgerK':book.ledger=n;break;
 case 'paperHelp':modal('模拟交易规则','<p>独立账户起始资金 $100,000，支持整股交易，不借款、不卖空，不计费用。组合页保留 6 月 17 日的研究快照。</p>'+desc('市价单','按当前模拟收盘价成交')+desc('限价单','符合限价立即成交，否则冻结对应资金或股数')+desc('推进一天','先按开盘价撮合，日内触及限价则按限价成交')+desc('时钟','60 个模拟工作日，忽略节假日，期末自动撤单')+desc('图表','绿涨红跌，周线和月线按最后可见日汇总。日 K 的 B、S 和 ↕ 分别标记买、卖和双向成交')+end('重置模拟账户','resetK'));return true;
 case 'previewK':{
  const err=validateOrder();if(err){toast(err);return true}
  const {id,side,qty,limit}=book,p=tradePrice(),hit=canFill(side,limit?p:0,quote(id).c);
  modal('确认模拟委托',orderDetail({id,side,qty,limit:limit?p:0,date:quote(id).date})+desc(hit?'预计成交金额':side?'冻结股数':'冻结金额',!hit&&side?qty+' 股':usd((hit?quote(id).c:p)*qty))+`<p>${hit?'按模拟收盘价成交。':'将保留挂单，点击「下一交易日」继续撮合。'}不会调用券商或使用真实资金。</p>`+end('确认模拟'+(side?'卖出':'买入'),'executeK'));return true}
 case 'executeK':{
  if(!dlg.open||validateOrder())return true;
  const {id,qty,side}=book,b=quote(id),o={id,qty,side,no:book.orders.length+1,limit:book.limit?tradePrice():0,date:b.date,status:'挂单中'};
  book.orders.unshift(o);
  const hit=canFill(side,o.limit,b.c),result=hit?fillOrder(o,b.c):'已挂单，可在模拟账户中撤单';
  book.ledger=hit?0:1;sync(hit?'模拟成交 · '+result:result);return true}
 case 'cancelK':{const o=pending().find(t=>t.no===n);if(o)o.status='已撤单';break}
 case 'receipt':{const o=book.orders.find(t=>t.no===n);modal('模拟委托 · '+o.status,orderDetail(o)+pick('查看消息渠道','channels'));return true}
 case 'nextDay':{
  if(book.day>=forwardDays){act('resetK');return true}
  book.day++;let done=0;
  for(const o of pending().reverse()){
   const b=quote(o.id);
   if(canFill(o.side,o.limit,o.side?b.h:b.l)){fillOrder(o,canFill(o.side,o.limit,b.o)?b.o:o.limit);done++}
   else if(book.day===forwardDays)o.status='已到期'
  }
  const alarms=checkAlerts();sync(quote(book.id).date+' · '+(done?`${done} 笔模拟成交`:'模拟行情已更新')+(alarms?' · 触发 '+alarms+' 条提醒':''));return true}
 case 'resetK':modal('重置模拟账户？','<p>仅清空当前模拟交易的持仓、委托、行情提醒和时间进度，恢复 10 万美元虚拟资金。聊天记录与研究组合保留。</p>'+end('确认重置','restartK'));return true;
 case 'restartK':book=newBook();break;
 default:return false
 }
 sync();return true
}
