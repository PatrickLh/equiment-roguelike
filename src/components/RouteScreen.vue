<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { DUNGEONS, MONSTERS } from '../core/data'
import { lootEntries } from '../core/run'
import { salvageCapOf } from '../core/village'
import { lootIcon, lootName, sortByValue } from '../ui/format'
import { xpToNext } from '../core/formulas'
import { heroIcon, itemIcon, monsterIcon, uiIcon } from '../ui/icons'
import { useController } from '../ui/use'
import type { NodeView } from '../ui/controller'
import Backdrop from './Backdrop.vue'
import WorldScene from './WorldScene.vue'
import BattleOverlay from './BattleOverlay.vue'
import UtilBar from './UtilBar.vue'

const c = useController()
const { state, stats, boss, battle, route, shop, busy, dying, notes, askScroll } = c

const hostEl = ref<HTMLElement | null>(null)
const hurt = ref(false)
let hurtRaf = 0
let hurtTimer = 0

// ---------- derived ----------

const run = computed(() => state.value.run ? { ...state.value.run } : null)
const player = computed(() => run.value ? { ...run.value.player } : null)
const maxHp = computed(() => stats.value.stats.maxHp)
const percent = (part: number, whole: number): string => `${Math.max(0, Math.min(100, (100 * part) / Math.max(1, whole)))}%`
const hpPct = computed(() => (player.value ? percent(player.value.hp, maxHp.value) : '0%'))
const xpPct = computed(() => (player.value ? percent(player.value.xp, xpToNext(player.value.level)) : '0%'))
const xpNeed = computed(() => (player.value ? xpToNext(player.value.level) : 0))
const lowHp = computed(() => !!player.value && player.value.hp > 0 && player.value.hp / Math.max(1, maxHp.value) < 0.3)
const lines = computed(() => notes.value.slice(-6))
const inBattle = computed(() => !!battle.value)
const potions = computed(() => c.v.potions)
const scrolls = computed(() => c.v.scrolls)
const pouch = ref<HTMLDialogElement | null>(null)
const loot = computed(() => run.value ? sortByValue(lootEntries(run.value.loot)) : [])
const lootGold = computed(() => run.value?.loot.gold ?? 0)
const picking = computed(() => c.picking.value)
const hero = computed(() => heroIcon('down', c.look.value.armor, c.look.value.helmet))

// The node sheet reads its data through the controller so the rules stay the
// single source of truth for what a node holds.
const info = computed(() => (picking.value !== null ? c.nodeInfo(picking.value) : null))
// Where the hero stands on the map, so the sprite can ride the current node.
const traveling = ref<{ x: number; y: number } | null>(null)
let travelFrame = 0
const heroAt = computed(() => {
  if (traveling.value) return traveling.value
  const r = route.value
  if (!r || r.current < 0) return null
  return r.nodes.find((n) => n.id === r.current) ?? null
})
// The name over the boss node, so the goal reads at a glance.
const bossLabel = computed(() => {
  const r = route.value
  const runState = run.value
  if (!r || !runState) return null
  const node = r.nodes.find((n) => n.kind === 'boss')
  if (!node) return null
  const name = MONSTERS[DUNGEONS[runState.dungeon]?.boss ?? '']?.name ?? 'Boss'
  return { x: node.x, y: node.y, name }
})

// Layout: the route is a tall strip (100 units wide) that scrolls inside the
// host. The controller owns the geometry (layer spacing, padding, height) so
// the viewBox and the node positions can never drift apart again.
const mapHeight = computed(() => route.value?.height ?? 100)
const viewBox = computed(() => `0 0 100 ${mapHeight.value}`)
const mapAspect = computed(() => `100 / ${mapHeight.value}`)

// Paths are gentle S-curves so the map reads like a climbing trail.
function edgePath(e: { x1: number; y1: number; x2: number; y2: number }): string {
  const mx = (e.x1 + e.x2) / 2
  return `M ${e.x1} ${e.y1} C ${mx} ${e.y1}, ${mx} ${e.y2}, ${e.x2} ${e.y2}`
}

function nodeClass(n: NodeView): string[] {
  const cls: string[] = [n.kind]
  if (n.current) cls.push('current')
  if (n.reachable) cls.push('reach')
  if (n.done && !n.current) cls.push('done')
  if (n.danger) cls.push('danger')
  return cls
}

function tapNode(n: NodeView): void {
  if (n.reachable) c.pick(n.id)
}

// ---------- auto-scroll ----------

// The current node is kept around 55% viewport height; at the start (no node
// yet) the strip shows its bottom, where layer 0 waits.
function scrollToCurrent(): void {
  const host = hostEl.value
  if (!host) return
  const cur = host.querySelector('.node.current') as HTMLElement | null
  let top = host.scrollHeight
  if (cur) {
    top = cur.getBoundingClientRect().top - host.getBoundingClientRect().top + host.scrollTop - host.clientHeight * 0.55
  }
  top = Math.max(0, Math.min(top, host.scrollHeight))
  // Instant on purpose: smooth programmatic scrolling silently fails in
  // headless browsers, and the sheet's own animation covers the transition.
  host.scrollTo({ top, behavior: 'auto' })
}

watch(
  () => state.value.run?.cursor,
  () => {
    nextTick(() => scrollToCurrent())
  },
  { immediate: true },
)

// ---------- hurt flash ----------

function flinch(): void {
  hurt.value = false
  window.clearTimeout(hurtTimer)
  // Recreating the element restarts its animation, so quick successive hits each flash.
  hurtRaf = requestAnimationFrame(() => {
    hurt.value = true
  })
  hurtTimer = window.setTimeout(() => {
    hurt.value = false
  }, 340)
}

// Effects play against the positions before the move, so they must run before the scene syncs.
const offEvents = c.onEvents((events) => {
  if (events.some((e) => e.t === 'hit' && e.player)) flinch()
})

onMounted(() => {
  window.addEventListener('keydown', onKey)
  nextTick(() => scrollToCurrent())
})
onBeforeUnmount(() => {
  window.removeEventListener('keydown', onKey)
  window.clearTimeout(hurtTimer)
  cancelAnimationFrame(hurtRaf)
  offEvents()
})

// ---------- keyboard ----------

// The reachable nodes cycle left-to-right; Enter steps onto the picked one.
function cycle(dir: number): void {
  const r = route.value
  const runState = run.value
  if (!r || !runState || runState.battle || runState.event) return
  const reach = r.nodes.filter((n) => n.reachable)
  if (!reach.length) return
  const ids = reach.map((n) => n.id)
  const at = picking.value !== null ? ids.indexOf(picking.value) : -1
  const next = at < 0 ? (dir > 0 ? 0 : ids.length - 1) : (at + dir + ids.length) % ids.length
  c.pick(ids[next])
  // Keep the picked node in view while cycling with the keys.
  nextTick(() => {
    const host = hostEl.value
    const node = host?.querySelector('.node.picked') as HTMLElement | null
    if (host && node) {
      const top = node.getBoundingClientRect().top - host.getBoundingClientRect().top + host.scrollTop - host.clientHeight * 0.55
      host.scrollTo({ top: Math.max(0, top), behavior: 'auto' })
    }
  })
}

function travel(id: number): void {
  const dest = route.value?.nodes.find(n => n.id === id && n.reachable)
  if (!dest || busy.value || traveling.value) return
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return c.go(id)
  const from = heroAt.value ?? { x: 50, y: mapHeight.value - 18 }
  const path = document.createElementNS('http://www.w3.org/2000/svg', 'path')
  path.setAttribute('d', edgePath({ x1: from.x, y1: from.y, x2: dest.x, y2: dest.y }))
  const length = path.getTotalLength()
  const start = performance.now()
  c.pick(null)
  traveling.value = from
  const advance = (now: number) => {
    const t = Math.max(0, Math.min(1, (now - start) / 360))
    const point = path.getPointAtLength(length * t)
    traveling.value = { x: point.x, y: point.y - Math.abs(Math.sin(t * Math.PI * 3)) * 1.4 }
    if (t < 1) travelFrame = requestAnimationFrame(advance)
    else {
      traveling.value = null
      c.go(id)
    }
  }
  travelFrame = requestAnimationFrame(advance)
}

onBeforeUnmount(() => cancelAnimationFrame(travelFrame))

function primary(): void {
  if (askScroll.value) return c.confirmScroll()
  if (battle.value) return c.endBattleTurn()
  if (picking.value !== null) travel(picking.value)
  else cycle(1)
}

function onKey(e: KeyboardEvent): void {
  if (pouch.value?.open || traveling.value || e.ctrlKey || e.metaKey || e.altKey || c.help.value) return
  const k = e.key.length === 1 ? e.key.toLowerCase() : e.key
  if (k === 'Escape') {
    e.preventDefault()
    c.cancel()
    return
  }
  if (busy.value || dying.value) return
  // Inside a battle the map keys sleep; the hand and the turn are the moves.
  if (battle.value) {
    if (k === 'Enter' && e.target instanceof HTMLButtonElement) return
    if (k >= '1' && k <= '9') {
      e.preventDefault()
      c.quickCard(Number(k))
    } else if (k === 'p') {
      e.preventDefault()
      c.battlePotion()
    } else if (k === ' ' || k === 'Enter' || k === 'e') {
      e.preventDefault()
      if (!e.repeat) c.endBattleTurn()
    }
    return
  }
  if (shop.value) return
  if (k === 'ArrowLeft' || k === 'a' || k === 'h') {
    e.preventDefault()
    cycle(-1)
  } else if (k === 'ArrowRight' || k === 'd' || k === 'l') {
    e.preventDefault()
    cycle(1)
  } else if (k === 'p') {
    c.potion()
  } else if (k === 'r') {
    c.scroll()
  } else if (k === ' ' || k === 'Enter') {
    e.preventDefault()
    if (!e.repeat) primary()
  }
}
</script>

<template>
  <div class="screen" :inert="!!traveling" :class="{ battling: inBattle }">
    <Backdrop v-if="run?.dungeon === 'old_mine'" kind="mine" />
    <WorldScene v-else forest />
    <div v-if="!inBattle" class="map-shade" />
    <!-- The scrolling route strip: one node per layer, the boss on top. -->
    <div ref="hostEl" class="host">
      <div class="strip">
        <svg
          v-if="route"
          class="map"
          :viewBox="viewBox"
          :style="{ aspectRatio: mapAspect }"
          aria-label="路线图"
        >
          <g v-for="e in route.edges" :key="`${e.from}-${e.to}`" class="edge" :class="{ active: e.active, walked: e.walked, chosen: e.active && e.to === picking }">
            <path :d="edgePath(e)" />
          </g>

          <!-- entry and boss markers -->
          <text v-if="route" class="zone-label" x="50" :y="mapHeight - 30" text-anchor="middle">入口</text>
          <text v-if="bossLabel" class="zone-label boss" :x="bossLabel.x" :y="bossLabel.y - 10.5" text-anchor="middle">
            Boss · {{ bossLabel.name }}
          </text>

          <g
            v-for="n in route.nodes"
            :key="n.id"
            class="node"
            :class="[nodeClass(n), { picked: picking === n.id }]"
            :transform="`translate(${n.x} ${n.y})`"
            role="button"
            :aria-label="n.title"
            @click="tapNode(n)"
          >
            <circle class="hit" r="9.5" />
            <rect class="ring" x="-5.6" y="-5.6" width="11.2" height="11.2" rx="1" transform="rotate(45)" />
            <circle v-if="n.current" class="halo" r="9" />
            <image class="icon" :class="{ unknown: n.unknown }" :href="n.icon" x="-5" y="-5" width="10" height="10" />
            <text v-if="n.unknown && !n.done" class="mark" dy="0.35em">?</text>
            <text v-else-if="n.done && !n.current" class="mark done" dy="0.35em">✓</text>
          </g>

          <!-- the hero stands on the current node -->
          <g v-if="heroAt" class="hero" :transform="`translate(${heroAt.x} ${heroAt.y - 9})`">
            <image class="hero-sprite" :href="hero" x="-5.5" y="-7.5" width="11" height="11" />
          </g>
        </svg>
      </div>
    </div>

    <div v-if="hurt" class="hurt" />
    <div v-if="lowHp && !inBattle" class="low" />

    <div class="hud">
      <div class="top">
        <div v-if="player" class="status panel">
          <div class="where">
            <b>{{ c.floorLevel().name }}</b>
            <span>推进 {{ c.floorLevel().floor }} / {{ c.floorLevel().floors }} 站</span>
            <em>Lv.{{ player.level }}</em>
          </div>
          <div class="hp">
            <img class="px s16" :src="uiIcon('heart')" alt="">
            <div class="bar hp"><i :style="{ width: hpPct }" /></div>
            <b>{{ player.hp }}<small>/{{ maxHp }}</small></b>
          </div>
          <div class="xp">
            <div class="bar sm xp"><i :style="{ width: xpPct }" /></div>
            <small>{{ player.xp }}/{{ xpNeed }}</small>
          </div>
          <div v-if="player.poison || player.burn" class="ails">
            <span v-if="player.poison" class="ail poison">中毒 {{ player.poison }}</span>
            <span v-if="player.burn" class="ail burn">灼烧 {{ player.burn }}</span>
          </div>
        </div>

        <div v-if="boss" class="boss">
          <span class="token"><img class="px" :src="monsterIcon(boss.id)" alt=""></span>
          <div class="boss-text">
            <b>{{ boss.name }}</b>
            <div class="bar hp"><i :style="{ width: percent(boss.hp, boss.maxHp) }" /></div>
          </div>
        </div>

        <span class="spacer" />
        <div class="corner">
          <button class="chip bag-key" aria-label="查看本次战利品" @click="pouch?.showModal()">
            <img class="px" :src="itemIcon('gold')" alt="">{{ lootGold }}<span class="bag-caption"> · 战利品</span>
          </button>
          <UtilBar />
          <button class="btn sm" @click="c.toTitle()">标题</button>
        </div>
      </div>

      <div class="bottom">
        <div v-if="lines.length && !inBattle" class="log">
          <p v-for="n in lines" :key="n.id" :class="n.kind">{{ n.text }}</p>
        </div>

        <div class="dock">
          <div v-if="!busy && !dying && !inBattle" class="dock-slot">
            <div v-if="askScroll" class="prompt">
              <img class="px s24" :src="itemIcon('scroll')" alt="">用回程券带着全部战利品回村？
              <button class="btn primary sm" @click="c.confirmScroll()">确认撤离</button>
              <button class="btn sm" @click="c.cancelScroll()">取消</button>
            </div>
            <div v-else-if="run && !run.battle && !run.event && route && route.reachCount" class="hintbar">
              <span class="pulse">↑</span>
              <span v-if="run.apprenticePelts && run.steps === 1 && scrolls">狼皮已入库 · 可用回程券回村打造</span>
              <span v-else-if="!run.steps && !c.v.stats.crafts">点亮起的节点，再选「前往」</span>
              <span v-else>选择一个发亮的节点继续前进</span>
            </div>
          </div>

          <div class="keys">
            <button class="key item" :class="{ ready: potions > 0 && !busy }" aria-label="治疗药水" @click="c.potion()">
              <img class="px" :src="itemIcon('potion')" alt="">
              <b class="count" :class="potions ? '' : 'none'">{{ potions }}</b>
              <span class="hint">P</span>
              <span class="label">药水</span>
            </button>
            <button class="key item" :class="{ ready: scrolls > 0 && !busy }" aria-label="回程券" @click="c.scroll()">
              <img class="px" :src="itemIcon('scroll')" alt="">
              <b class="count" :class="scrolls ? '' : 'none'">{{ scrolls }}</b>
              <span class="hint">R</span>
              <span class="label">回程券</span>
            </button>
          </div>
        </div>
      </div>
    </div>

    <!-- The card battle covers the frozen route; the world resumes when it ends. -->
    <dialog ref="pouch" class="panel loot-sheet" aria-label="本次战利品" @click.self="pouch?.close()">
      <section>
        <h2 class="section-title">远征行囊 · {{ loot.length }} 项</h2>
        <p class="muted">通关或撤离可全部带回。阵亡时可抢救 {{ salvageCapOf(state) }} 格，每项占一格。</p>
        <p v-if="!loot.length">尚未拾取战利品。</p>
        <div v-for="e in loot" :key="e.kind + e.id" class="loot-line">
          <img class="px s24" :src="lootIcon(e)" alt="">{{ lootName(e) }} <b>×{{ e.qty }}</b>
        </div>
        <button class="btn primary" autofocus @click="pouch?.close()">继续远征</button>
      </section>
    </dialog>
    <BattleOverlay />

    <!-- Node sheet: what waits there, and the button to step onto it. -->
    <div v-if="info && !inBattle && !busy && !dying" class="sheet-backdrop" @click="c.pick(null)">
      <div class="sheet panel" :class="{ danger: info.danger }" @click.stop>
        <header class="sheet-head">
          <img class="px s48" :src="info.icon" alt="">
          <div class="sheet-title">
            <b>{{ info.title }}</b>
            <p v-for="line in info.lines" :key="line">{{ line }}</p>
          </div>
        </header>

        <div v-if="info.foes.length" class="foes-preview">
          <div v-for="f in info.foes" :key="f.name" class="foe-line" :class="{ elite: f.elite, boss: f.boss }">
            <img class="px s32" :src="f.icon" alt="">
            <div class="foe-stats">
              <b>{{ f.name }}</b>
              <small>生命 {{ f.hp }} · 攻击 {{ f.atk }} · 防御 {{ f.def }}</small>
              <small class="dim">{{ f.desc }}</small>
            </div>
          </div>
        </div>

        <footer class="sheet-foot">
          <button class="btn primary" :disabled="!info.reachable" @click="travel(info.id)">前往</button>
          <button class="btn ghost" @click="c.pick(null)">取消</button>
        </footer>
      </div>
    </div>

    <!-- Merchant event: spend the run's gold on the spot. -->
    <div v-if="shop && !inBattle" class="sheet-backdrop">
      <div class="sheet panel shop" @click.stop>
        <header class="sheet-head">
          <img class="px s48" :src="itemIcon('gold')" alt="">
          <div class="sheet-title">
            <b>行商的帐篷</b>
            <p>花的是这次远征捡到的金币（{{ lootGold }}），买下的东西跟着战利品一起带回去。</p>
          </div>
        </header>

        <div class="wares">
          <div v-for="(w, i) in shop" :key="i" class="ware" :class="{ sold: w.sold }">
            <img class="px s32" :src="w.icon" alt="">
            <div class="ware-text">
              <b>{{ w.name }}</b>
              <small>{{ w.desc }}</small>
            </div>
            <button class="btn sm" :class="{ primary: !w.sold }" :disabled="w.sold || !w.affordable" @click="c.buyWare(i)">
              {{ w.sold ? '已买' : `${w.price} 金` }}
            </button>
          </div>
        </div>

        <footer class="sheet-foot">
          <button class="btn primary" @click="c.leaveEvent()">离开帐篷</button>
        </footer>
      </div>
    </div>
  </div>
</template>

<style scoped>
.screen {
  position: absolute;
  inset: 0;
  background: radial-gradient(ellipse at 50% 100%, #161226 0%, #0b0a10 70%);
}
/* While a battle is on, the map's own controls step aside for the overlay. */
.screen.battling .host { visibility: hidden; }
.screen.battling .bottom {
  display: none;
}
.screen.battling .top > .status {
  display: none;
}
.screen.battling .top > .boss {
  display: none;
}
.screen.battling .hud {
  z-index: 8;
}

/* ---------- the scrolling route strip ---------- */
.host {
  position: absolute;
  inset: 0;
  overflow-y: auto;
  overflow-x: hidden;
  touch-action: pan-y;
  overscroll-behavior: contain;
  -webkit-overflow-scrolling: touch;
  scrollbar-width: thin;
  scrollbar-color: #3d3556 transparent;
  /* Fades the map into the HUD zones at both ends. */
  mask-image: linear-gradient(180deg, transparent 0, #000 7%, #000 93%, transparent 100%);
  -webkit-mask-image: linear-gradient(180deg, transparent 0, #000 7%, #000 93%, transparent 100%);
}
.strip {
  width: min(100%, 420px);
  margin: 0 auto;
  padding: 0 0.2rem;
}
.map {
  display: block;
  width: 100%;
  height: auto;
  touch-action: pan-y;
}
.hurt,
.low {
  position: absolute;
  inset: 0;
  pointer-events: none;
  background: radial-gradient(ellipse at center, transparent 45%, rgba(229, 72, 77, 0.55) 100%);
}
.hurt {
  animation: hurt-flash 0.34s ease-out both;
}
.low {
  background: radial-gradient(ellipse at center, transparent 55%, rgba(229, 72, 77, 0.3) 100%);
  animation: low-pulse 1.4s ease-in-out infinite;
}

/* ---------- map drawing ---------- */
.edge path {
  fill: none;
  stroke: #b5ccce8f;
  stroke-width: .65;
  stroke-linecap: round;
}
.edge.walked path {
  stroke: #574a78;
}
.edge.active path {
  stroke: var(--gold);
  stroke-width: 2;
  filter: drop-shadow(0 0 1px rgba(224, 180, 92, 0.9));
}
.zone-label {
  fill: var(--dim);
  font-size: 3.6px;
  letter-spacing: 0.4px;
  pointer-events: none;
}
.zone-label.boss {
  fill: #ff8a8f;
}
.node {
  cursor: pointer;
}
.node .hit {
  fill: transparent;
}
.node .ring {
  fill: #101d2eec;
  stroke: #b6ced396;
  stroke-width: .55;
  transition: filter 0.15s ease, stroke 0.15s ease;
}
.node .icon {
  image-rendering: pixelated;
  pointer-events: none;
}
.node .icon.unknown {
  opacity: 0;
}
.node .mark {
  fill: var(--gold-hi);
  font-size: 6px;
  font-weight: 700;
  text-anchor: middle;
  pointer-events: none;
}
.node .mark.done {
  fill: var(--good);
  font-size: 5px;
}
.node.danger .ring {
  stroke: #8a2f3a;
}
.node.reach .ring {
  stroke: var(--gold);
  stroke-width: .85;
  filter: drop-shadow(0 0 2px rgba(224, 180, 92, 0.9));
}
.node.reach .icon {
  animation: node-pulse 1.6s ease-in-out infinite;
}
.node.reach:hover .ring,
.node:focus-visible .ring {
  stroke: var(--gold-hi);
  filter: drop-shadow(0 0 3px rgba(255, 217, 138, 1));
}
.node.picked .ring {
  stroke: #fff;
  stroke-width: 2;
  filter: drop-shadow(0 0 4px rgba(255, 255, 255, 0.9));
}
.node.done .ring {
  fill: #141020;
  stroke: #322b46;
}
.node.done .icon {
  opacity: 0.32;
  filter: grayscale(0.7);
}
.node.current .ring {
  stroke: var(--gold-hi);
  stroke-width: .85;
}
.node.current .halo {
  fill: none;
  stroke: rgba(255, 217, 138, 0.65);
  stroke-width: 0.7;
  animation: halo-breathe 2s ease-in-out infinite;
  pointer-events: none;
}
.hero .hero-sprite {
  image-rendering: pixelated;
  pointer-events: none;
  filter: drop-shadow(0 1px 1px rgba(0, 0, 0, 0.6));
  animation: hero-bob 1.8s ease-in-out infinite;
}

/* ---------- hud ---------- */
.hud {
  position: absolute;
  inset: 0;
  display: flex;
  flex-direction: column;
  justify-content: space-between;
  pointer-events: none;
}
.hud button {
  pointer-events: auto;
}
.top {
  display: flex;
  align-items: flex-start;
  gap: 0.6rem;
  padding: max(0.6rem, env(safe-area-inset-top)) 0.7rem 0.6rem;
}
.spacer {
  flex: 1;
}
.status {
  min-width: 12.5rem;
  padding: 0.4rem 0.6rem;
}
.where {
  display: flex;
  align-items: baseline;
  gap: 0.4rem;
  margin-bottom: 0.2rem;
}
.where b {
  color: var(--gold-hi);
  letter-spacing: 0.08em;
}
.where span {
  color: var(--muted);
  font-size: 11.5px;
}
.where em {
  margin-left: auto;
  color: var(--xp);
  font-style: normal;
  font-weight: 700;
}
.hp {
  display: flex;
  align-items: center;
  gap: 0.35rem;
}
.hp .bar {
  flex: 1;
}
.hp b {
  min-width: 3.4rem;
  text-align: right;
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
}
.hp small {
  color: var(--muted);
  font-weight: 400;
}
.xp {
  display: flex;
  align-items: center;
  gap: 0.35rem;
  margin-top: 0.2rem;
  padding-left: 1.35rem;
}
.xp .bar {
  flex: 1;
}
.xp small {
  color: var(--dim);
  font-size: 11px;
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
}
.ails {
  display: flex;
  gap: 0.3rem;
  margin-top: 0.25rem;
}
.ail {
  padding: 0 0.4em;
  border: 1px solid currentColor;
  border-radius: 4px;
  font-size: 11px;
  line-height: 1.5;
}
.ail.poison {
  color: #a8e89a;
}
.ail.burn {
  color: #ffa070;
}

.boss {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  flex: 1;
  max-width: 26rem;
  padding: 0.3rem 0.7rem 0.3rem 0.3rem;
  border: 1px solid #7a2a33;
  border-radius: 10px;
  background: linear-gradient(180deg, rgba(58, 18, 26, 0.9), rgba(30, 10, 16, 0.92));
  box-shadow: 0 0 18px rgba(229, 72, 77, 0.25);
  animation: rise-in 0.4s ease-out;
}
.token {
  display: grid;
  place-items: center;
  width: 2.8rem;
  height: 2.8rem;
  border: 1px solid #a03040;
  border-radius: 8px;
  background: radial-gradient(circle at 50% 30%, #4a1d26, #1a0a10);
}
.token .px {
  width: 2.1rem;
  height: 2.1rem;
}
.boss-text {
  display: grid;
  flex: 1;
  gap: 0.15rem;
}
.boss-text b {
  color: #ffb3b8;
  letter-spacing: 0.1em;
}
.corner {
  display: flex;
  align-items: center;
  gap: 0.4rem;
}
.corner .chip {
  font-weight: 700;
  font-variant-numeric: tabular-nums;
}

.bottom {
  position: relative;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 0.4rem;
  padding: 0 0.7rem max(0.6rem, env(safe-area-inset-bottom));
}
.log {
  align-self: flex-start;
  max-width: min(24rem, 52vw);
  font-size: 11.5px;
  line-height: 1.45;
  text-shadow: 0 1px 2px #000, 0 0 4px #000;
}
.log p {
  color: #cfc8dc;
}
.log p.good {
  color: #b9f0c0;
}
.log p.bad {
  color: #ffb3b8;
}
.log p.skill {
  color: #dcc6ff;
}
.dock {
  display: grid;
  justify-items: center;
  gap: 0.35rem;
}
.dock-slot {
  min-height: 2.2rem;
  display: grid;
  place-items: center;
}
.hintbar {
  display: flex;
  align-items: center;
  gap: 0.4rem;
  padding: 0.3rem 1rem;
  border: 1px solid var(--line);
  border-radius: 999px;
  background: rgba(16, 13, 24, 0.88);
  color: var(--muted);
  font-size: 13px;
  white-space: nowrap;
}
.pulse {
  color: var(--gold);
  animation: bob 1.2s ease-in-out infinite;
}
.prompt {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: center;
  gap: 0.4rem;
  max-width: min(40rem, 88vw);
  padding: 0.3rem 0.4rem 0.3rem 0.5rem;
  border: 1px solid var(--line-hi);
  border-radius: 999px;
  background: rgba(20, 16, 30, 0.94);
  box-shadow: 0 6px 18px rgba(0, 0, 0, 0.45);
  font-size: 13px;
  text-align: center;
  animation: rise-in 0.25s ease-out;
}
.keys {
  display: flex;
  align-items: flex-end;
  gap: 0.35rem;
  padding: 0.35rem;
  border: 1px solid var(--line);
  border-radius: 12px;
  background: rgba(16, 13, 24, 0.86);
  box-shadow: 0 8px 20px rgba(0, 0, 0, 0.45);
}
.key {
  position: relative;
  display: grid;
  justify-items: center;
  gap: 0.05rem;
  width: 3.4rem;
  padding: 0.25rem 0.1rem 0.15rem;
  overflow: hidden;
  border: 1px solid var(--line-hi);
  border-radius: 8px;
  background: radial-gradient(circle at 50% 30%, #2c2542, #16121f);
  transition: border-color 0.15s ease, filter 0.15s ease, transform 0.1s ease;
}
.key > .px {
  width: 2rem;
  height: 2rem;
}
.key.ready:hover {
  border-color: var(--gold);
  filter: brightness(1.18);
}
.key.ready:active {
  transform: scale(0.94);
}
.hint {
  position: absolute;
  top: 1px;
  left: 3px;
  color: var(--gold);
  font-size: 0.66rem;
  font-weight: 700;
  line-height: 1.2;
}
.label {
  max-width: 100%;
  overflow: hidden;
  color: var(--muted);
  font-size: 0.66rem;
  line-height: 1.2;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.count {
  position: absolute;
  right: 2px;
  bottom: 0.9rem;
  padding: 0 0.25em;
  border-radius: 4px;
  background: rgba(8, 6, 14, 0.8);
  color: var(--gold-hi);
  font-size: 0.76rem;
  line-height: 1.3;
  font-variant-numeric: tabular-nums;
}
.count.none {
  color: var(--bad);
}

/* ---------- sheets ---------- */
.sheet-backdrop {
  position: absolute;
  inset: 0;
  z-index: 10;
  display: flex;
  align-items: flex-end;
  justify-content: center;
  padding: 0 0 max(0.6rem, env(safe-area-inset-bottom));
  background: linear-gradient(180deg, transparent 30%, rgba(5, 4, 10, 0.72));
  animation: fade-in 0.2s ease-out;
}
.sheet {
  display: grid;
  gap: 0.6rem;
  width: min(30rem, calc(100vw - 1.2rem));
  max-height: min(70vh, 30rem);
  overflow: auto;
  padding: 0.7rem 0.8rem;
  animation: sheet-up 0.25s ease-out;
}
.sheet.danger {
  border-color: #8a2f3a;
}
.sheet-head {
  display: flex;
  align-items: center;
  gap: 0.6rem;
}
.sheet-title b {
  color: var(--gold-hi);
  font-size: 1.05rem;
}
.sheet-title p {
  color: var(--muted);
  font-size: 13px;
}
.foes-preview {
  display: grid;
  gap: 0.4rem;
}
.foe-line {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  padding: 0.3rem 0.4rem;
  border: 1px solid var(--line);
  border-radius: 8px;
  background: rgba(23, 20, 31, 0.8);
}
.foe-line.elite {
  border-color: #b88a3a;
}
.foe-line.boss {
  border-color: #a03040;
  box-shadow: 0 0 10px rgba(255, 95, 109, 0.25);
}
.foe-stats {
  display: grid;
  gap: 0.05rem;
  min-width: 0;
}
.foe-stats b {
  color: #efe9ff;
}
.foe-stats small {
  color: var(--muted);
  font-size: 12.5px;
}
.foe-stats .dim {
  overflow: hidden;
  color: var(--dim);
  font-size: 12px;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.sheet-foot {
  display: flex;
  gap: 0.5rem;
}
.sheet-foot .btn {
  min-height: 2.6rem;
}
.wares {
  display: grid;
  gap: 0.4rem;
}
.ware {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  padding: 0.35rem 0.45rem;
  border: 1px solid var(--line);
  border-radius: 8px;
  background: rgba(23, 20, 31, 0.8);
}
.ware.sold {
  opacity: 0.55;
}
.ware-text {
  display: grid;
  flex: 1;
  gap: 0.05rem;
  min-width: 0;
}
.ware-text b {
  color: #efe9ff;
}
.ware-text small {
  color: var(--muted);
  font-size: 12.5px;
}

/* ---------- responsive ---------- */
@media (max-width: 620px) {
  .status {
    min-width: 10rem;
    padding: 0.3rem 0.5rem;
  }
  .where span {
    font-size: 11.5px;
  }
  .log {
    max-width: min(14.5rem, 42vw);
    font-size: 11.5px;
  }
  .key {
    width: 3.2rem;
  }
  .key > .px {
    width: 1.8rem;
    height: 1.8rem;
  }
  .corner .btn.sm {
    min-width: 0;
    padding: 0.1rem 0.5rem;
  }
}
@media (max-height: 480px) {
  .bottom .log {
    display: none;
  }
  .hintbar {
    font-size: 12px;
  }
}

/* ---------- animations ---------- */
@keyframes hurt-flash {
  0% {
    opacity: 0;
  }
  18% {
    opacity: 1;
  }
  100% {
    opacity: 0;
  }
}
@keyframes low-pulse {
  50% {
    opacity: 0.35;
  }
}
@keyframes node-pulse {
  50% {
    filter: brightness(1.35);
  }
}
@keyframes halo-breathe {
  50% {
    opacity: 0.4;
  }
}
@keyframes hero-bob {
  50% {
    transform: translateY(0.8px);
  }
}
@keyframes sheet-up {
  from {
    opacity: 0;
    transform: translateY(1.5rem);
  }
}
@keyframes fade-in {
  from {
    opacity: 0;
  }
}
.edge.chosen path { stroke: var(--gold-hi); stroke-width: .65; stroke-dasharray: 3 1; }
@media (prefers-reduced-motion: reduce) {
  .hero .hero-sprite, .node.current .halo { animation: none; }
}
.loot-sheet { margin: auto; padding: 0; color: var(--text); width: min(26rem, 92vw); max-height: 84dvh; border: 2px solid #956839; }
.loot-sheet::backdrop { background: #07061175; backdrop-filter: blur(2px); }
.loot-sheet section { padding: 1rem; display: grid; gap: 0.65rem; }
.loot-line { display: flex; align-items: center; gap: 8px; border-bottom: 1px solid var(--line); padding-bottom: 5px; }
.loot-line b { margin-left: auto; color: var(--gold-hi); }
.bag-key { min-height: 36px; white-space: nowrap; }
.map-shade {
  position: absolute;
  inset: 0;
  background: linear-gradient(#090817cc, #0d0e2055 40%, #090817dd),
    radial-gradient(ellipse 340px 100% at center, #070f1edb, #08132236);
}
@media (max-width: 460px) {
  .top { gap: 2px; padding-inline: 4px; }
  .corner { gap: 2px; }
  .corner .bag-key { padding: 3px; }
  .bag-caption { display: none; }
  .status { min-width: 0; }
}
.sheet, .loot-sheet { backdrop-filter: blur(1px); border-color: #cad5df80; }
@media (prefers-reduced-motion: reduce) {
  .sheet-backdrop, .sheet { animation: none; }
}

.screen .status, .screen .hintbar, .screen .prompt { background:var(--glass); border-block:1px solid var(--line-hi); border-radius:0; }
.where b { font-family:var(--display); }
.screen .sheet { background:linear-gradient(120deg,#13100ef7,#29231fe6); border-block:1px solid #e6c694b0; }
@media(min-width:960px) and (min-height:600px) {
  .screen .top { padding:2.5vh 3vw; }
  .screen .status { width:20rem; padding:1rem; }
  .where b { font-size:1.3rem; }
  .screen .sheet-backdrop { justify-content:flex-end; align-items:center; padding-right:3vw; }
  .screen .sheet { width:30vw; padding:1.5rem; }
  .screen .bottom { padding-inline:2vw; }
}

@media(max-width:640px) and (min-height:500px) {
  .screen.battling :deep(.forest) { bottom:42%; background-size:118dvh auto; }
}
</style>
