// Dev-only scripted session for the smoke page (smoke.html): boots the real
// Controller in a real browser, plays a few nodes, and reports the outcome in
// the DOM so a headless dump can read it. ?measure=1 additionally reports
// layout measurements so phone-layout problems can be quantified headlessly.
import { createApp, defineComponent, h, nextTick } from 'vue'
import App from './App.vue'
import './style.css'
import { Controller } from './ui/controller'
import { provideController } from './ui/use'

const sleep = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms))

const c = Controller.create()
const Root = defineComponent({
  setup() {
    provideController(c)
    return () => h(App)
  },
})
createApp(Root).mount('#app')

const report: string[] = []
const params = new URLSearchParams(location.search)
const holdBattle = params.get('hold') === 'battle'
const measure = params.has('measure')

async function waitIdle(): Promise<void> {
  for (let i = 0; i < 80 && (c.busy.value || c.dying.value); i++) await sleep(100)
  await sleep(150)
}

// ---------- measurement ----------

function rectOf(el: Element | null): string {
  if (!el) return 'missing'
  const r = el.getBoundingClientRect()
  return `${Math.round(r.width)}x${Math.round(r.height)}@${Math.round(r.left)},${Math.round(r.top)}`
}

function fontSizeOf(el: Element | null): string {
  if (!el) return '-'
  return getComputedStyle(el).fontSize
}

function clipped(el: Element | null): boolean {
  if (!el) return false
  return el.scrollWidth > el.clientWidth + 1 || el.scrollHeight > el.clientHeight + 2
}

async function measureScreen(tag: string): Promise<void> {
  await nextTick()
  await sleep(60)
  const doc = document.documentElement
  const overflowX = doc.scrollWidth - doc.clientWidth
  const lines: string[] = [tag, `rootFont=${getComputedStyle(document.documentElement).fontSize}`, `vp=${window.innerWidth}x${window.innerHeight}`]
  lines.push(`overflowX=${overflowX > 0 ? `+${overflowX}px` : '0'}`)
  // Which elements poke out of the viewport on the right?
  if (overflowX > 0) {
    const wide = [...document.querySelectorAll('body *')]
      .filter((el) => {
        const r = el.getBoundingClientRect()
        return r.width > 0 && r.right > window.innerWidth + 1
      })
      .slice(0, 3)
      .map((el) => {
        const cls = String(el.classList?.[0] ?? '')
        return `${el.tagName.toLowerCase()}.${cls}@${Math.round(el.getBoundingClientRect().right)}`
      })
    if (wide.length) lines.push(`wide=[${wide.join(' ')}]`)
  }
  const nodes = [...document.querySelectorAll('.node .hit')]
  if (nodes.length) {
    const sizes = nodes.slice(0, 6).map((n) => Math.round(n.getBoundingClientRect().width))
    lines.push(`nodeHit=${sizes.join('/')}px`)
    const marks = [...document.querySelectorAll('.node .mark')] as SVGTextElement[]
    if (marks.length) lines.push(`markFont=${fontSizeOf(marks[0])}`)
    const map = document.querySelector('.map') as SVGSVGElement | null
    if (map) lines.push(`svg=${rectOf(map)}`)
    const host = document.querySelector('.host') as HTMLElement | null; lines.push('curCount=' + document.querySelectorAll('.node.current').length + ' pickCount=' + document.querySelectorAll('.node.picked').length + ' reachCount=' + document.querySelectorAll('.node.reach').length)
    if (host) lines.push(`scrollTop=${Math.round(host.scrollTop)}/${Math.round(host.scrollHeight)}`)
  }
  for (const sel of ['.status', '.where', '.hp b', '.foe-name', '.card .name', '.card .desc', '.round-chip', '.hintbar', '.prompt', '.sheet', '.sheet-title b']) {
    const el = document.querySelector(sel)
    if (el && el.getBoundingClientRect().width > 0) lines.push(`${sel.replace('.', '')}: ${fontSizeOf(el)} ${rectOf(el)}${clipped(el) ? ' CLIPPED' : ''}`)
  }
  report.push(lines.join(' | '))
}

async function run(): Promise<void> {
  c.startNew()
  await waitIdle()
  if (measure) await measureScreen('village')

  c.enterDungeon('mist_forest')
  await waitIdle()
  report.push(`dungeon=${c.screen.value} reach=${c.route.value?.reachCount ?? 0}`)
  if (measure) await measureScreen('route')

  for (let step = 0; step < 3; step++) {
    const r = c.route.value
    if (!r) break
    const reach = r.nodes.filter((n) => n.reachable)
    if (!reach.length) break
    c.go(reach[0].id)
    await waitIdle()
    if (measure) {
      const host = document.querySelector('.host') as HTMLElement | null
      report.push(`step${step} scroll=${host ? Math.round(host.scrollTop) : '-'} cur=${c.state.value.run?.cursor ?? -1}`)
    }

    if (c.shop.value) {
      if (measure) await measureScreen('shop')
      c.leaveEvent()
      await waitIdle()
      continue
    }

    let guard = 0
    while (c.battle.value && guard++ < 300) {
      if (holdBattle) break
      if (measure && guard === 1) await measureScreen('battle')
      const b = c.battle.value
      let played = false
      for (const card of b.hand) {
        if (card.playable && c.battle.value) {
          c.pressCard(card.uid)
          played = true
          await sleep(20)
          if (c.selecting.value !== null && c.battle.value) {
            c.targetEnemy(c.battle.value.enemies[0].uid)
            await sleep(20)
          }
          break
        }
      }
      if (!played) c.endBattleTurn()
      await sleep(30)
    }
  }

  const r = c.state.value.run
  report.push(`done steps=${r?.steps ?? 0} kills=${r?.kills ?? 0} status=${r?.status ?? 'ended'}`)
  if (r?.status === 'active' && c.state.value.run?.battle === null) {
    // Open the sheet of a reachable node and measure it.
    const reach = c.route.value?.nodes.filter((n) => n.reachable) ?? []
    if (reach.length) {
      c.pick(reach[0].id)
      await waitIdle()
      if (measure) await measureScreen('sheet')
      c.pick(null)
    }
    if (measure) await measureScreen('route-final')
  }
  const div = document.createElement('div')
  div.id = 'smoke-result'
  div.textContent = `SMOKE-OK ${report.join(' || ')}`
  document.body.appendChild(div)
  document.title = 'SMOKE-OK'
}

run().catch((err) => {
  const div = document.createElement('div')
  div.id = 'smoke-result'
  div.textContent = `SMOKE-FAIL ${String(err)} @ ${report.join(' | ')}`
  document.body.appendChild(div)
  document.title = 'SMOKE-FAIL'
})
