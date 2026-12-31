// Static MCP simulator. Only predefined read tools are callable. No remote
// addresses, process commands, credential fields or user-supplied code.
const Sources = (() => {
 const cfg=demoStore('sources',{servers:[]});
 const profiles=[
  {name:'Longbridge',via:'HTTP · OAuth 2.1',tools:['quote','candlesticks','valuation']},
  {name:'行情工作站',via:'标准 HTTP',tools:['get_quote','candlesticks']},
  {name:'本地财务终端',via:'标准 stdio',tools:['quote','valuation']},
 ];
 const titles={quote:'实时报价',get_quote:'报价快照',valuation:'估值指标',candlesticks:'最近 5 日 K 线'};
 const validId=id=>Number.isInteger(id)&&Object.hasOwn(profiles,id);
 cfg.servers=Array.isArray(cfg.servers)?cfg.servers.filter(s=>validId(s?.id)):[];
 const enabled=s=>s?.on===true&&s.approved===true;
 const active=()=>cfg.servers.filter(enabled).map(s=>profiles[s.id].name);
 const valuation=k=>{
  const ratio=quote(k).c/close0[k];
  return {pe:round2([25.1,38.6,0,30.8,34.5,31.2][k]*ratio),pb:round2([4.8,28.4,0,41.7,12.8,7.1][k]*ratio)};
 };
 function list(){
  const rows=cfg.servers.map(s=>{
   const p=profiles[s.id], ready=enabled(s);
   return '<section class="sourceRow"><div class="sp"><strong>'+p.name+'</strong>'+
    tag(!s.on?'已停用':ready?'已连接 · 模拟':'待模拟授权',ready?'':'gray')+'</div>'+
    '<small>'+p.via+' · '+(ready?p.tools.length+' 个只读工具':'未开放工具')+'</small>'+
    (ready?'<div class="sourceTools">'+p.tools.map(t=>btn('stdRun:'+s.id+','+t,t+' · '+titles[t],'subbtn sm','play')).join('')+'</div>':'')+
    '<div class="row">'+(!s.approved&&s.on?btn('stdAuth:'+s.id,'模拟授权','plain sm','shield-check'):'')+
    btn('stdToggle:'+s.id,s.on?'停用':'启用','plain sm')+
    (ready?btn('stdScan:'+s.id,'重新发现','plain sm','refresh-cw'):'')+
    btn('stdRemove:'+s.id,'移除','plain sm neg push')+'</div></section>';
  }).join('');
  const free=profiles.flatMap((p,i)=>cfg.servers.some(s=>s.id===i)?[]:[pick(p.name+' · '+p.via,'stdAdd:'+i)]);
  modal('数据源与 MCP 扩展','<p>模拟接入 · 仅查询本地行情。不会发起网络请求、启动进程或收集密钥。下单、撤单和转账工具均已屏蔽。</p>'+
   (rows||'<div class="noteLine">当前使用内置演示行情。添加一个服务，体验工具发现、字段筛选和研报联动。</div>')+
   (free.length?'<h3 class="extTitle">添加只读服务器</h3>'+free.join(''):'')+pick('偏好与设置','stdSettings'));
 }
 function auth(id){
  modal('模拟授权 · '+profiles[id].name,'<p>此步骤模拟 OAuth 2.1 授权窗口，不会离开当前页面。</p>'+
    desc('申请范围','公开行情与估值 · 只读')+desc('已排除','账户、交易及资金权限')+
    pick('暂不授权','stdSources')+end('允许读取模拟行情','stdApprove:'+id));
 }
 function records(k,t){
  const b=quote(k), symbol=holdings[k][0]+'.US',v=valuation(k);
  if(t==='candlesticks')return prices[k].slice(lastDay+book.day-4,lastDay+book.day+1).map(r=>({symbol,date:r.date,open:r.o,high:r.h,low:r.l,close:r.c,volume:r.v}));
  if(t==='valuation')return [{symbol,date:b.date,pe_ttm_ratio:v.pe,pb_ratio:v.pb}];
  return [{symbol,last_done:b.c,prev_close:prices[k][lastDay+book.day-1].c,volume:b.v,open:b.o,high:b.h,low:b.l,timestamp:b.date+'T20:00:00Z',pe_ttm_ratio:v.pe,pb_ratio:v.pb}];
 }
 // Deliberately tiny jq subset; do not execute arbitrary expressions.
 function project(rows,raw){
  const s=raw.replace(/\s+/g,'');
  if(!s||s==='.'||s==='.[]')return rows;
  const field=s.match(/^\.\[\]\|\.([a-z_]+)$/);
  if(field&&Object.hasOwn(rows[0],field[1]))return rows.map(r=>r[field[1]]);
  const m=s.match(/^map\(\{([a-z_,]+)\}\)$/)||s.match(/^\.\[\]\|\{([a-z_,]+)\}$/);
  if(!m||m[1].split(',').some(f=>!Object.hasOwn(rows[0],f)))throw Error('演示过滤器支持 map({字段,字段}) 或 .[] | .字段，请检查字段名。');
  return rows.map(r=>Object.fromEntries(m[1].split(',').map(f=>[f,r[f]])));
 }
 function run(id,t){
  const p=profiles[id];
  if(!p||!enabled(cfg.servers.find(s=>s.id===id))||!p.tools.includes(t))return list();
  if(S.hidden)return modal('只读工具','<p>Zen 已隐藏报价与工具结果。</p>'+end('退出 Zen','mask'));
  const example=t==='candlesticks'?'map({date,close,volume})':t==='valuation'?'map({symbol,pe_ttm_ratio})':'map({symbol,last_done,prev_close})';
  modal(p.name+' · '+t, '<p>只读工具演示 · '+titles[t]+'，与模拟盘使用同一交易日。</p>'+
    desc('标的','<select id="mcpStock" aria-label="MCP 标的">'+names.map(k=>'<option value="'+k+'" '+(k===book.id?'selected':'')+'>'+holdings[k][0]+'.US</option>').join('')+'</select>')+
    '<label class="mcpFilter">_jq 字段筛选<input autocomplete="off" id="mcpFilter" maxlength="160" value="'+example+'"></label>'+
    '<div class="row">'+btn('stdQuery','运行只读查询','action sm','play')+btn('stdAll','查看原始字段','plain sm')+'</div>'+
    '<p id="querySize"></p><pre class="sourceOutput" role="status"></pre><div id="reportJump"></div>'+pick('返回数据源','stdSources'));
  function execute(){
   const k=Number($('#mcpStock').value);
   if(!names.includes(k)||!enabled(cfg.servers.find(s=>s.id===id))||!p.tools.includes(t))return list();
   const rows=records(k,t);
   $('#reportJump').innerHTML='';
   try{
    const result=project(rows,$('#mcpFilter').value);
    $('#querySize').textContent='响应长度　'+JSON.stringify(rows).length+' → '+JSON.stringify(result).length+' 字符';
    $('.sourceOutput').textContent=JSON.stringify(result,null,2);
    $('#reportJump').innerHTML=pick('查看 '+holdings[k][0]+' 多空辩论','dOpen:'+k+','+p.name);
   }catch(e){$('#querySize').textContent='过滤条件无效';$('.sourceOutput').textContent=e.message}
  }
  $('#mcpStock').onchange=execute;
  $('#mcpFilter').oninput=()=>{$('.sourceOutput').textContent='筛选条件已修改，点击运行刷新';$('#querySize').textContent='';$('#reportJump').innerHTML=''};
  $('#mcpFilter').onkeydown=e=>{if(e.key==='Enter')execute()};
  execute();
 }
 function act(cmd,arg){
  const [key,t]=(arg||'').split(','),id=Number(key),s=cfg.servers.find(v=>v.id===id);
  if(['stdAdd','stdToggle','stdAuth','stdApprove','stdRemove','stdScan','stdRun'].includes(cmd)){
   if(!key||!validId(id)||(cmd!=='stdAdd'&&!s))return true;
   if((cmd==='stdAuth'||cmd==='stdApprove')&&(id!==0||!s.on))return true;
   if(cmd==='stdScan'&&!enabled(s))return true;
  }
  switch(cmd){
   case 'stdSources':list();break;
   case 'stdAdd':
    if(!s)cfg.servers.push({id,on:true,approved:id!==0});
    if(id===0)auth(id);else list();break;
   case 'stdToggle':s.on=!s.on;list();break;
   case 'stdAuth':auth(id);break;
   case 'stdApprove':s.approved=true;list();break;
   case 'stdRemove':cfg.servers=cfg.servers.filter(v=>v.id!==id);list();break;
   case 'stdScan':list();$('.sourceRow').parentElement.insertAdjacentHTML('afterbegin','<div class="noteLine">'+profiles[id].name+' · 已发现 '+profiles[id].tools.length+' 个只读工具，已过滤交易工具。</div>');break;
   case 'stdRun':run(id,t);break;
   case 'stdAll':$('#mcpFilter').value='.';$('#mcpStock').onchange();break;
   case 'stdQuery':$('#mcpStock').onchange();break;
   default:return false;
  }
  saveDemo();return true;
 }
 return {active,valuation,act};
})();

function demoSettings(){
 modal('偏好与设置','<p>个人投资助手 · 静态体验版</p>'+
  pick('数据源与 MCP 扩展 · '+Sources.active().length+' 个模拟连接','stdSources')+
  pick('定时简报与时区 · '+Schedule.slots(),'calSet')+
  pick('消息渠道 · 飞书、QQ、微信','channels')+
  pick('投资记忆与跟踪条件','me')+
  desc('连续失效提醒','<label class="row"><input id="lossLimit" type="number" min="1" max="20" required value="'+Debates.limit()+'" aria-label="连续失效阈值"> 次 '+btn('stdLimit','保存','subbtn sm')+'</label>')+
  pick(S.hidden?'关闭 Zen 隐私模式':'开启 Zen 隐私模式','mask')+
  pick(S.dark?'切换至浅色外观':'切换至深色外观','stdTheme')+
  '<p>'+(storageOK?'演示记录保存在当前浏览器，可随时清除。':'本机存储不可用，记录可能仅本次有效。')+'请只使用虚构资料。</p>'+pick('演示指南与重置','demo'));
}
function extensionAction(cmd,arg,element){
 if(S.hidden && ['share','copy','receipt','previewK','editOrder','setAlert','ruleDraft','alert','addAlert','deleteAlert'].includes(cmd)){
  modal('Zen 隐私模式','<p>请先退出隐私模式，再核对或分享明细。</p>'+end('退出 Zen','mask'));return true;
 }
 switch(cmd){
  case 'stdSettings':demoSettings();return true;
  case 'stdDebate':Debates.open(Number($('#researchSymbol').value));return true;
  case 'stdTheme':S.dark=!S.dark;sync();return true;
  case 'stdLimit':{
    const f=$('#lossLimit');if(f.reportValidity()){Debates.limit(+f.value);sync('复盘提醒阈值已更新')}return true;
  }
  case 'stdClear':modal('重新开始演示？','<p>将清除当前浏览器中的模拟交易、CSV 账本、判断、偏好与消息记录。</p>'+pick('保留记录','close')+end('清除并重新开始','reset'));return true;
 }
 return Sources.act(cmd,arg)||Schedule.act(cmd,arg,element)||Debates.act(cmd,arg,element)||Wealth.act(cmd,arg,element);
}
function demoShortcuts(){
 const shortcuts=[
  ['scale','多空辩论','三轮研究与 HTML 导出','dOpen:'+book.id],
  ['pie-chart','财富看板','组合配置与 CSV 账本','portfolio'],
  ['history','判断复盘','查看命中率与连续失效','dReview'],
  ['database','数据源与 MCP','模拟授权与只读查询','stdSources']
 ];
 return '<div class="limit demoShortcuts">'+shortcuts.map(([i,a,b,c])=>btn(c,'<span class="tile">'+I(i)+'</span><span><b>'+a+'</b><small>'+b+'</small></span>','block','','chevron-right')).join('')+'</div>';
}
