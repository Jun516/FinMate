// One browser-local snapshot keeps ledger, research and clock on the same simulated day.
const demoKey = 'finmate.demo.v3';
const demoModules = new Map();
let storedDemo = {}, storageOK = true, restarting = false;
try {
  storedDemo = JSON.parse(localStorage.getItem(demoKey) || '{}') || {};
} catch { storageOK = false; }
function demoStore(key, defaults) {
  const obj = {...defaults, ...storedDemo[key]};
  demoModules.set(key, obj);
  return obj;
}
function restoreDemo() {
  if (!storedDemo.book || !storedDemo.chat || !storedDemo.state) return;
  const { book: b, chat: c, state: s } = storedDemo;
  if (!names.includes(b.id) || !Number.isInteger(b.day) || b.day<0 || b.day>forwardDays ||
      !Array.isArray(b.orders) || c.rooms?.length!==services.length || !Array.isArray(s.drops)) return;
  book = {...newBook(), ...b};
  // Rebuild numeric keys from the canonical ID on each saved alert.
  const validRecord=a=>a&&validAlert(a.id,a.op,a.p);
  book.alerts = Object.fromEntries(Object.values(book.alerts||{})
    .filter(validRecord).map(a=>[a.id,a]));
  book.alertHistory = Array.isArray(b.alertHistory)
    ? b.alertHistory.filter(a=>validRecord(a)&&a.done) : [];
  chat = {...initChat(), ...c};
  S = {...baseState(), ...s};
}
function saveDemo() {
  if(restarting) return false;
  try {
    const value = Object.fromEntries(demoModules);
    // An unsent message and incomplete pairing steps never need to survive a reload.
    value.chat = {...chat, step:0};
    value.state = {...S, draft:''};
    value.book = book;
    localStorage.setItem(demoKey, JSON.stringify(value));
    storageOK = true;
    return true;
  } catch {
    if(storageOK) toast('浏览器未能保存记录，本次操作仅在当前页面生效');
    storageOK = false;
    return false;
  }
}
function resetDemo() {
  restarting = true;
  try { localStorage.removeItem(demoKey); } catch {}
  history.replaceState(null,'','#today');
  location.reload();
}
window.addEventListener('pagehide',saveDemo);
restoreDemo();
