import { useEffect, useState } from 'react';
import { Bell, Copy, KeyRound, Lock, Smartphone } from 'lucide-react';
import { type Linked, type Call, type State, stamp } from './data';

interface Base { call:Call; busy:boolean }
function CopyValue({text}:{text:string}) {
  const [message,set] = useState('复制');
  return <div className="inv-secret"><code>{text}</code><button onClick={() => {
    if (!navigator.clipboard) { set('请手动复制'); return; }
    void navigator.clipboard.writeText(text).then(() => set('已复制')).catch(() => set('请手动复制'));
  }}><Copy size={14}/>{message}</button></div>;
}
export function Pairing({state,busy,call}:{state:Extract<State,{paired:false}>} & Base) {
  const [chosen,select] = useState('');
  const [value,show] = useState<{code:string;expires:number}>();
  const [now,tick] = useState(Date.now());
  const workspace = chosen || state.workspaces[0]?.jid;
  useEffect(() => {
    if (!value) return;
    const id = window.setInterval(() => {
      const at = Date.now();
      tick(at);
      if (value.expires <= at) show(undefined);
    },1000);
    return () => clearInterval(id);
  },[value]);
  return <section className="inv-panel inv-stack inv-pair">
    <Smartphone size={25}/><h2>连接 FinMate 桌面端</h2>
    {state.bindingLost ? <>
      <p>原工作区已不可用。撤销旧连接会移除这个账号的收件箱、提醒和只读授权。</p>
      <button disabled={busy} onClick={() => void call('/revoke',{},'已撤销原连接')}>撤销原连接</button>
    </> : <>
      <p>选择本人工作区，然后在同一台电脑的 FinMate 桌面端中打开“投研助手 → 偏好与连接”，输入配对码。</p>
      <label>个人工作区<select disabled={busy || !!value} value={workspace} onChange={e => select(e.target.value)}>
        {state.workspaces.map(w => <option key={w.jid} value={w.jid}>{w.name}{w.home ? ' · 个人' : ''}</option>)}
      </select></label>
      {!workspace && <p>请先在网页端创建个人工作区。</p>}
      {value && <>
        <CopyValue text={value.code.match(/.{4}/g)!.join('-')}/>
        <small>配对码仅可使用一次，还剩 {Math.max(0,Math.ceil((value.expires-now)/1000))} 秒。请勿发送给他人。</small>
      </>}
      <div className="inv-line">
        <button className="inv-cta" disabled={busy || !workspace} onClick={async () => {
          const next = await call<{code:string;expires:number}>('/code',{ workspace });
          if (next) { tick(Date.now()); show(next); }
        }}><KeyRound size={16}/>{value ? '重新生成' : '生成一次性配对码'}</button>
        {value && <button disabled={busy} onClick={async () => {
          if (await call('/cancel-code',{})) show(undefined);
        }}>作废</button>}
      </div>
    </>}
    <small>内容只在你的投研收件箱展示。配对不会把记录发送到工作区会话、群聊或模型。</small>
  </section>;
}
export function Connections({state,busy,call}:{state:Linked} & Base) {
  const [chosen,select] = useState<string>();
  const [revoke,confirm] = useState(false);
  const [token,display] = useState('');
  const [showAccess,open] = useState(false);
  const jid = chosen ?? state.route ?? '';
  useEffect(() => {
    if (!token) return;
    const handle = window.setTimeout(() => display(''),60000);
    return () => clearTimeout(handle);
  },[token]);
  return <div className="inv-stack">
    <div className="inv-panel inv-stack">
      <h2><Bell size={17}/>私聊提醒</h2>
      <p>开启后只发送通用提示。请确认下方会话的另一端是你本人。投递遵循桌面端上次同步的静默时段和每日上限。</p>
      <select aria-label="提醒渠道" value={jid} onChange={e => select(e.target.value)}>
        <option value="">仅保留在收件箱</option>
        {state.destinations.map(d => <option key={d.jid} value={d.jid}>{d.name}{d.available ? '' : ' · 离线'}</option>)}
      </select>
      {!state.destinations.length && <small>尚无可用私聊。请先在 FinMate 的渠道设置中连接个人账号并建立单聊会话。</small>}
      {state.routeLost && <small>此前的渠道绑定已变更，请重新选择。</small>}
      <div><button disabled={busy || jid === (state.route ?? '')} className="inv-cta" onClick={async () => {
        if (await call('/route',{jid:jid || null},'已更新提醒渠道')) select(undefined);
      }}>{jid ? '确认这是我的私聊并启用' : '保存'}</button></div>
    </div>
    <div className="inv-panel inv-stack">
      <h2><KeyRound size={17}/>只读 MCP · {state.mcp ? '已授权' : '未授权'}</h2>
      <p>仅供本机支持 MCP 的客户端使用。持有令牌的程序可查询授权快照。网页查询无需令牌。</p>
      {state.canQuery ? <>
        <div className="inv-line"><button disabled={busy} onClick={() => open(!showAccess)}>{state.mcp ? '更换授权' : '管理访问'}</button>
          {state.mcp && <button disabled={busy} onClick={async () => {
            if (await call('/access',{enabled:false},'已撤销授权')) { display('');open(false); }
          }}>撤销令牌</button>}</div>
        {showAccess && <div className="inv-info inv-stack"><p>新令牌生成后旧令牌立即失效。请勿粘贴至聊天窗口或提交到代码仓库。</p>
          <button disabled={busy} onClick={async () => {
            const result = await call<{token:string}>('/access',{enabled:true});
            if (result) { display(result.token);open(false); }
          }}>生成仅可查看一次的令牌</button></div>}
        {token && state.mcp && <><CopyValue text={token}/><small>一分钟后隐藏。请安全存入本机客户端的 FOLIO_READ_TOKEN。</small></>}
      </> : <small>请先在桌面端允许结构化查询。</small>}
    </div>
    <div className="inv-panel inv-stack">
      <h2><Lock size={17}/>管理配对</h2>
      <p>{state.workspaces.find(x => x.jid === state.workspace)?.name} · 配对于 {stamp(state.pairedAt)}</p>
      <div className="inv-line"><button disabled={busy} onClick={() => confirm(!revoke)}>{revoke ? '取消' : '撤销配对'}</button>
        {revoke && <button className="inv-danger" disabled={busy} onClick={() => void call('/revoke',{},'已撤销配对')}>确认删除远端记录</button>}</div>
      <small>撤销后清除本收件箱内容、排队操作、延期提醒与只读授权。桌面原始记录不变，已发送的外部消息无法撤回。</small>
    </div>
  </div>;
}
