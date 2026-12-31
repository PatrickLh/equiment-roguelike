<script setup lang="ts">
import { computed, ref } from 'vue'
import { MAX_SMITHING_LEVEL } from '../../core/craft'
import { SLOT_TYPES, type SlotType } from '../../core/types'
import { BLUEPRINTS, DUNGEON_LIST, MONSTERS, SKILLS } from '../../core/data'
import { PAGES_PER_BLUEPRINT, smithXpToNext } from '../../core/formulas'
import { cardCost, skillDesc } from '../../core/items'
import type { Bonuses } from '../../core/items'
import type { BlueprintDef, Item } from '../../core/types'
import { canAfford, salvageCapOf } from '../../core/village'
import { blueprintIcon, materialIcon, skillIcon, slotIcon, tileIcon, uiIcon } from '../../ui/icons'
import {
  HANDED_DOWN,
  exchangeable,
  luckPercent,
  materialNeeds,
  ownedMaterials,
  skillPercent,
  slotName,
  statRows,
  tierName,
  xpForCraft,
} from '../../ui/format'
import { useController } from '../../ui/use'

import CraftModal from '../CraftModal.vue'

const c = useController()
const picked = ref<string | null>(null)
const result = ref<Item | null>(null)

const smith = computed(() => c.v.smithing)
const learned = computed(() => c.v.blueprints.map((id) => BLUEPRINTS[id]).filter((b): b is BlueprintDef => !!b))
const filter = ref<SlotType | ''>('')
const drawer = ref<HTMLDialogElement>()
const part = ref<SlotType | ''>('')
const onlyReady = ref(false)
const ready = (bp: BlueprintDef) => canAfford(c.v.bag, bp.cost)
const readyCount = computed(() => learned.value.filter(ready).length)
const plans = computed(() => catalog.value
  .filter(bp => (!part.value || bp.slot === part.value) && (trading.value || !onlyReady.value || ready(bp)))
  .sort((a,b) => trading.value ? 0 : Number(ready(b)) - Number(ready(a))))
function openPlans() {
  part.value = ''
  onlyReady.value = false
  drawer.value?.showModal()
}
function selectPlan(id: string) {
  filter.value = ''
  picked.value = id
  drawer.value?.close()
}
const ledger = ref<HTMLDialogElement>()
const trading = ref(false)
const catalog = computed(() => trading.value ? exchange.value : learned.value)
const visible = computed(() => catalog.value.filter(bp => !filter.value || bp.slot === filter.value))
const selected = computed(() => visible.value.find(bp => bp.id === picked.value) ?? visible.value[0] ?? null)
function cyclePlan(id: string, step: number) {
  const index = visible.value.findIndex(bp => bp.id === id)
  const next = (index + step + visible.value.length) % visible.value.length
  picked.value = visible.value[next].id
  planList.value?.querySelectorAll<HTMLButtonElement>(':scope > .bp')[next]?.focus()
}
const planList = ref<HTMLElement>()
function sources(id: string): string {
  return DUNGEON_LIST.flatMap(d => {
    const names = [...d.monsters.map(m => m.id), d.elite, d.boss]
      .map(key => MONSTERS[key])
      .filter(m => m.drops.some(drop => drop.id === id))
      .map(m => m.name)
    if (names.length) return [d.name + ' · ' + names.join('、')]
    return d.floorItems.some(m => m.id === id) ? [d.name] : []
  }).join(' / ')
}
const previewTraits = computed(() => new Set([selected.value?.trait.id ?? '']))
const selectedId = computed(() => selected.value?.id ?? '')
const needs = computed(() => (selected.value ? materialNeeds(selected.value.cost, c.v.bag) : []))
const affordable = computed(() => !!selected.value && canAfford(c.v.bag, selected.value.cost))
const crafted = computed(() => !!selected.value && c.v.crafted.includes(selected.value.id))
const baseRows = computed(() => {
  const base = selected.value?.base
  return base ? statRows({ atk: base.atk ?? 0, def: base.def ?? 0, hp: base.hp ?? 0, crit: 0, dodge: 0, fire: 0 } satisfies Bonuses) : []
})
const need = computed(() => smithXpToNext(smith.value.level))
const salvage = computed(() => salvageCapOf(c.state.value))
const pouch = computed(() => c.stats.value.stats.salvage)
const bag = computed(() => ownedMaterials(c.v.bag))
const exchange = computed(() => exchangeable(c.v).map((id) => BLUEPRINTS[id]).filter((b): b is BlueprintDef => !!b))
const canExchange = computed(() => c.v.pages >= PAGES_PER_BLUEPRINT)
const again = computed(() => !!selected.value && canAfford(c.v.bag, selected.value.cost))

function chooseCatalog(value: boolean) {
  trading.value = value
  filter.value = ''
}
function redeem(id: string) {
  c.exchangePages(id)
  if (c.v.blueprints.includes(id)) {
    picked.value = id
    chooseCatalog(false)
  }
}
const smithBefore = ref(0)
function craft(): void {
  smithBefore.value = c.v.smithing.level
  if (selected.value) result.value = c.craft(selected.value.id)
}

// The rules put a fresh item straight into the warehouse, so scrapping is simply selling it again.
function scrap(item: Item): void {
  c.sell(item.uid)
  result.value = null
}
</script>

<template>
  <div class="smith">
    <header class="smith-title">
      <h1>铁匠铺</h1>
      <button class="ledger-link" @click="ledger?.showModal()">锻造 Lv.{{ smith.level }}　·　材料袋 〉</button>
    </header>
    <dialog ref="ledger" class="ledger" @keydown.stop aria-label="锻造与材料">
      <button class="btn sm" @click="ledger?.close()">关闭</button>
    <div class="metrics">
      <div class="metric panel">
        <img class="px" :src="uiIcon('anvil')" alt="">
        <div>
          <small>锻造等级</small>
          <b>Lv.{{ smith.level }}</b>
          <template v-if="smith.level < MAX_SMITHING_LEVEL">
            <div class="bar sm"><i :style="{ width: `${Math.min(100, (100 * smith.xp) / need)}%` }" /></div>
            <small>{{ smith.xp }} / {{ need }} · 首次打造经验提升</small>
          </template>
          <small v-else>已到最高等级</small>
        </div>
      </div>
      <div class="metric panel">
        <img class="px" :src="skillIcon('swift_step')" alt="">
        <div>
          <small>运气</small>
          <b>+{{ luckPercent(smith.level) }}%</b>
          <small>更易附带技能、多插槽和强词条</small>
        </div>
      </div>
      <div class="metric panel">
        <img class="px" :src="slotIcon('pouch')" alt="">
        <div>
          <small>阵亡时可抢救</small>
          <b>{{ salvage }} 格</b>
          <small>锻造等级 {{ salvage - pouch }} + 腰包 {{ pouch }}</small>
        </div>
      </div>
    </div>

    <footer class="bag panel">
      <h3 class="section-title">材料袋</h3>
      <span v-for="m in bag" :key="m.id" class="chip">
        <img class="px" :src="materialIcon(m.id)" alt="">{{ m.name }} <b>{{ c.v.bag[m.id] ?? 0 }}</b>
      </span>
      <span v-if="!bag.length" class="dim small">空的。去副本里收集材料吧。</span>
    </footer>

    </dialog>
    <div class="cols">
      <aside ref="planList" class="list panel scroll">
        <nav aria-label="图纸来源">
          <button :aria-pressed="!trading" @click="chooseCatalog(false)">已学图纸 {{ learned.length }}</button>
          <button :aria-pressed="trading" @click="chooseCatalog(true)">残页兑换 {{ c.v.pages }}/{{ PAGES_PER_BLUEPRINT }}</button>
        </nav>
        <select v-if="catalog.length > 1" v-model="filter" aria-label="按装备部位筛选">
          <option value="">全部部位</option>
          <option v-for="slot in SLOT_TYPES" :key="slot" :value="slot" :disabled="!catalog.some(bp => bp.slot === slot)">{{ slotName[slot] }}</option>
        </select>
        <button class="open-plans" aria-haspopup="dialog" @click="openPlans">
          <img v-if="selected" class="px s24" :src="blueprintIcon(selected.id)" alt="">
          {{ selected?.name ?? '选择图纸' }}
          <template v-if="!trading"><i class="ready" />可打造 {{ readyCount }}</template>
          <span>选择图纸 ▾</span>
        </button>
        <dialog class="plans" ref="drawer" aria-label="选择图纸" @keydown.stop @click.self="drawer?.close()">
          <div>
            <header><h2>{{ trading ? '残页兑换' : '选择图纸' }}</h2><button class="btn" @click="drawer?.close()">关闭</button></header>
            <div class="parts">
              <button :aria-pressed="!part" @click="part = ''">全部</button>
              <button v-for="slot in SLOT_TYPES" :key="slot" :aria-pressed="part === slot" @click="part = slot">{{ slotName[slot] }}</button>
            </div>
            <label v-if="!trading"><input type="checkbox" v-model="onlyReady"> 仅看可打造</label>
            <div class="scroll choices">
              <button v-for="bp in plans" :key="bp.id" class="bp" :class="{active:bp.id===selectedId}" :aria-pressed="bp.id===selectedId" @click="selectPlan(bp.id)">
                <span class="tile plain"><img class="px" :src="blueprintIcon(bp.id)" alt=""></span>
                <span><b>{{ bp.name }}</b><small>{{ slotName[bp.slot] }} · {{ tierName(bp.tier) }}</small></span>
                <template v-if="!trading"><i v-if="ready(bp)" class="ready" /><small>{{ ready(bp) ? '可打造' : '材料不足' }}</small></template>
              </button>
              <p v-if="!plans.length" class="muted">没有符合条件的图纸</p>
            </div>
          </div>
        </dialog>
        <button
          v-for="bp in visible"
          :key="bp.id"
          class="bp"
          @keydown.down.prevent="cyclePlan(bp.id,1)" @keydown.up.prevent="cyclePlan(bp.id,-1)"
          :aria-pressed="bp.id === selectedId"
          :class="{ active: bp.id === selectedId }"
          @click="picked = bp.id"
        >
          <span class="tile plain"><img class="px" :src="blueprintIcon(bp.id)" alt=""></span>
          <span class="text">
            <b>{{ bp.name }}</b>
            <small>{{ slotName[bp.slot] }} · {{ tierName(bp.tier) }}</small>
          </span>
          <i v-if="!trading && canAfford(c.v.bag, bp.cost)" class="ready" title="材料足够，可以打造" />
        </button>
        <p v-if="!visible.length" class="muted">{{ trading ? '没有待兑换的图纸' : '尚未学会图纸' }}</p>
        <div v-if="selected && visible.length <= 2" class="drawing" aria-hidden="true">
          <img :key="selected.id" class="px" :src="blueprintIcon(selected.id)" alt="">
          <span>{{ selected.name }} · {{ slotName[selected.slot] }}</span>
        </div>
      </aside>

      <section v-if="selected" :key="selected.id" class="detail panel">
        <div class="description scroll">
          <header class="head">
            <span class="tile plain big"><img class="px" :src="blueprintIcon(selected.id)" alt=""></span>
            <div>
              <h2>
                {{ selected.name }}
                <em v-if="selected.id === HANDED_DOWN" class="tag">师父传下</em>
                <em v-if="crafted" class="tag done">已打造过</em>
              </h2>
              <p class="muted">{{ slotName[selected.slot] }} · {{ tierName(selected.tier) }} · 固有特性「{{ selected.trait.name }}」</p>
            </div>

          </header>

          <div class="facts">
            <section>
              <h3 class="section-title">基础属性</h3>
              <ul class="lines">
                <li v-for="row in baseRows" :key="row.key">
                  <img class="px s16" :src="row.icon" alt=""><span>{{ row.label }}</span><b>+{{ row.text }}</b>
                </li>
                <li v-if="!baseRows.length" class="dim">没有基础属性，价值在特性和插孔</li>
              </ul>
              <p class="hint">打造时在 ±10% 内浮动{{ smith.level > 1 ? '，运气让结果偏上' : '' }}</p>
            </section>
            <section>
              <h3 class="section-title">固有特性</h3>
              <p class="body">{{ selected.trait.desc }}</p>
            </section>
            <section>
              <h3 class="section-title">技能池 <em v-if="selected.skills.length">{{ skillPercent(smith.level) }}% 概率自带</em></h3>
              <p v-if="!selected.skills.length" class="dim body">这张图纸不带技能，但可以镶进插孔。</p>
              <div v-for="id in selected.skills" :key="id" class="skill">
                <img class="px s24" :src="skillIcon(id)" alt="">
                <div>
                  <b>{{ SKILLS[id]?.name }} <em class="tag" :class="SKILLS[id]?.kind === 'active' ? 'active' : 'passive'">{{ SKILLS[id]?.effect ? cardCost(id, previewTraits) + ' 能量' : '被动' }}</em></b>
                  <p>{{ skillDesc(id, 1, previewTraits) }}</p>
                </div>
              </div>
              <p v-if="selected.skills.length" class="hint">技能等级随机：{{ selected.tier >= 2 ? '1 – 3 级' : '1 – 2 级' }}</p>
            </section>
          </div>

          <section class="materials">
            <h3 class="section-title">材料</h3>
            <div class="needs">
              <span v-for="m in needs" :key="m.id" class="chip" :class="{ lack: !m.ok }">
                <img class="px" :src="m.icon" alt="">{{ m.name }}
                <span class="quantity"><b :class="m.ok ? 'good' : 'bad'">{{ m.have }}</b> / {{ m.need }}</span>
              </span>
              <span v-if="!needs.length" class="dim small">不需要材料</span>
            </div>

            <p v-for="m in needs.filter(n => !n.ok)" :key="m.id" class="missing">
              还缺 {{ m.need - m.have }} 个{{ m.name }} · {{ sources(m.id) || '远征收集' }}
            </p>
          </section>
          <p class="rule">
            <img class="px s16" :src="uiIcon('crit')" alt="">随机生成 0–6 个插槽，最多 4 条稀有词条。
          </p>
        </div>
        <div v-if="trading" class="actions">
          <span>残页 {{ c.v.pages }} / {{ PAGES_PER_BLUEPRINT }}</span>
          <button class="btn primary" :disabled="!canExchange" @click="redeem(selected.id)">兑换图纸</button>
        </div>
        <div v-else class="actions">
          <span class="xp small">
            <img class="px s16" :src="tileIcon('stairs')" alt="">锻造经验 +{{ xpForCraft(c.state.value, selected.id) }}<template v-if="!crafted">（首次）</template>
          </span>
          <button class="btn primary lg" :disabled="!affordable" @click="craft">
            <img class="px s24" :src="uiIcon('anvil')" alt="">打造{{ selected.name }}
          </button>
        </div>
      </section>
      <section v-else class="detail panel empty">
        <img class="px s64" :src="uiIcon('anvil')" alt="">
        <p>{{ trading ? '已兑换全部可用图纸' : '尚未学会图纸' }}</p>
        <p class="muted small">图纸来自首次通关、精英怪和宝箱。先去「出发」看看迷雾森林。</p>
      </section>
    </div>

    <CraftModal v-if="result" :smith-before="smithBefore" :item="result" :again="again" @close="result = null" @scrap="scrap" @more="craft" />
  </div>
</template>

<style scoped>
.smith { height:100%; display:grid; grid-template-rows:auto minmax(0,1fr); gap:clamp(.6rem,2.6vh,2rem); }
.smith-title,.actions,.lines li,.head,.bp,.needs,.skill,.metric,.bag,.rule,.xp { display:flex; align-items:center; gap:.65rem; }
.smith-title { justify-content:space-between; border-bottom:1px solid; border-image:linear-gradient(90deg,#edd5a599,transparent 80%) 1; padding-bottom:.6rem; }
h1 { font:500 clamp(1.65rem,3vw,3.2rem) var(--display); letter-spacing:.18em; }
.ledger-link { min-height:40px; color:#ffe7b5; }
.cols { display:grid; grid-template-columns:minmax(16rem,32%) minmax(0,1fr); gap:1.25rem; min-height:0; grid-template-rows:minmax(0,1fr); }
.list,.detail { min-width:0; max-height:100%; align-self:start; padding:1.25rem; border:0; border-block:1px solid #e8d8b976; background:var(--glass); box-shadow:none; }
.list nav { display:flex; gap:.3rem; margin-bottom:1rem; }
.list nav button { flex:1; color:var(--muted); font:1.05rem var(--display); padding-block:.5rem; }
.list nav [aria-pressed=true] { color:var(--ink); text-shadow:none; background:#cccabe; }
select { background:#27221e; border:1px solid #fff3; color:var(--text); font:inherit; padding:.45rem; width:100%; margin-bottom:.5rem; }
.open-plans { display:none; }
.bp { width:100%; padding:.5rem; text-align:left; border:1px solid transparent; }
.bp:is(:hover,.active) { background:var(--selection); color:var(--ink); text-shadow:none; --muted:#534a3e; border-color:transparent; }
.bp b { font:1.12rem var(--font); }
.bp small { display:block; color:var(--muted); }
.bp .tile { background:none; border:0; box-shadow:none; width:2.6rem; height:2.6rem; }
.ready { margin-left:auto; height:.55rem; width:.55rem; background:#9fe7c5; transform:rotate(45deg); box-shadow:0 0 7px #9fe7c5; }
.detail { display:grid; grid-template-rows:minmax(0,1fr) auto; gap:1rem; }
.description { min-width:0; padding-right:.3rem; }
.head { border-bottom:1px solid #e0c69255; padding-bottom:.8rem; }
.big { width:4.2rem; height:4.2rem; flex:none; background:radial-gradient(#c2925255,transparent); border:1px solid #e7d2a58a; }
h2 { font:1.8rem var(--display); letter-spacing:.08em; }
h2 .tag { font:.86rem var(--font); color:#e7cf99; vertical-align:middle; }
.section-title { margin:1rem 0 .45rem; font:1.12rem var(--display); }
.section-title::after { content:''; height:1px; flex:1; background:linear-gradient(90deg,#ecd2a867,transparent); }
.section-title em,.hint,.rule { font: .88rem/1.6 var(--font); color:#c7c6c5; }
.needs,.bag,.actions { flex-wrap:wrap; }
.missing { color:#ffda99; margin-top:.25rem; }
.facts { display:grid; grid-template-columns:1fr 1fr; column-gap:1.5rem; }
.facts section:last-child { grid-column:1/-1; }
.lines b { margin-left:auto; color:var(--good); }
.skill { margin-bottom:.45rem; }
.rule { margin-top:.7rem; }
.actions { justify-content:space-between; border-top:1px solid #e4cb9754; padding-top:.8rem; }
.xp { color:var(--gold); }
.ledger { width:min(90vw,32rem); max-height:86dvh; margin:auto; padding:1rem; color:var(--text); background:#101925f7; border:1px solid #d8bd89; }
.ledger::backdrop { background:#04081490; }
.ledger > button { display:block; margin:0 0 .7rem auto; }
.ledger .panel { padding:.8rem; background:none; border:0; border-top:1px solid #fff3; box-shadow:none; }
.metric img { width:2.5rem; }
.metric small:last-child { display:block; color:var(--muted); }
.metric b { margin-left:.6rem; }
.bag h3 { width:100%; }
@media(max-width:940px),(max-height:680px) {
  .cols { grid-template-columns:minmax(16rem,34%) minmax(0,1fr); gap:1rem; }
  .list,.detail { padding:.75rem; }
  .section-title { margin:.5rem 0 .2rem; }
  .detail,.smith { gap:.45rem; }
  .actions,.smith-title { padding-block:.25rem; }
}
@media(max-width:660px) {
  .cols { grid-template-columns:minmax(0,1fr); grid-template-rows:auto minmax(0,1fr); gap:.4rem; }
  .list { display:flex; flex-wrap:wrap; padding:.3rem; gap:.25rem; }
  .list nav { width:100%; margin:0; }
  .list select { flex:1; min-width:0; margin:0; }
  .open-plans { display:flex; align-items:center; gap:.55rem; width:100%; min-height:42px; padding:0 .45rem; }
  .list nav { width:100%; }
  .list > .bp,.list select,.list .drawing { display:none; }
  .actions { gap:.3rem; }
  .actions .btn { padding:.35rem .6rem; font-size:1rem; }
  .xp { font-size:.82rem; gap:.2rem; }
  .facts { column-gap:.7rem; }
  .head { padding-bottom:.4rem; }
  .big { width:3.2rem; height:3.2rem; }
  h2 { font-size:1.45rem; }
}
@media(max-height:510px) {
  .smith-title h1 { font-size:1.25rem; }
  .ledger-link { min-height:30px; }
  .smith-title { padding:0; }
  .detail { padding:.5rem; }
  .actions { padding:0; }
  .actions .btn { padding:.25rem; }

}

.description .body,.skill p { font:1.16rem/1.55 var(--display); }
.quantity { margin-left:auto; }
@media(min-width:941px) and (min-height:570px) {
  .smith { gap:1.6vh; }
  .smith-title { border-image:none; border-color:var(--line-hi); }
  h1 { font-size:2.1rem; }
  .list,.detail { padding:0; border:0; }
  .list nav { gap:0; margin:0; }
  .list nav button { font:1rem var(--font); padding-block:.8rem; }
  .list select { margin:0; border-inline:0; background:#231e1db0; }
  .bp { position:relative; padding:.6rem .65rem .6rem 1.65rem; border-bottom:1px solid var(--line); }
  .bp.active::before { content:''; position:absolute; left:.25rem; width:1.12rem; height:1.12rem; background:var(--pointer); filter:drop-shadow(0 0 1px #302213); }
  .bp .tile { width:2rem; height:2rem; }
  .ready { background:#497f68; border:1px solid #234434; box-shadow:none; }
  .detail { gap:0; }
  .head { padding:.8rem 1rem; }
  .head h2 { font-size:1.75rem; }
  .description { padding:0; display:grid; grid-template-columns:minmax(0,1.2fr) minmax(0,1fr); gap:1rem; align-content:start; }
  .head,.rule { grid-column:1/-1; }
  .facts { display:contents; }
  .facts section:last-child { grid-column:1; }
  .section-title { margin:0 0 .5rem; padding:.25rem .65rem; color:var(--ink); background:#d8d5c7c9; text-shadow:none; font:1.06rem var(--font); }
  .section-title::after { display:none; }
  .section-title em { color:#403833; }
  .lines li,.needs .chip { border:none; border-bottom:1px solid var(--line); padding:.35rem .65rem; }
  .hint,.body,.skill,.missing,.rule { padding-inline:.65rem; }
  .needs { display:grid; gap:0; }
  .needs .chip { background:none; font-size:1.04rem; }
  .actions { padding:.8rem; }
  .rule { margin:0; padding-block:.65rem; }
}

.drawing { display:none; }
@media(min-width:941px) and (min-height:620px) {
  .drawing {
    display:grid; justify-items:center; align-content:center; gap:1rem; position:relative;
    height:min(33vh,21vw); color:#e5d7ba; letter-spacing:.15em;
    background:radial-gradient(ellipse,#60462e66,transparent 72%),linear-gradient(#211915bb,#17131233);
    border-bottom:1px solid var(--line-hi);
  }
  .drawing::before { content:''; position:absolute; inset:6% 0 18%; background:url('../../art/seal.svg') center/contain no-repeat; opacity:.38; }
  .drawing img { position:relative; width:min(15vh,9vw); filter:drop-shadow(0 4px 5px #130b08); }
  .drawing span { position:absolute; bottom:5%; }
  .smith .list:has(.drawing) { background:none; }
  .list nav { background:var(--glass); }
  .detail .head { background:linear-gradient(95deg,#92653b40,transparent); }
  .smith .detail .section-title { background:linear-gradient(95deg,#ede4cdde,#cbbfaacc); }
}
@media(prefers-reduced-motion:no-preference) {
  .drawing img,.smith .detail { animation:menu-in .18s ease-out; }
}

@media(max-width:660px) {
  .detail .head { background:linear-gradient(90deg,#b18b5726,transparent); }
  .head .big { background:url('../../art/seal.svg') center/contain no-repeat; border:0; }
  .head .big img { width:65%; height:65%; }
  .detail .section-title { border-bottom:1px solid var(--line-hi); color:var(--gold-hi); }
}
 .open-plans span { margin-left:auto; color:var(--gold-hi); }
.plans { margin:auto auto 0; width:min(100%,34rem); max-width:100%; padding:0; border:1px solid var(--line-hi); color:var(--text); background:#191719f7; }
.plans::backdrop { background:#080509aa; backdrop-filter:blur(3px); }
.plans > div { padding:1rem 1rem max(1rem,env(safe-area-inset-bottom)); display:flex; flex-direction:column; height:min(72dvh,34rem); gap:.7rem; }
.plans header,.parts,.plans label { display:flex; align-items:center; justify-content:space-between; }
.plans label { justify-content:start; gap:.55rem; min-height:36px; }
.parts button { flex:1; min-height:40px; border-block:1px solid var(--line); }
.parts button[aria-pressed=true] { background:var(--selection); color:var(--ink); text-shadow:none; }
.plans .bp { border-bottom:1px solid var(--line); min-height:54px; }
.plans .bp > small { margin-left:auto; }
.plans .ready + small { margin-left:0; }
.plans .ready { background:#57cf94; border:1px solid #224e34; }
.choices { min-height:5rem; overscroll-behavior:contain; }
@media(prefers-reduced-motion:no-preference) {
  .plans[open] { animation:pull-up .21s ease-out; }
  @keyframes pull-up { from { translate:0 60%; opacity:0; } }
}
</style>
