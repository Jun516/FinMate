/* A confirmed rule is evaluated on each simulated closing price, once per symbol. */
const ruleText=(op,p)=>op===0?'收盘价 ≤ '+usd(p):op===1?'收盘价 ≥ '+usd(p):'单日涨跌幅绝对值 ≥ '+p+'%';
const validAlert = (id,op,p) => names.includes(id) && [0,1,2].includes(op) &&
 Number.isFinite(p) && p>=.01 && p<=(op===2?100:1000000) && round2(p)===p;

function parseRule(text,ids){
 if(!/提醒|通知|盯住|推送|告诉我|预警|跟踪/.test(text) || /毛利|仓位|营收|同比|单股上限/.test(text))return;
 const condition=/(波动|涨跌(?:幅|波动)?|不高于|不低于|跌至|低于|跌到|跌破|降到|下穿|≤|<=?|高于|突破|涨到|涨至|升至|上穿|达到|超过|≥|>=?)/;
 const match=condition.exec(text);
 if(!match && !ids.length && !/价格|股价/.test(text))return;
 if(ids.length!==1)return {error:'请一次指定一只演示标的，例如「苹果波动 0.8% 提醒我」。'};
 const error='请填写完整的正数价格或 0.01% 至 100% 的波动幅度，最多两位小数。';
 if(!match)return {error};
 const key=match[1];
 const op=/波动|涨跌/.test(key)?2:/^(不高于|跌至|低于|跌到|跌破|降到|下穿|≤|<=?)$/.test(key)?0:1;
 const tail=text.slice(match.index+key.length);
 const amount=tail.match(/^\s*(?:幅度|绝对值)?\s*(?:达到|超过|大于|高于|≥|>=?)?\s*([$＄]?)\s*([+-]?\d+(?:\.\d+)?)\s*([%％]?)/);
 if(!amount || (op===2?amount[1]:amount[3]))return {error};
 // Do not truncate decimals, exponent notation or a second condition.
 const rest=tail.slice(amount[0].length);
 if(/[\d%％]/.test(rest) || /\.\d{3}/.test(amount[2]))return {error};
 const p=op===2?Math.abs(Number(amount[2])):Number(amount[2]);
 return validAlert(ids[0],op,p)?{id:ids[0],op,p}:{error};
}

// The tape, order book and chat links share the same numeric instrument IDs.
// Keep completed observations when a condition is replaced or removed.
function replaceAlert(id, next){
 if(!names.includes(id) || (next && !validAlert(id,next.op,next.p)))return false;
 const prior=book.alerts[id];
 if(prior?.done) (book.alertHistory??=[]).unshift(prior);
 if(next)book.alerts[id]={id,op:next.op,p:next.p};
 else delete book.alerts[id];
 return true;
}
function editAlert(id,op,p){
 if(!names.includes(id) || (op!==undefined && !validAlert(id,op,p)))return toast('请重新选择标的与提醒条件');
 if(S.hidden)return modal('Zen 隐私模式','<p>请先退出隐私模式，再核对行情提醒。</p>'+end('退出 Zen','mask'));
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
 const history=book.alertHistory||[];
 const past=history.length?'<details class="pastAlerts"><summary>已归档的触发记录 · '+history.length+'</summary>'+history.map(a=>'<p>'+holdings[a.id][0]+'　'+(S.hidden?'金额已隐藏':esc(a.done)+'　'+ruleText(a.op,a.p))+'</p>').join('')+'</details>':'';
 return `<section class="block alertList"><div class="sp">${panelHead('模拟行情提醒')}${btn('addAlert','新增','plain sm','plus')}</div>`+(alerts.length?alerts.map(a=>`<button class="row wfull" data-go="alert:${a.id}">${logo(holdings[a.id][2])}<span class="grow"><b>${holdings[a.id][0]} · ${a.done?'已触发':'跟踪中'}</b><small>${ruleText(a.op,a.p)}</small>${a.done&&!S.hidden?`<small>${esc(a.done)}</small>`:''}</span>${I('chevron-right')}</button>`).join(''):'<p>选择标的，模拟跟踪价格或单日波动。</p>')+past+'</section>'
}
function checkAlerts(){
 let count=0;
 for(const a of Object.values(book.alerts)){
  if(a.done)continue;
  const {id,op,p}=a,c=quote(id).c,rate=tapeDelta(id);
  if(op===0?c<=p:op===1?c>=p:Math.abs(rate)+1e-9>=p){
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
  if(!replaceAlert(n,{op:Number($('#ruleOp').value),p:$('#ruleVal').valueAsNumber}))return true;
  Debates.track(n,book.alerts[n]);const condition=ruleText(book.alerts[n].op,book.alerts[n].p);
  if(view==='channels'&&room().linked)room().messages.push({title:'已记录 · '+holdings[n][0],body:condition+'。下一模拟交易日起检查。',jump:'trade:'+n,label:'打开行情，手动推进一天'});
  sync('已添加至跟踪计划 · '+condition);break}
 case 'deleteAlert':if(replaceAlert(n,null)){Debates.remove(n);sync('已移除行情提醒')}break;
 case 'chartReply':S.quoteId=n;act('ask:7');break;
 default:return false
 }
 return true
}
