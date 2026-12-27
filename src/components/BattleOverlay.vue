<script setup lang="ts">
import { computed, onBeforeUnmount, reactive, ref, watch } from 'vue'
import { heroIcon, itemIcon, skillIcon, uiIcon } from '../ui/icons'
import { useController } from '../ui/use'
import type { EnemyView, HandView } from '../ui/controller'
import type { Ev } from '../core/types'

const c = useController()
const { state, stats, battle, busy, notes, selecting } = c

interface Pop {
  id: number
  text: string
  cls: string
}
const enemyPops = reactive<Record<number, Pop[]>>({})
const playerPops = ref<Pop[]>([])
const shakeMap = reactive<Record<number, number>>({})
const playerShake = ref(0)
let popId = 0

const player = computed(() => state.value.run?.player ?? null)
const maxHp = computed(() => stats.value.stats.maxHp)
const hpPct = computed(() => (player.value ? `${Math.max(0, Math.min(100, (100 * player.value.hp) / Math.max(1, maxHp.value)))}%` : '0%'))
const hero = computed(() => heroIcon('down', c.look.value.armor, c.look.value.helmet))
const lines = computed(() => notes.value.slice(-4))
const lowHp = computed(() => !!player.value && player.value.hp > 0 && player.value.hp / Math.max(1, maxHp.value) < 0.3)
const selectingCard = computed(() => battle.value?.hand.find((h) => h.uid === selecting.value) ?? null)

// Floating combat text driven by the rules' own events: hits and heals turn
// into popups on whichever enemy they name, so the numbers can never lie.
function pop(target: number | 'player', text: string, cls: string): void {
  const p: Pop = { id: ++popId, text, cls }
  const drop = (): void => {
    if (target === 'player') playerPops.value = playerPops.value.filter((x) => x.id !== p.id)
    else enemyPops[target] = (enemyPops[target] ?? []).filter((x) => x.id !== p.id)
  }
  if (target === 'player') playerPops.value = [...playerPops.value, p]
  else enemyPops[target] = [...(enemyPops[target] ?? []), p]
  window.setTimeout(drop, 1000)
}

function bump(map: Record<number, number>, uid: number): void {
  map[uid] = (map[uid] ?? 0) + 1
}

const offEvents = c.onEvents((events: Ev[]) => {
  for (const e of events) {
    if (e.t === 'hit') {
      if (e.player) {
        pop('player', `-${e.amount}`, e.crit ? 'crit' : 'dmg')
        playerShake.value++
      } else {
        const uid = e.uid ?? -1
        if (battle.value?.enemies.some((en) => en.uid === uid)) {
          pop(uid, `-${e.amount}`, e.crit ? 'crit' : 'dmg')
          bump(shakeMap, uid)
        }
      }
    } else if (e.t === 'heal') {
      pop('player', `+${e.amount}`, 'heal')
    } else if (e.t === 'block' && e.amount > 0) {
      pop('player', `格挡 ${e.amount}`, 'block')
    }
  }
})

onBeforeUnmount(() => {
  offEvents()
})

watch(
  () => battle.value === null,
  (gone) => {
    if (gone) {
      for (const k of Object.keys(enemyPops)) delete enemyPops[Number(k)]
      playerPops.value = []
    }
  },
)

function cardIcon(h: HandView): string {
  if (h.id === 'strike') return uiIcon('crit')
  if (h.id === 'defend') return uiIcon('shield')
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
</script>

<template>
  <div v-if="battle" class="battle" :class="{ selecting: !!selectingCard }">
    <div class="veil" />

    <!-- battle stage: the enemies -->
    <div class="stage">
      <div class="round-chip">
        <b>回合 {{ battle.round }}</b>
        <span>牌库 {{ battle.draw }} · 弃牌 {{ battle.discard }}</span>
      </div>

      <div class="foes">
        <div
          v-for="e in battle.enemies"
          :key="e.uid"
          class="foe"
          :class="{ boss: e.boss, elite: e.elite, target: !!selectingCard }"
          :title="enemyTitle(e)"
          @click="c.targetEnemy(e.uid)"
        >
          <div v-if="e.intent.kind !== 'idle' || e.intent.label !== '待机'" class="intent" :class="e.intent.kind">
            <img v-if="intentIcon(e)" class="px s16" :src="intentIcon(e)!" alt="">
            <b>{{ e.intent.label }}</b>
            <em v-if="e.intent.damage">{{ e.intent.damage }}</em>
          </div>
          <div class="sprite" :class="{ shake: (shakeMap[e.uid] ?? 0) % 2 === 1 }">
            <img class="px big" :src="e.icon" alt="">
            <div class="pops">
              <span v-for="p in enemyPops[e.uid] ?? []" :key="p.id" class="pop" :class="p.cls">{{ p.text }}</span>
            </div>
          </div>
          <div class="foe-name" :class="{ boss: e.boss, elite: e.elite }">
            {{ e.elite && !e.boss ? '精英 · ' : '' }}{{ e.name }}
          </div>
          <div class="hpbar"><i :style="{ width: `${Math.max(0, (100 * e.hp) / Math.max(1, e.maxHp))}%` }" /></div>
          <div class="foe-stats">
            <span class="stat"><img class="px s16" :src="uiIcon('heart')" alt="">{{ e.hp }}/{{ e.maxHp }}</span>
            <span v-if="e.stun > 0" class="badge stun">缠绕 {{ e.stun }}</span>
            <span v-if="e.burn > 0" class="badge burn">燃烧 {{ e.burn }}</span>
          </div>
        </div>
      </div>
    </div>

    <div v-if="selectingCard" class="aim-hint">
      <img class="px s24" :src="cardIcon(selectingCard)" alt="">
      为「{{ selectingCard.name }}」选择目标：点击敌人，再次点击手牌或 Esc 取消
    </div>

    <!-- the player's table -->
    <div class="table">
      <div class="side">
        <div class="portrait" :class="{ shake: playerShake % 2 === 1, low: lowHp }">
          <img class="px big" :src="hero" alt="">
          <div class="pops">
            <span v-for="p in playerPops" :key="p.id" class="pop" :class="p.cls">{{ p.text }}</span>
          </div>
        </div>
        <div class="me">
          <div class="hp">
            <img class="px s16" :src="uiIcon('heart')" alt="">
            <div class="bar hp"><i :style="{ width: hpPct }" /></div>
            <b>{{ player?.hp }}<small>/{{ maxHp }}</small></b>
          </div>
          <div v-if="battle.block > 0" class="blocked">
            <img class="px s16" :src="uiIcon('shield')" alt="">
            <b>格挡 {{ battle.block }}</b>
          </div>
          <div class="energy">
            <span v-for="n in battle.maxEnergy" :key="n" class="pip" :class="{ on: n <= battle.energy }" />
            <b>{{ battle.energy }}/{{ battle.maxEnergy }}</b>
          </div>
        </div>
      </div>

      <div class="hand">
        <button
          v-for="(h, i) in battle.hand"
          :key="h.uid"
          class="card"
          :class="{ dim: !h.playable || busy, picked: selecting === h.uid, skill: h.kind === 'skill' }"
          :style="{ transform: `rotate(${fan(i).rotate}) translateY(${fan(i).dy})`, zIndex: fan(i).z }"
          @click="c.pressCard(h.uid)"
        >
          <span class="cost" :class="{ free: h.cost === 0 }">{{ h.cost }}</span>
          <img class="px art" :src="cardIcon(h)" alt="">
          <b class="name">{{ h.name }}</b>
          <p class="desc">{{ h.desc }}</p>
          <span class="hint">{{ h.index }}</span>
        </button>
      </div>

      <div class="actions">
        <button class="btn item" :class="{ ready: battle.potions > 0 && !busy }" @click="c.battlePotion()">
          <img class="px s24" :src="itemIcon('potion')" alt="">
          <b>{{ battle.potions }}</b>
          <span class="label">药水 (P)</span>
        </button>
        <button class="btn primary end" :class="{ busy }" @click="c.endBattleTurn()">
          结束回合
          <span class="label">空格 / E</span>
        </button>
      </div>
    </div>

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
  background: linear-gradient(180deg, rgba(8, 6, 14, 0.9), rgba(10, 8, 18, 0.78) 45%, rgba(8, 6, 14, 0.94));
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
  background: rgba(14, 11, 22, 0.85);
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
  background: rgba(20, 16, 30, 0.95);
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
.sprite.shake {
  animation: foe-shake 0.3s linear;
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
  animation: float-up 1s ease-out forwards;
  white-space: nowrap;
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
.portrait.shake {
  animation: foe-shake 0.3s linear;
}
.portrait.low .px.big {
  filter: drop-shadow(0 0 14px rgba(229, 72, 77, 0.8));
}
.me {
  display: grid;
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
.blocked {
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
  background: linear-gradient(180deg, #2c2440, #1c1630 70%);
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
  background: linear-gradient(180deg, #3a2f1c, #241c10 70%);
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
@keyframes foe-shake {
  0%,
  100% {
    transform: translateX(0);
  }
  25% {
    transform: translateX(-6px);
  }
  50% {
    transform: translateX(5px);
  }
  75% {
    transform: translateX(-3px);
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
</style>
