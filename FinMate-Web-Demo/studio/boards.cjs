const path=require('path'),{pathToFileURL}=require('url'),fs=require('fs')
const {chromium}=require(path.resolve(__dirname,'../../Folio-Personal/opendot/web/node_modules/playwright-core'))
process.chdir(__dirname)
;(async()=>{
 const browser=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true,args:['--disable-background-networking','--disable-sync','--disable-extensions','--no-first-run']})
 try {
 for(const mobile of [false,true]){
 const pages=mobile?['1-today','8-compare','6-market','7-channels','9-review']:['6-market','8-compare','10-qq','9-review'];
 const titles=mobile?['今日简报','持仓对比','行情与模拟交易','个人助手渠道','模拟账户复盘']:['行情与模拟交易','投资助手 · 双股对比','QQ 私聊 · 提醒与成交','模拟账户复盘'];
 const page=await browser.newPage({viewport:{width:mobile?1780:1692,height:mobile?1225:1196},deviceScaleFactor:2})
 const html='<!doctype html><html lang="zh-CN"><meta charset="utf-8"><style>*{box-sizing:border-box}html{background:#f1f3ed;font-family:Segoe UI,Noto Sans SC,sans-serif;color:#133c33}body{margin:0;padding:34px 46px 42px;display:grid;grid-template-columns:'+ (mobile?'repeat(5,1fr);gap:26px':'repeat(2,1fr);gap:27px 34px')+'}h2{font-size:'+(mobile?19:22)+'px;font-weight:640;line-height:30px;display:flex;align-items:center;margin:0 0 15px 3px;gap:12px}small{font-size:14px;letter-spacing:1.5px;font-weight:670;color:#168369}img{display:block;max-width:100%;height:auto;width:100%;object-fit:cover;object-position:top;height:'+(mobile?'auto':'510px')+';border-radius:'+(mobile?22:14)+'px;box-shadow:0 0 0 1px #102e2110,0 7px 19px #1528130c,0 15px 35px #223c2e07}figure{margin:0;min-width:0}</style><body>'+
 pages.map((f,i)=>'<figure><h2><small>0'+(i+1)+'</small>'+titles[i]+'</h2><img src="'+pathToFileURL(path.resolve('../images/'+(mobile?'m':'')+f+'.png')).href+'"></figure>').join('')+'</body></html>'
 const fn=mobile?'Mobile':'Desktop'
 fs.writeFileSync(fn+'.html',html)
 await page.goto(pathToFileURL(path.resolve(fn+'.html')).href)
 await page.evaluate(()=>Promise.all([...document.images].map(im=>im.decode())))
 let height=await page.evaluate(()=>document.body.offsetHeight)
 await page.setViewportSize({width:mobile?1780:1692,height})
 await page.screenshot({path:'../FinMate-'+fn+'.png'})
 await page.screenshot({path:fn+'.png',scale:'css'})
 await page.close()
 }
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
