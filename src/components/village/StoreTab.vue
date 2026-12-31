<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, ref, watch } from 'vue'
import { AFFIXES, MATERIALS, SKILLS } from '../../core/data'
import { contentUid, sellPrice } from '../../core/items'
import { SLOT_TYPES } from '../../core/types'
import type { Item, MaterialDef } from '../../core/types'
import { dismantleChoices } from '../../core/village'
import type { DismantleChoice } from '../../core/village'
import { materialIcon, slotIcon, tileIcon, uiIcon } from '../../ui/icons'
import { blueprintName, materialSources, slotName, socketDesc, socketIcon, socketLabel, socketTag, sortItems, tierName } from '../../ui/format'
import { useController, view } from '../../ui/use'
import MobileComparison from '../MobileComparison.vue'
import ItemCard from '../ItemCard.vue'
import ItemTile from '../ItemTile.vue'

const c = useController()
type Category = 'gear' | 'parts' | 'mats'
const cat = ref<Category>('gear')
const cats = computed(() => [
  { id: 'gear' as const, name: '装备', icon: slotIcon('armor'), count: c.v.warehouse.length },
  { id: 'parts' as const, name: '配件', icon: uiIcon('crit'), count: c.v.components.length },
  { id: 'mats' as const, name: '材料', icon: materialIcon('iron_ore'), count: Object.values(c.v.bag).filter((n) => n > 0).length },
])

// ---------- gear ----------

const items = computed(() => sortItems(c.v.warehouse.filter((it) => view.storeSlot === 'all' || it.slot === view.storeSlot)))
// With nothing picked, the first item of the list is shown, so the panel is never empty on a touch screen.
const selected = computed(() => items.value.find((it) => it.uid === view.storeUid) ?? items.value[0] ?? null)
const worn = computed(() => (selected.value ? (c.v.equip[selected.value.slot] ?? null) : null))
const narrow = matchMedia('(max-width:940px)')
const mobile = ref(narrow.matches)
const resize = () => { mobile.value = narrow.matches }
narrow.addEventListener('change', resize)
onBeforeUnmount(() => narrow.removeEventListener('change', resize))
const comparing = computed(() => mobile.value && !!worn.value)
const socketed = computed(() => selected.value?.sockets.filter((s) => s !== null).length ?? 0)
const price = computed(() => (selected.value ? sellPrice(selected.value) : 0))

const choices = computed(() => (selected.value ? dismantleChoices(selected.value) : []))
const choiceText = (ch: DismantleChoice, it: Item): string => {
  if (ch.kind === 'skill') return it.skill ? `技能：${SKILLS[it.skill.id]?.name ?? ''} Lv.${it.skill.level}` : ''
  const a = it.affixes[ch.index]
  const def = a ? AFFIXES[a.id] : undefined
  return def && a ? `词条：${def.desc.replace('{v}', String(a.value))}（${def.name}）` : ''
}

// Dismantling and selling both lose the item, so each takes a second click.
const keeping = ref<DismantleChoice | null>(null)
const sureScrap = ref(false)
const sureSell = ref(false)
const pickerEl = ref<HTMLElement | null>(null)
watch(
  [() => selected.value?.uid, () => selected.value?.locked, cat],
  () => {
    keeping.value = null
    sureScrap.value = false
    sureSell.value = false
  },
)

watch(keeping, () => { sureScrap.value = false })

// The choice list opens under a long card, so bring it into view.
watch(keeping, async (value) => {
  if (!value) return
  await nextTick()
  pickerEl.value?.scrollIntoView({ block: 'nearest', behavior: 'smooth' })
})

function equip(it: Item): void {
  c.equip(it.uid)
}

function sell(it: Item): void {
  if (!sureSell.value) {
    keeping.value = null
    sureSell.value = true
    return
  }
  c.sell(it.uid)
}

function dismantle(it: Item, ch: DismantleChoice | null): void {
  if (!sureScrap.value) {
    sureScrap.value = true
    return
  }
  // With nothing worth keeping the item is simply broken down for its socketed parts.
  c.dismantle(it.uid, ch ?? { kind: 'skill' })
}

// ---------- materials ----------

const allMats = computed(() => Object.values(MATERIALS).sort((a, b) => a.tier - b.tier))
const have = (m: MaterialDef): number => c.v.bag[m.id] ?? 0
</script>

<template>
  <div class="store" :class="{ vacant: cat === 'gear' ? !selected : cat === 'parts' && !c.v.components.length }">
    <aside class="panel">
      <div class="cats">
        <button v-for="k in cats" :key="k.id" class="cat" :class="{ active: cat === k.id }" @click="cat = k.id">
          <img class="px s20" :src="k.icon" alt="">{{ k.name }}<em>{{ k.count }}</em>
        </button>
      </div>

      <div v-if="cat === 'gear'" class="filters">
        <button class="pill" :class="{ active: view.storeSlot === 'all' }" @click="view.storeSlot = 'all'">全部</button>
        <button
          v-for="s in SLOT_TYPES"
          :key="s"
          class="pill"
          :class="{ active: view.storeSlot === s }"
          @click="view.storeSlot = s"
        >
          <img class="px s16" :src="slotIcon(s)" alt="">{{ slotName[s] }}
        </button>
      </div>

      <div class="body scroll">
        <div v-if="cat === 'gear'" class="grid">
          <ItemTile
            v-for="it in items"
            :key="it.uid"
            :item="it"
            :selected="it.uid === selected?.uid"
            @pick="view.storeUid = $event.uid"
          />
        </div>
        <p v-else-if="cat === 'parts' && c.v.components.length" class="list">
          <span v-for="comp in c.v.components" :key="contentUid(comp)" class="row panel">
            <span class="tile plain"><img class="px" :src="socketIcon(comp)" alt=""></span>
            <span class="text">
              <b>{{ socketLabel(comp) }} <em class="tag" :class="comp.kind === 'affix' ? 'affix' : 'active'">{{ socketTag(comp) }}</em></b>
              <small>{{ socketDesc(comp) }}</small>
            </span>
          </span>
        </p>
        <ul v-else-if="cat === 'mats'" class="list">
          <li v-for="m in allMats" :key="m.id" class="row panel" :class="{ none: !have(m) }">
            <span class="tile plain"><img class="px" :src="materialIcon(m.id)" alt=""></span>
            <span class="text">
              <b>{{ m.name }} <em class="tag">{{ tierName(m.tier) }}</em> <em v-if="m.boss" class="tag boss">Boss 材料</em></b>
              <small>{{ materialSources(m.id).join('；') }}</small>
            </span>
            <b class="count" :class="{ gold: have(m) }">{{ have(m) }}</b>
          </li>
        </ul>
      </div>
    </aside>

    <section v-if="cat === 'gear' && selected" class="scroll detail">
      <ItemCard v-if="worn && !comparing" :item="worn" compact class="worn" />
      <p v-if="worn && !comparing" class="dim small compare">战力与属性变化均相对当前穿戴</p>
      <component :is="comparing ? MobileComparison : ItemCard" :key="selected.uid" :item="selected" :compare="worn" sticky>
        <template #warning>
          <p v-if="sureSell && socketed" class="bad">出售将同时失去 {{ socketed }} 个已镶嵌配件。</p>
        </template>
        <template #actions>
          <button class="btn" :aria-pressed="!!selected.locked" @click="c.setItemLock(selected.uid, !selected.locked)">{{ selected.locked ? '解锁' : '锁定' }}</button>
          <button class="btn danger" :disabled="selected.locked" @click="sureSell = false; keeping = choices[0] ?? { kind: 'skill' }">拆解</button>
          <button class="btn" :disabled="selected.locked" @click="sell(selected)">{{ sureSell ? `确定出售？+${price} 金币` : `出售 +${price} 金币` }}</button>
          <button class="btn primary" @click="equip(selected)">{{ worn ? '替换身上的' : '装备' }}</button>
        </template>
      </component>

      <p v-if="!comparing && sureSell && socketed" class="bad">出售将同时失去 {{ socketed }} 个已镶嵌配件。</p>
      <div v-if="keeping" ref="pickerEl" class="picker panel">
        <h3 class="section-title">拆解 {{ blueprintName(selected.bp) }} <em>装备会消失，只能留下一条</em></h3>
        <template v-if="choices.length">
          <label v-for="(ch, i) in choices" :key="i" class="choice">
            <input v-model="keeping" type="radio" name="keep" :value="ch">
            <span>{{ choiceText(ch, selected) }}</span>
          </label>
        </template>
        <p v-else class="muted small">没有可提取的原生技能或词条。</p>
        <p v-if="socketed" class="muted small">插孔里的 {{ socketed }} 个配件会先退回配件盒。</p>
        <div class="btns">
          <button class="btn ghost sm" @click="keeping = null">取消</button>
          <button class="btn danger" @click="dismantle(selected, choices.length ? keeping : null)">
            {{ sureScrap ? '确定拆解？无法撤销' : '确认拆解' }}
          </button>
        </div>
      </div>
    </section>

    <section v-else-if="cat === 'gear' || (cat === 'parts' && !c.v.components.length)" class="panel empty">
      <img class="px s64" :src="tileIcon('chest')" alt="">
      <template v-if="cat === 'gear'">
        <p>仓库里还没有装备。</p>
        <p class="muted small">打造、或者从副本活着回来，装备都会放在这里。</p>
      </template>
      <template v-else-if="cat === 'parts'">
        <p>配件盒是空的。</p>
        <p class="muted small">拆解一件装备，可以留下它的一条技能或词条。配件能镶进装备的空插孔：装备与技能 → 选一件装备 → 点「镶嵌」。</p>
      </template>

    </section>
  </div>
</template>

<style scoped>
.store {
  display: grid;
  grid-template-columns: minmax(0, 1.2fr) minmax(14rem, 0.8fr);
  gap: 0.55rem;
  height: 100%;
  min-height: 0;
}
aside {
  display: grid;
  grid-template-rows: auto auto minmax(0, 1fr);
  min-height: 0;
}
.cats {
  display: flex;
  gap: 0.3rem;
  padding: 0.45rem 0.5rem 0;
}
.cat {
  display: flex;
  flex: 1;
  align-items: center;
  justify-content: center;
  gap: 0.3em;
  height: 2.2rem;
  border: 1px solid var(--line);
  border-radius: 8px;
  color: var(--muted);
  font-weight: 700;
}
.cat:hover {
  color: var(--text);
}
.cat.active {
  border-color: #b88a3a;
  background: linear-gradient(180deg, rgba(224, 180, 92, 0.16), rgba(224, 180, 92, 0.05));
  color: var(--gold-hi);
}
.cat em {
  color: var(--dim);
  font-size: 0.8em;
  font-style: normal;
}
.filters {
  display: flex;
  flex-wrap: wrap;
  gap: 0.25rem;
  padding: 0.35rem 0.5rem;
}
.pill {
  display: inline-flex;
  align-items: center;
  gap: 0.25em;
  padding: 0 0.55rem;
  border: 1px solid var(--line);
  border-radius: 999px;
  color: var(--muted);
  font-size: 0.84rem;
  line-height: 1.6;
}
.pill.active {
  border-color: var(--gold);
  color: var(--gold);
}
.body {
  grid-row: 3;
  padding: 0.2rem 0.5rem 0.5rem;
}
.grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, 3rem);
  gap: 0.4rem;
  align-content: start;
}
.list {
  display: grid;
  gap: 0;
}
.list .row {
  border:0;
  border-bottom:1px solid var(--line);
  background:none;
  box-shadow:none;
  backdrop-filter:none;
}
.row {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  padding: 0.3rem;
}
.row .tile {
  width: 2.3rem;
  height: 2.3rem;
}
.text {
  display: grid;
  flex: 1;
  min-width: 0;
}
.text b {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.4em;
}
.text small {
  color: var(--muted);
  font-size: 0.78rem;
}
.row.none {
  opacity: 0.45;
}
.count {
  font-size: 1.1rem;
}

.detail {
  display: flex;
  flex-direction: column;
  gap: 0.45rem;
  padding: 0.1rem 0.2rem 0.4rem 0;
}
.worn {
  opacity: 0.9;
}
.compare {
  margin: -0.2rem 0 0 0.2rem;
}
.picker {
  display: grid;
  gap: 0.35rem;
  padding: 0.6rem;
  border-color: #8a2f3a;
  animation: rise-in 0.2s ease-out;
}
.picker em {
  color: var(--muted);
  font-size: 0.86em;
  font-style: normal;
  font-weight: 400;
}
.choice {
  display: flex;
  align-items: center;
  gap: 0.5em;
  padding: 0.25rem 0.5rem;
  border: 1px solid var(--line);
  border-radius: 6px;
  cursor: pointer;
  accent-color: var(--gold);
}
.choice:has(:checked) {
  border-color: var(--gold);
  background: rgba(224, 180, 92, 0.08);
}
.btns {
  display: flex;
  justify-content: flex-end;
  gap: 0.4rem;
}
.empty {
  display: grid;
  place-content: center;
  justify-items: center;
  gap: 0.3rem;
  height: 100%;
  text-align: center;
}

@media (max-width: 940px) {
  .store {
    grid-template-columns: minmax(0, 1fr);
    grid-template-rows: minmax(8rem, 40%) minmax(0, 1fr);
  }
  .detail {
    flex-direction: row;
    flex-wrap: wrap;
    align-content: flex-start;
  }
}

.store .cat, .store .pill { border-radius:0; background:none; border-color:transparent; }
.store :is(.cat,.pill).active { --dim:#504a41; color:var(--ink); text-shadow:none; background:var(--selection); border-block:1px solid transparent; }
@media(min-width:960px) {
  .store { grid-template-columns: minmax(0,1fr) minmax(22rem,45%); gap:1.5rem; }
  .store > aside, .store > .detail { padding:1.1rem; }
  .store .cat { font:1.13rem var(--display); }
}

@media(min-width:1180px) {
  .store:has(.detail > .worn) { grid-template-columns:minmax(15rem,30%) minmax(0,1fr); }
  .store .detail:has(> .worn) {
    display:grid; grid-template-columns:minmax(0,1fr) minmax(0,1fr); align-content:start;
    grid-template-areas:"note note" "equipped candidate"; gap:1rem; align-items:start;
  }
  .detail > .compare { grid-area:note; }
  .detail > .card.worn { grid-area:equipped; }
  .detail > .card:not(.worn) { grid-area:candidate; }
  .detail > :is(.picker,.bad) { grid-column:1 / -1; }
}
/* A single ledger leaves the rest of the scene visible. */
.store:not(:has(.detail)) {
  grid-template-columns:minmax(0,1fr);
  grid-template-rows:minmax(0,1fr);
  max-width:42rem;
}
.store.vacant {
  grid-template-rows:auto auto;
  align-content:start;
  gap:0;
}
.store.vacant aside { border-bottom:0; }
.store.vacant .empty { border-top:1px solid var(--line); padding:2rem 1rem; }
.store.vacant .body { padding:0; }
@media(max-width:940px) {
  .store:has(.comparison) { grid-template-rows:fit-content(40%) minmax(0,1fr); }
  .detail:has(.comparison) { display:block; padding:0; }
  .detail:has(.picker) .comparison { height:auto; }
}
</style>
