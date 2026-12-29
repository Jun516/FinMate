// Local installation and launch only. No evaluation or test commands.
import { spawn } from 'node:child_process'
import { createHash, randomBytes } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs'
import { dirname, join, delimiter, resolve } from 'node:path'
import { createRequire } from 'node:module'
import { fileURLToPath } from 'node:url'
import { npmActivity, stages, toolSizes } from './install-progress.mjs'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const tools = join(root, 'toolchain')
const stateDir = join(root, '.runtime')
const folio = join(root, 'folio')
const desktop = join(folio, 'apps', 'electron')
const inbox = join(root, 'opendot')
const web = join(inbox, 'web')
const runner = join(inbox, 'container', 'agent-runner')
const windows = process.platform === 'win32'
const action = process.argv[2] || 'start'
const unified = ['start','desktop','inbox'].includes(action)
const wantsDesk = unified || ['setup','build','legacy-desktop'].includes(action)
const wantsWeb = unified || ['setup','build','legacy-inbox'].includes(action)
const launchKey = randomBytes(32).toString('hex')
const npm = process.env.npm_execpath || join(dirname(process.execPath),'node_modules','npm','bin','npm-cli.js')
const runtime = join(tools, 'node_modules', 'node', 'bin', windows ? 'node.exe' : 'node')
const requireDesk = createRequire(join(desktop,'package.json'))
const jobs = new Set()
const environment = { ...process.env }
// MCP credentials belong only to the local FinMate HTTP service. Keep them out
// of package managers, the Electron model runtime, and agent child processes.
const mcpEnvironment = {}
for (const key of Object.keys(environment)) {
  if (/^FINMATE_MCP_(SERVERS|SECRET_.*)$/i.test(key)) {
    mcpEnvironment[key] = environment[key]
    delete environment[key]
  }
}
let stopping = false
const official = process.env.FOLIO_DOWNLOAD_SOURCE === 'official'
const registry = official ? 'https://registry.npmjs.org/' : 'https://registry.npmmirror.com/'
const installFlags = ['--no-audit','--no-fund','--include=dev','--include=optional',
  '--prefer-offline','--no-progress','--loglevel=http','--foreground-scripts',
  '--fetch-retries=3','--fetch-retry-mintimeout=2000','--fetch-retry-maxtimeout=15000',
  '--replace-registry-host=npmjs',`--registry=${registry}`]

function installerEnvironment() {
  const env = { ...environment }
  // Do not redirect a user-level Bun registry token to another host.
  for (const key of Object.keys(env)) {
    if (/^(?:npm_config_registry|bun_config_registry|bun_config_token|folio_read_token|electron_run_as_node|electron_skip_binary_download)$/i.test(key)) delete env[key]
  }
  env.npm_config_registry = registry
  env.BUN_CONFIG_REGISTRY = registry
  if (!official) env.npm_config_disturl = 'https://npmmirror.com/mirrors/node/'
  return env
}

function run(binary,args,cwd,extra={},activity,installing=false) {
  if (stopping) return Promise.reject(new Error('已停止启动流程。'))
  return new Promise((ok,fail) => {
    const env = installing ? installerEnvironment() : environment
    // Electron needs a visible first window on Windows. Only hide background tools.
    const child = spawn(binary,args,{cwd,env:{...env,...extra},
      stdio:activity ? ['inherit','inherit','pipe'] : 'inherit',shell:false,windowsHide:cwd !== desktop})
    if (activity) activity.watch(child.stderr)
    jobs.add(child)
    child.once('error',error => { jobs.delete(child);fail(error) })
    child.once('close',(code,signal) => {
      jobs.delete(child)
      if (stopping || code === 0) ok()
      else fail(new Error(`进程已退出（${signal ?? code}），请查看上方错误。`))
    })
  })
}
function packageBinary(name) {
  const folder = join(tools,'node_modules',name)
  const meta = JSON.parse(readFileSync(join(folder,'package.json'),'utf8'))
  const bin = typeof meta.bin === 'string' ? meta.bin : meta.bin?.[name]
  const path = [bin, 'bin/'+name+(windows?'.exe':''), 'bin/'+name].filter(Boolean)
    .map(x => resolve(folder,x)).find(x => existsSync(x) && (!windows || x.endsWith('.exe')))
  if (!path) throw new Error(`找不到本地 ${name} 可执行文件，请重新运行 npm run setup。`)
  return path
}
const npmAt = (cwd,...args) => run(runtime,[npm,...args],cwd)
function electronPackage() {
  try { return dirname(requireDesk.resolve('electron/package.json')) } catch { return null }
}
function electronExecutable() {
  const dir = electronPackage()
  if (!dir) return null
  try {
    const version = JSON.parse(readFileSync(join(dir,'package.json'),'utf8')).version
    if (readFileSync(join(dir,'dist','version'),'utf8').trim().replace(/^v/,'') !== version) return null
    const relative = readFileSync(join(dir,'path.txt'),'utf8').trim()
    if (!relative || (windows && relative !== 'electron.exe')) return null
    const exe = join(dir,'dist',relative)
    return statSync(exe).isFile() ? exe : null
  } catch { return null }
}
function useTools(bun) {
  const key = Object.keys(environment).find(k=>k.toLowerCase()==='path') ?? 'PATH'
  const search = [dirname(runtime),...(bun ? [dirname(bun)] : []),environment[key]].filter(Boolean).join(delimiter)
  for (const k of Object.keys(environment)) if (k.toLowerCase()==='path') delete environment[k]
  environment.PATH = search
  environment.npm_node_execpath = runtime
  delete environment.ELECTRON_RUN_AS_NODE
  delete environment.ELECTRON_SKIP_BINARY_DOWNLOAD
  delete environment.FOLIO_READ_TOKEN
}
function stamp(key) {
  if (!key.endsWith('-build') || key==='runner-build') return 'ready'
  const hash=createHash('sha256').update('finmate-unified-1')
  const paths=key==='desktop-build'?['folio/apps/electron/src/main/index.ts','folio/apps/electron/src/main/finmate.ts','folio/apps/electron/src/main/kernelHost.ts']:
    key==='web-build'?['opendot/web/src/App.tsx','opendot/web/src/pages/LoginPage.tsx','opendot/web/src/components/auth/AuthGuard.tsx','opendot/web/src/pages/SetupPage.tsx','opendot/web/src/pages/SetupChannelsPage.tsx','opendot/web/src/pages/SetupProvidersPage.tsx','opendot/web/src/finmate']:
    ['opendot/src/web.ts','opendot/src/folio/store.ts','opendot/src/folio/mcp.ts','opendot/src/index.ts','opendot/src/im-command-utils.ts','opendot/src/finmate']
  for(const name of paths) {
    const p=join(root,name)
    const files=statSync(p).isDirectory()?readdirSync(p).sort().map(f=>join(p,f)):[p]
    for(const f of files) if(statSync(f).isFile())hash.update(readFileSync(f))
  }
  return hash.digest('hex')
}
function installed(key) {
  try { return readFileSync(join(stateDir,key+'.state'),'utf8') === stamp(key) } catch { return false }
}
async function prepare(key, work) {
  mkdirSync(stateDir, {recursive:true})
  const mark = join(stateDir,key+'.state')
  // A later session may resume after setup, before the first build.
  if (!key.endsWith('-build')) writeFileSync(join(stateDir,key+'-build.state'),'pending')
  writeFileSync(mark,'pending')
  await work()
  if (stopping) throw new Error('已停止启动流程。')
  writeFileSync(mark,stamp(key))
}
async function installDesk(bun) {
  // Isolate Electron's GitHub download from Bun's other lifecycle scripts.
  await run(bun,['install','--registry',registry],folio,{ELECTRON_SKIP_BINARY_DOWNLOAD:'1'},null,true)
  if (!electronPackage()) throw new Error('Electron 依赖未安装完成。')
}
async function installElectron() {
  const dir = electronPackage()
  if (!dir) throw new Error('未找到 FinMate 的 Electron 依赖。')
  await run(runtime,[join(root,'scripts','download-electron.mjs'),dir,join(stateDir,'electron-cache')],dir,{},null,true)
  if (!electronExecutable()) throw new Error('Electron 运行文件未安装完成。')
}
// better-sqlite3's native add-on is a release asset, not part of the npm
// tarball. prebuild-install 7 reads these package-specific settings.
async function sqliteInstallEnv() {
  const host = 'https://registry.npmmirror.com/-/binary/better-sqlite3'
  const env = official ? {} : {npm_config_better_sqlite3_binary_host_mirror:host}
  if (!windows || process.arch !== 'x64') return env
  const version = JSON.parse(readFileSync(join(inbox,'package-lock.json'),'utf8'))
    .packages?.['node_modules/better-sqlite3']?.version
  const nodeVersion = JSON.parse(readFileSync(join(tools,'node_modules/node/package.json'),'utf8')).version
  if (version !== '12.11.1' || !nodeVersion.startsWith('24.')) return env

  // https://github.com/WiseLibs/better-sqlite3/releases/expanded_assets/v12.11.1
  const sha = '4ee5e653174d6ddd301605d351798cdae2613da06c4f37ecdce263021fcf1255'
  const name = `better-sqlite3-v${version}-node-v137-win32-x64.tar.gz`
  const folder = join(stateDir,'prebuilds')
  const target = join(folder,name)
  const matches = data => createHash('sha256').update(data).digest('hex') === sha
  if (!existsSync(target) || !matches(readFileSync(target))) {
    const source = official ? 'https://github.com/WiseLibs/better-sqlite3/releases/download' : host
    const url = `${source}/v${version}/${name}`
    console.log(`  获取 SQLite 预编译包 · ${new URL(url).hostname} · Node 24 / Windows x64`)
    for (let attempt=1; attempt<=3; attempt++) {
      if (stopping) throw new Error('已中断')
      try {
        const response = await fetch(url,{signal:AbortSignal.timeout(45000)})
        if (!response.ok) throw new Error(`HTTP ${response.status}`)
        const data = new Uint8Array(await response.arrayBuffer())
        if (!matches(data)) throw new Error('SHA-256 校验失败')
        mkdirSync(folder,{recursive:true})
        writeFileSync(target,data)
        break
      } catch (error) {
        if (attempt === 3) throw new Error(`SQLite 运行包下载失败 · ${error.message}。请检查网络或切换下载源。`)
        console.warn(`  SQLite 运行包 · ${error.message} · 第 ${attempt+1}/3 次尝试`)
      }
    }
  }
  console.log('  SQLite 运行包已通过 SHA-256 校验 · 使用项目本地缓存')
  return {...env,npm_config_better_sqlite3_local_prebuilds:folder}
}
function installNpm(step, label, cwd, required, toolchain=false) {
  if (!required) return step(label)
  const activity = npmActivity()
  return step(label, async () => {
    const nativeEnv = cwd === inbox ? await sqliteInstallEnv() : {}
    await run(toolchain ? process.execPath : runtime,[npm,'install',...installFlags],cwd,
      {ELECTRON_SKIP_BINARY_DOWNLOAD:'1',...nativeEnv},activity,true)
    if (cwd === inbox && nativeEnv.npm_config_better_sqlite3_local_prebuilds &&
        !existsSync(join(inbox,'node_modules/better-sqlite3/build/Release/better_sqlite3.node'))) {
      throw new Error('SQLite 运行包未解压，请检查 npm 是否禁用了依赖安装脚本。')
    }
    console.log('  '+activity.summary())
  }, () => [activity.summary(),toolchain && toolSizes(tools)].filter(Boolean).join(' · '))
}
const present = paths => paths.every(file=>existsSync(file))
const deskFiles = ['dist/renderer/index.html','src/main/index.js','src/preload/index.cjs'].map(x=>join(desktop,x))
const inboxParts = [
  {key:'server',label:'FinMate 网页服务',cwd:inbox,dependency:'better-sqlite3',outputs:['dist/index.js','dist/folio/mcp.js']},
  {key:'web',label:'FinMate 网页端',cwd:web,dependency:'vite',outputs:['dist/index.html']},
  {key:'runner',label:'FinMate Agent Runner',cwd:runner,dependency:'typescript',outputs:['dist/pi-index.js']},
]
function toolsReady() {
  try {
    const bun = packageBinary('bun')
    return statSync(runtime).size > 1_000_000 && statSync(bun).size > 1_000_000
  } catch { return false }
}
function shutdown() {
  if (stopping) return
  stopping = true
  for (const child of jobs) if (!child.killed) child.kill('SIGTERM')
}
process.on('SIGINT',shutdown)
process.on('SIGTERM',shutdown)

async function main() {
  if (action === 'mcp') {
    if (!existsSync(runtime) || !existsSync(join(inbox,'dist/folio/mcp.js'))) throw new Error('请先完成 FinMate 安装与构建。')
    await run(runtime,['dist/folio/mcp.js'],inbox)
    return
  }
  if (!wantsDesk && !wantsWeb) throw new Error('未识别的启动方式。')
  if (!existsSync(npm)) throw new Error('请从项目根目录使用 npm start 或 npm run desktop。')
  const setupOnly = action === 'setup'
  const fresh = setupOnly && !process.argv.includes('--resume')
  const total = 1 + (wantsDesk ? (setupOnly ? 2 : 3) : 0) + (wantsWeb ? inboxParts.length * (setupOnly ? 1 : 2) : 0)
  const step = stages(total, () => stopping)
  console.log(`FinMate · ${official ? '官方源' : '国内镜像'} · ${registry}`)
  console.log('方括号显示准备阶段序号，文件百分比只对应当前下载。')
  const newTools = !toolsReady()
  await installNpm(step,'项目工具 Node 24 和 Bun',tools,fresh || newTools,true)
  if (!toolsReady()) throw new Error('本地 Node 或 Bun 文件不完整，请运行 npm.cmd run setup。')
  const bun = wantsDesk ? packageBinary('bun') : undefined
  useTools(bun)
  const deskSetup = wantsDesk && (fresh || newTools || !installed('desktop') || !electronPackage() ||
    !existsSync(join(desktop,'node_modules/vite/package.json')))
  if (wantsDesk) {
    await step('FinMate 投研引擎依赖',deskSetup ? () => prepare('desktop',() => installDesk(bun)) : null)
    await step('Electron 桌面运行包',electronExecutable() ? null : installElectron,false)
  }
  if (wantsWeb) for (const part of inboxParts) {
    const {key,label,cwd,dependency} = part
    const needed = fresh || newTools || !installed(key) || !existsSync(join(cwd,'node_modules',dependency,'package.json')) ||
      (key === 'server' && windows && process.arch === 'x64' && !existsSync(join(cwd,'node_modules/better-sqlite3/build/Release/better_sqlite3.node')))
    if (needed) {
      await prepare(key,() => installNpm(step,label+'依赖',cwd,true))
    } else await step(label+'依赖')
  }
  if (setupOnly || stopping) return
  if (wantsDesk) {
    const rebuild = deskSetup || action === 'build' || !present(deskFiles) || !installed('desktop-build')
    await step('构建 FinMate 投研引擎',rebuild ?
      () => prepare('desktop-build',() => run(bun,['run','build:electron'],folio)) : null)
  }
  if (wantsWeb) for (const {key,label,cwd,outputs} of inboxParts) {
    const rebuild = action === 'build' || !installed(key+'-build') ||
      !present(outputs.map(x=>join(cwd,x)))
    await step('构建 '+label,rebuild ?
      () => prepare(key+'-build',() => npmAt(cwd,'run','build')) : null)
  }
  if (action === 'build' || stopping) return
  console.log('准备完成，正在启动…')
  const port = Number(process.env.WEB_PORT || 3000)
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('WEB_PORT 必须在 1 到 65535 之间。')
  const pi = process.argv.includes('--pi') || process.env.FINAGENT_AGENT_PROVIDER === 'pi-runtime'
  const active = []
  if (wantsWeb) {
    console.log(`FinMate · http://127.0.0.1:${port}/${unified?'finmate':'investment'}`)
    console.log(unified?'统一模式准备好后自动打开工作台。按 Ctrl+C 结束服务。':'已选择旧版独立网页服务。按 Ctrl+C 结束。')
    active.push(run(runtime,['dist/index.js'],inbox,{
      ...(unified ? mcpEnvironment : {}),
      WEB_PORT:String(port),FOLIO_WEB_HOST:unified?'127.0.0.1':process.env.FOLIO_WEB_HOST || '127.0.0.1',
      FINMATE_SESSION:unified?launchKey:'',
      MINICLAW_DEMO_OPEN:'false',
    }).catch(e => { console.error('FinMate 网页服务启动失败。',e.message);process.exitCode=1 }))
  }
  if (wantsDesk) {
    console.log(pi ? '使用 Pi 运行时。' : '使用本地研究模式。')
    active.push(run(electronExecutable(),['.'],desktop,{
      FINAGENT_FORCE_PROD_LOAD:'1',FINAGENT_DEMO_DATA:'0',FINAGENT_AGENT_PROVIDER:pi?'pi-runtime':'local',
      FOLIO_INBOX_PORT:String(port),FOLIO_BUN_BIN:bun,FINMATE_SESSION:unified?launchKey:'',
    }).catch(e => { console.error('FinMate 投研引擎启动失败。',e.message);process.exitCode=1 }))
  }
  if(unified){ await Promise.race(active); shutdown() }
  await Promise.all(active)
}
main().catch(error => {
  console.error(error.message)
  if (!stopping && action !== 'mcp') {
    console.error('已完成的安装会保留。处理错误后，重新运行原启动命令即可。')
  }
  process.exitCode=stopping ? 130 : 1
  shutdown()
})
