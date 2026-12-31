// All timeframes derive from the same simulated tape as the paper order book.
const MarketCharts = (() => {
 const L=LightweightCharts;
 const charts=new Map();
 let lastWindow;
 const ranges=['1D','1W','1M','1Y','全部'];
 const clock=t=>new Date(t*1000).toISOString().slice(11,16);
 const iso=t=>new Date(t*1000).toISOString().slice(0,10);
 const formatPrice=v=>S.hidden?'••••':v.toFixed(2);
 function controls(){
  const intraday=book.horizon===0;
  return '<div class="kRange row">'+tabs(ranges,book.horizon,'rangeK:')+
   tabs(['K 线','折线'],book.line?1:0,'lineK:')+
   '<span class="push muted s12">'+(intraday?'5 分钟 · 美东时间':'滚轮缩放 · 拖动平移')+'</span></div>';
 }
 function minuteBars(day){
  // Piecewise bridges hit both daily extremes and finish at the close.
  const rising=day.c>=day.o;
  const values=[day.o, rising?day.l:day.h, rising?day.h:day.l,day.c];
  const start=Date.parse(day.date+'T09:30Z')/1000;
  let prev=day.o, volume=0;
  return Array.from({length:78},(_,i)=>{
   const k=Math.floor(i/26), f=(i%26+1)/26;
   const wiggle=(day.h-day.l)*.07*Math.sin(f*Math.PI)*Math.sin(i*1.73+day.o);
   const c=round2(Math.min(day.h,Math.max(day.l,values[k]*(1-f)+values[k+1]*f+wiggle)));
   const cumulative=Math.round(day.v*((i+1)/78+.035*Math.sin(2*Math.PI*(i+1)/78)));
   const row={time:start+(i+1)*300,o:prev,c,h:Math.max(prev,c),l:Math.min(prev,c),v:cumulative-volume};
   volume=cumulative;prev=c;return row;
  });
 }
 function mount(box){
  if(charts.has(box))return;
  const mini=box.classList.contains('compactK'),el=box.querySelector('.kplot'),legend=box.querySelector('.ohlc');
  const id=Number(box.dataset.id),day=Number(box.dataset.day), period=mini?0:book.span;
  const horizon=mini?2:book.horizon, minutes=horizon===0, macd=!mini&&book.indicator===1;
  const line=!mini&&book.line;
  const data=minutes?indicators(minuteBars(quote(id))):barsFor(id,period,day).map(b=>({...b,time:Date.parse(b.date)/1000}));
  const color=k=>getComputedStyle(el).getPropertyValue('--'+k).trim();
  const up=color('green'),down=color('red'),border=color('line');
  const ch=L.createChart(el,{
   autoSize:true,layout:{attributionLogo:true,background:{type:L.ColorType.Solid,color:color('panel')},textColor:color('gray'),fontSize:11,panes:{separatorColor:border}},
   grid:{vertLines:{visible:false},horzLines:{color:border}},
   localization:{locale:'zh-CN',timeFormatter:minutes?clock:iso},
   crosshair:{horzLine:{labelVisible:!S.hidden}},
   timeScale:{minBarSpacing:.1,secondsVisible:false,timeVisible:minutes,borderColor:border,lockVisibleTimeRangeOnResize:true,tickMarkFormatter:minutes?clock:undefined},
   rightPriceScale:{visible:!S.hidden,borderVisible:false},handleScroll:{vertTouchDrag:false},
  });
  const mute={lastValueVisible:false,priceLineVisible:false,crosshairMarkerVisible:false};
  const main=ch.addSeries(line?L.LineSeries:L.CandlestickSeries,{
   ...(line?{color:up,lineWidth:2}:{upColor:up,downColor:down,wickUpColor:up,wickDownColor:down,borderVisible:false}),
   priceLineVisible:!S.hidden,lastValueVisible:!S.hidden
  });
  main.setData(data.map(b=>line?{time:b.time,value:b.c}:{time:b.time,open:b.o,high:b.h,low:b.l,close:b.c}));
  if(!mini&&!minutes&&!period){
   const marks=new Map();
   for(const o of book.orders.filter(o=>o.fill && o.id===id)){
    const t=Date.parse(o.filledOn)/1000,flag=o.side?'S':'B';
    marks.set(t,marks.has(t)&&marks.get(t)!==flag?'↕':flag);
   }
   if(marks.size)L.createSeriesMarkers(main,[...marks].sort(([a],[b])=>a-b).map(([time,text])=>({time,text,shape:'circle',color:text==='S'?down:up,position:text==='S'?'aboveBar':'belowBar',size:.55})));
  }
  maColors.forEach((c,i)=>{
   if(mini?i!==0:!book.ma[i])return;
   ch.addSeries(L.LineSeries,{...mute,color:c,lineWidth:1}).setData(data.flatMap(b=>b.ma[i]==null?[]:[{time:b.time,value:b.ma[i]}]));
  });
  if(!mini){
   ch.addSeries(L.HistogramSeries,{...mute,priceFormat:macd?{type:'price',precision:3,minMove:.001}:{type:'volume'}},1)
    .setData(data.map(b=>({time:b.time,value:macd?b.macd:b.v,color:((macd?b.macd:b.c-b.o)>=0?up:down)+'B0'})));
   if(macd)['dif','dea'].forEach((k,i)=>ch.addSeries(L.LineSeries,{...mute,lineWidth:1,color:maColors[i]},1).setData(data.map(b=>({time:b.time,value:b[k]}))));
   ch.panes()[1].setStretchFactor(.29);
  }
  const scale=ch.timeScale(), key=[id,day,period,horizon].join('/');
  const visible=mini?32:[78,5,22,260,data.length][horizon];
  const from=Math.max(0,data.length-visible);
  if(!mini && key===lastWindow?.key)scale.setVisibleLogicalRange(lastWindow.range);
  else scale.setVisibleLogicalRange({from:from-.5,to:data.length-.5});
  charts.set(box,{ch,mini,key});
  let pos=data.length-1;
  const lookup=new Map(data.map((b,i)=>[b.time,i]));
  function show(i){
   pos=i;
   const b=data[i],label=minutes?clock(b.time):iso(b.time);
   const ma=mini||S.hidden?'':b.ma.map((x,j)=>book.ma[j]&&x!=null?'<span style="color:'+maColors[j]+'">MA'+[5,10,20][j]+' '+formatPrice(x)+'</span>':'').join('');
   legend.innerHTML='<b>'+label+'</b>'+(S.hidden?'价格已隐藏':['开','高','低','收'].map((s,j)=>'<span>'+s+' <b class="'+signed(b.c-b.o)+'">'+formatPrice(b[['o','h','l','c'][j]])+'</b></span>').join(''))+
    '<span>量 '+(b.v/1e6).toFixed(2)+'M</span>'+ma+
    (macd&&!S.hidden?'<span> DIF '+b.dif.toFixed(3)+'　DEA '+b.dea.toFixed(3)+'　MACD '+b.macd.toFixed(3)+'</span>':'');
  }
  ch.subscribeCrosshairMove(e=>show(lookup.get(e.time)??data.length-1));
  el.onkeydown=e=>{
   if(!['ArrowLeft','ArrowRight'].includes(e.key))return;
   e.preventDefault();
   const i=Math.min(data.length-1,Math.max(0,pos+(e.key==='ArrowLeft'?-1:1))),range=scale.getVisibleLogicalRange();
   if(range&&(i<range.from||i>range.to)){
    const delta=i-(i<range.from?Math.ceil(range.from):Math.floor(range.to));
    scale.setVisibleLogicalRange({from:range.from+delta,to:range.to+delta});
   }
   ch.setCrosshairPosition(data[i].c,data[i].time,main);show(i);
  };
  show(pos);
 }
 function zoom(delta){
  for(const {ch,mini} of charts.values())if(!mini){
   const scale=ch.timeScale(), range=scale.getVisibleLogicalRange();
   if(!range)continue;
   scale.setVisibleLogicalRange({from:range.to-Math.max(3,(range.to-range.from)*(delta<0?.7:1.4)),to:range.to});
  }
 }
 function dispose(){
  for(const {ch,key,mini} of charts.values()){
   const range=ch.timeScale().getVisibleLogicalRange();
   if(!mini&&range)lastWindow={key,range};
   ch.remove();
  }
  charts.clear();
 }
 return {controls,mount,dispose,zoom};
})();
