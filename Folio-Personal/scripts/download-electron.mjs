// Run in a separate Node process so neither mirror settings nor download
// credentials change the desktop application's environment.
import { createRequire } from 'node:module'
import { realpathSync, existsSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'

const dir = realpathSync(process.argv[2])
const requireElectron = createRequire(join(dir, 'install.js'))
const { version } = requireElectron('./package.json')
const checksums = requireElectron('./checksums.json')
const { downloadArtifact } = requireElectron('@electron/get')
const official = process.env.FOLIO_DOWNLOAD_SOURCE === 'official'
const base = official ? 'https://github.com/electron/electron/releases/download/' :
  'https://npmmirror.com/mirrors/electron/'
const platform = process.platform
const arch = process.arch
const cacheRoot = resolve(process.argv[3])
const filename = `electron-v${version}-${platform}-${arch}.zip`

// @electron/get prefers npm-injected values over ELECTRON_MIRROR. Use the
// same version, cache key and bundled checksums for prefetch and extraction.
for (const key of Object.keys(process.env)) {
  if (/^(?:npm_(?:package_)?config_)?electron_(?:mirror|custom_?(?:dir|filename|version)|use_remote_checksums|skip_binary_download|override_dist_path)$/i.test(key) ||
      /^(?:force_no_cache|npm_config_platform|npm_config_arch)$/i.test(key)) delete process.env[key]
}
process.env.ELECTRON_MIRROR = base
process.env.electron_config_cache = cacheRoot
process.env.ELECTRON_GET_NO_PROGRESS = '1'

const mib = n => (n / 1048576).toFixed(1)
const seconds = n => `${Math.floor(n / 60)} 分 ${Math.floor(n % 60)} 秒`
function progressDisplay() {
  const start = Date.now()
  let lastData = start
  let lastRender = start
  let transferred = 0
  let total = 0
  let lastBytes = 0
  let lastSample = start
  let speed = 0
  const tty = process.stderr.isTTY
  function render() {
    const now = Date.now()
    const idle = Math.floor((now - lastData) / 1000)
    const duration = (now - lastSample) / 1000
    if (duration >= 1) {
      speed = (transferred - lastBytes) / duration
      lastSample = now
      lastBytes = transferred
    }
    const percent = total > 0 ? Math.min(100, 100 * transferred / total) : undefined
    const amount = percent === undefined ? `已接收 ${mib(transferred)} MiB` :
      `${percent.toFixed(1)}%  ${mib(transferred)} / ${mib(total)} MiB`
    const rate = speed > 1048576 ? `${mib(speed)} MiB/s` : `${Math.round(speed / 1024)} KiB/s`
    const eta = speed > 0 && total > transferred ? ` · 预计还需 ${seconds((total - transferred) / speed)}` : ''
    const detail = total && transferred >= total ? '下载结束，正在校验' :
      idle >= 5 ? `等待数据 ${idle} 秒` : `${rate}${eta}`
    const line = `  Electron  ${amount} · ${detail}`
    if (tty) {
      process.stderr.clearLine(0)
      process.stderr.cursorTo(0)
    }
    process.stderr.write(line + (tty ? '' : '\n'))
    lastRender = now
  }
  const timer = setInterval(() => {
    if (Date.now() - lastRender >= 4800) render()
  }, 1000)
  return {
    update(info) {
      if (info.transferred > transferred) lastData = Date.now()
      transferred = info.transferred
      if (info.total > 0) total = info.total
      if (Date.now() - lastRender >= (tty ? 1000 : 5000)) render()
    },
    stop() {
      clearInterval(timer)
      if (transferred > 0 && transferred !== lastBytes) render()
      if (tty && lastRender !== start) process.stderr.write('\n')
    },
  }
}

async function prepare() {
  if (!Object.hasOwn(checksums, filename)) {
    throw new Error(`Electron 本地校验表不包含 ${filename}，已停止安装。`)
  }
  // Some mirrors publish <version>/, some use v<version>/. Only change
  // the directory after a missing asset or a bad response, never the digest.
  let folder = official ? `v${version}` : version
  for (let attempt = 1; attempt <= 3; attempt++) {
    process.env.ELECTRON_CUSTOM_DIR = folder
    console.log(`  Electron ${version} · ${new URL(base).hostname} · 第 ${attempt}/3 次 · 检查缓存或下载 ${filename}`)
    const display = progressDisplay()
    let failure
    try {
      await downloadArtifact({
        artifactName: 'electron', version, platform, arch, cacheRoot, checksums,
        downloadOptions: {
          quiet: true, retry: { limit: 0 }, getProgressCallback: display.update,
          timeout: { lookup: 15000, connect: 20000, secureConnect: 20000, response: 60000, socket: 60000 },
        },
      })
    } catch (error) {
      failure = error
    } finally { display.stop() }
    if (!failure) {
      console.log('  Electron 压缩包已通过 SHA-256 校验，正在解压…')
      // The package installer reopens the verified cache entry, extracts it,
      // and writes its own platform-specific path.txt and type definitions.
      if (!existsSync(join(dir, 'install.js'))) throw new Error('缺少 Electron 安装脚本。')
      requireElectron('./install.js')
      return
    }
    const http = failure.response?.statusCode
    const reason = http ? `HTTP ${http}` : failure.code || failure.message
    const badHash = /checksum|mismatch/i.test(String(failure))
    console.error(`  Electron 下载失败 · ${badHash ? '文件校验未通过' : reason}`)
    if (attempt === 3 || ['ENOSPC','EACCES','EPERM'].includes(failure.code)) throw failure
    if (!official && (http === 404 || http === 403 || badHash || attempt === 2)) {
      folder = folder === version ? `v${version}` : version
    }
    console.log(`  ${attempt * 3} 秒后重试，只重新获取 Electron 运行包。`)
    await delay(attempt * 3000)
  }
}
prepare().catch(error => {
  console.error(`  Electron 安装未完成 · ${error.message}`)
  process.exitCode = 1
})
