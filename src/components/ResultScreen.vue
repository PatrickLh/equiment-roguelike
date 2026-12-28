<script setup lang="ts">
import { computed } from 'vue'
import { canAfford } from '../core/village'
import { BLUEPRINTS, DUNGEON_LIST, DUNGEONS, SKILLS } from '../core/data'
import type { RunResult } from '../core/types'
import { blueprintIcon, crownIcon, heroIcon, itemIcon, uiIcon } from '../ui/icons'
import { blueprintName, lootIcon, lootName, slotName, tierName } from '../ui/format'
import { useController } from '../ui/use'

const c = useController()
const craftable = computed(() => c.v.blueprints.filter(id => canAfford(c.v.bag, BLUEPRINTS[id].cost)))
const result = computed(() => c.state.value.lastResult)
const firstClear = computed(() => {
  const p = c.state.value.pending
  return p && p.type === 'firstClear' ? p.choices : null
})

const TITLES: Record<RunResult['outcome'], string> = { cleared: '通关', escaped: '安全撤离', dead: '阵亡' }
const TONES: Record<RunResult['outcome'], string> = { cleared: 'gold', escaped: 'light', dead: 'red' }

const head = computed(() => {
  const r = result.value
  if (!r) return null
  const d = DUNGEONS[r.dungeon]
  const next = DUNGEON_LIST[DUNGEON_LIST.findIndex((x) => x.id === r.dungeon) + 1]
  return {
    title: TITLES[r.outcome],
    tone: TONES[r.outcome],
    medal: r.outcome === 'cleared' ? crownIcon() : r.outcome === 'escaped' ? itemIcon('scroll') : uiIcon('heart'),
    line: `${d?.name ?? ''} · 推进 ${r.steps} / ${r.total} 站 · 击杀 ${r.kills} · 等级 ${r.level}`,
    boss: r.bossKilled,
    gold: r.outcome === 'cleared' ? (d?.clearGold ?? 0) : 0,
    unlocked: r.firstClear && next ? next.name : '',
  }
})

const choices = computed(() =>
  (firstClear.value ?? []).map((id) => {
    const bp = BLUEPRINTS[id]
    return {
      id,
      name: blueprintName(id),
      icon: blueprintIcon(id),
      slot: bp ? slotName[bp.slot] : '',
      tier: bp ? tierName(bp.tier) : '',
      trait: bp?.trait.name ?? '',
      skills: bp ? bp.skills.map((s) => SKILLS[s]?.name ?? s).join('、') : '',
    }
  }),
)
const hero = computed(() => heroIcon('down', c.look.value.armor, c.look.value.helmet))
const lootKey = (r: RunResult, list: 'gained' | 'lost', i: number): string => `${r.dungeon}:${list}:${i}`
</script>

<template>
  <div v-if="result && head" class="result" :class="head.tone">
    <div class="panel box scroll">
      <header class="head">
        <div class="stage"><img class="px" :src="hero" alt="" :class="{ fallen: result.outcome === 'dead' }"></div>
        <div class="titles">
          <h1><img class="px s32" :src="head.medal" alt="">{{ head.title }}</h1>
          <p class="muted">{{ head.line }}</p>
          <p class="badges">
            <em v-if="result.apprenticePelts" class="tag done">师父赠礼 · 狼皮 ×{{ result.apprenticePelts }} 已存入村庄</em>
            <em v-if="result.firstClear" class="tag">首次通关</em>
            <em v-if="head.boss" class="tag boss">Boss 已击败</em>
            <em v-if="head.gold" class="tag done">通关金币 +{{ head.gold }}</em>
            <em v-if="head.unlocked" class="tag done">解锁了「{{ head.unlocked }}」</em>
          </p>
        </div>
      </header>

      <div class="cols">
        <section>
          <h3 class="section-title">{{ result.outcome === 'dead' ? '抢救成功' : '带回村庄' }} · {{ result.gained.length }} 项</h3>
          <p v-if="!result.gained.length" class="dim small">两手空空。</p>
          <ul class="loot">
            <li v-for="(e, i) in result.gained" :key="lootKey(result, 'gained', i)">
              <span class="tile plain small"><img class="px" :src="lootIcon(e)" alt=""></span>
              <span>{{ lootName(e) }} <b>×{{ e.qty }}</b></span>
            </li>
          </ul>
        </section>
        <section v-if="result.lost.length">
          <h3 class="section-title"><span class="bad">已丢失 · {{ result.lost.length }} 项</span></h3>
          <ul class="loot lost">
            <li v-for="(e, i) in result.lost" :key="lootKey(result, 'lost', i)">
              <span class="tile plain small"><img class="px" :src="lootIcon(e)" alt=""></span>
              <span>{{ lootName(e) }} <b>×{{ e.qty }}</b></span>
            </li>
          </ul>
        </section>
      </div>

      <section v-if="choices.length" class="pick">
        <h3 class="section-title"><img class="px s24" :src="itemIcon('blueprint')" alt="">首次通关奖励：选一张图纸带回去</h3>
        <div class="picks">
          <button v-for="ch in choices" :key="ch.id" class="option panel" @click="c.chooseFirstClear(ch.id)">
            <span class="tile plain big"><img class="px" :src="ch.icon" alt=""></span>
            <span class="text">
              <b>{{ ch.name }}</b>
              <small>{{ ch.slot }} · {{ ch.tier }} · 固有特性「{{ ch.trait }}」</small>
              <small>技能池：{{ ch.skills || '不带技能' }}</small>
            </span>
            <span class="btn primary sm">学会</span>
          </button>
        </div>
      </section>

      <footer>
        <span v-if="firstClear" class="gold">先选择一张首通图纸</span>
        <button v-else-if="craftable.length" class="btn" @click="c.dismissResult('smith')">去铁匠铺 · 可打造 {{ craftable.length }} 张图纸</button>
        <span v-else class="muted small">{{ result.outcome === 'dead' ? '永久装备已保留' : '本次收益已入库' }}</span>
        <button class="btn primary lg" :disabled="!!firstClear" @click="c.dismissResult()">回到村庄</button>
      </footer>
    </div>
  </div>
</template>

<style scoped>
.result {
  position: absolute;
  inset: 0;
  display: grid;
  place-items: center;
  padding: 1rem;
}
.result.gold {
  background: radial-gradient(ellipse at 50% 50%, rgba(224, 180, 92, 0.22), rgba(8, 6, 14, 0.72) 75%);
}
.result.light {
  background: radial-gradient(ellipse at 50% 50%, rgba(190, 210, 255, 0.16), rgba(8, 6, 14, 0.72) 75%);
}
.result.red {
  background: radial-gradient(ellipse at 50% 50%, rgba(120, 20, 30, 0.3), rgba(8, 6, 14, 0.78) 75%);
}
.box {
  display: grid;
  grid-template-rows: auto minmax(0, 1fr) auto auto;
  gap: 0.8rem;
  width: min(44rem, 100%);
  max-height: 100%;
  padding: 1rem 1.2rem;
  animation: rise-in 0.4s ease-out;
}
.gold .box {
  border-color: #8a6a2a;
  box-shadow: 0 0 40px rgba(224, 180, 92, 0.2), 0 10px 28px rgba(0, 0, 0, 0.35);
}
.red .box {
  border-color: #5a2a33;
}
.head {
  display: flex;
  align-items: center;
  gap: 1rem;
}
.stage {
  display: grid;
  place-items: end center;
  flex: none;
  width: 6rem;
  height: 6rem;
  overflow: hidden;
  border: 1px solid var(--line-hi);
  border-radius: 12px;
  background: radial-gradient(ellipse at 50% 100%, rgba(255, 150, 60, 0.35), transparent 68%), #15121f;
}
.stage .px {
  width: 5.2rem;
  height: 5.2rem;
  animation: bob 1.8s ease-in-out infinite;
}
.stage .fallen {
  margin-bottom: 1.6rem;
  transform: rotate(90deg);
  filter: grayscale(0.8);
  animation: none;
}
h1 {
  display: flex;
  align-items: center;
  gap: 0.4rem;
  font-size: 1.8rem;
  font-weight: 800;
  letter-spacing: 0.2em;
  line-height: 1.2;
}
.gold h1 {
  color: var(--gold-hi);
  text-shadow: 0 0 18px rgba(224, 180, 92, 0.45);
}
.light h1 {
  color: #dfe8ff;
}
.red h1 {
  color: #ff8a92;
}
.badges {
  display: flex;
  flex-wrap: wrap;
  gap: 0.3rem;
  margin-top: 0.25rem;
}
.cols {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(15rem, 1fr));
  gap: 0.6rem 1.2rem;
  min-height: 0;
  overflow: auto;
}
.loot {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(10.5rem, 1fr));
  align-content: start;
  gap: 0.25rem 0.6rem;
  font-size: 0.9rem;
}
.loot li {
  display: flex;
  align-items: center;
  gap: 0.4rem;
}
.loot b {
  color: var(--gold);
}
.small {
  width: 2rem;
  height: 2rem;
}
.lost {
  opacity: 0.55;
}
.lost b {
  color: var(--bad);
}
.pick {
  padding: 0.6rem;
  border: 1px dashed #b88a3a;
  border-radius: 8px;
  background: rgba(224, 180, 92, 0.05);
}
.picks {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(16rem, 1fr));
  gap: 0.5rem;
}
.option {
  display: flex;
  align-items: center;
  gap: 0.6rem;
  padding: 0.5rem;
  text-align: left;
  transition: border-color 0.15s ease, transform 0.15s ease;
}
.option:hover {
  border-color: var(--gold);
  transform: translateY(-2px);
}
.big {
  width: 3.4rem;
  height: 3.4rem;
}
.option .text {
  display: grid;
  flex: 1;
  min-width: 0;
}
.option small {
  color: var(--muted);
  font-size: 0.8rem;
}
footer {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.6rem;
  padding-top: 0.6rem;
  border-top: 1px solid var(--line);
}
footer { flex-wrap: wrap; }
.box { max-height: calc(100dvh - 2rem); grid-template-rows: none; grid-auto-rows: max-content; }
.cols { overflow: visible; }
.loot li { padding: 5px; border-left: 2px solid var(--good); background: #17151f; }
.lost li { border-color: var(--bad); }
@media (max-width: 520px) {
  footer .btn { flex: 1 1 100%; min-height: 40px; }
}
</style>
