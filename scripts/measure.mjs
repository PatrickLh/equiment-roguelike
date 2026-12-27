// Headless-Chrome layout prover for phone screens. The plain --window-size
// flag is clamped to ~500px on macOS, so the viewport is emulated through the
// DevTools protocol instead: real device metrics, touch, and media queries.
//
//   node scripts/measure.mjs [width] [height] [url-query]
//
// Prints the SMOKE report line the page produced, plus viewport facts.
import { spawn } from 'node:child_process'
import { get } from 'node:http'

const CHROME = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
const PORT = 9224
const width = Number(process.argv[2] ?? 390)
const height = Number(process.argv[3] ?? 844)
const query = process.argv[4] ?? 'measure=1'
const emulate = !query.includes('desktop')
const URL = `http://localhost:5199/smoke.html?${query.includes('desktop') ? query.replace('desktop', '') : query}`

const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const httpGet = (path) =>
  new Promise((resolve, reject) => {
    get({ host: '127.0.0.1', port: PORT, path }, (res) => {
      let body = ''
      res.on('data', (c) => (body += c))
      res.on('end', () => resolve(JSON.parse(body)))
    }).on('error', reject)
  })

const chrome = spawn(CHROME, [
  '--headless=new',
  '--disable-gpu',
  '--no-first-run',
  '--hide-scrollbars',
  `--remote-debugging-port=${PORT}`,
  '--user-data-dir=/tmp/chrome-measure',
  'about:blank',
], { stdio: 'ignore' })

let ws
let seq = 0
const pending = new Map()

function send(method, params = {}) {
  const id = ++seq
  return new Promise((resolve, reject) => {
    pending.set(id, { resolve, reject })
    ws.send(JSON.stringify({ id, method, params }))
  })
}

async function main() {
  // Wait for the debugger to answer.
  let targets
  for (let i = 0; i < 50; i++) {
    try {
      targets = await httpGet('/json')
      break
    } catch {
      await sleep(200)
    }
  }
  const page = targets.find((t) => t.type === 'page')
  ws = new WebSocket(page.webSocketDebuggerUrl)
  await new Promise((resolve, reject) => {
    ws.onopen = resolve
    ws.onerror = reject
  })
  ws.onmessage = (msg) => {
    const data = JSON.parse(msg.data)
    if (data.id && pending.has(data.id)) {
      const { resolve, reject } = pending.get(data.id)
      pending.delete(data.id)
      data.error ? reject(new Error(data.error.message)) : resolve(data.result)
    }
  }

  await send('Page.enable')
  await send('Page.navigate', { url: URL })
  await sleep(2500)
  if (emulate) {
    // Apply the phone viewport after the first paint; the emulation survives
    // while the session replays, and media queries re-evaluate at once.
    await send('Emulation.setDeviceMetricsOverride', {
      width,
      height,
      deviceScaleFactor: 3,
      mobile: true,
    })
    await send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 })
    await sleep(600)
  }

  // Poll until the page's session reports itself done.
  for (let i = 0; i < 120; i++) {
    await sleep(500)
    const res = await send('Runtime.evaluate', {
      expression: `(() => {
        const el = document.getElementById('smoke-result')
        const doc = document.documentElement
        const map = document.querySelector('.map')
        const host = document.querySelector('.host')
        return JSON.stringify({
          done: !!el,
          text: el ? el.textContent : '',
          vp: innerWidth + 'x' + innerHeight,
          root: getComputedStyle(document.documentElement).fontSize,
          coarse: matchMedia('(pointer: coarse)').matches,
          overflowX: doc.scrollWidth - doc.clientWidth,
          mapRect: map ? (r => Math.round(r.width) + 'x' + Math.round(r.height))(map.getBoundingClientRect()) : null,
          hostScroll: host ? Math.round(host.scrollTop) + '/' + Math.round(host.scrollHeight) + ' cl ' + Math.round(host.clientHeight) : null,
        })
      })()`,
      returnByValue: true,
    })
    const facts = JSON.parse(res.result.value)
    if (facts.done) {
      console.log(`viewport=${facts.vp} root=${facts.root} coarse=${facts.coarse} overflowX=${facts.overflowX}`)
      if (facts.mapRect) console.log(`map=${facts.mapRect} scroll=${facts.hostScroll}`)
      console.log(facts.text)
      break
    }
    if (i === 119) console.log('TIMEOUT', JSON.stringify(facts))
  }
  chrome.kill()
  process.exit(0)
}

main().catch((err) => {
  console.error('measure failed:', err)
  chrome.kill()
  process.exit(1)
})
