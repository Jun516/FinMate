const $=s=>document.querySelector(s),$$=s=>[...document.querySelectorAll(s)],I=s=>symbols[s]||'';
const parts={today:['今日简报','sunrise'],ask:['投资助手','sparkles'],market:['行情交易','chart-candlestick'],research:['研究室','book-open'],portfolio:['我的组合','pie-chart'],plans:['跟踪计划','radar'],channels:['消息渠道','messages-square']};
const baseState=()=>({period:1,scope:2,range:8,saved:false,threshold:70,sim:false,paused:false,plan:0,selected:0,hidden:false,mode:0,draft:'',read:false,limit:20,ask:'',watch:false,drops:Array(8).fill(10),compare:1,quoteId:1,stars:[]})
let S=baseState(),view='today',tm;
const cls=(v,y,n='')=>v?y:n;
const esc=t=>String(t??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;').replaceAll("'",'&#39;');
const money=n=>Number(n).toLocaleString('en-US',{minimumFractionDigits:2,maximumFractionDigits:2});
const btn=(go,t,k='',icon='',last='')=>`<button type="button" data-go="${go}" class="${k}">${I(icon)}${t}${I(last)}</button>`;
const icon=(go,image,name,cs='')=>`<button class="icon ${cs}" title="${name}" aria-label="${name}" data-go="${go}">${I(image)}</button>`;
const logo=k=>`<span class="tickerlogo">${I(k)}</span>`;
const numval=()=>S.hidden?'••••••••':'$128,640.00';
const txt=(x,y,v,an='start',color='#7c8c87',size=12.8,weight=435)=>`<text x="${x}" y="${y}" text-anchor="${an}" fill="${color}" font-family="Segoe UI,Noto Sans SC,Arial" font-size="${size}" font-weight="${weight}">${v}</text>`;
const chart=(w,h,inner,alt='',fixed=false)=>`<svg viewBox="0 0 ${w} ${h}" role="img" aria-label="${alt}" preserveAspectRatio="${fixed?'xMidYMid meet':'none'}">${inner}</svg>`;
const star=`<span class="assistantStar"><svg viewBox="0 0 32 32"><path d="M13.5 3.5C15 12 17.9 14.6 26 16.5 18 18 15.3 21.6 13.5 29 11.6 21.1 9.4 18.5 1 16.5 9.2 14.3 11.7 11.8 13.5 3.5" fill="currentColor"/><path d="M25 0Q26 5 31 6Q26 7 25 12Q24 7 19 6Q24 5 25 0" fill="#ec7842"/></svg></span>`;
const tabs=(list,active,prefix)=>`<div class="tabs">${list.map((label,i)=>btn(prefix+i,label,cls(i===active,'sel'))).join('')}</div>`;
const topnav=()=>`<header class="head"><div class="headin">
<a href="#today" class="brand">${I("mark")}<b>FinMate</b></a><nav class="nav">${Object.entries(parts).map(([id,[name,icon]])=>`<a href="#${id}" ${id===view?'aria-current="page"':''}>${I(icon)}<span class="navFull">${name}</span><span class="navMini">${({today:'简报',ask:'助手',market:'行情',research:'研究',portfolio:'组合',plans:'跟踪',channels:'渠道'})[id]}</span>${id==='channels'&&unread()&&view!=='channels'?'<em>'+unread()+'</em>':''}</a>`).join('')}</nav>
<div class="fl actions"><button class="demo xs" data-go="demo"><i class="bul"></i>演示模式 ${I('chevron-down')}</button><div class="sep"></div>${icon('activity','bell','查看动态','notification '+cls(S.read,'done'))}<button data-go="me" class="person xs" aria-label="林一的个人偏好">${I('avatar')}${I('chevron-down')}</button></div></div></header>`;
const note=()=>`<footer class="endmark">${I('circle-help')} 静态演示 · 持仓、行情与财报均为模拟数据，仅供产品体验</footer>`;
const panelHead=(title,sub='')=>`<div class="sp"><h2 class="title">${title}</h2>${sub}</div>`;
const tag=(title,k='')=>`<span class="badge ${k}">${title}</span>`;
const tasks=[
{name:'英伟达毛利率',info:'财报发布后检查',pic:'nv',color:'',series:[68.3,71.3,70.7,74.5,73.8,76.1,74.3,72.4],low:64,high:80,test:69.2,unit:'%',label:'毛利率',way:'低于',level:70},
{name:'单股持仓上限',info:'每个交易日收盘后检查',pic:'pie-chart',color:'peach',series:[14.9,15.5,14.6,16.3,16.1,17.9,18.3,18.6],low:10,high:25,test:20.6,unit:'%',label:'最高单股权重',way:'高于',level:20},
{name:'组合周复盘',info:'周日 10:00 生成',pic:'calendar-clock',color:'sky',series:[3.1,4.5,3.8,4.9,6.1,5.6,7.6,8.4],low:0,high:10,test:8.9,unit:'%',label:'累计收益率',way:'',level:0}];
const quarters=['FY25 Q1','FY25 Q2','FY25 Q3','FY25 Q4','FY26 Q1','FY26 Q2','FY26 Q3','FY26 Q4'],rev=[218,264,292,350,373,401,432,480],gm=tasks[0].series;
const updateItems=()=>[
['nv','','英伟达财报已解读','营收再创新高，毛利率连续两季回落。','08:30','research'],
['target','peach','单股仓位接近上限','英伟达占比 18.6%，距离 '+S.limit+'% 上限还差 '+(S.limit-18.6).toFixed(1)+' 个百分点。','08:12','plan:1'],
['calendar-clock','sky','上周的组合复盘已生成','3 只股票贡献了上周大部分收益。','周日','weekly']];
const tile=(i,c)=>`<span class="tile ${c}">${i==='nv'?logo(i):I(i)}</span>`;
const updates=()=>updateItems().map(([i,c,a,b,d,r])=>`<button class="update" data-go="${r}">${tile(i,c)}<div class="grow"><h3>${a}</h3><p class="desc">${b}</p></div><time>${d}</time></button>`).join('');
const times=['近1月','近3月','近半年','近1年'];
function track(period,other=false) {
const profiles=[[0,-.4,.5,.3,1.1,1.65,1.45,.8,1.2,1.9,1.7,2.8,2.35,2.86,2.62,3.24],
[0,1.35,.75,2.92,2.32,3.24,2.56,4.25,3.7,4.17,2.8,3.14,1.8,2.9,2.6,4.03,5.08,4.51,6.23,6.8,5.9,5.95,4.9,5.7,5.45,6.94,7.15,8.27,7.73,8.64],
[0,1.4,1.1,2.4,3.1,2.9,4.8,4.2,4.4,2.3,2.9,1.6,1.1,2.8,3.12,5.24,4.71,7.7,8.64,7.88,8.5,7.71,9.24,10.98,10.1,11.5,12.9,12.4,11.2,10.77,11.36,13.42,12.87,14.24,15.6,14.5,15.85,16.42],
[0,3.2,1.1,4.9,3.2,6,4,9,8.4,11.75,10.9,12,10.5,8.4,7.1,8.6,6.3,11.3,10,14,12.8,15.36,14.75,16.55,18.4,19.8,18.5,20.77,22.1,20.4,22.3,24.76]];
const a=profiles[period],out=[];
for(let i=0;i<a.length-1;i++)for(let j=0;j<5;j++){
const t=j/5,ix=i*5+j,salt=other?4.21:2.41;
const wobble=(Math.sin(ix*2.3+salt)*.72+Math.cos(ix*4.76+salt*2)*.84+Math.cos(ix*.889))/2;
let n=a[i]*(1-t)+a[i+1]*t+wobble*[.17,.5,.76,1.2][period];
if(other)n=n*[.53,.61,.595,.64][period]+(Math.sin(ix*.22)*.6+Math.cos(ix*.082)*.75)*[.32,.6,1,1.1][period];
out.push(ix===0?0:n)
}
out.push(other?[1.72,5.31,9.75,15.89][period]:a.at(-1));return out
}
const pol=(p,x,y)=>p.map((v,i)=>(i?'L':'M')+x(i).toFixed(2)+' '+y(v).toFixed(2)).join('');
const fill=(id,col,opacity=.23)=>`<defs><linearGradient id="${id}" x2="0" y2="1"><stop stop-color="${col}" stop-opacity="${opacity}"/><stop offset="1" stop-color="${col}" stop-opacity=".008"/></linearGradient></defs>`;
const stroke=(path,col,width=2.6,other='')=>`<path d="${path}" stroke="${col}" stroke-width="${width}" fill="none" stroke-linejoin="round" stroke-linecap="round" ${other}/>`;
const dot=(x,y,col,r=5)=>`<circle cx="${x}" cy="${y}" r="${r+5}" fill="${col}" opacity=".13"/><circle cx="${x}" cy="${y}" r="${r}" stroke="#fff" stroke-width="2" fill="${col}"/>`;
const gy=(x,y,w,color='#d7e0dc')=>`<path d="M${x} ${y}h${w}" stroke="${color}" fill="none" stroke-dasharray="3 4"/>`;
function curve(period,small=false){
const p=track(period),b=track(period,true),w=small?690:730,h=small?178:212,L=small?4:55,R=small?w-9:w-74,T=10,H=h-29;
let cap=[4,10,20,30][period],x=i=>L+i*(R-L)/(p.length-1),y=v=>T+(H-T)*(1-v/cap)*.94;
const path=pol(p,x,y),line=pol(b,x,y);
let bits=fill('wash','#00886b',.21);
for(let k=0;k<=(small?3:4);k++){
 const v=cap*(1-k/(small?3:4));bits+=gy(L,y(v),R-L)+(!small?txt(L-13,y(v)+4,v+'%','end'):'')
}
bits+=`<path d="${path}L${R} ${H}H${L}Z" fill="url(#wash)"/>`;
if(!small)bits+=stroke(line,'#e99b65',2.05)+dot(R,y(b.at(-1)),'#e99b65',4.3)+txt(R+10,y(b.at(-1))+4,b.at(-1).toFixed(2)+'%','start','#cb723a',12.5,620);
bits+=stroke(path,'#078369',2.65)+dot(R,y(p.at(-1)),'#087e62');
if(!small)bits+=txt(R+10,y(p.at(-1))+4,p.at(-1).toFixed(2)+'%','start','#08755e',12.5,620)
const labels=[['05/18','05/24','05/30','06/05','06/11','06/17'],['03/17','04/01','04/16','05/02','05/17','06/01','06/17'],['12/17','01/17','02/17','03/17','04/17','05/17','06/17'],['06/17','08/17','10/17','12/17','02/17','04/17','06/17']][period];
labels.forEach((s,i)=>bits+=txt(L+(R-L)*i/(labels.length-1),h-3,s,i===0?'start':i===labels.length-1?'end':'middle'));
p.forEach((v,i)=>bits+=`<rect data-tip="我的组合 ${v.toFixed(2)}%${small?'':'&#10;标普 500　'+b[i].toFixed(2)+'%'}" x="${x(i)-4}" y="1" width="${(R-L)/(p.length-1)+.5}" height="${H}" fill="transparent"/>`)
return chart(w,h,bits,'模拟组合区间累计收益率')+'<div class="hint"></div>'
}
function today(){return `<div class="heroBand"><div class="limit todayContent">
<div class="row todayDate">${I('sunrise')} 6 月 18 日 <i></i> 星期四 <i></i> 美股盘后</div>
<h1 class="dayTitle">早上好，林一<span>。</span></h1>
<div class="lead">上个交易日，组合上涨 <strong>0.95%</strong>，英伟达贡献最多。<br>它的仓位升至 <strong>18.6%</strong>，距上限还差 ${(S.limit-18.6).toFixed(1)} 个百分点。</div>
<form class="askbar" data-form="ask">${star}<input name="msg" aria-label="问 FinMate" autocomplete="off" placeholder="问问 FinMate，今天有什么值得关注？"><button class="send" aria-label="发送">${I('arrow-up')}</button></form>
<div class="pills">${btn('ask:0','解读英伟达财报','','','arrow-up-right')}${btn('market','K 线与模拟交易','','','arrow-up-right')}${btn('channels','QQ · 飞书 · 微信','','','arrow-up-right')}</div>
</div></div>
<div class="limit dash">
<section class="block pad">
${panelHead(`我的组合 ${icon('mask',S.hidden?'eye-off':'eye','显示或隐藏资产')}`,btn('portfolio','组合详情','plain sm','','chevron-right'))}
<div class="sp daynum"><div><div class="num numhero">${numval()}</div><div class="row g12"><span class="muted">上个交易日</span><span class="pos num"><b>${S.hidden?'••••••':'+$1,207.52'}</b>　<b>+0.95%</b></span></div></div>${tabs(times,S.period,'time:')}</div>
<div class="graph indexGraph">${curve(S.period,true)}</div></section>
<section class="block pad updates">${panelHead(`${star} 助手动态`,btn('activity','全部动态','plain sm','','chevron-right'))}${updates()}</section>
</div>${note()}`}
const conversations=['英伟达财报与持仓影响','英伟达下跌的影响','苹果和微软的持仓对比','AI 芯片行业跟踪计划','成长股仓位复盘','现金占比是否合适？'];
const questions=['结合我的持仓，帮我看看英伟达的财报。毛利率低于 70% 时提醒我。','如果英伟达跌了，整个组合会受多大影响？','苹果和微软，谁对我的组合影响更大？','帮我盯住芯片行业的盈利能力，尤其是英伟达。','我的科技股持仓是不是太集中了？','现金占比有多少？股票下跌时能缓冲多大风险？'];
function dualGraph(n){
const w=520,h=154,l=35,r=477,t=12,b=126,step=(r-l)/n;
let bits=fill('columns','#058068',1).replace('stop-opacity=".008"','stop-opacity=".49"');
for(let i=0;i<5;i++){
let y=t+(b-t)*i/4;bits+=gy(l,y,r-l)+txt(25,y+4,600-150*i,'end','#84938b',11.5)+txt(487,y+4,(80-4*i)+'%','start','#84938b',11.5)
}
let p='',d='',tp='';
for(let i=0;i<n;i++){
const k=8-n+i,x=l+step*(i+.5),y=b-(b-t)*rev[k]/600,yy=b-(b-t)*(gm[k]-64)/16,bw=n===8?26:40;
bits+=`<path d="M${x-bw/2} ${b}V${y+4}q0 -4 4 -4h${bw-8}q4 0 4 4V${b}Z" fill="url(#columns)" opacity="${i===n-1?1:.84}"/>`+txt(x,149,quarters[k].replace('FY','’'),'middle','#768881',11.6);
p+=(i?'L':'M')+x+' '+yy;d+=`<circle cx="${x}" cy="${yy}" r="3.5" fill="#fff" stroke="#e68043" stroke-width="2.1"/>`;
tp+=`<rect data-tip="${quarters[k]}&#10;营收 ${rev[k]} 亿美元&#10;毛利率 ${gm[k]}%" x="${x-step/2}" y="0" width="${step}" height="${b}" fill="transparent"/>`
}
bits+=stroke(p,'#fff9',4.6)+stroke(p,'#eb8748',2.3)+d+tp;
return chart(w,h,bits,'柱状图为季度营收，折线为毛利率')+'<div class="hint"></div>'
}
function riskPanel(){
return `<section class="block riskPanel"><h3 class="title">${I('sliders-horizontal')}持仓影响测算<button class="plain push s13" data-go="portfolio">持仓 18.6%</button></h3><div class="sp sliderText"><span class="s14">假设英伟达股价下跌</span><b class="num" id="dropval">10%</b></div>
<input id="fall" aria-label="假设英伟达股价跌幅" type="range" min="0" max="30" step="1" value="10" style="--percent:33.333%">
<div class="sp ruler"><span>0%</span><span>15%</span><span>30%</span></div>
<div class="riskout"><div class="s14 muted">组合净值预计变化</div><div class="row g14"><strong id="impact" class="num">−1.86%</strong><span class="amount num" id="delta">${S.hidden?'••••':'−$2,392.70'}</span></div>
<small class="muted">假设其余资产价格和持仓数量不变</small></div></section>`
}
function ask(){
const k=S.selected,marked=k===0?S.saved:S.stars.includes(k);
return `<div class="chatlayout"><aside class="recent">${btn('new','新对话','action newchat','square-pen')}<div class="history sp">最近对话 ${icon('history','search','搜索对话')}</div>
<div>${conversations.map((t,i)=>btn('ask:'+i,'<span class="cut">'+t+'</span>',`discussion ${cls(i===k,'on')}`,'message-square-text')).join('')}</div>
<div class="remember"><h3 class="row">${I('brain')}投资记忆</h3><p>单只股票仓位不超过 ${S.limit}%</p><p>关注长期增长与盈利质量</p>${btn('me','管理记忆','plain xs','','chevron-right')}</div>
<div class="center chatsmall">${btn('privacy','仅使用演示资料','sm','lock')}</div></aside>
<section class="thread">
<div class="sp threadtop"><h1 class="row sm">${btn('history',I('panel-left'),'smallcnt')}${k===7?holdings[S.quoteId][1]+' K 线解读':conversations[k]}</h1><div class="row g6">${icon('save','bookmark',marked?'取消收藏':'收藏这次分析',marked?'filled':'')}${icon('more','ellipsis','对话选项')}</div></div>
<div class="qbubble">${esc(S.ask||(k===7?'解读一下'+holdings[S.quoteId][1]+'最近的 K 线。':questions[k].replace('70%',S.threshold+'%')))}</div>
${renderAnswer(k)}
<form data-form="ask" class="reply"><input name="msg" placeholder="继续追问，或交给 FinMate 持续跟踪…" aria-label="追问" autocomplete="off"><div class="row g14">${btn('basis',I('plus'),'plus')}${btn('mode',S.mode?'快速问答':'深度研究','subbtn sm','scan-search','chevron-down')}<span class="push"></span>${btn('new','示例问题','s13 muted sm','lightbulb')}<button class="send" aria-label="发送">${I('arrow-up')}</button></div></form>
${note()}</section></div>`
}
function flowGraph(){
const flow=(x1,x2,y1,y2,w,c,d)=>`<path d="M${x1} ${y1}C${x1+(x2-x1)*.54} ${y1} ${x2-(x2-x1)*.54} ${y2} ${x2} ${y2}v${w}C${x2-(x2-x1)*.54} ${y2+w} ${x1+(x2-x1)*.54} ${y1+w} ${x1} ${y1+w}Z" fill="${c}" opacity="${d}"/>`;
const node=(x,y,h,c)=>`<rect x="${x-4}" y="${y}" width="8" height="${h}" rx="2.5" fill="${c}"/>`;
const L=105,C=317,R=533,Z=687;
let bits='';
const label=(x,y,t,n,anchor='end',c='#203f37')=>txt(x,y-2,t,anchor,c,13.5,530)+txt(x,y+16,n,anchor,c,14,650)
const H=144;
bits+=flow(L,C,9,31,112,'#70c2a5',.59)+flow(L,C,139,143,21,'#93beb9',.66)+flow(L,C,181,164,11,'#b8cec9',.75);
bits+=flow(C,R,31,15,104.25,'#6ac5a9',.51)+flow(C,R,135.25,151.25,39.75,'#f2b087',.5);
bits+=flow(R,Z,15,5,83.4,'#429d81',.6)+flow(R,Z,98.4,111,20.85,'#f3bf89',.71);
bits+=node(L,9,112,'#168066')+node(L,139,21,'#569c94')+node(L,181,11,'#82a89e')+node(C,31,H,'#0b6956')+node(R,15,104.25,'#1b8e73')+node(R,151.25,39.75,'#d87944')+node(Z,5,83.4,'#10634f')+node(Z,111,20.85,'#dc9454')
bits+=label(90,61,'数据中心','373.3')+label(90,144,'游戏','70.0')+label(90,184,'其他','36.7')+label(297,94,'总营收','480.0')+label(516,60,'毛利润','347.5')+label(514,164,'营收成本','132.5','end','#884722')+label(701,41,'营业利润','278.0','start')+label(701,116,'营业费用','69.5','start','#885722');
return chart(772,208,bits,'营收 480、毛利润 347.5、营业利润 278 亿美元，数据为演示值')
}
function research(){
let items=[['营收（亿美元）','480.0','+37.1%'],['毛利率','72.4%','−2.1 个百分点'],['营业利润（亿美元）','278.0','+29.3%'],['每股收益（美元）','1.12','+40.0%']];
return `<div class="limit researchwrap"><div class="pageLine"><div class="crumb sm"><button data-go="library">${I('book-open')} 研究室</button>${I('chevron-right')} <strong>个股深度报告</strong></div><div class="row push"><button data-go="save" class="linebtn sm ${S.saved?'filled':''}">${I('bookmark')}${S.saved?'已收藏':'收藏'}</button>${btn('ask:0','追问 FinMate','action sm','sparkles')}</div></div>
<section class="researchHero"><div><div class="issue row">${logo('nv')} 英伟达　NVDA <i class="sep"></i> FY26 Q4 财报解读</div>
<h1>英伟达的收入在涨，利润呢？</h1>
<p class="storyIntro">每 100 美元营收，英伟达能留下 72.4 美元毛利润。<br>这比去年同期少了 2.1 美元。我们拆开这份账单看看。</p>
<div class="row rubric">${star}<b>FinMate 研究室</b><i class="bul"></i>6 月 18 日<i class="bul"></i><button data-go="sources" class="sm">8 份模拟财报 ${I('arrow-up-right')}</button></div></div></section>
<div class="measures">${items.map(([t,n,v])=>`<div class="measure"><span>${t}</span><div class="measureValue"><b class="num">${n}</b><small class="${v.includes('+')?'pos':'neg'}">同比 ${v}</small></div></div>`).join('')}</div>
<div class="researchBody">
<section class="block pad">${panelHead('从营收到营业利润','<div class="s13 muted">单位 · 亿美元</div>')}
<div class="flowGraph">${flowGraph()}</div><div class="sp s13 muted"><span>线条宽度对应金额大小</span>${btn('numbers','查看数据表','plain sm','','chevron-right')}</div></section>
<section class="block pad takeaways">${panelHead(`${star} 和你的持仓有什么关系？`)}
<div class="takeaway"><span class="numbering">1</span><div><h3>收入更依赖数据中心</h3><p>数据中心贡献了 77.8% 的营收。下季可以重点看这部分业务的增速。</p></div></div>
<div class="takeaway"><span class="numbering">2</span><div><h3>毛利率连续两个季度下滑</h3><p>英伟达在你的组合中占 18.6%。${S.threshold<72.4?'毛利率再降 '+(72.4-S.threshold).toFixed(1)+' 个百分点，就会触及你的 '+S.threshold+'% 观察线。':'当前毛利率已触及你的观察线。'}</p></div></div>
<div class="row actions2">${btn('plan:0','跟踪毛利率','subbtn sm','bell-ring')}${btn('calc','测算组合影响','linebtn sm','sliders-horizontal')}</div>
</section></div>${note()}</div>`
}
symbols.voo=`<svg viewBox="0 0 30 30"><path d="M2 5h11v2H10l6 14 5-14h-3V5h10v2h-3l-9 19h-3L5 7H2Z" fill="#981a37"/></svg>`;
symbols.qqq=`<svg viewBox="0 0 30 30"><path d="M1 24L13 5l3 5-9 14zm8 0l10-16 10 16H15l3-5h3l-2-3-5 8z" fill="#2b55bc"/></svg>`;
symbols.usd=`<svg viewBox="0 0 30 30"><circle cx="15" cy="15" r="13" fill="#e6f3e7"/><path d="M19.6 10.7C18 6 10.5 7.4 10.5 11.6c0 4 9.2 2.3 9.2 6.7 0 4.8-8.4 5.6-9.9.7M15 5v20" stroke="#19836d" stroke-width="2.4" fill="none"/></svg>`;
const holdings=[
['VOO','标普 500 ETF','voo',29,347.41,.94,'#064e45','ETF'],
['NVDA','英伟达','nv',18.6,547.09,2.34,'#219779','股票'],
['USD','美元现金','usd',15.2,0,0,'#9cbfae','现金'],
['AAPL','苹果','apple',14.2,-158.46,-.86,'#ee9756','股票'],
['MSFT','微软','ms',12,195.09,1.28,'#677fb2','股票'],
['QQQ','纳指 100 ETF','qqq',11,276.39,1.99,'#ad9acd','ETF']];
const assetTypes=[['股票','','',44.8,,, '#16876d'],['指数基金','','',40,,, '#e48d50'],['现金','','',15.2,,,'#9cbfae']];
const balanceP=(list)=> {
let arc='',start=-Math.PI/2;
const point=(angle,r)=>`${110+Math.cos(angle)*r} ${110+Math.sin(angle)*r}`;
list.forEach(([a,b,c,p,d,e,col],idx)=>{
let th=p*Math.PI/50,v=start+.016,w=start+th-.016;
arc+=`<path d="M${point(v,106)}A106 106 0 0 1 ${point(w,106)}L${point(w,79)}A79 79 0 0 0 ${point(v,79)}Z" fill="${col}" data-go="${list===holdings?'holding:'+idx:'assetTypes'}"><title>${a}　${p.toFixed(1)}%</title></path>`;
start+=th;
});
return `<div class="ring">${chart(220,220,arc,'模拟持仓分布',true)}<div class="ringInfo"><strong class="num">${list.length} <span class="s16">${list===holdings?'项':'类'}</span></strong><small>${list===holdings?'持有资产':'资产类别'}</small></div></div><div class="breaklist">${list.map(([ticker,c,d,p,e,f,col],i)=>btn(list===holdings?'holding:'+i:'assetTypes',`<i class="bul" style="color:${col}"></i>${ticker}<b class="push num">${p.toFixed(1)}%</b>`,'pctrow')).join('')}</div>`
}
function mini(i){
let color=holdings[i][5]>0?'#04896c':holdings[i][5]===0?'#92a89b':'#d66044';
let p=Array.from({length:38},(_,j)=>i===2?0:(Math.sin(j*.4+i)*1.8+Math.sin(j*2.2-i)*1.2+Math.cos(j*4.13+i*9)*.97+Math.cos(j*.64-i*2)*1+(i===3?-j:j)*.29));
let low=Math.min(...p),high=Math.max(...p);
let d=pol(p,i=>i*3.1,x=>high===low?15:26-(x-low)/(high-low)*22);
return chart(117,30,fill(`gradient${i}`,color)+`<path fill="url(#gradient${i})" d="${d}L115 30H0Z"/>`+stroke(d,color,1.7),'模拟 30 日价格趋势');
}
const amt=v=>S.hidden?'••••••':(v<0?'−':v>0?'+':'')+'$'+money(Math.abs(v));
const change=v=>(v<0?'−':v>0?'+':'')+Math.abs(v).toFixed(2)+'%';
function portfolio(){return `<div class="limit portfolio"><div class="pageLine portTitle"><h1 class="pageTitle">我的组合</h1><span class="smallnote">6 月 17 日收盘　·　美元 USD</span>
<div class="row push">${btn('market','模拟账户','linebtn sm','wallet')}${btn('calc','压力测算','linebtn sm','sliders-horizontal')}${btn('weekly','让 FinMate 复盘','action sm','sparkles')}</div></div>
<div class="balances"><section class="block">
<div class="sp balHeader"><div><div class="row balName muted s14">组合总资产 ${icon('mask',S.hidden?'eye-off':'eye','切换资产金额显示')}</div>
<div class="numhero num">${numval()}</div></div>${tabs(times,S.scope,'scope:')}</div>
<div class="legendset fl"><span class="legend"><i style="background:#078369"></i>我的组合 <b class="pos">+${track(S.scope).at(-1).toFixed(2)}%</b></span><span class="legend"><i style="background:#e99b65"></i>标普 500 <b>+${track(S.scope,true).at(-1).toFixed(2)}%</b></span></div>
<div class="balGraph graph">${curve(S.scope)}</div>
</section><section class="block">
${panelHead('资产分布',tabs(['持仓','类别'],S.allocation||0,'allocation:'))}<div class="breakdown">${balanceP(S.allocation?assetTypes:holdings)}</div>
<button class="fact xs" data-go="plan:1">${star} 英伟达距单股上限还差 ${(S.limit-18.6).toFixed(1)} 个百分点 <span class="push">${I('chevron-right')}</span></button>
</section></div>
<section class="block portTbl">${panelHead('持仓明细 '+tag(String(holdings.filter(a=>!S.filter||a[7]===['','股票','ETF','现金'][S.filter]).length),'gray'),tabs(['全部','股票','ETF','现金'],S.filter||0,'filter:'))}
<div class="portRow portLabel">${['资产名称','持仓市值','组合占比','当日盈亏','当日涨跌幅','近 30 日走势',''].map(s=>`<span>${s}</span>`).join('')}</div>
${holdings.map(([sym,name,ic,p,g,r,col,cl],i)=>!S.filter||cl===['','股票','ETF','现金'][S.filter]?`<button class="portRow" data-go="holding:${i}"><span class="row assetName">${logo(ic)}<span>${name}</span><span class="symbolText">${sym}</span></span><span class="portValue">${S.hidden?'••••••':'$'+money(p*1286.40)}</span><span>${p.toFixed(1)}%</span><span class="${r<0?'neg':r===0?'muted':'pos'}">${amt(g)}</span><span class="${r<0?'neg':r===0?'muted':'pos'}">${change(r)}</span><span class="vol">${mini(i)}</span>${I('chevron-right')}</button>`:'').join('')}
</section></div>${note()}`}
const current=()=>tasks[S.plan];
function land(){
let a='';
for(let i=0;i<19;i++){a+=`<path fill="none" stroke="#a2d8bd" stroke-width=".8" d="M${12+i*11} 0c-50 79 57 64 61 125S${210+i*10} 258 341 ${224+i*10}S500 ${387+i*6} 526 354"/>`}
return `<svg class="topo" width="520" height="400" viewBox="0 0 520 400">${a}</svg>`;
}
function level(k){return k===0?S.threshold:k===1?S.limit:0}
function triggered(){
const k=S.plan;return S.sim&&(k===2||(k?current().test>S.limit:current().test<S.threshold))
}
function monitorGraph(){
const a=current(),k=S.plan,w=850,h=175,t=13,b=145,l=76,r=798;
const values=S.sim?[...a.series.slice(1),a.test]:a.series;
const labels=k?['T−7','T−6','T−5','T−4','T−3','T−2','T−1',S.sim?'模拟值':'本期']:S.sim?[...quarters.slice(1),'FY27 Q1']:quarters;
let lo=a.low,hi=a.high;
if(k<2){lo=Math.min(lo,level(k)-1);hi=Math.max(hi,level(k)+1)}
let bits=fill('fresh','#74dfbc',.32),ins='',tips='';
const x=i=>l+(r-l)/7*i,y=v=>b-(v-lo)/(hi-lo)*(b-t);
for(let i=0;i<=4;i++){
let v=lo+(hi-lo)*i/4;bits+=gy(l,y(v),r-l,'#c0e8d32e')+txt(l-10,y(v)+5,+v.toFixed(1)+'%','end','#bdd6ca',12)
}
const soft=S.sim?values.slice(0,-1):values;
let d=pol(soft,x,y),z=S.sim?6:7
bits+=`<path d="${d}L${x(z)} ${b}H${l}Z" fill="url(#fresh)"/>`+stroke(d,'#95e4c1',2.9);
if(S.sim){
bits+=stroke(`M${x(6)} ${y(values[6])}L${x(7)} ${y(values[7])}`,'#ffb373',3,'stroke-dasharray="7 5"')
}
if(k<2){
const m=y(level(k));bits+=`<path d="M${l} ${m}H${r}" stroke="#eeb579" stroke-width="1.3" stroke-dasharray="5 5"/><rect x="${x(3)+10}" y="${m-11}" width="92" height="22" rx="5" fill="#3e5341"/>`+txt(x(3)+56,m+4,`提醒线 ${level(k)}%`,'middle','#ffcf9c',12.5,540)
}
values.forEach((v,i)=>{
let c=i===7&&S.sim?'#ffad69':'#9be7c8'
ins+=`<circle cx="${x(i)}" cy="${y(v)}" r="${i===7?5.6:4.2}" fill="${i===7?c:'#094b40'}" stroke="${c}" stroke-width="2.2"/>`;
if(i===7)ins+=`<circle cx="${r}" cy="${y(v)}" r="12" fill="${c}" opacity=".22"/>`
ins+=txt(x(i),170,labels[i],'middle',i===7&&S.sim?'#ffc48e':'#c2dad0',12.5)
tips+=`<rect x="${x(i)-40}" width="80" height="168" fill="transparent" data-tip="${labels[i]}　${v}%"/>`
});
return chart(w,h,bits+ins+tips,'模拟跟踪变化，橘色虚线为提醒线或模拟的新值')+'<div class="hint"></div>'
}
function plans(){
const a=current(),k=S.plan;
let simulated=S.sim,now=S.sim?a.test:a.series.at(-1),diff=now-a.series.at(S.sim?-1:-2);
let near=k===2?'每周日 '+(S.hour||'10:00'):a.way+' '+level(k)+'%';
const active=k===0?S.watch:!S.paused;
const title=simulated?(k===2?'组合周复盘已生成':triggered()?a.label+'已'+near:'本次未触发提醒'):(active?'最近一次检查已完成':'等待确认跟踪条件');
const descr=simulated?(k===0?`模拟下季财报显示，英伟达毛利率从 72.4% 降到 69.2%。${triggered()?'这比提醒线低了 '+(S.threshold-69.2).toFixed(1)+' 个百分点。':'仍未低于提醒线。'}`:k===1?'模拟下一交易日，英伟达持仓占比为 20.6%，你设定的上限是 '+S.limit+'%。':'模拟新的一周，组合累计收益率从 8.4% 升至 8.9%。'):k===0?'当前毛利率为 72.4%，每季财报公布后核对一次。':k===1?'英伟达占组合的 18.6%，为当前占比最高的个股。':'每周回顾收益、风险和各项资产的表现。';
return `<div class="limit"><div class="pageLine planTitle"><h1 class="pageTitle">跟踪计划</h1><span class="smallnote">让 FinMate 记住你在意的变化</span><div class="row push">${btn('channels','通知渠道','plain sm','messages-square')}${btn('edit','设置跟踪','action sm','plus')}</div></div>
<div class="planlayout"><div class="timing"><div class="block tasks"><div class="tasksHead">${panelHead('我的计划 '+tag('3','gray'),btn('manage','管理','plain sm','','chevron-right'))}</div>
${tasks.map((t,i)=>`<button class="task ${cls(k===i,'is')}" data-go="choose:${i}"><div class="row g12">${tile(t.pic,t.color)}<div><h3>${t.name}</h3><p>${i===2?'周日 '+(S.hour||'10:00')+' 生成':t.label+' '+t.way+' '+level(i)+'% 时提醒'}</p></div>${I('chevron-right')}</div>
<div class="sp">${i===k&&triggered()?tag('模拟触发','warm'):i===0&&!S.watch?tag('待确认','gray'):tag('跟踪中')}<span class="s12 muted">${i===0?'每季':i===1?'每个交易日':'每周'}</span></div></button>`).join('')}</div>
<div class="tour"><div class="eyebrow row sm">${I('circle-play')} 演示控制</div><h2 class="serif">${k===0?'把时间推进一个季度':k===1?'推进到下个交易日':'推进到下周日'}</h2><p>${k===0?'假设下季毛利率变成 69.2%，看看助手会怎样跟进。':'使用预设数据，看看下一次检查的结果。'}</p>
${btn('simulate',S.sim?'返回本期':'模拟下一期','linebtn sm',S.sim?'undo-2':'play')}</div></div>
<div><div class="monitor">${land()}<div class="sp"><h2 class="title">${k===0?logo('nv'):I(a.pic)}${a.name}${k===0?'<small>NVDA</small>':''}</h2>${btn('edit','调整条件','linebtn sm','sliders-horizontal')}</div>
<div class="live fl"><div class="stat"><small>${simulated?'模拟下期':'本期'}${a.label}</small><div class="row g12"><strong class="num">${now.toFixed(1)}%</strong><span class="status ${cls(!triggered(),'ok')}">${simulated?(triggered()?(k===2?'已生成':'已触发提醒'):'未触发'):active?'跟踪中':'待确认'}</span></div></div><div class="sep"></div>
<div class="stat"><small>${k===2?'复盘时间':'提醒条件'}</small><strong class="num"><span class="s16">${k<2?a.way:'周日'} </span>${k===2?S.hour||'10:00':level(k)+'%'}</strong></div>
<div class="sep"></div><div class="stat"><small>较上期变化</small><div class="row g8"><strong class="num">${diff<0?'−':'+'}${Math.abs(diff).toFixed(1)}</strong><span class="s14">个百分点</span></div></div></div>
<div class="graph plotMonitor">${monitorGraph()}</div></div>
<section class="block timeline">${panelHead('跟踪记录',tag('演示时间线','gray'))}
<div class="eventline">${tile('bell-ring',triggered()?'peach':'')}<div><h3>${title}</h3><p>${descr}</p><div class="row">${btn(k===2?'weekly':k===0?'why':'calc',k===2?'查看复盘':k===0?'让助手解读':'测算持仓影响','subbtn sm','sparkles')}${btn('edit','修改计划','linebtn')}${triggered()?btn('channels',S.delivered?'查看'+S.delivered+'消息':'设置推送','plain sm','messages-square'):''}</div></div><time>${S.sim?'模拟下期':'本期'} · 08:30</time></div>
<div class="eventline">${tile('check','')}<div><h3>${k===0&&!S.watch?'已起草跟踪条件':'已记录跟踪条件'}</h3><p>${k===2?'每周日生成一次组合复盘。':a.label+near+' 时，在投资助手中提醒我。'}</p></div><time>6 月 18 日</time></div>
</section>${alertSummary()}</div></div>${note()}</div>`
}
const dlg=$('#popup');
function modal(title,body){
dlg.innerHTML=`<div class="sp dialogHead"><h2>${title}</h2>${icon('close','x','关闭')}</div><div class="scrollbody">${body}</div><div class="padfoot">FinMate 演示模式 · 仅用预设数据，刷新后重置</div>`;
if(!dlg.open)dlg.showModal();dlg.scrollTop=0;dlg.querySelector('button')?.blur()
}
const pick=(text,g)=>btn(g,text,'choice sm','','chevron-right'),desc=(a,b)=>`<div class="def"><b>${a}</b><span>${b}</span></div>`,end=(t,g)=>`<div class="dialog-action">${btn(g,t,'action')}</div>`;
function toast(t){clearTimeout(tm);$('#toast').textContent=t;$('#toast').classList.add('visible');tm=setTimeout(()=>$('#toast').classList.remove('visible'),2500)}
function go(v){dlg.close();if(view===v){render();scrollTo(0,0)}else location.hash=v}
function sync(v){dlg.close();render();if(v)toast(v)}
function askQuestions(hist=false){
modal(hist?'最近对话':'试试这几个问题',`${hist?'<input id="filter" placeholder="搜索对话" class="wfull" aria-label="搜索对话">':'<p>演示版准备了 8 个投研问题。你也可以在输入框提问，看看哪些主题会匹配。</p>'}<div class="choices">${conversations.map((v,i)=>pick(hist?v:questions[i],'ask:'+i)).join('')}</div>`)
}
function editPlan(k){
S.editing=k;
if(k===2)return modal('设置组合周复盘','<p>每周日按你的持仓变化生成模拟复盘。</p>'+desc('复盘时间',`<select id="weekhour" aria-label="每周日时间">${['08:00','10:00','15:00','20:00'].map(h=>`<option ${h===(S.hour||'10:00')?'selected':''}>${h}</option>`).join('')}</select>`)+end('保存时间','apply:2'));
const min=k?19:60,max=k?40:85;
modal(k?'设置单股持仓上限':'设置毛利率提醒',desc('跟踪对象',k?'组合中的单只股票':'英伟达 · NVDA')+desc('检查频率',k?'每个交易日收盘后':'每季财报发布后')+desc('提醒条件',`<label class="row">${k?'持仓占比高于':'毛利率低于'} <input aria-label="提醒线" id="threshold" value="${level(k)}" type="number" min="${min}" max="${max}" step=".1" required> %</label>`)+`<p class="s13">演示可调范围为 ${min}% 至 ${max}%。确认后，可在「跟踪计划」中模拟下一期数据。</p>`+end('确认跟踪','apply:'+k))
}
function act(id,element){
const [cmd,arg]=id.split(':'),n=Number(arg);
if(alertAction(cmd,n,arg)||marketAction(cmd,n)||chatAction(cmd,arg,n)||contextAction(cmd,n))return;
if(Object.hasOwn(parts,cmd)&&arg===undefined){if(cmd==='ask'){S.selected=0;S.ask=''};return go(cmd)}
switch(cmd){
case 'close':dlg.close();break;
case 'ask':S.selected=n;S.ask='';go('ask');break;
case 'time':S.period=n;sync();break;
case 'scope':S.scope=n;sync();break;
case 'filter':S.filter=n;sync();break;
case 'allocation':S.allocation=n;sync();break;
case 'q':S.range=n===0?8:4;sync();break;
case 'save':if(view==='ask'&&S.selected){const k=S.selected,on=S.stars.includes(k);S.stars=on?S.stars.filter(x=>x!==k):[...S.stars,k];sync(on?'已取消收藏':'已收藏至研究室');break}S.saved=!S.saved;sync(S.saved?'已收藏至研究室':'已取消收藏');break;
case 'mask':S.hidden=!S.hidden;sync();break;
case 'watch':S.watch=true;S.plan=0;S.sim=false;sync('跟踪计划已记录 · 本次演示有效');break;
case 'edit':editPlan(view==='plans'?S.plan:0);break;
case 'editlimit':editPlan(1);break;
case 'editmargin':editPlan(0);break;
case 'apply':
if(n===2)S.hour=$('#weekhour').value;
else{const input=$('#threshold');if(!input.reportValidity())return;if(n===0){S.threshold=input.valueAsNumber;S.watch=true}else S.limit=input.valueAsNumber}
S.plan=n;S.sim=false;
if(view==='channels'&&room().linked)room().messages.push({title:'已同步 · '+tasks[n].name,body:n===2?'每周日 '+S.hour+' 生成复盘。':tasks[n].label+tasks[n].way+level(n)+'% 时提醒。网页端也已更新。',jump:'plan:'+n,label:'查看跟踪计划'});
sync('已保存演示条件');break;
case 'plan':case 'choose':S.plan=n;S.sim=false;go('plans');break;
case 'simulate':S.sim=!S.sim;if(S.sim&&S.plan===0)S.watch=true;sync(S.sim?triggerMessage():'');break;
case 'advance':S.watch=true;S.sim=true;S.plan=0;toast(triggerMessage());go('plans');break;
case 'activity':S.read=true;$('.notification')?.classList.add('done');modal('助手动态',pick('私聊消息 · '+unread()+' 条未读','channels')+updates());break;
case 'history':askQuestions(true);break;
case 'new':askQuestions();break;
case 'library':modal('研究室',`<p>${S.saved?'已收藏 1 份报告':'最近阅读'} · ${S.stars.length} 条收藏对话</p>`+S.stars.map(k=>pick(conversations[k],'ask:'+k)).join('')+pick('英伟达 FY26 Q4 · 营收与盈利','research')+pick('8 份财报的原始数据','sources')+pick('我的组合周复盘','weekly'));break;
case 'weekly':modal('组合周复盘 · 6 月 8 日至 12 日','<p>上周模拟组合上涨 <b class="pos">1.72%</b>。其中英伟达、苹果和微软合计贡献 1.18 个百分点。</p>'+desc('英伟达','+0.66 个百分点')+desc('苹果','+0.18 个百分点')+desc('微软','+0.34 个百分点')+desc('其他资产','+0.54 个百分点')+pick('查看当前组合','portfolio')+pick('管理每周复盘','plan:2'));break;
case 'sources':modal('分析依据 · 8 份模拟财报','<p>以下为示例数据，不对应真实公司披露。营收单位为亿美元。</p>'+desc('英伟达财季','营收　　　 毛利率')+quarters.map((q,i)=>desc(q,rev[i]+'　　　 '+gm[i].toFixed(1)+'%')).join('')+pick('持仓 · 英伟达占组合 18.6%','portfolio')+pick('记忆 · 单股上限 '+S.limit+'%','me'));break;
case 'numbers':modal('本季收入与成本 · 亿美元',desc('数据中心','373.3')+desc('游戏','70.0')+desc('其他','36.7')+desc('营收合计','480.0')+desc('减去营收成本','132.5')+desc('毛利润','347.5')+desc('减去营业费用','69.5')+desc('营业利润','278.0')+pick('查看各期数据','sources'));break;
case 'calc':modal('模拟单股波动',riskPanel()+pick('打开投资助手','ask:1'));break;
case 'holding':{const [sym,name,key,p,g,v]=holdings[n];modal(`<span class="row">${logo(key)} ${name} · ${sym}</span>`,desc('持仓市值',S.hidden?'••••••':'$'+money(p*1286.4))+desc('占组合比例',p.toFixed(1)+'%')+desc('当日盈亏',amt(g))+desc('当日涨跌幅',change(v))+(n===2?'':pick('查看 K 线与模拟交易','trade:'+n))+(n===1?pick('解读季度财报','research'):n===2?pick('了解现金缓冲','ask:5'):n===3||n===4?pick('苹果和微软的持仓对比','ask:2'):pick('打开组合周复盘','weekly')));break}
case 'assetTypes':modal('资产类别',assetTypes.map(a=>desc(a[0],a[3]+'%')).join('')+end('查看持仓','allocation:0'));break;
case 'privacy':case 'demo':modal('体验 FinMate','<p>这是林一的模拟账户。示例回答、价格和财报均已预设，不需要登录，也不会请求外部模型或券商接口。</p><div class="noteLine">建议从一份财报开始，看看它和持仓有什么关系，再模拟下一季毛利率下滑时的提醒。</div>'+pick('01　提问并调整持仓情景','ask:0')+pick('02　拆解财报与成本','research')+pick('03　查看资产分布','portfolio')+pick('04　模拟新财报触发提醒','advance')+pick('05　查看 K 线与模拟买卖','market')+pick('06　体验 QQ、飞书、微信私聊','channels')+end('重新开始演示','reset'));break;
case 'reset':S=baseState();book=newBook();chat=initChat();go('today');break;
case 'me':modal('林一的投资记忆','<p>这些偏好决定了 FinMate 怎么解读一份财报，以及何时提醒你。</p>'+pick('单股持仓不超过 '+S.limit+'%','editlimit')+'<div class="memline">关注长期增长与盈利质量。看营收的同时，核对毛利率变化。</div>'+pick('英伟达毛利率低于 '+S.threshold+'% 时提醒','editmargin')+pick('管理 QQ、飞书、微信通知','channels')+pick('查看我的组合','portfolio'));break;
case 'manage':modal('管理跟踪条件',pick('新建模拟行情提醒','addAlert')+tasks.map((t,i)=>pick(t.name,i===0?'editmargin':i===1?'editlimit':'week')).join(''));break;
case 'week':editPlan(2);break;
case 'helpPlan':modal('演示下一期数据','<p>左侧选择跟踪计划，用「模拟下一期」查看提醒。你可以修改条件，再推进一次，比较是否达到提醒线。</p><div class="noteLine">关闭网站后不会继续监控，也不会向真实账户发送通知。</div>'+end('演示英伟达提醒','advance'));break;
case 'why':if(!S.sim){S.selected=0;go('ask')}else modal('FinMate · 下季财报模拟解读',`<p>假设下季毛利率降至 <b>69.2%</b>，较本季低 3.2 个百分点，${triggered()?'已低于':'仍未低于'}你的 ${S.threshold}% 提醒线。</p><div class="noteLine">若营收依然为 480 亿美元，毛利润会从约 347.5 亿美元降至 332.2 亿美元。实际差异还取决于营收变化。示例未假设股价也会按同样比例变化。</div>`+pick('单独测算股价波动对持仓的影响','calc')+pick('对照本季研究报告','research'));break;
case 'mode':modal('回答方式',pick('深度研究 · 查看趋势与测算','setmode:0')+pick('快速问答 · 仅查看摘要','setmode:1'));break;
case 'setmode':S.mode=n;sync();break;
case 'like':case 'bad':toast('本次演示已标记为「'+(cmd==='like'?'有帮助':'需改进')+'」');break;
case 'copy':{const t=$('.answer h2').textContent+$('.subtitle').textContent+'（FinMate 模拟数据）';if(!navigator.clipboard)return modal('复制示例摘要',`<p>${esc(t)}</p>`);navigator.clipboard.writeText(t).then(()=>toast('已复制示例摘要')).catch(()=>modal('复制示例摘要',`<p>${esc(t)}</p>`));break}
case 'more':modal('对话选项',pick('查看分析依据','basis')+pick('查看投资记忆','me')+pick('管理跟踪计划','manage')+pick('发送到个人私聊','share'));break;
}}
window.addEventListener('click',e=>{
const button=e.target.closest('[data-go]');if(button)act(button.dataset.go,button);
if(e.target===dlg&&!(e.clientX>=dlg.getBoundingClientRect().left&&e.clientX<=dlg.getBoundingClientRect().right&&e.clientY>=dlg.getBoundingClientRect().top&&e.clientY<=dlg.getBoundingClientRect().bottom))dlg.close()
})
document.addEventListener('submit',e=>{e.preventDefault();if(e.target.dataset.form==='ask')onPrompt(new FormData(e.target).get('msg'))})
document.addEventListener('input',e=>{
const el=e.target;
if(el.id==='fall'){
const v=el.valueAsNumber,box=el.closest('.riskPanel');
el.style.setProperty('--percent',100*v/30+'%');
box.querySelector('#dropval').textContent=v+'%';box.querySelector('#impact').textContent=change(-v*.186);
box.querySelector('#delta').textContent=amt(-v*239.2704)
}
if(el.id==='filter')$$('.choices button').forEach(b=>b.hidden=!b.textContent.includes(el.value.trim()))
})
document.addEventListener('pointerover',e=>{
const hit=e.target.closest('[data-tip]');$$('.hint').forEach(h=>h.textContent='');
if(hit){const par=hit.closest('.graph'),b=par.getBoundingClientRect(),h=par.querySelector('.hint');h.textContent=hit.dataset.tip;h.style.left=Math.max(0,Math.min(e.clientX-b.left-h.offsetWidth/2,b.width-h.offsetWidth))+'px'}
})
document.addEventListener('pointerout',e=>{if(e.target.closest('[data-tip]'))$$('.hint').forEach(h=>h.textContent='')})
function fitCharts(){
  $$('.candleBox').forEach(drawCandles);
  for(const svg of $$('.graph>svg, .flowGraph>svg, .vol>svg')){
   const vb=svg.viewBox.baseVal,box=svg.getBoundingClientRect();
   if(!box.width||!box.height)continue;
   const sx=box.width/vb.width,sy=box.height/vb.height,narrow=sx<.72;
   const isFlow=svg.parentElement.classList.contains('flowGraph'),isSmall=svg.parentElement.classList.contains('nvgraph');
   for(const el of svg.querySelectorAll('text')){
     const x=Number(el.getAttribute('x')),y=Number(el.getAttribute('y')),fs=Number(el.getAttribute('font-size'));
     const f=narrow?Math.min(fs,isFlow?9.5:isSmall?10.1:10.5):fs*Math.max(.88,Math.min(1,sy));
     el.style.fontSize=f/sy+'px';
     let dx=0;
     if(narrow&&isFlow&&x===90)dx=4;
     if(narrow&&isFlow&&x===701)dx=-3;
     if(narrow&&x===686)dx=-5;
     if(narrow&&x===800)dx=-3;
     if(narrow&&x===49)dx=5;
     if(narrow&&x===25)dx=6;
     if(narrow&&x===487)dx=-2;
     if(narrow&&x===724)dx=0;
     el.setAttribute('transform',`translate(${x+dx/sx} 0) scale(${sy/sx} 1) translate(${-x} 0)`)
     if(el.textContent.includes('提醒线')){
       const r=el.previousElementSibling;
       const width=Math.max(92,(f*6.5)/sx);r.setAttribute('x',String(x-width/2));r.setAttribute('width',String(width));
     }
   }
   for(const el of svg.querySelectorAll('circle')){
     const x=Number(el.getAttribute('cx')),y=Number(el.getAttribute('cy')),f=narrow?.8:1;
     el.setAttribute('transform',`translate(${x} ${y}) scale(${f/sx} ${f/sy}) translate(${-x} ${-y})`)
   }
  }
}
function render(){
 view=location.hash.slice(1);if(!Object.hasOwn(parts,view)) view='today';
 if(document.body.dataset.view!==view)$('#toast').classList.remove('visible');
 document.body.dataset.view=view;
 document.title=`${parts[view][0]} · FinMate 个人投资助手`;
 $('#root').innerHTML=topnav()+`<main>${({today,ask,research,portfolio,plans,market,channels})[view]()}</main>`;
 fitCharts();refreshOrder();
 const strip=$('.quotes'),sel=$('.ticker.chosen');if(strip&&sel)strip.scrollLeft=Math.max(0,sel.getBoundingClientRect().left-strip.getBoundingClientRect().left-(strip.clientWidth-sel.clientWidth)/2);const pane=$('.chatScroll');if(pane)pane.scrollTop=pane.scrollHeight;
}
window.addEventListener('resize',()=>requestAnimationFrame(fitCharts));
window.addEventListener('hashchange',()=>{$('#popup').close();render();scrollTo(0,0)});
