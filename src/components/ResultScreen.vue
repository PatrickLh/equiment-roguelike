<script setup lang="ts">
import { actions } from '../ui/motion'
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
const hero = computed(() => result.value?.outcome === 'dead' ? actions.fall[3] : heroIcon('down', c.look.value.armor, c.look.value.helmet))
const lootKey = (r: RunResult, list: 'gained' | 'lost', i: number): string => `${r.dungeon}:${list}:${i}`
</script>

<template>
  <div v-if="result && head" class="result" :class="head.tone">
    <div class="panel box scroll">
      <div class="epilogue" aria-hidden="true"><img src="../art/apprentice.webp" alt=""></div>
      <header class="head">

        <div class="titles">
          <h1><img class="px s32" :src="head.medal" alt="">{{ head.title }}</h1>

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
        <section class="summary">
          <h3 class="section-title">远征记录</h3>
          <div class="expedition">
            <div class="result-portrait"><img class="px" :src="hero" alt="" :class="{ fallen: result.outcome === 'dead' }"></div>
            <span>{{ DUNGEONS[result.dungeon]?.name }} · Lv. {{ result.level }}</span>
          </div>
          <dl>
            <div><dt>推进站数</dt><dd>{{ result.steps }} / {{ result.total }}</dd></div>
            <div><dt>击杀敌人</dt><dd>{{ result.kills }}</dd></div>
          </dl>
        </section>
        <div class="ledger">
          <section>
            <h3 class="section-title">{{ result.outcome === 'dead' ? '抢救成功' : '带回村庄' }} · {{ result.gained.length }} 项</h3>
            <p v-if="!result.gained.length" class="dim small">两手空空。</p>
            <ul class="loot">
              <li v-for="(e, i) in result.gained" :style="{ '--order': Math.min(i, 7) }" :key="lootKey(result, 'gained', i)">
                <span class="tile plain small"><img class="px" :src="lootIcon(e)" alt=""></span>
                <span>{{ lootName(e) }}</span><b>×{{ e.qty }}</b>
              </li>
            </ul>
          </section>
          <section v-if="result.lost.length">
            <h3 class="section-title"><span class="bad">已丢失 · {{ result.lost.length }} 项</span></h3>
            <ul class="loot lost">
              <li v-for="(e, i) in result.lost" :key="lootKey(result, 'lost', i)">
                <span class="tile plain small"><img class="px" :src="lootIcon(e)" alt=""></span>
                <span>{{ lootName(e) }}</span><b>×{{ e.qty }}</b>
              </li>
            </ul>
          </section>
        </div>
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

.result { background:#100d0c70; backdrop-filter:blur(6px); }
.result .box {
  width:min(82vw,74rem); max-height:calc(100dvh - 2rem); padding:clamp(1rem,3vh,2.4rem) 4%;
  display:grid; gap:1.25rem; border:1px solid var(--line-hi);
  background:radial-gradient(circle at top left,transparent 6%,#dbccad22 6.1%,transparent 6.3% 8%,#dbccad22 8.1%,transparent 8.3%),
    radial-gradient(circle at bottom right,transparent 8%,#dbccad22 8.1%,transparent 8.3% 10%,#dbccad22 10.1%,transparent 10.3%),#181515cf;
  color:var(--text); font-variant-numeric:tabular-nums;
}
.head,.badges,h1 { display:flex; align-items:center; justify-content:center; gap:.6rem; flex-wrap:wrap; }
h1 { font:500 2rem/1.35 var(--display); letter-spacing:.15em; }
h1 img { width:1.8rem; height:1.8rem; }
.titles::after { content:''; display:block; margin:.35rem auto 0; width:min(19rem,60vw); height:.85rem; background:var(--needle); }
.badges:not(:empty) { margin-top:.5rem; }
.cols { display:grid; grid-template-columns:1fr 1fr; gap:5%; min-width:0; }
.summary,.ledger { min-width:0; }
.ledger { display:grid; align-content:start; gap:1rem; }
.section-title { border-bottom:1px solid var(--line-hi); padding-bottom:.45rem; margin-bottom:.6rem; font:1.15rem/1.5 var(--display); }
.section-title::before { content:'◇'; color:var(--gold); }
.expedition,.summary dl div { display:flex; align-items:center; gap:1rem; }
.result-portrait { background:url('../art/seal.svg') center/contain no-repeat; display:grid; place-items:center; width:5.4rem; height:5.4rem; flex:none; }
.result-portrait > .px { width:5.2rem; height:5.2rem; }
.result-portrait > .fallen { transform:translateY(-25%); filter:grayscale(.8); }
.summary dl div { justify-content:space-between; margin-top:.65rem; padding:.45rem 1.4rem; background:#d6d1c531; clip-path:polygon(3% 0,97% 0,100% 50%,97% 100%,3% 100%,0 50%); }
.summary dd { font-size:1.25rem; }
.loot li { display:grid; grid-template-columns:auto 1fr minmax(4rem,auto); align-items:center; gap:.55rem; border-bottom:1px solid var(--line); padding:.15rem 0; }
.loot b { padding:.35rem .5rem; border-left:1px solid var(--line); text-align:right; font-weight:400; }
.loot .tile.small { width:2rem; height:2rem; }
.lost b { color:var(--bad); }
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

@media(max-width:680px) {
  .result .box { width:100%; gap:.75rem; padding:1rem; }
  .cols { grid-template-columns:1fr; gap:1rem; }
  .picks { grid-template-columns:1fr; }
  .summary dl { display:flex; gap:.5rem; }
  .summary dl div { flex:1; padding:.45rem; gap:.25rem; font-size:.9rem; }
  .summary dd { font-size:1rem; }
}
@media(prefers-reduced-motion:no-preference) { .box { animation:menu-in 180ms ease-out; } }
@media (max-width: 520px) {
  footer .btn { flex: 1 1 100%; min-height: 40px; }
}

.epilogue { display:none; }
@media(min-width:980px) and (min-height:600px) {
  .result .box {
    position:relative; isolation:isolate; width:min(92vw,92rem); min-height:59vh;
    padding:4vh 3vw 3vh min(29vw,29rem); align-content:center; gap:2.5vh;
    background:linear-gradient(100deg,#29191558,#191518db 34%,#161214c9);
    border-inline:0; border-block:1px solid var(--line-hi);
  }
  .epilogue { display:block; position:absolute; inset:0 auto 0 0; width:32%; overflow:hidden; z-index:-1; }
  .epilogue::before { content:''; position:absolute; inset:2% 0 20%; background:url('../art/seal.svg') center/contain no-repeat; opacity:.36; }
  .epilogue img { position:absolute; width:100%; height:98%; bottom:0; object-fit:cover; object-position:center top; mask-image:linear-gradient(black 70%,transparent); }
  .red .epilogue { filter:grayscale(1) brightness(.65); }
  .result .head { justify-content:start; }
  .result h1,.result .badges { justify-content:start; }
  .titles::after { margin-left:0; }
  .result .cols { gap:1.6rem; grid-template-columns:minmax(0,1fr) minmax(0,1.2fr); }
  .result .section-title { background:linear-gradient(90deg,#dfd6bf33,transparent); padding:.35rem .5rem; }
}
@media(prefers-reduced-motion:no-preference) {
  .result .cols { animation:menu-in .22s .07s ease-out both; }
  .result footer { animation:menu-in .2s .13s ease-out both; }
}

@media(max-width:680px) and (min-height:700px) {
  .result .box { position:relative; isolation:isolate; }
  .epilogue { display:block; position:absolute; top:0; left:0; width:26%; height:7rem; z-index:-1; overflow:hidden; mask-image:linear-gradient(black 65%,transparent); }
  .epilogue img { width:100%; }
  .red .epilogue { filter:grayscale(1); }
  .result .head { padding-left:25%; min-height:6rem; }
  .titles { min-width:0; }
  .titles::after { width:100%; }
  .result h1 { font-size:1.6rem; }
}
@media (prefers-reduced-motion: no-preference) {
  .result.gold h1 { position: relative; }
  .result.gold h1::after {
    content: '';
    position: absolute;
    inset: auto 0 0;
    height: 1px;
    pointer-events: none;
    background: linear-gradient(90deg, transparent, #ffe5a7, transparent);
    box-shadow: 0 0 8px #ffc67666;
    animation: victory-line .85s .12s ease-out both;
  }
  @keyframes victory-line {
    from { scale: 0 1; opacity: 0; }
    50% { opacity: 1; }
    to { scale: 1 1; opacity: 0; }
  }
}

@media(prefers-reduced-motion:no-preference) {
  .result.gold h1 img { animation:crown-in .62s ease-out both; }
  .result.gold .loot li { animation:tally-in .28s calc(.16s + var(--order,0) * 55ms) ease-out both; }
  @keyframes crown-in {
    from { opacity:0; scale:1.45; }
    54% { filter:drop-shadow(0 0 9px #ffd076); scale:.95; }
    to { opacity:1; scale:1; }
  }
  @keyframes tally-in { from { opacity:0; translate:0 5px; } }
}

</style>
