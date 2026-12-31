/* Simulated, private conversation transports. No credentials or external requests. */
const services=[
 ['feishu','飞书','企业自建应用','使用示例应用并开启机器人能力','模拟在飞书中私聊机器人，确认林一的身份'],
 ['qq','QQ','QQ 官方机器人','载入示例 AppID 与模拟授权','在 QQ 私聊中发送一次性配对指令'],
 ['wechat','微信','微信扫码','模拟扫码并在手机上确认登录','在微信私聊中确认配对']
];
const rules=[['risk','跟踪提醒','radar'],['trade','模拟成交','receipt-text'],['weekly','每周复盘','calendar-clock'],['brief','每日简报','sunrise']];
const initChat=()=>({
 selected:0,attach:0,step:0,seq:0,
 rooms:services.map((_,i)=>({linked:!i,risk:true,trade:true,weekly:true,brief:true,briefDetails:false,unread:0,
 messages:i?[]:[
 {mine:'今天最值得我关注什么？'},
 {title:'早间简报 · 06/18',body:'昨日组合上涨 0.95%。英伟达贡献最多，权重已到 18.6%，距离你设定的 20% 上限还差 1.4 个百分点。',jump:'ask:1',label:'测算持仓影响',type:'brief'},
 {mine:'帮我把苹果和微软也放在一起比较一下。'},
 {title:'苹果与微软 · 持仓对比',body:'苹果占 14.2%，微软占 12.0%。如果两只都下跌 10%，组合净值预计减少 2.62%。',jump:'ask:2',label:'打开双股对比',type:'reply'}
 ]}))
});
let chat=initChat();
const room=()=>chat.rooms[chat.selected],unread=()=>chat.rooms.reduce((s,a)=>s+a.unread,0);
const providerIcon=i=>`<span class="providerBox ${services[i][0]}">${I(services[i][0])}</span>`;
const activeChannels=type=>services.flatMap((v,i)=>chat.rooms[i].linked&&(!type||chat.rooms[i][type])?[v[1]]:[]);
function broadcast(type,title,body,jump,label){
 const destinations=activeChannels(type);
 chat.rooms.forEach(a=>{if(a.linked&&a[type]){a.messages.push({title,body:typeof body==='function'?body(a):body,jump,label,type});a.unread++}});
 if(destinations.length){S.read=false;if(view!=='channels'&&!(room().linked&&room()[type]))chat.selected=chat.rooms.findIndex(r=>r.linked&&r[type])}
 return destinations.length?'已模拟推送至'+destinations.join('、'):'未开启对应渠道通知'
}
function triggerMessage(){
 S.delivered='';if(!triggered())return '未触发提醒，没有推送';
 const k=S.plan;S.delivered=activeChannels(k===2?'weekly':'risk').join('、');
 return k===2?broadcast('weekly','组合周复盘 · 周日 '+(S.hour||'10:00'),'本期模拟累计收益率为 8.90%，上一期为 8.40%。','ask:4','复盘成长股仓位'):
 broadcast('risk',tasks[k].name+'提醒',`${tasks[k].label}为 ${tasks[k].test}%，已${tasks[k].way}你设置的 ${level(k)}% 提醒线。`,k?'ask:4':'advanceReview',k?'查看仓位分析':'解读触发原因')
}
function channelList(){
 return services.map(([key,name,method],i)=>{
  const a=chat.rooms[i];
  return `<button data-go="room:${i}" class="roomPick row ${i===chat.selected?'on':''}">${providerIcon(i)}<span class="grow"><b>${name}</b><small>${method}</small></span>${a.unread?tag(a.unread+' 条新消息','warm'):tag(a.linked?'已连接':'未接入',a.linked?'':'gray')}${I('chevron-right')}</button>`
 }).join('')
}
function messageHTML(m){
 if(S.hidden)return m.mine?'<div class="sent">提问已隐藏</div>':'<div class="inbound row">'+I('mark')+'<div class="chatCard"><p>Zen 模式已隐藏私聊内容</p></div></div>';
 if(m.mine)return `<div class="sent">${esc(m.mine)}</div>`;
 return `<div class="inbound row">${I('mark')}<div class="chatCard"><div class="sp"><b>${esc(m.title)}</b>${tag(({risk:'提醒',weekly:'定时',brief:'简报',trade:'成交',share:'来自网页'})[m.type]||'助手回复',m.type==='risk'?'warm':'')}</div><p>${esc(m.body)}</p>${m.jump?btn(m.jump,esc(m.label),'plain sm','','arrow-up-right'):''}</div></div>`
}
const shortcutTexts=['今日简报','盘后复盘','英伟达多空辩论','模拟账户赚了多少？','苹果和微软都跌 15% 呢？','单股上限改成 22%','苹果波动 0.8% 提醒我'];
function channels(){
 const i=chat.selected,a=room(),[,name,method]=services[i];a.unread=0;
 return `<div class="limit channels"><div class="pageLine"><h1 class="pageTitle">消息渠道</h1><span class="smallnote">OpenDot · 个人助手</span>${tag('模拟接入','warm')}${btn('aboutChannels','接入说明','plain sm push','circle-help')}</div>
 <div class="channelGrid"><div class="stack g16">
 <section class="block channelPanel">${panelHead('我的渠道',tag(activeChannels().length+' / 3 已连接','gray'))}<div class="roomList">${channelList()}</div></section>
 <section class="block channelPanel">${panelHead(name+'通知',a.linked?btn('unlink','断开','plain sm','unplug'):tag('待连接','gray'))}
 ${a.linked?rules.map(([k,title,ic])=>`<button class="route row" data-go="route:${k}" role="switch" aria-checked="${a[k]}">${I(ic)}${title}<span class="push s13 muted">${k==='weekly'?'周日 '+(S.hour||'10:00'):k==='brief'?esc(Schedule.slots()):k==='risk'?'满足条件时':'每次成交'}</span><i class="toggle"></i></button>`).join(''):`<p>接入后，可分别订阅简报、持仓提醒、模拟成交和周复盘。</p>${btn('connect:'+i,'模拟接入'+name,'action wfull','link-2')}`}
 ${a.linked?`<button type="button" class="route row calDetails" role="switch" aria-checked="${!!a.briefDetails}" data-go="briefDetails" ${a.brief?'':'disabled'}>
   ${I('lock')}简报含模拟盘明细<span class="push s13 muted">${a.brief?'单独授权':'请先订阅'}</span><i class="toggle"></i>
  </button><div class="calSubTools row">${btn('calSet','定时设置','linebtn sm','settings')+btn('calPreview:morning','简报预览','subbtn sm','sunrise')}</div>`:''}
 <div class="routeNote">${I('shield-check')} 仅限本人私聊 · 不会发送真实消息</div></section>
 </div><section class="block messenger">
 <div class="row chatHead">${providerIcon(i)}<div class="grow"><h2>FinMate <span> / ${name}私聊</span></h2><small>${a.linked?'与网页共用投资记忆和跟踪条件':method}</small></div>${a.linked?btn('testPush','模拟推送','subbtn sm','bell-ring'):''}</div>
 ${a.linked?`<div class="chatScroll"><div class="dividerMsg">林一 · 演示会话</div>${a.messages.map(messageHTML).join('')}</div>
 <div class="compose"><div class="chips row">${shortcutTexts.map((v,j)=>btn('quickChat:'+j,v)).join('')}</div>
 <form data-form="dm" class="row"><input name="msg" maxlength="220" placeholder="在${name}里问 FinMate…" aria-label="${name}私聊" class="grow" autocomplete="off" required><button class="send" aria-label="发送模拟消息">${I('arrow-up')}</button></form></div>`:
 `<div class="connectSplash center stack"><div class="row">${providerIcon(i)}<span>······</span>${I('mark')}</div><h2>从${name}联系 FinMate</h2><p>${services[i][3]}，完成私聊配对后，直接在这里问持仓、看简报、收提醒。</p>${btn('connect:'+i,'开始模拟接入','action sm','','arrow-right')}<small>无需真实凭据，全程在当前页面内模拟</small></div>`}
 </section></div>${note()}</div>`
}
function connectDialog(){
 const i=chat.attach,[,name,method,s1,s2]=services[i],first=!chat.step;
 const demoField=i===2?'演示扫码 · 无需打开微信':i===1?'AppID　QQ-DEMO':'应用　FinMate Demo';
 modal(`<span class="row">${providerIcon(i)}${name} · 模拟接入</span>`,desc('方式',method)+`<p>${first?'1 / 2　'+s1:'2 / 2　'+s2}</p><div class="noteLine row">${I(first&&i===2?'scan-line':'shield-check')}${first?demoField:i===0?'来自林一的私聊 · 仅本次会话':'/pair DEMO-'+(i===1?'QQ':'WX')+'-'+String(chat.seq).padStart(3,'0')}</div><p>仅演示流程，不读取密钥、不提供真实二维码，也不会连接你的账号。</p>`+end(first?(i===2?'模拟扫码确认':'模拟授权'):(i===0?'确认示例身份':'模拟发送配对指令'),'pairNext'))
}
function directMessage(v){
 const a=room();if(!a.linked||!v.trim())return;
 const text=v.trim(),reply=(title,body,jump,label)=>a.messages.push({title,body,jump,label});
 a.messages.push({mine:text});
 const num=text.match(/([+-]?\d+(?:\.\d+)?)\s*[%％]/)||text.match(/(?:上限|毛利率|下跌|跌|回撤)\D{0,6}?([+-]?\d+(?:\.\d+)?)/),rate=Number(num?.[1]||10);
 const {ids,draft,error}=marketIntent(text);
 if(error)reply('核对演示条件',error,'manage','查看跟踪条件');
 else if(/盘后|简报|晨报/.test(text)){
  const mode=/盘后/.test(text)?'close':'morning';
  reply(mode==='close'?'盘后复盘':'每日晨报',Schedule.brief(mode,!!a.briefDetails),'calPreview:'+mode,'在本机预览完整简报')
 }else if(/辩论|多空|研报/.test(text)){
  const id=ids[0]??book.id;
  reply(holdings[id][1]+' · 多空辩论','根据模拟报价、财务和估值指标，分别从看多、看空和风控角度进行研究。','calDebate:'+id,'查看深度研报')
 }else if(/日历|除息|分红|财报日/.test(text)){
  reply('财报与分红日历','查看未来四周自选股与模拟持仓的示例事件。','calHome','打开事件日历')
 }else if(draft){
  const {id,op,p}=draft;
  reply(holdings[id][1]+' · 提醒草稿',ruleText(op,p)+' 时，按你的渠道偏好通知。确认后按模拟收盘价检查。','ruleDraft:'+id+','+op+','+p,'查看并确认')
 }else if(/上限|毛利率/.test(text)&&num){
  const k=/上限/.test(text)?1:0,min=k?19:60,max=k?40:85;
  if(rate<min||rate>max||!Number.isInteger(rate*10))reply('调整跟踪条件',`演示范围为 ${min}% 至 ${max}%，请保留至多一位小数。`,'manage','设置跟踪');
  else reply('待你确认',`把${tasks[k].name}提醒线设为 ${rate}%？确认后，网页和其他已连接的私聊都会使用这一条件。`,'suggest:'+k+','+rate,'查看并确认');
 }else if(/模拟|盈亏|成交/.test(text))reply('模拟账户',`总资产 ${usd(equity())}，累计收益率 ${change(equity()/1000-100)}，还有 ${pending().length} 笔挂单。`,'ask:6','查看模拟持仓');
 else if(ids.length<2&&/K线|走势|行情|价格/i.test(text)){const i=ids[0]??book.id;reply(holdings[i][1]+' · '+quote(i).date,`模拟收盘 ${usd(quote(i).c)}，当日 ${change(tapeDelta(i))}。`,'trade:'+i,'打开 K 线')}
 else if(/周报|复盘/.test(text))reply('上周复盘','上周组合涨幅 1.72%，三只科技股合计贡献 1.18 个百分点。','weekly','查看上周复盘');
 else if(/今天|今日/.test(text))reply('每日晨报',Schedule.brief('morning',!!a.briefDetails),'calPreview:morning','在本机预览完整简报');
 else if(/提醒|跟踪|上限|盯/.test(text))reply('我的跟踪','毛利率低于 '+S.threshold+'%、单股仓位高于 '+S.limit+'% 时提醒，周日 '+(S.hour||'10:00')+' 复盘。','plans','查看跟踪计划');
 else {
  const k=matchTopic(text,ids);
  if(k===7){const id=ids[0]??book.id;reply(holdings[id][1]+' · 模拟行情',usd(quote(id).c)+'，当日 '+change(tapeDelta(id)),'chartReply:'+id,'查看走势分析')}
  else if(k===undefined)reply('试试这些演示问题','我可以查看模拟账户、对比苹果和微软、回顾持仓，也可以帮你设置单股上限。','new','更多示例问题');
  else{if(/跌|回撤/.test(text)&&(rate<0||rate>30||!Number.isInteger(rate*10))){reply('模拟跌幅范围','可以输入 0% 至 30% 之间的跌幅，最多保留一位小数。','ask:'+k,'调整情景');sync();return}
   const d=/跌|回撤/.test(text)?rate:10;
   const selection=makeSelection(k,ids,/目标权重/.test(text));
   const copy=topicCopy(k,d,selection);
   reply(topicTitle(k,selection),copy[0]+' '+copy[1].replace(/<\/?b>/g,''),analysisJump(k,d,selection),'查看对应图表')}
 }
 sync()
}
function shareAnalysis(){
 const k=S.selected;
 modal('发到我的私聊','<p>发送当前分析的演示快照。只在当前浏览器内保存。</p>'+services.map((s,i)=>chat.rooms[i].linked?pick(s[1]+' · '+topicTitle(k),'sendCopy:'+i):pick(s[1]+' · 先模拟接入','connect:'+i)).join(''))
}
function chatAction(cmd,arg,n){
 switch(cmd){
 case 'room':chat.selected=n;sync();break;
 case 'connect':chat.attach=n;chat.seq++;chat.step=0;connectDialog();break;
 case 'pairNext':{
  if(!chat.step){chat.step=1;connectDialog();break}
  chat.selected=chat.attach;const a=room();a.linked=true;
  a.messages.push({title:'已完成模拟配对',body:`你好，林一。已同步单股上限 ${S.limit}% 和英伟达毛利率提醒线 ${S.threshold}%。试试在这里问我，或者模拟一条推送。`,jump:'me',label:'查看投资记忆'});
  go('channels');break}
 case 'unlink':modal('断开'+services[chat.selected][1]+'？','<p>此渠道将停止接收模拟推送，并清空当前私聊。其他渠道不受影响。</p>'+end('确认断开','unlinkOK'));break;
 case 'unlinkOK':room().linked=false;room().briefDetails=false;room().messages=[];room().unread=0;sync();break;
 case 'route':
  room()[arg]=!room()[arg];
  if(arg==='brief'&&!room().brief)room().briefDetails=false;
  sync();break;
 case 'briefDetails':
  if(!room().linked||!room().brief)break;
  if(room().briefDetails){room().briefDetails=false;sync('已关闭模拟盘明细');break}
  modal('允许在'+services[chat.selected][1]+'私聊接收明细？',
   '<p>后续简报将包含模拟盘盈亏、持仓相关事件和待验证标的。此开关仅作用于当前模拟私聊，关闭后不影响已收到的消息。</p>'+
   end('同意接收明细','allowBrief:'+chat.selected));break;
 case 'allowBrief':
  if(n===chat.selected&&room().linked&&room().brief){
   room().briefDetails=true;sync('已允许在此私聊接收模拟盘明细')
  }
  break;
 case 'quickChat':directMessage(shortcutTexts[n]);break;
 case 'testPush':modal('选择一次模拟事件','<p>按三个渠道各自的通知开关投递。未达到提醒条件时不会推送。</p>'+pick('每日晨报 · 预览与试发','calPreview:morning')+pick('盘后复盘 · 预览与试发','calPreview:close')+pick('下一季英伟达毛利率降至 69.2%','emit:1')+pick('单股仓位升至 20.6%','emit:2')+pick('周日生成复盘','emit:3')+pick('前往模拟盘创建成交','market'));break;
 case 'emit':{
  if(!n)Schedule.preview('morning');
  else{S.plan=n-1;S.sim=true;if(!S.plan)S.watch=true;sync(triggerMessage())}break}
 case 'suggest':{const [k,v]=arg.split(',').map(Number);editPlan(k);$('#threshold').value=v;break}
 case 'advanceReview':S.plan=0;S.sim=true;act('why');break;
 case 'fromChat':{
  const [k,v,target,...ids]=arg.split(',').map(Number);
  if(!questions[k]||!(v>=0&&v<=30))return true;
  S.selection=makeSelection(k,ids,target);
  S.drops[k]=v;S.selected=k;
  S.ask=[1,2,4].includes(k)?S.selection.ids.map(i=>holdings[i][0]).join('、')+' 下跌 '+v+'% 会如何影响组合？':'';
  go('ask');break}
 case 'aboutChannels':modal('OpenDot · 个人助手渠道','<p>QQ、飞书和微信共享一个人的投资记忆，各自保留私聊和通知偏好。此处展示绑定、订阅、接收、回复的流程。</p>'+desc('飞书','自建应用 · 私聊识别')+desc('QQ','机器人授权 · 私聊配对')+desc('微信','扫码确认 · 私聊配对')+'<p>当前为本地模拟，飞书默认演示已连接。定时简报仅在网页打开时按所选时区触发，未接入第三方消息服务或 OpenDot 后台。</p>'+pick('查看投资记忆','me'));break;
 case 'share':shareAnalysis();break;
 case 'sendCopy':{
  const k=S.selected;chat.selected=n;
  room().messages.push({title:topicTitle(k),body:$('.answer h2').textContent+$('.answer .subtitle').textContent,type:'share',jump:k===7?'chartReply:'+S.quoteId:analysisJump(k,S.drops[k],selectionFor(k)),label:'回到分析'});
  go('channels');break}
 default:return false
 }
 return true
}
document.addEventListener('submit',e=>{if(e.target.dataset.form==='dm')directMessage(new FormData(e.target).get('msg'))})
