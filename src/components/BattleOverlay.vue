<script setup lang="ts">
import { computed, onBeforeUnmount, reactive, ref, watch } from 'vue'
import { directDamage, enemiesOf, incomingDamage } from '../core/battle'
import { actions, contact, gripStyle, offensivePose, type Action } from '../ui/motion'
import { atlasIcon } from '../ui/atlas'
import { blueprintIcon, heroIcon, itemIcon, skillIcon, uiIcon } from '../ui/icons'
import { useController } from '../ui/use'
import type { EnemyView, HandView } from '../ui/controller'
import type { Ev } from '../core/types'

const props = defineProps<{ dressed: (src: string) => string }>()
const c = useController()
const { state, stats, busy, notes, selecting } = c
// Keep the last battlefield during the controller's existing death transition.
const battle = computed<typeof c.battle.value>(previous => c.dying.value ? previous ?? null : c.battle.value)
const action = ref<Action | 'idle'>('idle')
const frame = ref(0)
const weapon = computed(() => c.v.equip.weapon?.bp)
let timer = 0
function animateHero(next: Action) {
  window.clearTimeout(timer)
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches
  action.value = reduced && next !== 'fall' ? 'idle' : next
  frame.value = reduced && next === 'fall' ? 3 : 0
  if (reduced) return
  const duration = next === 'fall' ? 160 : 78
  const tick = () => {
    if (frame.value < 3) frame.value++
    else {
      if (next !== 'fall') {
        action.value = 'idle'
        frame.value = 0
      }
      return
    }
    timer = window.setTimeout(tick, duration)
  }
  timer = window.setTimeout(tick, duration)
}

interface Pop {
  id: number
  text: string
  cls: string
  delay: number
  lane: number
}
const enemyPops = reactive<Record<number, Pop[]>>({})
const playerPops = ref<Pop[]>([])
const arena = ref<HTMLElement | null>(null)
let popId = 0

const player = computed(() => state.value.run ? { ...state.value.run.player } : null)
const maxHp = computed(() => stats.value.stats.maxHp)
const hpPct = computed(() => (player.value ? `${Math.max(0, Math.min(100, (100 * player.value.hp) / Math.max(1, maxHp.value)))}%` : '0%'))
const hero = computed(() => action.value === 'idle'
  ? heroIcon('down', c.look.value.armor, c.look.value.helmet)
  : props.dressed(actions[action.value][frame.value]))
const lines = computed(() => {
  const last = notes.value[notes.value.length - 1]
  return last && !c.toasts.value.some(t => t.id === last.id && t.kind !== 'info') ? [last] : []
})
const lowHp = computed(() => !!player.value && player.value.hp > 0 && player.value.hp / Math.max(1, maxHp.value) < 0.3)
const selectingCard = computed(() => battle.value?.hand.find((h) => h.uid === selecting.value) ?? null)

const hoveredCard = ref<number | null>(null)
const inspectedCard = computed(() => {
  const hand = battle.value?.hand ?? []
  return hand.find(h => h.uid === hoveredCard.value) ?? selectingCard.value ?? hand.find(h => h.playable) ?? hand[0]
})

const threat = computed(() => {
  const run = state.value.run
  if (!run?.battle) return null
  return incomingDamage(stats.value, enemiesOf(run), run.player.hp, run.battle.block)
})
const forecasts = computed(() => {
  const run = state.value.run
  const card = run?.battle?.hand.find(h => h.uid === selecting.value)
  const out: Record<number, { min: number; max: number }> = {}
  if (run && card) for (const foe of enemiesOf(run)) {
    const range = directDamage(stats.value, card, foe)
    if (range) out[foe.uid] = range
  }
  return out
})
const exhausted = computed(() => !battle.value?.hand.some(h => h.playable))

// Floating combat text driven by the rules' own events: hits and heals turn
// into popups on whichever enemy they name, so the numbers can never lie.
function pop(target: number | 'player', text: string, cls: string, delay = 0): void {
  const lanes = target === 'player' ? playerPops.value : enemyPops[target] ?? []
  const p: Pop = { id: ++popId, text, cls, delay, lane: lanes.length % 3 }
  const drop = (): void => {
    if (target === 'player') playerPops.value = playerPops.value.filter((x) => x.id !== p.id)
    else enemyPops[target] = (enemyPops[target] ?? []).filter((x) => x.id !== p.id)
  }
  if (target === 'player') playerPops.value = [...playerPops.value, p]
  else enemyPops[target] = [...(enemyPops[target] ?? []), p]
  window.setTimeout(drop, 1000 + delay)
}

function impact(selector: string, delay: number, critical = false): void {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return
  const target = arena.value?.querySelector(selector)
  if (!target) return
  const foe = target.closest('.foe')
  const direction = foe ? 1 : -1
  const strength = (critical ? 11 : 6) * (foe?.classList.contains('boss') ? .55 : 1)
  target.animate([0, 1, .85, -.27, 0].map((x, i) => ({
    translate: Math.round(direction * x * strength) + 'px 0',
    scale: i === 1 ? '.94 1.04' : '1',
    filter: i === 1 ? 'brightness(2.3) saturate(.4)' : 'brightness(1)',
    offset: [0,.18,.36,.72,1][i],
  })), { delay, duration: critical ? 310 : 220, easing: 'steps(9)' })
  foe?.querySelector('.hpbar')?.animate([{ filter:'brightness(2.6)' }, { filter:'brightness(1)' }], { delay, duration:240 })
}

const offEvents = c.onEvents((events: Ev[]) => {
  if (events.some(e => e.t === 'playerDie')) animateHero('fall')
  else if (events.some(e => e.t === 'hit' && e.player)) animateHero('hurt')
  else {
    const card = events.find(e => e.t === 'card')
    if (card && card.id !== 'defend') animateHero(offensivePose(weapon.value, card.id))
  }
  const heavy = events.some(e => e.t === 'card' && e.id === 'heavy_slash')
  const moving = !matchMedia('(prefers-reduced-motion: reduce)').matches
  let delay = moving && events.some(e => e.t === 'card' && e.id !== 'defend') ? contact.hero : 0
  let index = 0
  for (const e of events) {
    if (moving && e.t === 'enemyAction') delay = contact.foe + index++ * contact.stagger
    if (e.t === 'chain') {
      if (moving) delay += contact.chain
      pop(e.uid, '连锁', 'block', delay)
    }
    if (e.t === 'hit') {
      if (e.player) {
        pop('player', `-${e.amount}`, e.crit ? 'crit' : 'dmg', delay)
        impact('.portrait', delay)
      } else {
        const uid = e.uid ?? -1
        if (battle.value?.enemies.some((en) => en.uid === uid)) {
          pop(uid, `-${e.amount}`, e.crit ? 'crit' : 'dmg', delay)
          impact(`[data-foe="${uid}"] .sprite`, delay, e.crit || heavy)
        }
      }
    } else if (e.t === 'miss') {
      pop('player', '闪避', 'block', delay)
    } else if (e.t === 'heal') {
      pop('player', `+${e.amount}`, 'heal')
    } else if (e.t === 'block' && e.amount > 0) {
      pop('player', `格挡 ${e.amount}`, 'block', delay)
    }
  }
})

onBeforeUnmount(() => {
  window.clearTimeout(timer)
  offEvents()
})

watch(
  () => battle.value === null,
  (gone) => {
    if (gone) {
      window.clearTimeout(timer)
      action.value = 'idle'
      frame.value = 0
      for (const k of Object.keys(enemyPops)) delete enemyPops[Number(k)]
      playerPops.value = []
    }
  },
)

function cardIcon(h: HandView): string {
  return skillIcon(h.id)
}

function intentIcon(e: EnemyView): string | null {
  if (e.intent.kind === 'attack' || e.intent.kind === 'sweep') return uiIcon('crit')
  if (e.intent.kind === 'charge') return uiIcon('anvil')
  return null
}

function enemyTitle(e: EnemyView): string {
  return `${e.name} · 生命 ${e.hp}/${e.maxHp} · 攻击 ${e.atk} · 防御 ${e.def}`
}

const fan = computed(() => {
  const n = battle.value?.hand.length ?? 0
  return (i: number): { rotate: string; dy: string; z: number } => {
    const mid = (n - 1) / 2
    const off = i - mid
    return {
      rotate: `${off * (n > 5 ? 4 : 6)}deg`,
      dy: `${Math.abs(off) * (n > 5 ? 5 : 7)}px`,
      z: 10 + i,
    }
  }
})

function moveCard(index: number, step: number) {
  const cards = arena.value?.querySelectorAll<HTMLButtonElement>('.hand .card')
  if (cards?.length) cards[(index + step + cards.length) % cards.length].focus()
}
</script>

<template>
  <div v-if="battle" :inert="c.dying.value" ref="arena" class="battle" :class="{ selecting: !!selectingCard, mine: state.run?.dungeon === 'old_mine' }">
    <div class="veil" />

    <!-- battle stage: the enemies -->
    <div class="stage">
      <div class="round-chip">
        <b>回合 {{ battle.round }}</b>
        <strong v-if="threat" :class="threat.max ? 'bad' : 'good'" title="按当前格挡和减伤估算，不计闪避及持续伤害">直伤预估 {{ threat.min }}–{{ threat.max }}</strong>
        <span v-if="state.run?.steps === 1 && !c.v.stats.crafts && battle.round === 1">出牌耗能 · 格挡减伤</span>
        <span v-else>牌库 {{ battle.draw }} · 弃牌 {{ battle.discard }}</span>
      </div>

      <div class="foes" :class="{ crowded: battle.enemies.length > 2, retinue: battle.enemies.some(e => e.boss) }">
        <div
          v-for="e in battle.enemies"
          :key="e.uid"
          class="foe" :data-foe="e.uid" :data-species="e.species"
          :class="{ boss: e.boss, elite: e.elite, target: !!selectingCard }"
          :title="enemyTitle(e)"
          @click="c.targetEnemy(e.uid)"
        >
          <div class="telegraph">
            <div v-if="e.intent.kind !== 'idle' || e.intent.label !== '待机'" class="intent" :class="e.intent.kind">
              <img v-if="intentIcon(e)" class="px s16" :src="intentIcon(e)!" alt="">
              <b>{{ e.intent.label }}</b>
              <em v-if="e.intent.damage">{{ e.intent.damage }}</em>
            </div>
            <strong v-if="forecasts[e.uid]" class="forecast">−{{ forecasts[e.uid].min }}～{{ forecasts[e.uid].max }}</strong>
          </div>
          <div class="sprite">
            <img class="px big" :src="e.icon" alt="">
            <img v-if="atlasIcon('act-' + e.species)" class="px windup" :src="atlasIcon('act-' + e.species)" alt="">
            <div class="pops">
              <span v-for="p in enemyPops[e.uid] ?? []" :key="p.id" class="pop" :class="p.cls" :style="{ animationDelay: p.delay + 'ms', marginLeft: [0, -24, 24][p.lane] + 'px' }">{{ p.text }}</span>
            </div>
          </div>
          <div class="foe-name" :class="{ boss: e.boss, elite: e.elite }">
            {{ e.elite && !e.boss ? '精英 · ' : '' }}{{ e.name }}
          </div>
          <div class="hpbar">
            <u :style="{ width: e.hp / e.maxHp * 100 + '%' }" />
            <span v-if="forecasts[e.uid]" class="loss" :style="{ left: Math.max(0, e.hp - forecasts[e.uid].max) / e.maxHp * 100 + '%', width: Math.min(e.hp, forecasts[e.uid].max) / e.maxHp * 100 + '%' }" />
            <i :style="{ width: `${Math.max(0, (100 * e.hp) / Math.max(1, e.maxHp))}%` }" /></div>
          <div class="foe-stats">
            <span class="stat"><img class="px s16" :src="uiIcon('heart')" alt="">{{ e.hp }}/{{ e.maxHp }}</span>
            <span v-if="e.stun > 0" class="badge stun">眩晕 {{ e.stun }}</span>
            <span v-if="e.burn > 0" class="badge burn">燃烧 {{ e.burn }}</span>
          </div>
        </div>
      </div>
    </div>

    <div v-if="selectingCard" class="aim-hint">
      <img class="px s24" :src="cardIcon(selectingCard)" alt="">
      {{ selectingCard.name }} · 点选目标，显示非暴击直伤 · 再点牌取消
    </div>

    <!-- the player's table -->
    <div class="table">
      <div class="side">
        <div class="portrait" :class="{ low: lowHp }">
          <img v-if="weapon" class="px held" :src="blueprintIcon(weapon)" :style="gripStyle(action, frame, weapon)" alt="">
          <img class="px big" :data-action="action" :data-frame="frame" :src="hero" alt="">
          <div class="pops">
            <span v-for="p in playerPops" :key="p.id" class="pop" :class="p.cls" :style="{ animationDelay: p.delay + 'ms', marginLeft: [0, -24, 24][p.lane] + 'px' }">{{ p.text }}</span>
          </div>
        </div>
        <div class="me">
          <div class="identity"><i class="bust" aria-hidden="true"></i><span>见习铁匠</span><small>Lv. {{ player?.level }}</small></div>
          <div class="hp">
            <img class="px s16" :src="uiIcon('heart')" alt="">
            <div class="bar hp"><i :style="{ width: hpPct }" /></div>
            <b>{{ player?.hp }}<small>/{{ maxHp }}</small></b>
          </div>
          <div class="blocked" :class="{ inactive: battle.block <= 0 }">
            <img class="px s16" :src="uiIcon('shield')" alt="">
            <b>格挡 {{ battle.block }}</b>
          </div>
          <div class="energy">
            <span v-for="n in battle.maxEnergy" :key="n" class="pip" :class="{ on: n <= battle.energy }" />
            <b>{{ battle.energy }}/{{ battle.maxEnergy }}</b>
          </div>
        </div>
      </div>

      <section class="orders" aria-label="战斗指令">
        <div class="command-title"><svg width="30" height="32" viewBox="0 0 30 32" aria-hidden="true" stroke="currentColor" fill="none">
          <path d="M15 1 28 8V24L15 31 2 24V8Z M9 20 19 8 22 7 22 11 12 22 M7 17 15 25 M7 25 11 21"/>
        </svg>行动 <span>手牌 {{ battle.hand.length }}</span></div>
        <div class="hand" @pointerleave="hoveredCard = null">
          <button
            v-for="(h, i) in battle.hand"
            :key="h.uid" :data-card="h.uid"
            class="card"
            :class="{ dim: !h.playable || busy, picked: selecting === h.uid, inspected: inspectedCard?.uid === h.uid, skill: h.kind === 'skill' }"
            :style="{ transform: `rotate(${fan(i).rotate}) translateY(${fan(i).dy})`, zIndex: fan(i).z }"
            :aria-pressed="selecting === h.uid"
            :aria-label="h.name + '，消耗' + h.cost + '能量，' + h.desc"
            @focus="hoveredCard = h.uid" @blur="hoveredCard = null"
            @pointermove="hoveredCard = h.uid"
            @keydown.up.prevent="moveCard(i, -1)"
            @keydown.down.prevent="moveCard(i, 1)"
            @click="c.pressCard(h.uid)"
          >
            <span class="cost" :class="{ free: h.cost === 0 }">
              <span class="cost-value">{{ h.cost }}</span>
              <span v-if="h.cost > 0 && h.cost <= 6" class="gems" aria-hidden="true"><i v-for="n in h.cost" :key="n" :class="{ spent:n > battle.energy }" /></span>
            </span>
            <img class="px art" :src="cardIcon(h)" alt="">
            <b class="name">{{ h.name }}</b>
            <p class="desc">{{ h.desc }}</p>
            <span class="hint">{{ h.index }}</span>
          </button>
        </div>
        <div v-if="inspectedCard" class="command-help">
          <div><span>消耗能量</span><b>{{ inspectedCard.cost }}</b></div>
          <p :key="inspectedCard.uid">{{ inspectedCard.desc }}</p>
        </div>
      </section>

      <div class="actions">
        <button class="btn item" :class="{ ready: battle.potions > 0 && !busy }" @click="c.battlePotion()">
          <img class="px s24" :src="itemIcon('potion')" alt="">
          <b>{{ battle.potions }}</b>
          <span class="label">药水 (P)</span>
        </button>
        <button class="btn primary end" :class="{ busy, exhausted }" @click="c.endBattleTurn()">
          结束回合
          <span class="label">{{ exhausted ? '无可用牌' : '空格 / E' }}</span>
        </button>
      </div>
    </div>

    <footer class="battle-guide">
      <span>{{ selectingCard ? '选择攻击目标' : '选择行动指令' }}</span>
      <span>药水　P　　　选择手牌　1–9　　　结束回合　E</span>
    </footer>
    <div v-if="lines.length" class="battle-log">
      <p v-for="n in lines" :key="n.id" :class="n.kind">{{ n.text }}</p>
    </div>
  </div>
</template>

<style scoped>
.battle {
  position: absolute;
  inset: 0;
  display: flex;
  flex-direction: column;
  justify-content: space-between;
  pointer-events: none;
  z-index: 6;
  animation: fade-in 0.28s ease-out;
}
.veil {
  position: absolute;
  inset: 0;
  /* The frozen world below must not answer clicks while the battle is on. */
  pointer-events: auto;
  background: linear-gradient(180deg, rgba(8, 6, 14, 0.65), rgba(10, 8, 18, 0.25) 42%, rgba(8, 6, 14, 0.85));
  animation: fade-in 0.28s ease-out;
}
.battle > *:not(.veil) {
  pointer-events: auto;
}

/* ---------- stage ---------- */
.stage {
  position: relative;
  display: flex;
  flex-direction: column;
  align-items: center;
  padding-top: 4.2rem;
}
.round-chip {
  position: absolute;
  top: 3.4rem;
  left: 50%;
  transform: translateX(-50%);
  display: flex;
  gap: 0.8rem;
  align-items: baseline;
  padding: 0.25rem 0.9rem;
  border: 1px solid #3a3550;
  border-radius: 99px;
  background: var(--glass);
  font-size: 12px;
  color: var(--muted);
}
.round-chip b {
  color: var(--gold-hi);
  letter-spacing: 0.1em;
}
.foes {
  display: flex;
  align-items: flex-end;
  justify-content: center;
  gap: clamp(1rem, 6vw, 5rem);
  padding: 1.5rem 1rem 0.5rem;
}
.foe {
  position: relative;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 0.3rem;
  width: clamp(9rem, 26vw, 13rem);
  cursor: pointer;
  animation: rise-in 0.34s ease-out;
}
.foe.target .sprite {
  filter: drop-shadow(0 0 10px rgba(255, 200, 90, 0.5));
}
.intent {
  display: flex;
  align-items: center;
  gap: 0.3rem;
  padding: 0.15rem 0.6rem;
  border-radius: 8px;
  background: var(--glass);
  border: 1px solid #4a4460;
  font-size: 12px;
  white-space: nowrap;
}
.intent b {
  color: #ffd9a0;
}
.intent em {
  font-style: normal;
  font-weight: 700;
  color: #ff9c6e;
}
.intent.charge {
  border-color: #b0452f;
  background: rgba(64, 18, 12, 0.95);
}
.intent.charge b {
  color: #ff8a70;
}
.intent.sweep {
  border-color: #b0452f;
}
.intent.summon {
  border-color: #7c5cc1;
  background: rgba(38, 22, 66, 0.95);
}
.intent.summon b {
  color: #cdb2ff;
}
.sprite {
  position: relative;
}
.px.big {
  width: clamp(4.6rem, 13vw, 7rem);
  height: clamp(4.6rem, 13vw, 7rem);
  image-rendering: pixelated;
  filter: drop-shadow(0 10px 12px rgba(0, 0, 0, 0.5));
  animation: breathe 2.6s ease-in-out infinite;
}
.foe.boss .px.big {
  width: clamp(6.4rem, 18vw, 9.5rem);
  height: clamp(6.4rem, 18vw, 9.5rem);
}
.pops {
  position: absolute;
  left: 50%;
  top: 0;
  width: 0;
}
.pop {
  position: absolute;
  left: 50%;
  transform: translateX(-50%);
  font-weight: 800;
  font-size: 15px;
  text-shadow: 0 2px 4px #000;
  opacity:0;
  animation: float-up 1s ease-out forwards;
  white-space: nowrap;
}
.sprite .pops { bottom:0; pointer-events:none; }
.sprite .pop { transform:translateX(-50%); animation-name:foe-number; }
@keyframes foe-number {
  from { top:38%; opacity:1; }
  65% { opacity:1; }
  to { top:0; opacity:0; }
}
@media(prefers-reduced-motion:reduce) {
  .pops .pop { opacity:1; animation:none; transform:translateX(-50%); }
}
.pop.dmg {
  color: #ffde8a;
}
.pop.crit {
  color: #ff5f6d;
  font-size: 19px;
}
.pop.heal {
  color: #7de08a;
}
.pop.block {
  color: #9fc8ff;
  font-size: 12px;
}
.foe-name {
  font-weight: 700;
  color: #efe9ff;
  letter-spacing: 0.06em;
}
.foe-name.elite {
  color: #ffca6e;
}
.foe-name.boss {
  color: #ff8a8f;
  text-shadow: 0 0 12px rgba(229, 72, 77, 0.6);
}
.hpbar {
  width: 100%;
  height: 0.42rem;
  border: 1px solid #584a66;
  border-radius: 4px;
  background: #170f22;
  overflow: hidden;
}
.hpbar i {
  display: block;
  height: 100%;
  background: linear-gradient(90deg, #d9444e, #ff7a6e);
  transition: width 0.3s ease-out;
}
.foe-stats {
  display: flex;
  align-items: center;
  gap: 0.4rem;
  font-size: 12px;
  color: var(--muted);
}
.stat {
  display: flex;
  align-items: center;
  gap: 0.2rem;
}
.badge {
  padding: 0 0.4em;
  border: 1px solid currentColor;
  border-radius: 4px;
  font-size: 11px;
  line-height: 1.5;
}
.badge.stun {
  color: #cdb2ff;
}
.badge.burn {
  color: #ffa070;
}

/* ---------- aiming ---------- */
.aim-hint {
  align-self: center;
  display: flex;
  align-items: center;
  gap: 0.5rem;
  padding: 0.3rem 1rem;
  border: 1px solid #b08a3c;
  border-radius: 99px;
  background: rgba(46, 34, 12, 0.95);
  color: #ffd9a0;
  font-size: 0.88rem;
  animation: rise-in 0.25s ease-out;
}

/* ---------- the player's table ---------- */
.table {
  display: flex;
  align-items: flex-end;
  gap: 0.6rem;
  padding: 0 0.8rem 0.7rem;
}
.side {
  display: flex;
  align-items: center;
  gap: 0.6rem;
  min-width: 15rem;
}
.portrait {
  position: relative;
}
.portrait .px.big {
  width: 4.8rem;
  height: 4.8rem;
  image-rendering: pixelated;
  filter: drop-shadow(0 8px 10px rgba(0, 0, 0, 0.55));
}
.portrait.low .px.big {
  filter: drop-shadow(0 0 14px rgba(229, 72, 77, 0.8));
}
.me {
  display: grid;
  grid-template-columns: 1fr auto;
  gap: 0.28rem;
  min-width: 10.5rem;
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
  min-width: 3.6rem;
  text-align: right;
}
.hp small {
  color: var(--muted);
  font-weight: 400;
}
.me > .hp { grid-column: 1 / -1; }
.me > .energy { grid-column: 1; grid-row: 2; }
.blocked.inactive { visibility: hidden; }
.blocked {
  grid-column: 2;
  grid-row: 2;
  justify-self: end;
  white-space: nowrap;
  display: flex;
  align-items: center;
  gap: 0.3rem;
  color: #9fc8ff;
  font-size: 0.85rem;
}
.energy {
  display: flex;
  align-items: center;
  gap: 0.3rem;
}
.pip {
  width: 0.75rem;
  height: 0.75rem;
  border-radius: 50%;
  border: 1px solid #6e5a2c;
  background: #241a0a;
}
.pip.on {
  background: radial-gradient(circle at 35% 30%, #ffe9a8, #ffb521);
  box-shadow: 0 0 8px rgba(255, 181, 33, 0.7);
}
.energy b {
  margin-left: 0.3rem;
  color: #ffd98a;
  font-size: 0.85rem;
}

/* ---------- hand ---------- */
.hand {
  flex: 1;
  display: flex;
  justify-content: center;
  align-items: flex-end;
  min-height: 10.5rem;
  padding-bottom: 0.3rem;
}
.card {
  position: relative;
  display: flex;
  flex-direction: column;
  align-items: center;
  width: clamp(6.2rem, 15vw, 7.6rem);
  height: clamp(8.8rem, 21vw, 10.6rem);
  margin: 0 -0.45rem;
  padding: 0.5rem 0.4rem 0.4rem;
  border: 1px solid #5a4f3a;
  border-radius: 10px;
  background: linear-gradient(165deg, #31495be8, #111b29e6 70%);
  box-shadow: 0 6px 14px rgba(0, 0, 0, 0.55);
  color: #efe9ff;
  cursor: pointer;
  transition: transform 0.16s ease-out, box-shadow 0.16s ease-out, filter 0.16s;
  transform-origin: bottom center;
}
.card:hover:not(.dim) {
  transform: translateY(-1.5rem) scale(1.06) rotate(0deg) !important;
  z-index: 40 !important;
  box-shadow: 0 14px 26px rgba(0, 0, 0, 0.7);
}
.card.skill {
  border-color: #6e5a2c;
  background: linear-gradient(165deg, #524736ed, #231f1ce6 70%);
}
.card.dim {
  filter: grayscale(0.7) brightness(0.55);
  cursor: default;
}
.card.picked {
  border-color: #ffd166;
  box-shadow: 0 0 18px rgba(255, 209, 102, 0.55);
  transform: translateY(-1.2rem) scale(1.04) !important;
}
.cost {
  position: absolute;
  top: -0.55rem;
  left: -0.55rem;
  display: grid;
  place-items: center;
  width: 1.7rem;
  height: 1.7rem;
  border-radius: 50%;
  border: 1px solid #6e5a2c;
  background: radial-gradient(circle at 35% 30%, #ffe9a8, #c98f1b);
  color: #241708;
  font-weight: 800;
  font-size: 0.9rem;
}
.cost.free {
  background: radial-gradient(circle at 35% 30%, #dfe8ff, #7d9fd6);
}
.card .art {
  width: 3.6rem;
  height: 3.6rem;
  margin-top: 0.4rem;
  image-rendering: pixelated;
  filter: drop-shadow(0 3px 5px rgba(0, 0, 0, 0.5));
}
.card .name {
  margin-top: 0.35rem;
  font-size: 13px;
  letter-spacing: 0.05em;
}
.card .desc {
  margin-top: 0.3rem;
  font-size: 11px;
  line-height: 1.42;
  color: var(--muted);
  overflow: hidden;
  display: -webkit-box;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 6;
}
.card .hint {
  position: absolute;
  bottom: 0.2rem;
  right: 0.35rem;
  font-size: 0.65rem;
  color: var(--dim);
}

/* ---------- actions ---------- */
.actions {
  display: flex;
  flex-direction: column;
  align-items: stretch;
  gap: 0.5rem;
  min-width: 9.5rem;
}
.btn.item {
  display: flex;
  align-items: center;
  gap: 0.4rem;
  padding: 0.4rem 0.6rem;
}
.btn.item b {
  color: var(--gold-hi);
}
.btn.end {
  position: relative;
  padding: 0.7rem 0.8rem;
  font-size: 1rem;
  letter-spacing: 0.08em;
}
.btn.end.busy {
  opacity: 0.5;
}
.btn .label {
  display: block;
  margin-top: 0.15rem;
  font-size: 0.68rem;
  font-weight: 400;
  color: rgba(255, 255, 255, 0.65);
}

/* ---------- log ---------- */
.battle-log {
  position: absolute;
  right: 0.7rem;
  top: 40%;
  transform: translateY(-50%);
  display: grid;
  gap: 0.2rem;
  width: 15rem;
  max-height: 9rem;
  overflow: hidden;
  font-size: 0.78rem;
  line-height: 1.4;
  text-align: right;
  text-shadow: 0 1px 3px #000;
}
.battle-log p {
  color: var(--muted);
}
.battle-log p.good {
  color: #8ce09a;
}
.battle-log p.bad {
  color: #ff8a8f;
}
.battle-log p.skill {
  color: #ffd98a;
}

/* ---------- animations ---------- */
@keyframes fade-in {
  from {
    opacity: 0;
  }
}
@keyframes rise-in {
  from {
    opacity: 0;
    transform: translateY(0.8rem);
  }
}
@keyframes breathe {
  0%,
  100% {
    transform: translateY(0) scale(1);
  }
  50% {
    transform: translateY(-0.35rem) scale(1.02);
  }
}
@keyframes float-up {
  from {
    opacity: 1;
    transform: translate(-50%, 0.4rem);
  }
  70% {
    opacity: 1;
  }
  to {
    opacity: 0;
    transform: translate(-50%, -2.6rem);
  }
}

@media (max-width: 900px) {
  .side {
    min-width: auto;
  }
  .battle-log {
    display: none;
  }
  .card {
    margin: 0 -0.6rem;
  }
}

/* Phones: the hand becomes a swipeable row, the foes wrap, and the action
   buttons sit side by side so the thumb can always reach them. Text is sized
   in px so the shrinking root font never makes it unreadable. */
@media (max-width: 640px), (max-height: 560px) and (pointer: coarse) {
  .stage {
    padding-top: 3.4rem;
  }
  .round-chip {
    top: 2.8rem;
    gap: 0.5rem;
    padding: 0.2rem 0.7rem;
    font-size: 12px;
  }
  .foes {
    flex-wrap: wrap;
    gap: 0.5rem 0.9rem;
    padding: 0.6rem 0.5rem 0.2rem;
  }
  .foe {
    width: clamp(7.4rem, 42vw, 10rem);
  }
  .px.big {
    width: clamp(4.2rem, 24vw, 5.6rem);
    height: clamp(4.2rem, 24vw, 5.6rem);
  }
  .foe.boss .px.big {
    width: clamp(5.4rem, 28vw, 7rem);
    height: clamp(5.4rem, 28vw, 7rem);
  }
  .foe-name {
    max-width: 100%;
    overflow: hidden;
    font-size: 14px;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .intent {
    font-size: 12px;
  }
  .foe-stats {
    font-size: 12px;
  }
  .table {
    flex-direction: column;
    align-items: stretch;
    gap: 0.4rem;
    padding: 0 0.5rem max(0.5rem, env(safe-area-inset-bottom));
  }
  .side {
    justify-content: center;
    min-width: 0;
  }
  .portrait .px.big {
    width: 3.4rem;
    height: 3.4rem;
  }
  .me {
    min-width: 0;
    flex: 1;
  }
  .hp b {
    min-width: 3.2rem;
    font-variant-numeric: tabular-nums;
    white-space: nowrap;
  }
  .hand {
    min-height: 10.4rem;
    overflow-x: auto;
    overflow-y: hidden;
    justify-content: flex-start;
    padding: 0.9rem 0.3rem 0.4rem;
    scroll-snap-type: x proximity;
    -webkit-overflow-scrolling: touch;
    touch-action: pan-x pan-y;
  }
  .card {
    flex: none;
    width: 112px;
    height: 156px;
    margin: 0 0.3rem;
    transform: none !important;
    scroll-snap-align: center;
  }
  .card .art {
    width: 42px;
    height: 42px;
    margin-top: 0.3rem;
  }
  .card .name {
    margin-top: 0.3rem;
    font-size: 13.5px;
  }
  .card .desc {
    margin-top: 0.25rem;
    font-size: 11.5px;
    line-height: 1.42;
    overflow: hidden;
    display: -webkit-box;
    -webkit-box-orient: vertical;
    -webkit-line-clamp: 5;
  }
  .cost {
    width: 24px;
    height: 24px;
    font-size: 13px;
  }
  .card .hint {
    display: none;
  }
  .actions {
    flex-direction: row;
    align-items: stretch;
    min-width: 0;
  }
  .btn.item {
    padding: 0.4rem 0.7rem;
    font-size: 13px;
  }
  .btn.end {
    flex: 1;
    padding: 0.55rem 0.6rem;
    font-size: 15px;
  }
  .btn .label {
    display: none;
  }
  .aim-hint {
    align-self: stretch;
    font-size: 12.5px;
    text-align: center;
  }
  .pops .pop {
    font-size: 14px;
  }
  .pop.crit {
    font-size: 17px;
  }
}
.round-chip { white-space: nowrap; border-radius: 0; }
.hpbar { position: relative; border-radius: 0; }
.loss { position: absolute; inset-block: 0; background: repeating-linear-gradient(120deg,#ffcc6f 0 3px,#632c24 3px 6px); }
.telegraph { display:flex; justify-content:center; align-items:center; gap:2px; flex-wrap:wrap; }
.telegraph:empty { display:none; }
.forecast { font-size:12px; white-space:nowrap; color: #ffdc86; background: #1a0e18ee; padding: 2px 5px; pointer-events: none; }
.end.exhausted { outline: 2px solid var(--gold-hi); outline-offset: 2px; }
@media (max-width: 640px), (max-height: 560px) {
  .stage { padding-top: calc(2.8rem + 25px); }
  .round-chip { top: 2.8rem; }
}
@media (min-width: 641px) and (max-height: 560px) {
  .table { display: grid; grid-template-columns: 124px minmax(0, 1fr) 98px; align-items: center; }
  .hand { min-width: 0; min-height: 0; padding-block: 6px; overflow-x: auto; justify-content: flex-start; }
  .card { height: 132px; width: 108px; flex: none; transform: none !important; }
  .card .art { height: 26px; width: 26px; }
  .side, .actions { min-width: 0; flex-direction: column; }
  .actions .btn { min-height: 40px; }
  .foes { padding-top: 3px; }
  .foe .px.big { width: 50px; height: 50px; }
  .foe { gap: 2px; }
  .aim-hint { padding-block: 1px; }
  .battle-log { display: none; }
}
@media (max-width: 640px) {
  .crowded { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); width: 100%; gap: 6px; }
  .crowded .foe { justify-self: center; gap: 1px; max-width: 100%; }
  .crowded .foe .px.big { width: clamp(34px, 6dvh, 54px); height: clamp(34px, 6dvh, 54px); }
  .crowded .foe.boss .px.big { width: 7dvh; height: 7dvh; }
  .crowded .foe-stats { font-size: 11px; }
  .crowded .intent { padding: 1px 5px; }
}
@media (max-width: 640px) and (max-height: 740px) {
  .battle:has(.crowded) .card { height: 128px; }
  .battle:has(.crowded) .art { height: 24px; width: 24px; }
}
@media (min-width: 641px) {
  .crowded { gap: 1.5vw; width: 100%; }
  .crowded .foe { width: min(21vw, 13rem); }
}
.foe-name, .foe-stats { text-shadow: 0 2px 2px #090719, 0 0 4px #090719; }
.sprite::before {
  content: '';
  position: absolute;
  bottom: -1px;
  left: 10%;
  width: 80%;
  height: 10%;
  background: #090a1a99;
  clip-path: polygon(15% 0,85% 0,100% 40%,100% 70%,85% 100%,15% 100%,0 70%,0 40%);
}

.command-title,.command-help { display:none; }
.battle .veil { background:linear-gradient(#050a18a8,transparent 38% 66%,#060914ae); }
.battle .round-chip { background:linear-gradient(90deg,transparent,#07111ec9 12% 88%,transparent); border:0; text-shadow:0 1px 4px black; }
.battle .intent, .battle .aim-hint { border-radius:0; background:#111524cc; border-block:1px solid #d6c6a67d; }


.orders { display:contents; }
.identity,.battle-guide,.gems { display:none; }
@media (min-width:900px) and (min-height:570px) {
  .battle { --console:clamp(270px,32vw,40rem); font-variant-numeric:tabular-nums; }
  .battle .stage,.battle .table,.battle .side { display:contents; }
  .battle .veil { background:linear-gradient(90deg,#0c080970,transparent 57%),linear-gradient(#100c0bab,transparent 32% 67%,#0b0709bb); }
  .battle .round-chip { left:3vw; top:2vh; transform:none; font-size:1rem; padding:.4rem 0; background:none; border-bottom:1px solid var(--line-hi); }
  .battle .round-chip b { font:1.6rem var(--display); }
  .battle .orders { position:absolute; top:12%; left:0; width:var(--console); height:62%; display:grid; grid-template-rows:auto minmax(0,max-content) auto; align-content:start; pointer-events:none; }
  .command-title { display:flex; align-items:center; gap:1rem; padding:0 0 .55rem 3vw; font:1.65rem var(--display); text-shadow:0 1px 4px black; }
  .command-title span { font:1rem var(--font); }
  .battle .hand { display:flex; flex-direction:column; align-items:stretch; justify-content:flex-start; gap:0; padding:0 0 0 2.8vw; margin:0; min-height:0; overflow:auto; scrollbar-width:thin; pointer-events:auto; }
  .battle .hand .card {
    position:relative; display:grid; grid-template-columns:1.6rem 1fr auto 1.6rem; align-items:center; gap:.65rem;
    flex:none; width:100%; min-height:clamp(34px,4.85vh,58px); height:auto; padding:.3rem .7rem; margin:0; transform:none !important;
    border:0; border-bottom:1px solid var(--line-hi); border-left:2px solid var(--line-hi); border-radius:0;
    background:#120e10bc; box-shadow:none; text-align:left;
  }
  .hand .card .art { grid-area:1/1; width:1.55rem; height:1.55rem; margin:0; }
  .hand .card .name { grid-area:1/2; font:1.12rem var(--font); margin:0; }
  .hand .card .desc { display:none; }
  .hand .card .hint { position:static; grid-area:1/4; border:1px solid currentColor; padding:.08rem; font-size:.9rem; text-align:center; color:inherit; opacity:.8; }
  .hand .card .cost { position:static; grid-area:1/3; display:flex; width:auto; height:auto; background:none; border:none; color:inherit; }
  .gems { display:flex; gap:.38rem; }
  .cost:has(.gems) .cost-value { display:none; }
  .gems i,.battle .pip { display:block; width:.73rem; height:.73rem; transform:rotate(45deg); border:1px solid #745120; border-radius:0; background:#ffe270; box-shadow:none; }
  .gems .spent,.battle .pip:not(.on) { background:#584d42; border-color:#b9b1a2; }
  .battle .hand .card.inspected:not(.dim) { background:var(--selection); color:var(--ink); text-shadow:none; }
  .battle .hand .card.inspected::before { content:''; position:absolute; left:-1.8rem; top:50%; transform:translateY(-50%); width:1.5rem; height:1.5rem; background:var(--pointer); }
  .battle .card.dim { filter:grayscale(.7) brightness(.74); }
  .battle .command-help { display:block; margin-top:1.8vh; padding:.42rem 1rem .65rem 2.8vw; background:#120e10bc; border-block:1px solid var(--line-hi); }
  .command-help div { display:flex; justify-content:space-between; border-bottom:1px solid var(--line); padding-bottom:.35rem; }
  .command-help p { font:1.2rem/1.4 var(--display); margin-top:.4rem; min-height:2.8em; }
  .battle .portrait { position:absolute; left:37%; bottom:27%; }
  .battle .portrait .px.big { width:clamp(88px,min(10vw,18vh),156px); height:auto; filter:drop-shadow(0 6px 3px #10122299); }
  .battle .foes { position:absolute; left:50%; bottom:20%; width:48%; padding:0; gap:2vw; }
  .battle .foe { width:min(16vw,15rem); min-width:0; }
  .battle .crowded { gap:.5vw; }
  .battle .crowded .foe { width:11.5vw; }
  .battle .crowded .intent { font-size:.8rem; padding:.1rem .2rem; }
  .battle .crowded .foe .big { width:8vw; height:8vw; }
  .battle .foe .hpbar { height:5px; border-radius:0; }
  .battle .foe-name { font:1.23rem var(--display); }
  .battle .foe-stats { flex-wrap:wrap; justify-content:center; }
  .battle .me { position:absolute; left:2.8vw; bottom:8%; width:calc(var(--console) - 2.8vw); padding:.55rem 1rem; background:var(--glass); border-left:2px solid var(--line-hi); grid-template-columns:1fr auto; }
  .identity { grid-column:1/-1; display:flex; align-items:center; justify-content:space-between; border-bottom:1px solid var(--line-hi); font:1.35rem var(--display); }
  .identity small { font:1rem var(--font); }

  .me > .energy { grid-column:1; grid-row:3; gap:.38rem; }
  .blocked { grid-column:2; grid-row:3; }
  .battle .actions { position:absolute; right:3%; bottom:8%; display:flex; flex-direction:row; gap:0; border-block:1px solid var(--line-hi); background:#140f10c4; }
  .battle .actions .btn { padding:.5rem 1.2rem; min-height:3.25rem; border:0; background:none; color:var(--text); box-shadow:none; }
  .battle .actions .btn:is(:hover,:focus-visible),.battle .actions .btn.exhausted { background:var(--selection); color:var(--ink); text-shadow:none; }
  .battle .actions .btn b { color:inherit; font-size:.94rem; }
  .battle .actions .btn .label { display:none; }
  .battle .actions .item::before { content:"药水"; }
  .battle .aim-hint { position:absolute; top:15%; bottom:auto; left:50%; max-width:47%; background:#181312bc; }
  .battle .battle-log { top:3%; left:36%; transform:none; text-align:center; width:34%; max-height:10vh; pointer-events:none; }
  .battle .battle-log p { display:none; }
  .battle .battle-log p:last-child { display:block; font-size:1rem; }
  .battle .battle-guide { position:absolute; inset:auto 0 0; height:6%; display:flex; align-items:center; justify-content:space-between; padding:0 3vw; background:#0b0909c9; border-top:1px solid var(--line-hi); }
  .battle-guide span:first-child::before { content:''; display:inline-block; vertical-align:middle; width:1.2rem; height:1.2rem; margin-right:.6rem; background:var(--pointer); }
}

@media(max-width:640px) and (min-height:500px) {
  .battle .stage { height:55dvh; flex:none; justify-content:end; padding:0 0 3dvh; }
  .battle .foes { width:100%; flex-wrap:nowrap; }
  .battle .foe { width:40vw; }
  .battle .crowded { display:grid; grid-template-columns:1fr 1fr; gap:3px; padding:0; }
  .battle .foe-stats,.battle .foe-name { background:#09131c80; padding-inline:.4rem; }
  .battle .table { min-height:0; height:42dvh; background:linear-gradient(transparent,#091322ed 20%); gap:.3rem; }
  .battle .side { padding-inline:.8rem; }
  .battle .portrait .big { height:clamp(40px,7vh,64px); width:auto; }
  .battle .hand {
    display:grid; grid-template-columns:1fr 1fr; grid-auto-rows:max-content;
    align-items:stretch; min-height:0; overflow:auto; padding:.2rem; gap:3px; scroll-snap-type:none;
  }
  .battle .hand .card {
    display:grid; grid-template-columns:24px 1fr 20px; align-content:start; gap:3px;
    width:100%; height:auto; min-height:54px; margin:0; border-radius:0;
    padding:.3rem .45rem; border-color:#b8dbea59; background:#201917d9; text-align:left;
    transform:none !important; box-shadow:none;
  }
  .battle .hand .card.picked { background:var(--selection); border-color:transparent; }
  .battle .hand .card .art { grid-area:1/1; margin:0; width:22px; height:22px; }
  .battle .hand .name { grid-area:1/2; margin:0; }
  .battle .hand .cost {
    grid-area:1/3; position:relative; inset:auto; place-self:center;
    width:17px; height:17px; font-size:12px; line-height:1; letter-spacing:0;
    border:0; background:none; text-shadow:none; text-align:center;
  }
  .battle .hand .cost::before {
    content:""; position:absolute; inset:0; transform:rotate(45deg);
    background:#efda9a; border:1px solid #6e5a2c; }
  .battle .hand .card .cost.free::before { background:#c9dada; }
  .battle .hand .card .cost-value { position:relative; font-variant-numeric:tabular-nums; }
  .battle .hand .card:not(.picked) { background:linear-gradient(100deg,#211b19eb,#181313c4); border-color:var(--line-hi); }
  .battle .hand .desc { grid-area:2/1/3/4; margin:0; }
  .battle .aim-hint { position:absolute; top:19%; font-size:.85rem; padding:.25rem .4rem; pointer-events:none; }
  .battle .round-chip { top:45px; }
  .battle:has(.crowded) .aim-hint { display:none; }
  .battle .actions button { min-height:40px; }
}
@media(max-width:640px) and (min-height:500px) and (max-height:735px) {
  .battle .crowded .foe .big { width:30px; height:30px; }
  .battle .crowded .foe { gap:0; }
  .battle .crowded .foe .intent { padding-block:0; }
  .battle .foe-name { font-size:12px; }
}

@media(max-width:640px) and (min-height:500px) and (max-height:760px) {
  .battle .stage { height:52dvh; padding-bottom:1dvh; }
  .battle .table { height:47dvh; gap:2px; }
  .battle .hand .card { min-height:46px; padding:.2rem .3rem; gap:1px; }
  .battle .hand .desc { line-height:1.25; }
  .battle .aim-hint { top:17%; }
  .battle .portrait .big { height:36px; }
  .battle .crowded .foe-name { font-size:11px; }
}
@media(max-width:640px) and (max-height:620px) {
  .battle .aim-hint { display:none; }
  .battle .round-chip { font-size:11px; gap:4px; }
  .battle .hand .card .art { width:18px; height:18px; }
  .battle .table { height:49dvh; }
  .battle .stage { height:51dvh; }
}
@media(prefers-reduced-motion:no-preference) { .command-help span { animation:menu-in .15s ease-out; } }

@media(max-width:640px) and (min-height:500px) {
  .battle .hand .card.picked :is(.name,.desc,.cost,.hint) { color:var(--ink); text-shadow:none; }
}
@media(prefers-reduced-motion:no-preference) {
  .command-help p { animation:menu-in .14s ease-out; }
}

@media(min-width:900px) and (min-height:570px) {
  .battle .me { --face:min(6.3vw,10vh); padding-left:calc(var(--face) + 1.2rem); background:linear-gradient(90deg,#463128de,#140f11cd 65%,#110f11a6); border-block:1px solid var(--line-hi); }
  .identity .bust { position:absolute; left:0; bottom:0; width:var(--face); height:100%; background:url("../art/apprentice.webp") center top/165% auto no-repeat; mask-image:linear-gradient(90deg,black 78%,transparent); }
  .battle .command-title svg { color:var(--gold-hi); flex:none; }
  .battle .command-title::after { content:''; flex:1; height:1px; background:linear-gradient(90deg,var(--line-hi),transparent); }
  .battle .command-help { background:linear-gradient(90deg,#120e10df,#120e10a6); }
  .battle .hand .card:not(.inspected) { background:linear-gradient(90deg,#100d10df,#110c10a6); }
}
@media(prefers-reduced-motion:no-preference) {
  .battle .hand .card.inspected::before { animation:point-in .13s ease-out; }
  @keyframes point-in { from { opacity:.15; translate:-.45rem; } }
}

.battle .portrait::before {
  content:""; position:absolute; inset:91% 18% -2%;
  background:radial-gradient(ellipse,#120e17bc,transparent 72%); pointer-events:none;
}
.battle .portrait .big,.battle .sprite .big { transform-origin:50% 98%; }
@media(min-width:900px) and (min-height:570px) {
  .battle .foes:not(.crowded) .foe .big { width:min(11vw,18vh); height:auto; }
  .battle .foes:not(.crowded) .foe.boss .big { width:min(16vw,27vh); }
  .battle .crowded .foe.boss .big { width:11vw; height:auto; }
}
@media(max-width:640px) and (min-height:740px) {
  .battle .foes:not(.crowded) .foe .big { width:min(23vw,11vh); height:auto; }
  .battle .foes:not(.crowded) .foe.boss .big { width:min(32vw,15vh); }
}
.portrait .held { position:absolute; pointer-events:none; height:auto; max-width:none; }
.portrait .big[data-action] { position:relative; display:block; animation:none; }

.battle { --rim:#ffe4a773; --ground:#14120caa; }
.battle.mine { --rim:#8cdafa80; --ground:#0a0915cc; }
.sprite .windup { position:absolute; inset:0; width:100%; height:100%; opacity:0; pointer-events:none; }
.battle .sprite::before { clip-path:none; background:radial-gradient(ellipse,var(--ground),transparent 72%); height:15%; bottom:-5%; }
.battle .sprite > .px,.battle .portrait:not(.low) .big[data-action] {
  filter:drop-shadow(-1px -1px 0 var(--rim)) drop-shadow(0 4px 3px #0d09156b);
}
@media(prefers-reduced-motion:no-preference) {
  .foe[data-species="bat"] .big { animation:soar 1.4s ease-in-out infinite; }
  .foe[data-species="slime"] .big { animation:pulse-gel 1.9s ease-in-out infinite; }
  .foe.boss .big { animation-duration:3.8s; }
  @keyframes soar { 50% { translate:0 -12%; } }
  @keyframes pulse-gel { 50% { scale:1.05 .88; } }
}
@media(prefers-reduced-motion:reduce) {
  .battle .sprite .big { animation:none; }
}
@media (prefers-reduced-motion: no-preference) {
  .battle:has(.foe.boss) .veil::after {
    content: '';
    position: absolute;
    inset: 0;
    pointer-events: none;
    background: radial-gradient(ellipse at 68% 44%, transparent 22%, #42171480 70%, #100708eb);
    animation: boss-arrival .85s ease-out both;
  }
  .foe.boss .foe-name { animation: boss-name .7s ease-out; }
  @keyframes boss-arrival {
    from { opacity: 0; }
    28% { opacity: 1; }
    to { opacity: 0; }
  }
  @keyframes boss-name {
    35% { color: #ffebbb; text-shadow: 0 0 10px #ed893b; }
  }
}
.hpbar u { position:absolute; inset:0 auto 0 0; background:#ffd98f; }
.hpbar i { position:relative; }
.hpbar .loss { z-index:1; }
@media(prefers-reduced-motion:no-preference) {
  .hpbar u { transition:width .38s .22s ease-out; }
  .hpbar i { transition:width .13s .08s ease-out; }
}
@media(prefers-reduced-motion:reduce) { .hpbar i { transition:none; } }
/* Keep actor bounds in the same space for projectiles, recoil and targeting. */
@media(max-width:640px) and (min-height:500px) {
  .battle .table,.battle .side { position:static; transform:none; }
  .battle .portrait { position:absolute; left:4%; bottom:60%; width:min(24vw,12dvh); pointer-events:none; }
  .battle .portrait .px.big { width:100%; height:auto; }
  .battle .stage { align-items:flex-end; }
  .battle .foes { width:69%; padding:0 2vw 0 0; gap:2vw; box-sizing:border-box; }
  .battle .foes .foe { min-width:0; width:32vw; gap:2px; }
  .battle .foes:not(.crowded) { margin-bottom:4dvh; }
  .battle .foes:not(.crowded) .foe:first-child:not(:only-child) { translate:0 -3dvh; }
  .battle .foes:not(.crowded) .foe .big { width:min(25vw,11dvh); height:auto; }
  .battle .foes:not(.crowded) .foe.boss .big { width:min(31vw,15dvh); }
  .battle .crowded { grid-template-columns:repeat(2,minmax(0,1fr)); gap:4px 2vw; }
  .battle .crowded .foe .big { width:clamp(26px,calc(18dvh - 74px),68px); height:auto; }
  .battle .crowded .foe.boss .big { width:clamp(31px,calc(19dvh - 74px),82px); }
  .battle .crowded .foe:nth-child(3):last-child { grid-column:1/3; justify-self:center; }
  .battle .foes .foe-stats { flex-wrap:wrap; justify-content:center; gap:2px; padding:0; }
  .battle .foe .intent { padding:.06rem .22rem; gap:2px; }
  .battle .foe .forecast { position:absolute; z-index:2; top:25%; right:0; }
  .battle .me { flex:1; }
}
@media(max-width:640px) and (max-height:680px) {
  .battle .crowded .foe { gap:0; }
  .battle .crowded .intent img { display:none; }
  .battle .crowded .intent,.battle .crowded .foe-stats { font-size:11px; }
}
@media(max-width:640px) and (min-height:500px) {
  .battle .foes.retinue {
    display:flex; flex-wrap:wrap; justify-content:center; align-items:end;
    gap:clamp(3px,1dvh,10px) 1.5vw; margin-bottom:0;
  }
  .battle .foes.retinue .foe.boss {
    order:-1; flex:0 0 100%; translate:none; gap:1px;
  }
  .battle .foes.retinue .foe.boss .big { width:clamp(56px,calc(26dvh - 78px),min(40vw,178px)); height:auto; }
  .battle .foes.retinue .boss:only-child { margin-bottom:4dvh; }
  .battle .foes.retinue .foe.boss:only-child .big { width:min(45vw,23dvh); }
  .retinue .boss .hpbar { width:68%; }
  .retinue .boss .foe-name { font:1.16rem var(--display); letter-spacing:.1em; color:#ffdab3; }
  .battle .foes.retinue .foe:not(.boss) { width:21vw; gap:1px; }
  .battle .foes.retinue .foe:not(.boss) .big { width:clamp(26px,calc(11dvh - 35px),16vw); height:auto; }
  .retinue .foe:not(.boss) .foe-name { font-size:12px; padding:0; }
  .retinue .foe:not(.boss) .intent img,.retinue .foe:not(.boss) .stat img { display:none; }
  .retinue .foe:not(.boss) .intent { white-space:nowrap; font-size:11px; }
  .retinue .foe .badge { position:absolute; top:25%; left:0; background:#151219ed; }
  .retinue .foe .badge.burn { top:46%; }
}
@media(max-width:640px) and (max-height:680px) {
  .battle .foes.retinue .foe { gap:0; }
  .battle .retinue .foe-stats,.battle .retinue .foe-name { line-height:1.15; }
}
</style>
