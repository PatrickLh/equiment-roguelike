<script setup lang="ts">
import { computed, nextTick, onMounted, ref, type Component } from 'vue'
import { BLUEPRINTS, CONSUMABLES, SKILLS } from '../core/data'
import { smithXpToNext } from '../core/formulas'
import { itemSkills, traitOf } from '../core/items'
import { SLOT_NAMES, SLOT_TYPES } from '../core/types'
import type { SlotType } from '../core/types'
import { canAfford, salvageCapOf } from '../core/village'
import { blueprintIcon, heroIcon, itemIcon, skillIcon, slotIcon, tileIcon, uiIcon } from '../ui/icons'
import { statIcon } from '../ui/format'
import { useController, view } from '../ui/use'
import Backdrop from './Backdrop.vue'
import UtilBar from './UtilBar.vue'
import DepartTab from './village/DepartTab.vue'
import GearTab from './village/GearTab.vue'
import ShopTab from './village/ShopTab.vue'
import SmithyTab from './village/SmithyTab.vue'
import StoreTab from './village/StoreTab.vue'

const c = useController()
const { tab } = c

const TABS: { id: string; name: string; icon: string }[] = [
  { id: 'smith', name: '铁匠铺', icon: uiIcon('anvil') },
  { id: 'gear', name: '装备与技能', icon: slotIcon('armor') },
  { id: 'store', name: '仓库', icon: tileIcon('chest') },
  { id: 'shop', name: '商店', icon: itemIcon('gold') },
  { id: 'depart', name: '出发', icon: tileIcon('portal0') },
]
const PANELS: Record<string, Component> = { smith: SmithyTab, gear: GearTab, store: StoreTab, shop: ShopTab, depart: DepartTab }
const panel = computed(() => PANELS[tab.value] ?? SmithyTab)

const readyCount = computed(() => c.v.blueprints.filter(id => canAfford(c.v.bag, BLUEPRINTS[id].cost)).length)
const places = ref<HTMLElement>()
const cursor = ref<number>()
const current = computed(() => cursor.value ?? (readyCount.value ? 0 : TABS.length - 1))
const descriptions = [
  '用远征带回的材料锻造装备',
  '更换装备，镶嵌技能与词条',
  '查看藏品，整理或熔掉装备',
  '用金币补充远征物资',
  '选择目的地，踏上远征',
]

onMounted(() => {
  if (places.value) focusPlace(current.value)
})

function focusPlace(index: number) {
  cursor.value = index
  const buttons = places.value?.querySelectorAll('button')
  buttons?.[index]?.focus({ preventScroll: true })
}

function movePlace(event: KeyboardEvent) {
  const compact = matchMedia('(max-width: 680px), (max-height: 480px)').matches
  const step = compact ? 2 : 1
  const offsets: Record<string, number> = { ArrowUp: -step, ArrowDown: step, ArrowLeft: -1, ArrowRight: 1 }
  if (!(event.key in offsets)) return
  event.preventDefault()
  const buttons = Array.from(places.value!.querySelectorAll('button'))
  const index = buttons.indexOf(event.target as HTMLButtonElement) + offsets[event.key]
  focusPlace(index < 0 ? TABS.length - 1 : index >= TABS.length ? 0 : index)
}

function goHome() {
  const index = TABS.findIndex(t => t.id === tab.value)
  if (index >= 0) cursor.value = index
  tab.value = 'home'
  nextTick(() => focusPlace(current.value))
}

function openPlace(index: number) {
  cursor.value = index
  tab.value = TABS[index].id
  nextTick(() => activeTabs.value?.querySelector<HTMLButtonElement>('.active')?.focus({ preventScroll: true }))
}
const activeTabs = ref<HTMLElement>()
const hero = computed(() => heroIcon('down', c.look.value.armor, c.look.value.helmet))
const smith = computed(() => c.v.smithing)
const xpPct = computed(() => `${Math.min(100, (100 * smith.value.xp) / smithXpToNext(smith.value.level))}%`)
const slots = computed(() => SLOT_TYPES.map((slot) => ({ slot, item: c.v.equip[slot] ?? null })))
const rows = computed(() => {
  const s = c.stats.value.stats
  const pct = (n: number): string => `${Math.round(n)}%`
  const out = [
    { icon: statIcon('hp'), label: '生命', value: s.maxHp },
    { icon: statIcon('atk'), label: '攻击', value: s.atk },
    { icon: statIcon('def'), label: '防御', value: s.def },
    { icon: statIcon('crit'), label: '暴击', value: pct(s.crit) },
    { icon: statIcon('dodge'), label: '闪避', value: pct(s.dodge) },
  ]
  if (s.fire) out.push({ icon: statIcon('fire'), label: '火焰', value: pct(s.fire) })
  if (s.dmgTaken < 1) out.push({ icon: uiIcon('shield'), label: '减伤', value: pct((1 - s.dmgTaken) * 100) })
  if (s.gold) out.push({ icon: itemIcon('gold'), label: '金币', value: `+${s.gold}%` })
  out.push({ icon: slotIcon('pouch'), label: '抢救', value: `${salvageCapOf(c.state.value)} 格` })
  return out
})
// Every trait and passive that is in force right now.
const traits = computed(() => {
  const out: { icon: string; name: string }[] = []
  for (const { item } of slots.value) {
    if (!item) continue
    const trait = traitOf(item)
    if (trait?.id) out.push({ icon: blueprintIcon(item.bp), name: trait.name })
    for (const s of itemSkills(item)) {
      if (SKILLS[s.id]?.kind === 'passive') out.push({ icon: skillIcon(s.id), name: SKILLS[s.id].name })
    }
  }
  return out
})

// A worn slot opens on that item; an empty one goes to the warehouse, filtered to the slot.
function openSlot(slot: SlotType): void {
  const item = c.v.equip[slot]
  if (item) {
    view.gearUid = item.uid
    tab.value = 'gear'
  } else {
    view.storeSlot = slot
    view.storeUid = null
    tab.value = 'store'
  }
}
</script>

<template>
  <div class="village" :class="{ atelier: tab === 'smith' }">
    <header class="topbar">
      <button class="brand" title="返回村庄广场" @click="goHome"><img class="px s24" :src="uiIcon('anvil')" alt="">铁匠村</button>
      <span class="chip purse"><img class="px" :src="itemIcon('gold')" alt="">{{ c.v.gold }}</span>
      <span class="spacer" />
      <UtilBar />
      <button class="btn sm" @click="c.toTitle()">回到标题</button>
    </header>

    <section v-if="tab === 'home'" class="square" aria-label="铁匠村广场">
      <div class="welcome">
        <h1>铁匠村</h1>
        <p v-if="!c.v.stats.runs && !readyCount">先去迷雾森林，赢下首战领取皮帽材料。</p>
        <p v-else-if="c.v.apprenticeReward && !c.v.stats.crafts">狼皮已入库，去铁匠铺打造并穿上皮帽。</p>
        <p v-else>{{ readyCount ? '材料齐了，有 ' + readyCount + ' 张图纸可以打造' : '远征收集材料，回村锻造装备' }}</p>
      </div>
      <img class="px traveler" :src="hero" alt="">
      <nav ref="places" class="places" aria-label="村庄行动" @keydown="movePlace">
        <div class="commands" :style="{ '--index': current }">
          <i class="cursor" aria-hidden="true" />
          <button v-for="(t, i) in TABS" :key="t.id" class="btn place"
            :class="[t.id, { chosen: i === current }]"
            @pointermove="current !== i && focusPlace(i)" @focus="cursor = i" @click="openPlace(i)">
            <img class="px s24" :src="t.icon" alt="">{{ t.name }}
            <small v-if="t.id === 'smith' && readyCount">{{ readyCount }} 可打造</small>
          </button>
        </div>
        <p class="context"><span :key="current">{{ descriptions[current] }}</span></p>
      </nav>
    </section>
    <div v-else class="body">
      <aside v-if="tab !== 'smith'" class="hero panel">
        <div class="portrait">
          <Backdrop kind="forge" />
          <img class="px face" :src="hero" alt="">
        </div>
        <div class="who">
          <b>见习铁匠</b>
          <span class="rank"><img class="px s16" :src="uiIcon('anvil')" alt="">锻造 Lv.{{ smith.level }}</span>
        </div>
        <div class="bar sm"><i :style="{ width: xpPct }" /></div>
        <div class="slots">
          <button v-for="s in slots" :key="s.slot" class="slot" @click="openSlot(s.slot)">
            <span v-if="s.item" class="tile plain" :class="'r' + s.item.rarity">
              <img class="px" :src="blueprintIcon(s.item.bp)" alt="">
            </span>
            <span v-else class="tile plain hollow"><img class="px" :src="slotIcon(s.slot)" alt=""></span>
            <small>{{ SLOT_NAMES[s.slot] }}</small>
          </button>
        </div>
        <dl class="stats">
          <div v-for="r in rows" :key="r.label">
            <img class="px s16" :src="r.icon" alt=""><dt>{{ r.label }}</dt><dd>{{ r.value }}</dd>
          </div>
        </dl>
        <div class="kit">
          <span class="chip">
            <img class="px" :src="itemIcon('potion')" alt="">药水
            <b :class="c.v.potions ? 'gold' : 'bad'">{{ c.v.potions }}</b>/{{ CONSUMABLES.potion.max }}
          </span>
          <span class="chip">
            <img class="px" :src="itemIcon('scroll')" alt="">回程券
            <b :class="c.v.scrolls ? 'gold' : 'dim'">{{ c.v.scrolls }}</b>/{{ CONSUMABLES.scroll.max }}
          </span>
        </div>
        <div v-if="traits.length" class="traits">
          <span v-for="(t, i) in traits" :key="i" class="trait"><img class="px s16" :src="t.icon" alt="">{{ t.name }}</span>
        </div>
      </aside>

      <section class="main">
        <nav ref="activeTabs" class="tabs" aria-label="村庄设施" @keydown.esc="goHome">
          <button v-for="t in TABS" :key="t.id" class="tab" :aria-pressed="tab === t.id" :class="{ active: tab === t.id }" @click="tab = t.id">
            <img class="px" :src="t.icon" alt="">{{ t.name }}
            <small v-if="t.id === 'smith' && readyCount" class="count" :title="readyCount + ' 张图纸可打造'">{{ readyCount }}</small>
          </button>
        </nav>
        <div class="content"><component :is="panel" /></div>
      </section>
    </div>
  </div>
</template>

<style scoped>
.village {
  position: absolute;
  inset: 0;
  display: grid;
  grid-template-rows: auto minmax(0, 1fr);
  gap: 0.5rem;
  padding: 0.45rem 0.7rem 0.7rem;
}
.topbar {
  display: flex;
  align-items: center;
  gap: 0.6rem;
  height: 2.4rem;
}
.brand {
  display: flex;
  align-items: center;
  gap: 0.35rem;
  color: var(--gold-hi);
  font-size: 1.1rem;
  font-weight: 700;
  letter-spacing: 0.22em;
  text-shadow: 0 2px 6px rgba(0, 0, 0, 0.7);
}
.purse {
  padding-right: 0.7rem;
  font-weight: 700;
}
.spacer {
  flex: 1;
}

.body {
  display: grid;
  grid-template-columns: 16rem minmax(0, 1fr);
  gap: 0.7rem;
  min-height: 0;
}
.hero {
  display: flex;
  flex-direction: column;
  gap: 0.45rem;
  min-height: 0;
  padding: 0.5rem;
}
.portrait {
  position: relative;
  height: 8rem;
  overflow: hidden;
  border: 1px solid var(--line);
  border-radius: 0;
  background: #15121f;
}
.face {
  position: absolute;
  left: 50%;
  bottom: 4%;
  width: auto;
  height: 84%;
  transform: translateX(-50%);
  filter: drop-shadow(0 0 8px rgba(255, 150, 60, 0.55)) drop-shadow(0 4px 4px rgba(0, 0, 0, 0.6));
  animation: bob 1.8s ease-in-out infinite;
}
.who {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 0.4rem;
}
.who b {
  font-size: 1rem;
}
.rank {
  display: flex;
  align-items: center;
  gap: 0.25em;
  color: var(--gold);
  font-size: 0.86rem;
  font-weight: 700;
}
.slots {
  display: grid;
  grid-template-columns: repeat(5, minmax(0, 1fr));
  gap: 0.3rem;
  margin-top: 0.15rem;
}
.slot {
  display: grid;
  justify-items: center;
  gap: 0.05rem;
  min-width: 0;
  padding: 0.1rem;
  border-radius: 0;
}
.slot:hover {
  background: rgba(255, 255, 255, 0.06);
}
.slot .tile {
  width: 100%;
  max-width: 2.8rem;
  height: auto;
  aspect-ratio: 1;
}
.slot small {
  overflow: hidden;
  max-width: 100%;
  color: var(--muted);
  font-size: 0.72rem;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.hollow :deep(img) {
  opacity: 0.35;
}
.stats {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 0.05rem 0.8rem;
  margin-top: 0.15rem;
  font-size: 0.9rem;
}
.stats div {
  display: flex;
  align-items: center;
  gap: 0.3em;
  min-width: 0;
}
.stats dt {
  overflow: hidden;
  color: var(--muted);
  text-overflow: ellipsis;
  white-space: nowrap;
}
.stats dd {
  margin-left: auto;
  font-weight: 700;
}
.kit {
  display: flex;
  flex-wrap: wrap;
  gap: 0.3rem;
  margin-top: 0.15rem;
}
.traits {
  display: flex;
  flex-wrap: wrap;
  gap: 0.25rem;
  margin-top: auto;
}
.trait {
  display: inline-flex;
  align-items: center;
  gap: 0.2em;
  padding: 0 0.35rem;
  border: 1px solid var(--line);
  border-radius: 4px;
  color: var(--gold);
  font-size: 0.74rem;
}

.main {
  display: grid;
  grid-template-rows: auto minmax(0, 1fr);
  gap: 0.5rem;
  min-height: 0;
}
.tabs {
  display: grid;
  grid-template-columns: repeat(5, minmax(0, 1fr));
  gap: 0.4rem;
}
.tab {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 0.4rem;
  height: 3rem;
  border: 1px solid var(--line);
  border-radius: var(--radius);
  background: linear-gradient(180deg, rgba(40, 33, 56, 0.9), rgba(23, 20, 31, 0.92));
  color: var(--muted);
  font-weight: 700;
  transition: color 0.15s ease, border-color 0.15s ease, background 0.15s ease, box-shadow 0.15s ease;
}
.tab .px {
  width: 2rem;
  height: 2rem;
  filter: grayscale(0.75) brightness(0.8);
  transition: filter 0.2s ease, transform 0.2s ease;
}
.tab:hover {
  border-color: var(--line-hi);
  color: var(--text);
}
.tab:hover .px {
  filter: none;
}
.tab.active {
  border-color: #b88a3a;
  background: linear-gradient(180deg, #4a3514, #2a1f10);
  color: var(--gold-hi);
  box-shadow: 0 0 14px rgba(224, 180, 92, 0.25), inset 0 1px 0 rgba(255, 255, 255, 0.08);
}
.tab.active .px {
  filter: none;
  transform: translateY(-1px);
}
.content {
  min-height: 0;
}

@media (max-height: 480px) {
  .portrait {
    height: 4.8rem;
  }
  .stats {
    grid-template-columns: repeat(3, 1fr);
    font-size: 0.84rem;
  }
  .traits {
    display: none;
  }
}
@media (max-width: 800px) {
  .body {
    grid-template-columns: 13.5rem minmax(0, 1fr);
    gap: 0.5rem;
  }
  .tab {
    gap: 0.3rem;
    font-size: 0.86rem;
  }
  .tab .px {
    width: 1.6rem;
    height: 1.6rem;
  }
}

/* Phones: the hero panel stacks on top as a compact strip. */
@media (max-width: 620px) {
  .village {
    padding: 0.4rem 0.5rem max(0.5rem, env(safe-area-inset-bottom));
  }
  .body {
    grid-template-columns: minmax(0, 1fr);
  }
  .hero {
    padding: 0.4rem;
  }
  .portrait {
    height: 5.4rem;
  }
  .slots {
    grid-template-columns: repeat(5, minmax(0, 1fr));
  }
  .stats {
    grid-template-columns: repeat(auto-fit, minmax(6.4rem, 1fr));
  }
  .traits {
    display: none;
  }
  .tab {
    height: 44px;
    flex-direction: column;
    gap: 1px;
    font-size: 11px;
  }
  .tab .px {
    width: 1.4rem;
    height: 1.4rem;
  }
}
@media (min-width: 1180px) {
  .body {
    grid-template-columns: 18rem minmax(0, 1fr);
  }
  .portrait {
    height: 10rem;
  }
  .tab {
    flex-direction: column;
    height: 3.9rem;
  }
  .tab .px {
    width: 1.9rem;
    height: 1.9rem;
  }
}
.tab { position: relative; }
.tab.active { box-shadow: inset 0 -3px var(--gold), inset 0 2px #ffe09a26; }
.count {
  position: absolute;
  top: 1px;
  right: 1px;
  padding: 0 4px;
  background: var(--good);
  color: var(--bg);
  font-size: 11px;
}
.hero { overflow-y: auto; }
.hero > * { flex-shrink: 0; }
.main, .content { min-width: 0; }
@media (max-width: 620px) {
  .body { grid-template-rows: auto minmax(0, 1fr); }
  .hero { max-height: 24dvh; }
  .portrait { display: none; }
  .topbar { gap: 4px; height: auto; }
  .brand { font-size: 1rem; }
}

.square { position: relative; min-height: 0; }
.village {
  background: linear-gradient(180deg, #080b13b5, transparent 22%, transparent 70%, #090a12a6);
  text-shadow: 0 1px 4px #090b14;
}
.welcome { position: absolute; left: 5%; top: 10%; max-width: 85%; }
.welcome h1 { font-size: clamp(28px, 4vw, 58px); font-weight: 400; letter-spacing: .2em; }
.welcome p {
  padding: .55em 1.8em .55em .3em; text-shadow: 0 1px 3px black;
  border-top: 1px solid #eee1bf9c;
  background: linear-gradient(90deg, #0b0e19a8, transparent);
  font: 1.15rem/1.6 var(--display);
  letter-spacing: .06em;
}
.traveler { position: absolute; height: 14%; bottom: 8%; left: 48%; }
.places {
  position: absolute;
  right: 7%;
  top: 54%;
  transform: translateY(-50%);
  width: clamp(17rem, 23vw, 24rem);
}
.commands {
  --row: clamp(44px, 6.3vh, 56px);
  position: relative;
  background: var(--glass);
  border: 1px solid #ede5d882;
  box-shadow: 0 6px 16px #0a070f40;
  padding: 5px;
}
.commands::before {
  content: '';
  position: absolute;
  inset: -6px;
  pointer-events: none;
  border: 9px solid;
  border-image: var(--corners) 10;
}
.places .place {
  position: relative;
  width: 100%;
  height: var(--row);
  justify-content: start;
  padding: 0 1em;
  gap: .8em;
  border: none;
  background: transparent;
  box-shadow: none;
  font-size: 1.26rem;
  letter-spacing: .08em;
  text-shadow: 0 1px 3px black;
}
.place small { margin-left: auto; font: .82rem var(--font); letter-spacing: 0; color: #ffecc8; }
.places .place.chosen { color: white; outline: none; }
.cursor {
  position: absolute;
  pointer-events: none;
  inset: 5px 4px auto;
  height: var(--row);
  transform: translateY(calc(100% * var(--index)));
  background: var(--selection);
  border: 1px solid #dbf4ffdb;
  box-shadow: inset 0 0 6px #a4dfff80, 0 0 7px #78ceff59;
}
.cursor::before, .cursor::after {
  content: '';
  position: absolute;
  top: 50%;
  left: -1.05rem;
  width: .8rem;
  height: .8rem;
  transform: translate(-50%,-50%) rotate(45deg);
  border: 1px solid white;
  box-shadow: 0 0 7px #7acfff;
}
.cursor::after { width: .33rem; height: .33rem; background: #b1eeff; }
.context {
  margin: 1rem -1rem 0;
  padding: .45rem .9rem;
  background: linear-gradient(90deg, transparent, #100d0acc 10% 90%, transparent);
  font: 1.03rem/1.6 var(--display);
  text-align: center;
  color: #f9f2e1;
}
.context span { display: block; }
.village .tab:is(.active,:hover) {
  color: white;
  background: var(--selection);
  border-block: 1px solid #cef3ffae;
}
.atelier .body { grid-template: minmax(0, 1fr) / minmax(0, 1fr); }
.village .tabs { gap: 0; background: linear-gradient(90deg, transparent, #0b1220aa 15% 85%, transparent); }
.village .tab {
  flex-direction: row;
  background: transparent;
  border: 1px solid transparent;
  height: 2.8rem;
  font-weight: 500;
  font-size: 1.08rem;
  color: #eee;
  text-shadow: 0 1px 4px #000;
}
.village .tab .px { width: 1.35rem; height: 1.35rem; }
.village .count { background: transparent; color: #dfffbf; }
@media (min-width: 901px) {
  .village { padding: 1.5vh 3vw 2vh; }
  .atelier .tabs { width: min(58rem, 90%); margin: auto; }
}
@media (max-width: 680px), (max-height: 480px) {
  .welcome { top: 3%; }
  .welcome p { font-size: 1rem; }
  .places { inset: auto 3% 2%; width: auto; transform: none; }
  .commands { display: grid; grid-template-columns: 1fr 1fr; --row: 44px; }
  .cursor, .place small { display: none; }
  .places .place { font-size: 1.05rem; padding: .35em .8em; justify-content: center; }
  .places .chosen { background: var(--selection); box-shadow: inset 0 0 0 1px #caf0ffb0; }
  .place.depart { grid-column: 1 / -1; }
  .traveler { bottom: 190px; height: 10%; }
  .context { margin: .5rem 0 0; padding: .2rem; }
  .village .tab { font-size: .93rem; min-height: 40px; }
  .village .tab .px { display: none; }
}
@media (max-height: 400px) {
  .welcome h1, .traveler { display: none; }
  .context { display: none; }
}
@media (pointer: coarse) {
  .brand, .topbar, .village .tab { min-height: 40px; }
}

@media (prefers-reduced-motion: no-preference) {
  .cursor { transition: transform 135ms cubic-bezier(.2,.8,.25,1); }
  .context span { animation: menu-in .15s ease-out; }
}
</style>
