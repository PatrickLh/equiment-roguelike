// Dev-only scripted session for the smoke page (smoke.html): boots the real
// Controller in a real browser, plays a few nodes, and reports the outcome in
// the DOM so a headless dump can read it. ?measure=1 additionally reports
// layout measurements so phone-layout problems can be quantified headlessly.
import { createApp, defineComponent, h, nextTick } from 'vue'
import App from './App.vue'
import './style.css'
import { rollItem } from './core/craft'
import { BLUEPRINTS, DUNGEONS } from './core/data'
import { blendLoop, captureTail } from './audio/loop'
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

async function preview(delay = 550) {
  await sleep(delay)
  const marker = document.createElement('div')
  marker.id = 'smoke-result'
  marker.hidden = true
  marker.textContent = 'SMOKE-OK preview'
  document.body.append(marker)
}

async function run(): Promise<void> {
  const scores: string[] = []
  const playMusic = c.audio.music.bind(c.audio)
  c.audio.music = (...args) => {
    scores.push(args[2] ?? args[0])
    playMusic(...args)
  }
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
  if (params.has('guide')) {
    const press = async (selector: string) => {
      const button = document.querySelector<HTMLButtonElement>(selector)
      if (!button || button.disabled || !button.offsetWidth) throw new Error('Unavailable ' + selector)
      button.click()
      await sleep(350)
    }
    await press('.mentor[open] .primary')
    await press('.mentor[open] .primary')
    c.v.cleared.push('mist_forest')
    c.state.value = { ...c.state.value }
    await nextTick()
    const sweep = document.querySelector<HTMLButtonElement>('.sweep-open')!
    const box = sweep.getBoundingClientRect()
    const go = document.querySelector('.go')!.getBoundingClientRect()
    if (box.top !== go.top || box.right > go.left || go.right > innerWidth || box.bottom > innerHeight ||
        !sweep.contains(document.elementFromPoint(box.x + box.width/2, box.y + box.height/2))) throw new Error('Sweep placement')
    await press('.sweep-open')
    await press('.raid button')
    await press('.rewards[open] button')
    await press('.sweep-open')
    await press('.raid .primary')
    if (!document.querySelector('.rewards[open]')?.textContent?.includes('×4')) throw new Error('Batch failed')
    const ctx = new AudioContext()
    const durations = { title:120, village:90, forest:90, mine:90, battle:90, elite:90,
      forest_boss:120, mine_boss:120, victory:8, defeat:10 }
    for (const [name, expected] of Object.entries(durations)) {
      const data = await (await fetch('/music/score/' + name + '.m4a')).arrayBuffer()
      const track = await ctx.decodeAudioData(data)
      if (expected > 10) {
        const tail = captureTail(track)
        for (const offset of name.endsWith('_boss') ? [0,60,90] : [0]) {
          const restart = blendLoop(track,tail,offset)
          for (let ch=0; ch<track.numberOfChannels; ch++) {
            const data = track.getChannelData(ch)
            if (data[data.length-1] !== data[Math.round(restart*track.sampleRate)-1])
              throw new Error('Loop discontinuity ' + name)
          }
        }
      }
      if (Math.abs(track.duration - expected) > .15) throw new Error('Duration ' + name)
    }
    await ctx.close()
    const result = document.createElement("div")
    result.id = "smoke-result"
    document.body.appendChild(result)
    result.textContent = 'SMOKE-OK guide, single and batch sweeps, ten tracks decoded'
    return
  }
  c.guideDone('skip')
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
    if (params.has('mobileui')) {
      c.v.blueprints = ['iron_sword','leather_cap','wooden_staff']
      c.v.warehouse.push(rollItem(c.state.value, BLUEPRINTS.iron_sword))
      c.state.value = { ...c.state.value }
      await press('.places .smith')
      await press('.open-plans')
      await sleep(320)
      if (!document.querySelector('.plans .bp:first-child .ready')) throw new Error('Craftable first')
      if (params.has('drawer')) return preview()
      await press('.plans input')
      if (document.querySelectorAll('.choices .bp').length !== 1) throw new Error('Availability filter')
      await press('.plans input')
      await press('.plans .parts button:nth-child(3)')
      if (document.querySelectorAll('.choices .bp').length !== 1) throw new Error('Slot filter')
      await press('.plans .bp')
      if (document.querySelector('.plans[open]') || !document.querySelector('.smith .actions')?.textContent?.includes('皮帽')) throw new Error('Plan selection')
      await press('.brand')
      await press('.places .shop')
      if (document.querySelector<HTMLElement>('.shop section:nth-child(2)')?.offsetWidth) throw new Error('Sell panel visible')
      if (params.has('shop')) return preview()
      const stock = c.v.potions
      await press('.shop .buy')
      if (c.v.potions !== stock + 1) throw new Error('Purchase failed')
      await press('.brand')
      await press('.places .store')
      if (!document.querySelector('.comparison .row-stat')) throw new Error('Comparison missing')
      await press('.comparison footer button:first-child')
      if (!c.v.warehouse[0].locked) throw new Error('Lock failed')
      await press('.comparison footer button:first-child')
      if (params.has('preview')) return preview()
      const sale = '.comparison footer button:nth-child(3)'
      await press(sale)
      if (!c.v.warehouse.length) throw new Error('Sold without confirmation')
      await press(sale)
      if (c.v.warehouse.length) throw new Error('Sale failed')
      return preview(0)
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
    if (params.has('preview') && !params.has('reveal')) return preview()
    await press('.smith .actions button')
    if (params.has('reveal')) await sleep(1100)
    else if (document.querySelector('.forge .doing')) await press('.forge .doing')
    if (!document.querySelector('.reveal .quality i')) throw new Error('Missing quality burst')
    if (params.has('reveal') && params.has('preview')) return preview(190)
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

  if (params.has('casting')) {
    c.v.equip.weapon = rollItem(c.state.value, BLUEPRINTS.mystic_staff)
  }
  if (params.has('outfit')) {
    for (const id of ['chainmail', 'leather_cap', 'mithril_sword']) {
      const piece = rollItem(c.state.value, BLUEPRINTS[id])
      c.v.equip[piece.slot] = piece
    }
  }
  const mine = params.has('mine')
  if (mine) c.v.unlocked.push('old_mine')
  c.enterDungeon(mine ? 'old_mine' : 'mist_forest')
  if (params.has('passage') && params.has('preview')) return preview(830)
  await waitIdle()
  if (mine) {
    const scene = document.querySelector<HTMLImageElement>('.world.mine img.cavern')
    await scene?.decode()
    if (!scene?.naturalWidth || !scene.classList.contains('ready')) throw new Error('Missing mine artwork')
  } else if (!document.querySelector('.screen .world.forest')) throw new Error('Missing forest')
  if (document.querySelectorAll('.map .edge.active').length !== c.route.value?.reachCount)
    throw new Error('Entrance paths do not match available nodes')
  report.push(`dungeon=${c.screen.value} reach=${c.route.value?.reachCount ?? 0}`)
  if (params.has('tools')) {
    const buttons = document.querySelectorAll<HTMLButtonElement>('.corner .util button')
    if (buttons.length !== 3) throw new Error('Missing utility buttons')
    const muted = c.muted.value
    for (const i of [0,0,1,2]) {
      const before = c.muted.value
      const button = buttons[i]
      const r = button.getBoundingClientRect()
      const hit = document.elementFromPoint(r.x + r.width/2, r.y + r.height/2)
      if (!button.contains(hit)) throw new Error(button.title + ' pointer=' + getComputedStyle(button).pointerEvents + ' hit=' + hit?.tagName)
      hit!.dispatchEvent(new MouseEvent('click', { bubbles:true }))
      await nextTick()
      if (!i) {
        if (button.title !== (c.muted.value ? '开启声音' : '关闭声音') || c.muted.value === before) throw new Error('Mute failed')
      } else {
        const dialog = document.querySelector<HTMLDialogElement>('dialog.system[open]')
        if (!dialog || c.systemPage.value !== (i === 1 ? 'sound' : 'keys')) throw new Error('Panel failed ' + i)
        dialog.close()
        await sleep(100)
      }
    }
    if (muted !== c.muted.value) throw new Error('Unmute failed')
    return preview(50)
  }
  if (measure) await measureScreen('route')
  if (params.has('route') && params.has('preview')) {
    await Promise.all(document.getAnimations().filter(a => a.effect?.getComputedTiming().iterations === 1)
      .map(a => a.finished.catch(() => undefined)))
    return preview()
  }

  for (let step = 0; step < 3; step++) {
    const r = c.route.value
    if (!r) break
    const reach = r.nodes.filter((n) => n.reachable)
    if (!reach.length) break
    if (params.has('trail')) {
      const run = c.state.value.run!
      const node = run.route.nodes.find(n => n.id === reach[0].id)!
      node.kind = step === 0 ? 'chest' : 'event'
      node.event = step === 0 ? null : step === 1 ? 'heal' : 'cache'
      if (step === 1) run.player.hp -= 3
      c.state.value = { ...c.state.value }
      await nextTick()
      if (step && !c.route.value!.nodes.find(n => n.id === node.id)?.unknown) throw new Error('Event revealed before arrival')
      c.pick(node.id)
      await nextTick()
      document.querySelector<HTMLButtonElement>('.sheet-foot .primary')!.click()
      await sleep(660)
      const panel = document.querySelector('.discovery')
      const title = ['宝箱', '篝火', '散落的行囊'][step]
      if (run.steps !== step + 1 || panel?.querySelector('b')?.textContent !== title ||
        !panel.textContent?.includes(step === 1 ? '生命 +3' : '金币 ×') ||
        document.querySelector('.node.current .mark') || panel.scrollWidth > panel.clientWidth)
        throw new Error('Unexpected discovery ' + step + ' ' + panel?.textContent)
      report.push(title)
      if (params.has('preview') && step === Number(params.get('stop') ?? 0)) return preview(0)
      if (step === 2) {
        await sleep(2600)
        if (document.querySelector('.discovery')) throw new Error('Discovery did not close')
      }
      continue
    }
    if (params.has('bosscheck') || params.has('abandon') || params.has('victory')) {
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
      const dungeon = DUNGEONS[run.dungeon]
      node.enemies = [dungeon.boss, ...(params.has('party') ? dungeon.bossMinions : ['slime', 'wolf', 'goblin'])]
      c.go(node.id)
      await sleep(550)
      if (document.querySelector('.world.combat')?.getBoundingClientRect().width !== innerWidth)
        throw new Error('Boss scenery does not fill the viewport')
      if (innerWidth <= 640 && innerHeight >= 500) {
        const hero = document.querySelector('.battle .portrait .big')!.getBoundingClientRect()
        if ([...document.querySelectorAll('.battle .sprite .big')].some(el => el.getBoundingClientRect().left <= hero.right))
          throw new Error('Enemies must stay right of the hero')
        const boss = document.querySelector('.battle .boss .sprite .big')!.getBoundingClientRect()
        const guards = [...document.querySelectorAll('.battle .foe:not(.boss) .sprite .big')].map(el => el.getBoundingClientRect())
        if (guards.some(r => boss.width < r.width * 1.6 || r.top < boss.bottom || Math.abs(r.bottom - guards[0].bottom) > 4))
          throw new Error('Boss formation invalid')
        if (document.querySelector('.battle .boss .telegraph')!.getBoundingClientRect().top < document.querySelector('.round-chip')!.getBoundingClientRect().bottom)
          throw new Error('Boss intent overlaps turn HUD')
      }
      if (!document.querySelector('.encounter.major strong')?.textContent) throw new Error('Missing boss introduction')
      if (params.has('intro') && params.has('preview')) return preview(0)
      if (!scores.includes(mine ? 'mine_boss' : 'forest_boss')) throw new Error('Wrong boss music ' + scores)
      if (params.has('victory')) {
        run.steps = run.route.layers.length
        for (const m of run.monsters) m.hp = 1
        run.battle!.hand = [{ id: 'fireball', uid: 9876, level: 1 }]
        run.battle!.energy = 3
        c.state.value = { ...c.state.value }
        await nextTick()
        await click('.hand .card')
        await sleep(350)
        if (!document.querySelector('.result.gold .loot li') || c.state.value.lastResult?.outcome !== 'cleared')
          throw new Error('Missing victory ledger')
        checkResultIcons()
        if (params.has('preview')) return preview()
        if (scores.filter(s => s === 'victory').length !== 1) throw new Error('Missing victory music ' + scores)
        report.push('victory=ok', scores.slice(-3).join(' → '))
        break
      }
      if (params.has('abandon')) {
        const before = JSON.stringify(c.v)
        await click('.exit-key')
        if (params.has('preview')) return preview()
        await click('.exit-menu .primary')
        if (!c.state.value.run?.battle || document.querySelector('.exit-menu[open]')) throw new Error('Cancel failed')
        await click('.exit-key')
        await click('.exit-menu .abandon')
        await waitIdle()
        if (c.screen.value !== 'village' || c.state.value.run || JSON.stringify(c.v) !== before)
          throw new Error('Abandonment changed inventory or did not return to village')
        report.push('abandon=ok')
        break
      }
      if (params.has('preview') && !params.has('result')) return preview(1100)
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
      await sleep(650)
      if (!document.querySelector('.portrait [data-action="fall"][data-frame="3"]')) throw new Error('Missing defeat pose')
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
      c.v.equip.weapon = rollItem(c.state.value, BLUEPRINTS.mystic_staff)
      node.enemies = ['slime', 'wolf']
      c.go(node.id)
      await sleep(450)
      const b = run.battle!
      if (!document.querySelector('.encounter:not(.major)')) throw new Error('Missing encounter cue')
      const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches
      const ids = ['defend', 'strike', 'heavy_slash', 'lightning', 'armor_pierce', 'thorn_bind', 'magma_slash', 'fireball']
      for (const m of run.monsters) m.hp = m.maxHp = 500
      for (const [i, id] of ids.entries()) {
        if (params.has('preview') && id !== 'lightning') continue
        if (id === 'fireball') for (const m of run.monsters) m.hp = 1
        b.hand = [{ id, uid: 8000+i, level: 1 }]
        if (params.has('preview')) b.hand.push({ id:'defend', uid:9820, level:1 }, { id:'strike', uid:9821, level:1 })
        b.energy = 3
        c.state.value = { ...c.state.value }
        await nextTick()
        const previous = document.querySelectorAll('.battle-fx i').length
        document.querySelector<HTMLButtonElement>('.hand .card')!.click()
        if (c.selecting.value !== null) c.targetEnemy(run.monsters[0].uid)
        await nextTick()
        if (reduced && document.querySelector('.battle-fx i, .battle-fx canvas')) throw new Error('Motion enabled')
        if (!reduced && document.querySelectorAll('.battle-fx i').length <= previous) throw new Error('No effect ' + id)
        if (id === 'lightning' && !reduced) {
          if (!document.querySelector('.battle-fx [data-chain]')) throw new Error('Missing chain arc')
          if (params.has('preview')) return preview(205)
        }
        await sleep(80)
      }
      if (!document.querySelector('.encounter')?.textContent?.includes('战斗胜利')) throw new Error('Missing victory cue')
      if (scores.includes('victory')) throw new Error('Victory music before clear')
      if (run.battle || document.querySelectorAll('.battle-fx canvas').length !== (reduced ? 0 : 2)) throw new Error('Missing final dissolve')
      await sleep(1000)
      if (document.querySelector('.battle-fx i')) throw new Error('Effects leaked')
      const map = c.route.value!
      const walked = map.edges.filter(edge => edge.walked)
      const paths = map.edges.filter(edge => edge.active)
      if (walked.length !== 1 || walked[0].from !== -1 || walked[0].to !== node.id ||
          paths.length !== map.reachCount || paths.some(edge => edge.from !== node.id))
        throw new Error('Route highlighted an unvisited branch')
      const toggle = document.querySelector<HTMLButtonElement>('.log-toggle')
      if (toggle?.offsetWidth) {
        toggle.click()
        await nextTick()
        if (!document.querySelector<HTMLElement>('.log.expanded')?.offsetHeight) throw new Error('Log did not open')
        window.dispatchEvent(new KeyboardEvent('keydown', { key:'Escape' }))
        await nextTick()
        if (document.querySelector('.log.expanded')) throw new Error('Log did not close')
      }
      report.push('8 cards, double KO, effects cleaned, route checked')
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
      if (!matchMedia('(prefers-reduced-motion: reduce)').matches && !document.querySelector('.map [data-walking="true"]')) throw new Error('Missing walking frame')
      await sleep(600)
      const b = c.battle.value!
      if (c.state.value.run?.steps !== 1 || b.enemies.length !== 2) throw new Error('Unexpected step count')
      if (params.has('hud')) {
        await document.fonts.ready
        await sleep(450)
        const battle = c.state.value.run!.battle!
        const original = battle.block
        const positions = () => ['.me > .hp', '.me > .energy', '.hand', '.battle .end'].map(selector =>
          document.querySelector(selector)!.getBoundingClientRect().top)
        const before = positions()
        for (const block of [0, 12, 0, original]) {
          battle.block = block
          c.state.value = { ...c.state.value }
          await nextTick()
          const badge = document.querySelector('.me .blocked')!
          if ((getComputedStyle(badge).visibility === 'visible') !== (block > 0)) throw new Error('Block visibility')
          if (positions().some((y, i) => Math.abs(y - before[i]) > 0.5)) throw new Error('HUD moved on block')
        }
        const costs = document.querySelectorAll('.hand .cost')
        if (!costs.length) throw new Error('Missing costs')
        costs.forEach(cost => {
          const box = cost.getBoundingClientRect()
          const digit = cost.querySelector('.cost-value')!.getBoundingClientRect()
          if (!digit.width) return
          if (Math.abs(box.left + box.right - digit.left - digit.right) > 1 ||
              Math.abs(box.top + box.bottom - digit.top - digit.bottom) > 1) throw new Error('Off-center cost')
        })
        report.push('stable block, centered costs')
      }
      if (params.has('outfit')) {
        const blade = document.querySelector<HTMLImageElement>('.portrait .held')
        if (!blade?.src.includes('mithril_sword')) throw new Error('Equipped weapon missing')
      }
      const index = b.hand.findIndex(h => h.targeted && h.playable)
      document.querySelectorAll<HTMLButtonElement>('.hand button')[index].click()
      await nextTick()
      if (getComputedStyle(document.querySelector('.host')!).visibility !== 'hidden') throw new Error('Map over battle')
      const labels = document.querySelectorAll('.foe .forecast')
      if (labels.length !== 2 || !document.querySelector('.round-chip strong')) throw new Error('Missing forecasts')
      if (params.has('preview') && !params.has('casting') && !params.has('counter')) return preview()
      const header = document.querySelector('.round-chip')!.getBoundingClientRect()
      const intent = document.querySelector('.foe .intent')!.getBoundingClientRect()
      await sleep(350)
      const end = document.querySelector('.battle .end')!.getBoundingClientRect()
      if (end.bottom > innerHeight || header.bottom > intent.top + 1) throw new Error('Battle layout ' + [header.bottom, intent.top, end.bottom])
      report.push('header bottom=' + Math.round(header.bottom) + ' intent top=' + Math.round(intent.top))
      document.querySelector<HTMLElement>('.foe')!.click()
      await nextTick()
      if (c.selecting.value !== null || c.battle.value!.energy >= b.energy) throw new Error('Card not resolved')
      if (!matchMedia('(prefers-reduced-motion: reduce)').matches) {
        const pose = params.has('casting') ? 'cast' : 'attack'
        if (!document.querySelector('.portrait [data-action="' + pose + '"]')) throw new Error('Missing ' + pose)
        if (params.has('casting') && params.has('preview')) {
          await sleep(175)
          return preview(0)
        }
        if (params.has('outfit')) {
          const frame = document.querySelector<HTMLImageElement>('.portrait .big')
          if (!frame?.src.startsWith('data:image/png')) throw new Error('Outfit was lost during attack')
          report.push('equipped attack')
          break
        }
        await sleep(410)
        if (!document.querySelector('.portrait [data-action="idle"]')) throw new Error('Attack did not reset')
        c.endBattleTurn()
        await nextTick()
        if (!document.querySelector('.portrait [data-action="hurt"]')) throw new Error('Missing recoil')
        const foes = [...document.querySelectorAll<HTMLImageElement>('.foe .windup')]
        if (!foes.some(img => img.getAnimations().length && img.naturalWidth > 0)) throw new Error('Missing enemy pose')
        if (params.has('counter') && params.has('preview')) {
          await sleep(128)
          return preview(0)
        }
      }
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
