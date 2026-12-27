// Drive a separate headless Chrome over its debugging port. Node's own WebSocket, no packages.
import { spawn } from 'node:child_process'
import fs from 'node:fs'
const wait = ms => new Promise(r => setTimeout(r, ms))
export async function open({ w = 1280, h = 720, scale = 1, port = 9333, mobile = false, args = [], init = '' } = {}) {
  const dir = `${process.cwd()}/tmp/profile-${port}`
  const p = spawn(process.env.CHROME ?? 'C:/Program Files/Google/Chrome/Application/chrome.exe', ['--headless=new', `--remote-debugging-port=${port}`, `--user-data-dir=${dir}`, '--no-first-run', '--mute-audio', ...(process.env.GPU !== '0' ? ['--use-angle=d3d11','--ignore-gpu-blocklist','--enable-gpu-rasterization'] : ['--enable-unsafe-swiftshader','--use-angle=swiftshader']), '--disable-extensions', '--force-color-profile=srgb', `--window-size=${w},${h}`, ...args, 'about:blank'], { stdio: 'ignore' })
  let t; for (let i = 0; i < 200 && !t; i++) { await wait(250); try { t = (await (await fetch(`http://127.0.0.1:${port}/json`)).json()).find(x => x.type === 'page') } catch {} }
  if (!t) { p.kill(); throw new Error('Chrome did not start. Close other heavy programs and try again.') }
  const ws = new WebSocket(t.webSocketDebuggerUrl); await new Promise(r => { ws.onopen = r })
  let id = 0; const open = new Map(), logs = [], netlog = [], urls = new Map()
  ws.onmessage = m => { const j = JSON.parse(m.data); if (j.method === 'Network.requestWillBeSent') urls.set(j.params.requestId, j.params.request.url); if (j.method === 'Network.loadingFailed') netlog.push(j.params.errorText + ' ' + (j.params.corsErrorStatus?.corsError ?? j.params.blockedReason ?? '') + ' ' + (urls.get(j.params.requestId) ?? '').slice(0, 130)); if (j.id) { const o = open.get(j.id); open.delete(j.id); j.error ? o[1](new Error(j.error.message)) : o[0](j.result) } else if (j.method === 'Runtime.exceptionThrown') logs.push(j.params.exceptionDetails.exception?.description ?? j.params.exceptionDetails.text); else if (j.method === 'Runtime.consoleAPICalled' && j.params.type === 'error') logs.push(j.params.args.map(a => a.value ?? a.description).join(' ')) }
  const send = (method, params = {}) => new Promise((a, b) => { open.set(++id, [a, b]); ws.send(JSON.stringify({ id, method, params })) })
  await send('Page.enable'); await send('Runtime.enable'); if (init) await send('Page.addScriptToEvaluateOnNewDocument', { source: init }); await send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: scale, mobile })
  const js = async e => { const r = await send('Runtime.evaluate', { expression: `(async()=>{${e}})()`, awaitPromise: true, returnByValue: true, userGesture: true }); if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description ?? 'js error'); return r.result.value }
  return {
    send, js, wait, logs, netlog,
    goto: async (url, ready = '1', most = 40000) => { await send('Page.navigate', { url }); const t0 = Date.now(); for (;;) { await wait(250); try { if (await js(`return document.readyState==='complete' && !!(${ready})`)) return Date.now() - t0 } catch {} if (Date.now() - t0 > most) throw new Error('not ready: ' + url + ' ' + logs.join('|')) } },
    shot: async (file, q = 85) => { const r = await send('Page.captureScreenshot', { format: file.endsWith('png') ? 'png' : 'jpeg', ...(file.endsWith('png') ? {} : { quality: q }) }); fs.writeFileSync(file, Buffer.from(r.data, 'base64')) },
    click: async (x, y) => { for (const type of ['mousePressed', 'mouseReleased']) await send('Input.dispatchMouseEvent', { type, x, y, button: 'left', clickCount: 1 }) },
    close: async () => { try { await send('Browser.close') } catch {} p.kill() },
  }
}
