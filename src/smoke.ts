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

function checkResultIcons() {
  const icons = document.querySelectorAll<HTMLImageElement>('.result .tile > img, .result h1 > img, .result h3 > img')
  if (!icons.length) throw new Error('Missing result icons')
  for (const icon of icons) {
    const { width, height } = icon.getBoundingClientRect()
    const parent = icon.parentElement!
    const limit = parent.classList.contains('tile') ? parent.clientWidth : parseFloat(getComputedStyle(parent).lineHeight)
    if (!width || !height || width > limit + 1 || height > parent.clientHeight + 1) {
      throw new Error('Result icon overflow: ' + rectOf(icon) + ' in ' + rectOf(parent))
    }
  }
}

async function preview() {
  await sleep(550)
  const marker = document.createElement('div')
  marker.id = 'smoke-result'
  marker.hidden = true
  marker.textContent = 'SMOKE-OK preview'
  document.body.append(marker)
}

async function run(): Promise<void> {
  if (params.has('title') && params.has('preview')) return preview()
  if (params.has('mix')) {
    const press = async (selector: string) => {
      const el = document.querySelector<HTMLButtonElement>(selector)!
      const rect = el.getBoundingClientRect()
      if (!el.contains(document.elementFromPoint(rect.x + rect.width/2, rect.y + rect.height/2))) throw new Error('Hidden ' + selector)
      el.click()
      await nextTick()
    }
    await sleep(500)
    await press('.mix-open')
    const inputs = document.querySelectorAll<HTMLInputElement>('.mixer input')
    if (inputs.length !== 3) throw new Error('Missing controls')
    if (params.has('preview')) { inputs[0].focus(); return preview() }
    if (!params.has('restored')) {
      inputs.forEach((el, i) => {
        el.value = String([12, 44, 0][i])
        el.dispatchEvent(new Event('input'))
      })
      if (!c.muted.value) await press('.mixer header button')
      location.replace(location.href + '&restored')
      return
    }
    if (!c.muted.value || [...inputs].map(el => el.value).join() !== '12,44,0') throw new Error('Not restored')
    await press('.mixer header button')
    await press('.mixer footer button')
    await press('.mixer footer .primary')
    if (c.muted.value || c.levels.music !== 65 || c.levels.effects !== 90 || c.levels.ambience !== 45) throw new Error('Reset failed')
    report.push('mix restored and reset')
  }
  c.startNew()
  await waitIdle()
  if (measure) await measureScreen('village')

  if (params.has('forge')) {
    c.v.bag.wolf_pelt = 3
    c.state.value = { ...c.state.value }
    await nextTick()
    const press = async (selector: string) => {
      const el = document.querySelector<HTMLButtonElement>(selector)
      if (!el || el.disabled) throw new Error('Unavailable ' + selector)
      const r = el.getBoundingClientRect()
      if (!el.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2))) {
        throw new Error('Obscured ' + selector + ' ' + rectOf(el))
      }
      report.push(selector + ' ' + rectOf(el))
      el.click()
      await nextTick()
    }
    if (params.has('menu')) {
      const smith = document.querySelector<HTMLButtonElement>('.places .smith')!
      smith.focus()
      const key = async (key: string) => {
        document.activeElement!.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true }))
        await nextTick()
      }
      await key('ArrowRight')
      if (!document.activeElement?.matches('.gear.chosen')) throw new Error('Cursor did not move ' + document.activeElement?.className + ' / ' + document.querySelector('.chosen')?.className)
      await press('.places .gear')
      await key('Escape')
      if (!document.activeElement?.matches('.places .gear.chosen')) throw new Error('Lost menu position')
      await key('ArrowLeft')
      if (!document.activeElement?.matches('.smith.chosen')) throw new Error('Cursor did not return')
    }
    if (params.has('preview') && params.has('profile')) {
      await press('.profile')
      await document.querySelector<HTMLImageElement>('.hero .illustration')?.decode()
      return preview()
    }
    const facility = ['depart', 'gear', 'store', 'shop'].find(name => params.has(name))
    if (params.has('preview') && facility) {
      await press('.places .' + facility)
      return preview()
    }
    if (!params.has('square')) await press('.places .smith')
    if (params.has('preview')) return preview()
    await press('.smith .actions button')
    await press('.forge .doing')
    if (!document.querySelector('.reveal .quality i')) throw new Error('Missing quality burst')
    await sleep(430)
    await press('.reveal .primary')
    if (c.v.equip.helmet?.bp !== 'leather_cap') throw new Error('Equip failed')
    await press('.brand')
    await press('.places .gear')
    await press('.row:nth-of-type(2)')
    const lock = '.gear button[aria-pressed]'
    await press(lock)
    if (!c.v.equip.helmet?.locked) throw new Error('Lock failed')
    await press('[data-action="unequip"]')
    await press('.brand')
    await press('.places .store')
    await press('.filters .pill:nth-child(3)')
    const warehouseLock = '.store .detail button[aria-pressed]'
    if (document.querySelector(warehouseLock)?.getAttribute('aria-pressed') !== 'true') throw new Error('Lost lock')
    await press(warehouseLock)
    if (c.v.warehouse.some(item => item.locked)) throw new Error('Unlock failed')
    await press('.brand')
    c.v.equip.weapon!.sockets = [null]
    c.v.components.push({ kind: 'affix', affix: { uid: 9001, id: 'power', strength: 1, value: 2 } })
    c.state.value = { ...c.state.value }
    await press('.places .gear')
    await press('.gear .row')
    const scrollPress = async (selector: string) => {
      document.querySelector(selector)?.scrollIntoView({ block: 'center', behavior: 'instant' })
      await sleep(100)
      await press(selector)
    }
    const atk = c.stats.value.stats.atk
    await scrollPress('.gear .hole.open')
    await sleep(400)
    await scrollPress('.gear .part')
    if (c.stats.value.stats.atk !== atk || !document.querySelector('.forecast')?.textContent?.includes('攻击')) throw new Error('Bad preview')
    await scrollPress('.forecast button')
    if (c.stats.value.stats.atk !== atk + 2) throw new Error('Bad socket result')
    await press('.brand')
    await press('.places .depart')
    const counts = Array.from(document.querySelectorAll('.dungeon h2 .tag:first-child'), el => el.textContent)
    if (!counts[0]?.includes('10 站') || !counts[1]?.includes('12 站')) throw new Error('Route length mismatch')
    if (document.querySelectorAll('.summit').length !== 2) throw new Error('Missing boss')
    const result = document.createElement('div')
    result.id = 'smoke-result'
    result.textContent = 'SMOKE-OK ' + report.join(' | ')
    document.body.appendChild(result)
    return
  }

  const mine = params.has('mine')
  if (mine) c.v.unlocked.push('old_mine')
  c.enterDungeon(mine ? 'old_mine' : 'mist_forest')
  await waitIdle()
  const scene = document.querySelector<HTMLCanvasElement>('.screen canvas')
  if (mine ? scene?.dataset.scene !== 'mine' || scene.width !== 384
    : !document.querySelector('.screen .world.forest')) throw new Error('Missing dungeon scene')
  report.push(`dungeon=${c.screen.value} reach=${c.route.value?.reachCount ?? 0}`)
  if (measure) await measureScreen('route')
  if (params.has('route') && params.has('preview')) return preview()

  for (let step = 0; step < 3; step++) {
    const r = c.route.value
    if (!r) break
    const reach = r.nodes.filter((n) => n.reachable)
    if (!reach.length) break
    if (params.has('bosscheck')) {
      const run = c.state.value.run!
      run.loot.materials = { wolf_pelt: 3, iron_ore: 2 }
      run.loot.gold = 15
      c.state.value = { ...c.state.value }
      await nextTick()
      const click = async (selector: string) => {
        const el = document.querySelector<HTMLButtonElement>(selector)
        if (!el || el.disabled) throw new Error('Missing ' + selector)
        el.scrollIntoView({ block: 'nearest' })
        const rect = el.getBoundingClientRect()
        if (!el.contains(document.elementFromPoint(rect.x + rect.width / 2, rect.y + rect.height / 2))) throw new Error('Covered ' + selector)
        el.click()
        await nextTick()
      }
      await click('.bag-key')
      if (document.querySelectorAll('.loot-line').length !== 3) throw new Error('Missing loot ' + document.querySelector('.loot-sheet')?.textContent)
      await click('.loot-sheet button')
      const node = run.route.nodes.find(n => n.id === reach[0].id)!
      node.kind = 'boss'
      node.enemies = ['treant', 'slime', 'wolf', 'goblin']
      c.go(node.id)
      await sleep(550)
      if (params.has('preview') && !params.has('result')) return preview()
      const foes = document.querySelectorAll('.battle .foe')
      const actors = document.querySelectorAll<HTMLImageElement>('.battle .sprite img.big, .battle .portrait img.big')
      const expectedSizes = [160, 80, 112, 96, 96] // treant, slime, wolf, goblin, apprentice
      if (actors.length !== expectedSizes.length || [...actors].some((img, i) =>
        img.naturalWidth !== expectedSizes[i] || img.naturalHeight !== expectedSizes[i] || img.getBoundingClientRect().width < 24)) {
        throw new Error('Unexpected character sprites ' + [...actors].map(img => img.naturalWidth))
      }
      const bottom = document.querySelector('.battle .end')!.getBoundingClientRect().bottom
      if (foes.length !== 4 || bottom > innerHeight + 1) throw new Error('Boss layout ' + foes.length + '/' + bottom)
      report.push('four foes, end bottom=' + Math.round(bottom))
      run.player.hp = 1
      for (const m of run.monsters) m.intent = { kind: 'attack', mult: 4 }
      await click('.battle .end')
      await waitIdle()
      await click('.salvage footer .primary')
      if (!document.querySelector('.salvage footer p')) throw new Error('No loss review')
      await click('.salvage footer .primary')
      await waitIdle()
      const gained = document.querySelectorAll('.result .loot:not(.lost) li').length
      const lost = document.querySelectorAll('.result .lost li').length
      if (gained !== 1 || lost !== 2) throw new Error('Bad settlement ' + gained + '/' + lost)
      checkResultIcons()
      if (params.has('result') && params.has('preview')) return preview()
      await click('.result footer .btn:not(.primary)')
      await waitIdle()
      if (!document.querySelector('.smith .actions button:not(:disabled)')) throw new Error('Missing craft shortcut')
      report.push('kept=1 lost=2 forge=ready')
      break
    }
    if (params.has('effects')) {
      const run = c.state.value.run!
      const node = run.route.nodes.find(n => n.id === reach[0].id)!
      node.enemies = ['slime', 'wolf']
      c.go(node.id)
      await sleep(450)
      const b = run.battle!
      const ids = ['defend', 'strike', 'heavy_slash', 'lightning', 'armor_pierce', 'thorn_bind', 'magma_slash', 'fireball']
      for (const m of run.monsters) m.hp = m.maxHp = 500
      for (const [i, id] of ids.entries()) {
        if (id === 'fireball') for (const m of run.monsters) m.hp = 1
        b.hand = [{ id, uid: 8000+i, level: 1 }]
        b.energy = 3
        c.state.value = { ...c.state.value }
        await nextTick()
        const previous = document.querySelectorAll('.battle-fx i').length
        document.querySelector<HTMLButtonElement>('.hand .card')!.click()
        if (c.selecting.value !== null) c.targetEnemy(run.monsters[0].uid)
        await nextTick()
        if (document.querySelectorAll('.battle-fx i').length <= previous) throw new Error('No effect ' + id)
        await sleep(80)
      }
      if (run.battle || document.querySelectorAll('.battle-fx i').length < 50) throw new Error('Missing final dissolve')
      await sleep(1000)
      if (document.querySelector('.battle-fx i')) throw new Error('Effects leaked')
      report.push('8 cards, double KO, effects cleaned')
      break
    }
    if (params.has('forecast')) {
      const node = c.state.value.run!.route.nodes.find(n => n.id === reach[0].id)!
      node.enemies = mine ? ['bat', 'skeleton'] : ['slime', 'wolf']
      c.pick(node.id)
      await nextTick()
      const go = document.querySelector<HTMLButtonElement>('.sheet-foot .primary')!
      go.click()
      go.click()
      await sleep(120)
      if (!document.querySelector('.map .hero')) throw new Error('Missing traveler')
      await sleep(600)
      const b = c.battle.value!
      if (c.state.value.run?.steps !== 1 || b.enemies.length !== 2) throw new Error('Unexpected step count')
      const index = b.hand.findIndex(h => h.targeted && h.playable)
      document.querySelectorAll<HTMLButtonElement>('.hand button')[index].click()
      await nextTick()
      if (getComputedStyle(document.querySelector('.host')!).visibility !== 'hidden') throw new Error('Map over battle')
      const labels = document.querySelectorAll('.foe .forecast')
      if (labels.length !== 2 || !document.querySelector('.round-chip strong')) throw new Error('Missing forecasts')
      if (params.has('preview')) return preview()
      const header = document.querySelector('.round-chip')!.getBoundingClientRect()
      const intent = document.querySelector('.foe .intent')!.getBoundingClientRect()
      await sleep(350)
      const end = document.querySelector('.battle .end')!.getBoundingClientRect()
      if (end.bottom > innerHeight || header.bottom > intent.top + 1) throw new Error('Battle layout ' + [header.bottom, intent.top, end.bottom])
      report.push('header bottom=' + Math.round(header.bottom) + ' intent top=' + Math.round(intent.top))
      document.querySelector<HTMLElement>('.foe')!.click()
      await nextTick()
      if (c.selecting.value !== null || c.battle.value!.energy >= b.energy) throw new Error('Card not resolved')
      break
    }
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
    if (params.has('apprentice')) {
      if (!c.state.value.run?.apprenticePelts || !document.querySelector('.hintbar')?.textContent?.includes('狼皮')) throw new Error('Missing first win guidance')
      const click = async (selector: string) => {
        const el = document.querySelector<HTMLButtonElement>(selector)
        if (!el || el.disabled) throw new Error('Missing ' + selector)
        el.scrollIntoView({ block: 'nearest' })
        el.click()
        await nextTick()
      }
      await click('[aria-label="回程券"]')
      await click('.prompt .primary')
      await waitIdle()
      if (!document.querySelector('.badges')?.textContent?.includes('师父赠礼')) throw new Error('Missing reward')
      checkResultIcons()
      if (params.has('result') && params.has('preview')) return preview()
      await click('.result footer .btn:not(.primary)')
      await waitIdle()
      await click('.smith .actions .primary')
      if (document.querySelector('.forge .doing')) await click('.forge .doing')
      await click('.reveal .primary')
      if (c.v.equip.helmet?.bp !== 'leather_cap') throw new Error('First craft failed')
      report.push('first victory, escape, forge, equip')
      break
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
