// Headless-Chrome layout prover for phone screens. The plain --window-size
// flag is clamped to ~500px on macOS, so the viewport is emulated through the
// DevTools protocol instead: real device metrics, touch, and media queries.
//
//   node scripts/measure.mjs [width] [height] [url-query]
//
// Prints the SMOKE report line the page produced, plus viewport facts.
import { writeFileSync } from 'node:fs'
import { spawn } from 'node:child_process'
import { get } from 'node:http'

const CHROME = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
const PORT = 9224
const width = Number(process.argv[2] ?? 390)
const height = Number(process.argv[3] ?? 844)
const query = process.argv[4] ?? 'measure=1'
const emulate = !query.includes('desktop')
const previewUrl = `http://localhost:5199/smoke.html?${query.includes('desktop') ? query.replace('desktop', '') : query}`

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
  // Set the viewport before the smoke session can interact with any controls.
  await send('Emulation.setDeviceMetricsOverride', {
    width, height, deviceScaleFactor: emulate ? 3 : 1, mobile: emulate,
  })
  if (emulate) await send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 })
  if (query === 'audit') {
    const { audit } = await import('./layout-audit.mjs')
    const errors = await audit(send, sleep)
    chrome.kill()
    process.exit(errors ? 1 : 0)
  }
  if (query.includes('reduced')) await send('Emulation.setEmulatedMedia', {
    features: [{ name: 'prefers-reduced-motion', value: 'reduce' }],
  })
  await send('Page.navigate', { url: previewUrl })

  if (query === 'scenes') {
    await sleep(1000)
    const shot = await send('Runtime.evaluate', {
      expression: `(async () => {
        const { villageScene, forgeScene, expeditionScene } = await import('/src/view/scene.ts')
        const sheet = document.createElement('canvas')
        sheet.width = 1158
        sheet.height = 654
        const brush = sheet.getContext('2d')
        brush.imageSmoothingEnabled = false
        brush.fillStyle = '#171320'
        brush.fillRect(0, 0, sheet.width, sheet.height)
        const scenes = [villageScene(), forgeScene(), expeditionScene(false), expeditionScene(true)]
        scenes.forEach((scene, index) => {
          const tile = document.createElement('canvas')
          tile.width = scene.w
          tile.height = scene.h
          scene.draw(tile.getContext('2d'), 2)
          const x = index % 2 * 582, y = Math.floor(index / 2) * 330
          if (index === 1) brush.drawImage(tile, x + 64, y + 8, 448, 308)
          else brush.drawImage(tile, x, y, 576, 324)
        })
        return sheet.toDataURL().split(',')[1]
      })()`,
      awaitPromise: true, returnByValue: true,
    })
    if (!shot.result.value) throw new Error(shot.exceptionDetails?.exception?.description)
    writeFileSync('docs/scene-preview.png', Buffer.from(shot.result.value, 'base64'))
    chrome.kill()
    return
  }

  // Poll until the page's session reports itself done.
  const transient = query.includes('preview') && /casting|counter|intro|passage|effects|reveal/.test(query)
  const polls = transient ? 1200 : 120
  for (let i = 0; i < polls; i++) {
    await sleep(transient ? 16 : 500)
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
      if (!facts.text.startsWith('SMOKE-OK') || facts.vp !== width + 'x' + height) {
        throw new Error('Smoke session or viewport check failed')
      }
      if (query.includes('preview')) {
        const fonts = await send('Runtime.evaluate', {
          expression: `(async () => {
            await document.fonts.ready
            return [...document.fonts].filter(f => f.status === 'loaded').map(f => f.family.replaceAll('"', ''))
          })()`,
          awaitPromise: true, returnByValue: true,
        })
        for (const name of ['Ember Kai', 'Ember Sans']) {
          if (!fonts.result.value.includes(name)) throw new Error('Font not loaded: ' + name)
        }
        console.log('Loaded fonts:', fonts.result.value)
        const shot = await send('Page.captureScreenshot', { format: 'png' })
        if (query.includes('result')) {
          const icons = await send('Runtime.evaluate', {
            expression: `Array.from(document.querySelectorAll('.result img'), img => {
              const r = img.getBoundingClientRect()
              return [img.parentElement.className, img.naturalWidth, r.width, r.height]
            })`, returnByValue: true,
          })
          console.log(icons.result.value)
        }
        const params = new URL(previewUrl).searchParams
        const scene = params.has('party') ? (params.has('mine') ? 'mine-party' : 'forest-party') : params.has('drawer') ? 'drawer' : params.has('mobileui') && !params.has('shop') ? 'comparison' : params.has('reveal') ? 'reveal'
          : params.has('effects') ? 'chain'
          : params.has('trail') ? (params.get('stop') === '1' ? 'camp' : params.get('stop') === '2' ? 'cache' : 'chest')
          : params.has('intro') ? 'intro'
          : params.has('victory') ? 'victory'
          : params.has('passage') ? 'passage'
          : params.has('abandon') ? 'abandon'
          : params.has('mine') && params.has('route') ? 'mine-route'
          : params.has('mine') && params.has('forecast') ? 'mine-battle'
          : params.has('mix') ? 'audio'
          : params.has('result') ? (params.has('bosscheck') ? 'defeat' : 'result')
          : params.has('profile') ? 'profile'
          : params.has('square') ? 'village'
          : params.has('outfit') ? 'outfit'
          : params.has('casting') ? 'casting'
          : params.has('counter') ? 'counter'
          : params.has('forecast') ? 'battle'
          : params.has('bosscheck') ? 'boss'
          : ['depart', 'gear', 'store', 'shop', 'title', 'route'].find(name => params.has(name)) ?? 'smithy'
        const size = emulate ? '-mobile' : ''
        writeFileSync(`${process.env.PREVIEW_DIR || 'docs'}/${scene}${size}-preview.png`, Buffer.from(shot.data, 'base64'))
      }
      break
    }
    if (i === polls - 1) throw new Error('TIMEOUT ' + JSON.stringify(facts))
  }
  chrome.kill()
  process.exit(0)
}

main().catch((err) => {
  console.error('measure failed:', err)
  chrome.kill()
  process.exit(1)
})
