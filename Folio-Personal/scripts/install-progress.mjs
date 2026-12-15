import { statSync } from 'node:fs'
import { join } from 'node:path'
import { createInterface } from 'node:readline'

const elapsed = start => {
  const s = Math.floor((Date.now() - start) / 1000)
  return s < 60 ? `${s} 秒` : `${Math.floor(s / 60)} 分 ${s % 60} 秒`
}

export function toolSizes(tools) {
  if (process.platform !== 'win32') return ''
  const folder = join(tools, 'node_modules')
  const arch = process.arch === 'ia32' ? 'x86' : process.arch
  const bun = `@oven/bun-windows-${arch}`
  return [
    ['Bun', `${bun}/bin/bun.exe`],
    ['Bun 兼容版', `${bun}-baseline/bin/bun.exe`],
    ['Node', `node/node_modules/node-win-${arch}/bin/node.exe`],
  ].flatMap(([name, file]) => {
    const size = statSync(join(folder, file), { throwIfNoEntry: false })?.size
    return size ? [`${name} ${(size / 1048576).toFixed(1)} MiB`] : []
  }).join(' · ')
}

// npm does not advertise a stable total for its dependency graph. Show real
// completed HTTP requests and cache hits, while preserving warnings and errors.
export function npmActivity() {
  let requests = 0
  let cache = 0
  let last = ''
  return {
    watch(stream) {
      const lines = createInterface({ input: stream, crlfDelay: Infinity })
      lines.on('line', line => {
        const clean = line.replace(/\x1b\[[0-9;]*m/g, '')
        if (!/^npm http (fetch|cache) /.test(clean)) {
          console.error(line)
          return
        }
        if (/\battempt \d+ failed\b/i.test(clean) || /\b(?:GET|POST) [45]\d\d\b/.test(clean)) {
          console.error(clean.replace(/https?:\/\/\S+/g, '[下载地址]'))
          return
        }
        if (clean.startsWith('npm http fetch ')) requests++
        else cache++
        const url = /https?:\/\/[^/\s]+\/([^?\s]+)/.exec(clean)?.[1]
        if (url) last = url.split('/-/')[0].slice(0, 70)
      })
    },
    summary() {
      return `已完成 ${requests} 次请求 · 缓存命中 ${cache} 次${last ? ' · 最近 ' + last : ''}`
    },
  }
}

export function stages(total, isStopped) {
  let index = 0
  return async (name, work, details) => {
    if (isStopped()) throw new Error('已停止安装。')
    const label = `[${++index}/${total}] ${name}`
    if (!work) {
      console.log(`${label} · 已就绪，复用本地文件`)
      return
    }
    const started = Date.now()
    console.log(`${label} · 开始`)
    // Electron has its own byte and idle display. Other stages get a
    // heartbeat even when the compiler or a native addon emits no output.
    const timer = details === false ? undefined : setInterval(() => {
      let extra
      try { extra = details?.() } catch { /* A file may have just been replaced. */ }
      console.log(`  ${name} · 已用 ${elapsed(started)}${extra ? ' · ' + extra : ''}`)
    }, 5000)
    try {
      await work()
      if (isStopped()) throw new Error('已停止安装。')
      console.log(`${label} · 完成 · ${elapsed(started)}`)
    } catch (error) {
      throw new Error(`${label} · ${isStopped() ? '已中断' : '未完成'} · ${error.message}`, { cause: error })
    } finally { clearInterval(timer) }
  }
}
