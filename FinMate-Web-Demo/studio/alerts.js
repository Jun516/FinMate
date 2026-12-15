/* A confirmed rule is evaluated on each simulated closing price, once per symbol. */
const ruleText=(op,p)=>op===0?'收盘价 ≤ '+usd(p):op===1?'收盘价 ≥ '+usd(p):'单日涨跌幅绝对值 ≥ '+p+'%';
function parseRule(text){
 const id=findTicker(text);
 if(id===undefined||/毛利|仓位|营收|同比/.test(text)||!/(提醒|通知|盯住|推送|告诉我|预警)/.test(text))return;
 const match=text.match(/(跌至|低于|跌到|跌破|降到|下穿|不高于|≤|高于|突破|涨到|涨至|升至|上穿|不低于|≥|波动|涨跌幅)[^\d]{0,9}(\d{1,6}(?:\.\d{1,2})?)([%％]?)/);
 if(!match)return;
 const op=/波动|涨跌幅/.test(match[1])?2:/跌至|低于|跌到|跌破|降到|下穿|不高于|≤/.test(match[1])?0:1;
 if(match[3]&&op!==2)return;
 const p=Number(match[2]);if(p>0&&p<=(op===2?100:1000000))return {id,op,p}
}
function editAlert(id,op,p){
 const existing=book.alerts[id];op??=existing?.op??2;p??=existing?.p??1;
 const dest=activeChannels('risk');
 modal(holdings[id][1]+' · 模拟行情提醒',desc('当前模拟收盘价',usd(quote(id).c))+desc('提醒条件',`<select id="ruleOp" aria-label="行情提醒条件">${['收盘价不高于','收盘价不低于','单日涨跌幅绝对值达到'].map((txt,i)=>`<option value="${i}" ${i===op?'selected':''}>${txt}</option>`).join('')}</select>`)+desc('阈值',`<label class="row"><input id="ruleVal" type="number" value="${p}" min=".01" max="${op===2?100:1000000}" step=".01" required aria-label="触发阈值"><span id="ruleUnit">${op===2?'%':'USD'}</span></label>`)+desc('通知渠道',dest.length?dest.join('、'):'仅站内 · 未启用渠道提醒')+'<p>从下一模拟交易日起，每次收盘检查。首次满足即记录并停止，每只标的保留一个条件。</p>'+pick('配置私聊通知','channels')+(existing?pick('移除此提醒','deleteAlert:'+id):'')+end('确认跟踪','setAlert:'+id));
 $('#ruleOp').onchange=()=>{
  const pct=$('#ruleOp').value==='2';
  $('#ruleVal').value=pct?1:quote(id).c;
  $('#ruleVal').max=pct?100:1000000;$('#ruleUnit').textContent=pct?'%':'USD'
 }
}
function alertSummary(){
 const alerts=Object.values(book.alerts);
 return `<section class="block alertList"><div class="sp">${panelHead('模拟行情提醒')}${btn('addAlert','新增','plain sm','plus')}</div>`+(alerts.length?alerts.map(a=>`<button class="row wfull" data-go="alert:${a.id}">${logo(holdings[a.id][2])}<span class="grow"><b>${holdings[a.id][0]} · ${a.done?'已触发':'跟踪中'}</b><small>${ruleText(a.op,a.p)}</small>${a.done?`<small>${a.done}</small>`:''}</span>${I('chevron-right')}</button>`).join(''):'<p>选择标的，模拟跟踪价格或单日波动。</p>')+'</section>'
}
function checkAlerts(){
 let count=0;
 for(const a of Object.values(book.alerts)){
  if(a.done)continue;
  const {id,op,p}=a,c=quote(id).c,rate=round2(tapeDelta(id));
  if(op===0?c<=p:op===1?c>=p:Math.abs(rate)>=p){
   a.done=`${quote(id).date} · ${usd(c)} · ${change(rate)}`;
   broadcast('risk',holdings[id][0]+' · 行情提醒',`${a.done}。已满足「${ruleText(op,p)}」。`,'chartReply:'+id,'查看走势分析');
   count++
  }
 }
 return count
}
function alertAction(cmd,n,arg){
 switch(cmd){
 case 'addAlert':modal('跟踪哪只标的？',names.map(i=>pick(holdings[i][1]+' · '+holdings[i][0],'alert:'+i)).join(''));break;
 case 'alert':editAlert(n);break;
 case 'ruleDraft':editAlert(...arg.split(',').map(Number));break;
 case 'setAlert':{
  if(book.day===forwardDays){toast('本轮模拟已结束，请重置模拟盘后再设置');return true}
  if(!$('#ruleVal').reportValidity())return true;
  book.alerts[n]={id:n,op:Number($('#ruleOp').value),p:$('#ruleVal').valueAsNumber};
  const condition=ruleText(book.alerts[n].op,book.alerts[n].p);
  if(view==='channels'&&room().linked)room().messages.push({title:'已记录 · '+holdings[n][0],body:condition+'。下一模拟交易日起检查。',jump:'trade:'+n,label:'打开行情，手动推进一天'});
  sync('已添加至跟踪计划 · '+condition);break}
 case 'deleteAlert':delete book.alerts[n];sync('已移除行情提醒');break;
 case 'chartReply':S.quoteId=n;act('ask:7');break;
 default:return false
 }
 return true
}
