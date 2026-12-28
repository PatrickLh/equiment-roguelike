<script setup lang="ts">
import { computed, ref } from 'vue'
import { MAX_SMITHING_LEVEL } from '../../core/craft'
import { SLOT_TYPES, type SlotType } from '../../core/types'
import { BLUEPRINTS, DUNGEON_LIST, MONSTERS, SKILLS } from '../../core/data'
import { PAGES_PER_BLUEPRINT, smithXpToNext } from '../../core/formulas'
import { skillDesc } from '../../core/items'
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
  skillTag,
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
const visible = computed(() => learned.value.filter(bp => !filter.value || bp.slot === filter.value))
const selected = computed(() => visible.value.find(bp => bp.id === picked.value) ?? visible.value[0] ?? null)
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

function craft(): void {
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

    <div class="cols">
      <aside class="list panel scroll">
        <h3 class="section-title">锻造图纸 <em>{{ learned.length }}</em></h3>
        <select v-if="learned.length > 1" v-model="filter" aria-label="按装备部位筛选">
          <option value="">全部部位</option>
          <option v-for="slot in SLOT_TYPES" :key="slot" :value="slot" :disabled="!learned.some(bp => bp.slot === slot)">{{ slotName[slot] }}</option>
        </select>
        <button
          v-for="bp in visible"
          :key="bp.id"
          class="bp"
          :aria-pressed="bp.id === selectedId"
          :class="{ active: bp.id === selectedId }"
          @click="picked = bp.id"
        >
          <span class="tile plain"><img class="px" :src="blueprintIcon(bp.id)" alt=""></span>
          <span class="text">
            <b>{{ bp.name }}</b>
            <small>{{ slotName[bp.slot] }} · {{ tierName(bp.tier) }}</small>
          </span>
          <i v-if="canAfford(c.v.bag, bp.cost)" class="ready" title="材料足够，可以打造" />
        </button>
        <p v-if="!learned.length" class="dim small">还没有学会任何图纸。</p>

        <template v-if="exchange.length">
          <h3 class="section-title gap">
            <img class="px" :src="uiIcon('page')" alt="">残页兑换
            <em>{{ c.v.pages }} / {{ PAGES_PER_BLUEPRINT }}</em>
          </h3>
          <div v-for="bp in exchange" :key="bp.id" class="bp locked">
            <span class="tile plain"><img class="px" :src="blueprintIcon(bp.id)" alt=""></span>
            <span class="text">
              <b>{{ bp.name }}</b>
              <small>{{ slotName[bp.slot] }} · {{ tierName(bp.tier) }}</small>
            </span>
            <button class="btn sm" :disabled="!canExchange" @click="c.exchangePages(bp.id)">兑换</button>
          </div>
        </template>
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

          <h3 class="section-title">材料</h3>
          <div class="needs">
            <span v-for="m in needs" :key="m.id" class="chip" :class="{ lack: !m.ok }">
              <img class="px" :src="m.icon" alt="">{{ m.name }}
              <b :class="m.ok ? 'good' : 'bad'">{{ m.have }}</b>/{{ m.need }}
            </span>
            <span v-if="!needs.length" class="dim small">不需要材料</span>
          </div>

          <p v-for="m in needs.filter(n => !n.ok)" :key="m.id" class="missing">
            还缺 {{ m.need - m.have }} 个{{ m.name }} · {{ sources(m.id) || '远征收集' }}
          </p>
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
                  <b>{{ SKILLS[id]?.name }} <em class="tag" :class="SKILLS[id]?.kind === 'active' ? 'active' : 'passive'">{{ skillTag(id) }}</em></b>
                  <p>{{ skillDesc(id, 1) }}</p>
                </div>
              </div>
              <p v-if="selected.skills.length" class="hint">技能等级随机：{{ selected.tier >= 2 ? '1 – 3 级' : '1 – 2 级' }}</p>
            </section>
          </div>

          <p class="rule">
            <img class="px s16" :src="uiIcon('crit')" alt="">每次打造最多 4 条稀有词条；插槽 0 – 6 个，数量随机，词条和技能都能镶。
          </p>
        </div>
        <div class="actions">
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
        <p>铁匠铺的炉火正旺，可你还没有图纸。</p>
        <p class="muted small">图纸来自首次通关、精英怪和宝箱。先去「出发」看看迷雾森林。</p>
      </section>
    </div>

    <footer class="bag panel">
      <h3 class="section-title">材料袋</h3>
      <span v-for="m in bag" :key="m.id" class="chip">
        <img class="px" :src="materialIcon(m.id)" alt="">{{ m.name }} <b>{{ c.v.bag[m.id] ?? 0 }}</b>
      </span>
      <span v-if="!bag.length" class="dim small">空的。去副本里收集材料吧。</span>
    </footer>

    <CraftModal v-if="result" :item="result" :again="again" @close="result = null" @scrap="scrap" @more="craft" />
  </div>
</template>

<style scoped>
.smith {
  display: grid;
  grid-template-rows: auto minmax(0, 1fr) auto;
  gap: 0.55rem;
  height: 100%;
  min-height: 0;
}
.metrics {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 0.5rem;
}
.metric {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  min-width: 0;
  padding: 0.3rem 0.6rem 0.3rem 0.45rem;
}
.metric > div {
  /* Long hint lines must ellipsize inside the flex row, not push it wide. */
  min-width: 0;
  flex: 1;
}
.metric > .px {
  width: 2.3rem;
  height: 2.3rem;
}
.metric small {
  display: block;
  overflow: hidden;
  color: var(--muted);
  font-size: 0.74rem;
  line-height: 1.3;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.metric b {
  font-size: 1.05rem;
  line-height: 1.2;
}

.cols {
  display: grid;
  grid-template-columns: minmax(10.5rem, 14.5rem) minmax(0, 1fr);
  gap: 0.55rem;
  min-height: 0;
}
.list {
  display: flex;
  flex-direction: column;
  gap: 0.25rem;
  min-height: 0;
  padding: 0.5rem;
}
.section-title em {
  color: var(--muted);
  font-size: 0.86em;
  font-style: normal;
  font-weight: 400;
}
.section-title.gap {
  margin-top: 0.7rem;
}
.bp {
  position: relative;
  display: flex;
  align-items: center;
  gap: 0.5rem;
  width: 100%;
  padding: 0.25rem 0.35rem;
  border: 1px solid transparent;
  border-radius: 0;
  text-align: left;
  transition: background 0.15s ease, border-color 0.15s ease;
}
button.bp:hover {
  background: rgba(255, 255, 255, 0.05);
}
.bp.active {
  border-color: #b88a3a;
  background: linear-gradient(180deg, rgba(224, 180, 92, 0.16), rgba(224, 180, 92, 0.05));
}
.bp .tile {
  width: 2.3rem;
  height: 2.3rem;
}
.bp .text {
  display: grid;
  flex: 1;
  min-width: 0;
}
.bp b {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.bp small {
  color: var(--muted);
  font-size: 0.76rem;
}
.bp.locked b {
  color: var(--muted);
}
.ready {
  position: absolute;
  top: 0.3rem;
  left: 1.9rem;
  width: 0.5rem;
  height: 0.5rem;
  border-radius: 50%;
  background: var(--good);
  box-shadow: 0 0 0 2px var(--panel), 0 0 6px var(--good);
}

.detail {
  display: grid;
  gap: 0.55rem;
  align-content: start;
  min-height: 0;
  padding: 0.7rem 0.8rem 0.5rem;
}
.head {
  display: flex;
  align-items: center;
  gap: 0.7rem;
}
.big {
  width: 3.8rem;
  height: 3.8rem;
}
.big :deep(.px) {
  width: 80%;
  height: 80%;
}
h2 {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  gap: 0.4em;
  font-size: 1.2rem;
  line-height: 1.3;
}
.facts {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(11rem, 1fr));
  gap: 0.5rem 1rem;
}
.lines {
  display: grid;
  gap: 0.1rem;
}
.lines li {
  display: flex;
  align-items: center;
  gap: 0.35em;
}
.lines b {
  margin-left: auto;
  color: var(--good);
}
.hint {
  margin-top: 0.25rem;
  color: var(--dim);
  font-size: 0.78rem;
}
.body {
  font-size: 0.9rem;
}
.skill {
  display: flex;
  align-items: flex-start;
  gap: 0.4rem;
  margin-bottom: 0.3rem;
  font-size: 0.9rem;
}
.skill b {
  display: flex;
  align-items: center;
  gap: 0.4em;
}
.skill p {
  color: var(--muted);
}
.rule {
  display: flex;
  align-items: center;
  gap: 0.4em;
  padding: 0.3rem 0.55rem;
  border-left: 2px solid var(--line-hi);
  color: var(--muted);
  font-size: 0.84rem;
}
.needs {
  display: flex;
  flex-wrap: wrap;
  gap: 0.35rem;
}
.actions {

  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.6rem;
  margin-top: 0.2rem;
  padding: 0.45rem 0;

}
.xp {
  display: flex;
  align-items: center;
  gap: 0.3em;
  color: var(--gold);
}
.empty {
  display: grid;
  place-content: center;
  justify-items: center;
  gap: 0.4rem;
  text-align: center;
}
.bag {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.35rem;
  min-height: 2.5rem;
  padding: 0.3rem 0.55rem;
}
.bag .section-title {
  margin: 0 0.3rem 0 0;
}
select {
  flex: none;
  padding: 6px;
  border: 1px solid var(--line-hi);
  background: var(--panel-3);
  color: var(--text);
  font: inherit;
}
.missing { color: var(--gold-hi); font-size: 0.92rem; }

.bag { max-height: 5rem; overflow: auto; }
@media (max-width: 620px), (max-height: 480px) {
  .metric small:last-child, .metric .bar { display: none; }
  .metric > .px { width: 20px; height: 20px; }
  .metric { padding: 4px; gap: 4px; }
  .metric small { font-size: 11px; }
  .bag { max-height: 3rem; }
}
@media (max-width: 620px) {
  .cols { grid-template-columns: 1fr; grid-template-rows: auto minmax(0, 1fr); }
  .list { flex-direction: row; align-items: center; overflow-x: auto; padding: 4px; }
  .list > * { flex: none; white-space: nowrap; }
  .list .section-title { display: none; }
  .bp { width: auto; min-width: 9rem; }
  .actions .btn { padding: 0.4rem; font-size: 1rem; }
  .detail { padding: 0.5rem; }
}


.smith { grid-template-areas: "work" "stats" "bag"; grid-template-rows: minmax(0, 1fr) auto auto; }
.cols { grid-area: work; }
.metrics { grid-area: stats; }
.bag { grid-area: bag; }
.smith .metric, .smith .bag {
  background: linear-gradient(90deg, #110d0fb3, #20191b70);
  border: 0;
  border-top: 1px solid #e4d8be5c;
  box-shadow: none;
}
.list, .detail {
  border: 8px solid transparent;
  border-image: var(--corners) 10;
  background: var(--glass);
  box-shadow: inset 0 0 0 1px #eee6d570, 0 5px 20px #09060a36;
}
.detail:not(.empty) { grid-template-rows: minmax(0, 1fr) auto; }
.description { display: grid; gap: .55rem; align-content: start; padding-right: .3rem; }
@media (min-width: 900px) {
  .description .facts { grid-template-columns: 1fr 1fr; }
  .facts section:last-child { grid-column: 1 / -1; }
}
.head { padding-bottom: .7rem; border-bottom: 1px solid #e2d6bc80; }
h2 { font: 400 1.8rem/1.35 var(--display); letter-spacing: .1em; }
h2 .tag { font: .82rem/1.5 var(--font); letter-spacing: 0; }
.section-title { font: 500 1.07rem/1.35 var(--display); color: #ebddbf; }
.section-title::after {
  content: ''; height: 1px; flex: 1;
  background: linear-gradient(90deg,#e8d6ac73,transparent);
}
.bp { border-bottom-color: #e4e6ec25; padding: .4rem .55rem; }
.bp b { font: 500 1.12rem/1.4 var(--display); letter-spacing: .06em; }
.bp.active {
  background: var(--selection);
  border-color: #d6eeffbd;
  box-shadow: inset 0 0 10px #b1e4ff33;
}
.bp.active::before {
  content: ''; width: 7px; height: 7px; position: absolute; left: -4px;
  background: #eafaff; box-shadow: 0 0 9px #a5e5ff; transform: rotate(45deg);
}
.facts { grid-template-columns: 1fr; gap: .7rem; }
.body, .skill { font-size: 1rem; line-height: 1.55; }
.hint, .rule { font-size: .88rem; }
.actions {
  background: transparent;
  border-top: 1px solid #e0d5bf66;
  padding: .5rem;
}
@media (min-width: 900px) and (min-height: 520px) {
  .smith { padding: 2vh 1vw 0; gap: 1.4vh; }
  .cols {
    grid-template-columns: clamp(19rem, 26vw, 27rem) clamp(30rem, 38vw, 40rem);
    justify-content: space-between;
    align-items: start;
    min-height: 0;
    grid-template-rows: minmax(0, 1fr);
  }
  .list, .detail { max-height: 100%; padding: .65rem .85rem; }
  .list { margin-top: 1vh; max-height: calc(100% - 1vh); }
  .metrics { gap: 0; }
  .metric { padding-inline: 1.5rem; }
  .metric small:first-child { display: inline; margin-right: 1em; font: 1rem var(--display); color: var(--gold-hi); }
  .metric .bar { display: inline-block; width: 25%; margin-left: .8rem; }
}
@media (max-width: 620px) {
  .smith { padding: 4px; }
  .list, .detail { outline: none; }
  .actions { padding: .25rem; }
  .xp { flex: 1; }
}

</style>
