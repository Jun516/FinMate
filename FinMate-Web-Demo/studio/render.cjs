const fs=require('fs'),path=require('path'),{pathToFileURL}=require('url');
const {readFileSync:read,writeFileSync:write}=fs;
const repo=path.resolve(__dirname,'../../Folio-Personal/opendot/web');
const use=n=>require(path.join(repo,'node_modules',n));
const sharp=use('sharp'),lucide=use('lucide-react'),{chromium}=use('playwright-core');
process.chdir(__dirname);
const src=f=>read(f,'utf8');
const symbols=JSON.parse(src('source/symbols.json'));
const a=symbols;
a.mark=a.mark.replace('#3559F5','#0C695B').replace('#1E40D7','#074c42').replace('#5882FF','#1b9279').replace('#22b99a','#f17340');
a.avatar=a.avatar.replace('#d8e6fe','#dbe8dc').replace('#4868cc','#114c45').replaceAll('#233654','#293d38');
const ico=key=>{
 const name=key.split('-').map(s=>s[0].toUpperCase()+s.slice(1)).join('');
 if(!lucide[name]) throw Error(key)
 const node=lucide[name].render({},null).props.iconNode;
 return '<svg class="ic" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round">'+node.map(([t,attr])=>'<'+t+' '+Object.keys(attr).filter(a=>a!=='key').map(a=>a+'="'+attr[a]+'"').join(' ')+'/>').join('')+'</svg>';
};
for(const name of src('icons.txt').trim().split(/\s+/))a[name]=ico(name);
a.moon=ico('moon');
a['chart-candlestick']='<svg class="ic" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round"><path d="M5 5v3m0 8v4M12 2v3m0 7v4M19 6v4m0 8v4"/><rect x="3" y="8" width="4" height="8" rx=".8"/><rect x="10" y="5" width="4" height="7" rx=".8"/><rect x="17" y="10" width="4" height="8" rx=".8"/></svg>';
Object.assign(a,JSON.parse(src('source/providers.json')));
const vendor=(pkg,f)=>src(path.join(repo,'node_modules',pkg,f));
const css=['styles.css','pro.css',path.join(repo,'src/finmate/theme.css'),'extensions.css','wealth.css','debates.css','calendar.css'].map(src).join('\n');
const js=['demo.js','market.js','insights.js','channels.js','alerts.js','runtime.js','charting.js','extensions.js','debates.js','calendar.js'].map(src)
  .concat(require('./wealth-bundle.cjs'),'render(); Schedule.init();').join('\n;\n');
async function photo(name){return 'url("data:image/webp;base64,'+(await sharp('source/'+name+'.png').webp({quality:94,effort:5}).toBuffer()).toString('base64')+'")'}
const result=path.resolve('../site/index.html');
const license=['lucide-react','lightweight-charts','papaparse'].map(pkg=>pkg+'\n'+vendor(pkg,'LICENSE')).join('\n');
const script=code=>'<script>'+code.replace(/<\/script/gi,'<\\/script')+'</script>';
const libs=script(vendor('lightweight-charts','dist/lightweight-charts.standalone.production.js'))+script(vendor('papaparse','papaparse.min.js'));
const pages=['today','ask','research','portfolio','plans','market','channels','compare','review','qq'];
(async()=>{
const html='<!doctype html><html lang="zh-CN" class="fm-ui"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1.0"><meta name="theme-color" content="#09594b"><meta http-equiv="Content-Security-Policy" content="default-src \'none\'; img-src data: blob:; script-src \'unsafe-inline\'; style-src \'unsafe-inline\'; connect-src \'none\'; base-uri \'none\'; form-action \'none\'"><title>FinMate · 个人投资助手</title><link rel="icon" href="data:image/svg+xml,'+encodeURIComponent(a.mark.replace('class="mark"','xmlns="http://www.w3.org/2000/svg"'))+'"><!-- '+license.replaceAll('-->','-- >')+' -->\n<style>:root{--alps:'+await photo('alps')+';--chip:'+await photo('silicon')+'}'+css+'</style></head><body><div id="root"></div><dialog id="popup" class="fmModal"></dialog><div id="toast" role="status"></div>'+libs+script('const symbols='+JSON.stringify(a)+';\n'+js)+'\n</body></html>';
write(result,html);
if(process.argv.includes('pack'))return;
const browser=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true,args:['--disable-background-networking','--disable-sync','--disable-extensions','--no-first-run']});
try{
const fin=process.argv.includes('full'),mobile=process.argv.includes('phone');
const w=mobile?420:1560,h=mobile?906:1000;
const page=await browser.newPage({viewport:{width:w,height:h},deviceScaleFactor:fin?2:1,locale:'zh-CN'});
page.on('pageerror',err=>console.log('PAGE',err.message,err.stack));page.on('console',msg=>{if(msg.type()==='error')console.error(msg.text())});
await page.route('**/*',r=>r.request().url().startsWith('file:')?r.continue():r.abort());
let chosen=pages.filter(p=>process.argv.includes(p)); if(!chosen.length)chosen=pages;
for(const id of chosen){
const filename=(mobile?'m':'')+(pages.indexOf(id)+1)+'-'+id;
const route=({compare:'ask',review:'ask',qq:'channels'})[id]||id;
await page.goto('about:blank');
await page.goto(pathToFileURL(result).href+'#'+route);
await page.waitForFunction(n=>document.body.dataset.view===n,route,{timeout:3000});
if(id==='compare')await page.evaluate(()=>act('ask:2'));
if(id==='review'||id==='qq')await page.evaluate(id=>{
 if(id==='qq'){
  act('connect:1');act('pairNext');act('pairNext');
  directMessage('苹果波动 0.8% 提醒我');act('ruleDraft:3,2,0.8');act('setAlert:3')
 }
 selectTicker(3);book.qty=24;act('previewK');act('executeK');
 if(id==='review'){selectTicker(4);book.qty=16;act('previewK');act('executeK')}
 act('nextDay');
 if(id==='review')act('ask:6');
},id);
if(id==='plans') {await page.locator('[data-go="simulate"]').click({timeout:3500});await page.mouse.move(0,0);await page.evaluate(()=>scrollTo(0,0));}
await page.evaluate(async()=>{document.querySelector('#toast').classList.remove('visible');await document.fonts.ready;await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)))});
await page.waitForTimeout(255);
console.log(filename,await page.evaluate(()=>[document.body.scrollWidth,document.body.scrollHeight,Array.from(document.querySelectorAll('h1,.block,.heroBand,.endmark')).map(b=>b.className+':'+Math.round(b.getBoundingClientRect().bottom)).join(' ')]));
await page.screenshot({path:filename+'.png',scale:'css',animations:'disabled'});
if(fin&&mobile){await page.setViewportSize({width:w,height:await page.evaluate(()=>document.body.scrollHeight)});await page.evaluate(()=>scrollTo(0,0));await page.waitForTimeout(90)}
if(fin&&!mobile&&id==='market'){await page.setViewportSize({width:w,height:await page.evaluate(()=>document.body.scrollHeight+24)});await page.waitForTimeout(70)}
if(fin)await page.screenshot({path:'../images/'+filename+'.png',scale:'device',animations:'disabled'});if(fin&&(mobile||id==='market'))await page.setViewportSize({width:w,height:h});
}
}finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
