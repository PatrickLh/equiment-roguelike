<script setup lang="ts">
import { gripStyle } from '../ui/motion'
import { computed, nextTick, onMounted, ref, type Component } from 'vue'
import { BLUEPRINTS, CONSUMABLES, SKILLS } from '../core/data'
import { smithXpToNext } from '../core/formulas'
import { itemSkills, traitOf } from '../core/items'
import { SLOT_NAMES, SLOT_TYPES } from '../core/types'
import type { SlotType } from '../core/types'
import { canAfford, salvageCapOf } from '../core/village'
import { blueprintIcon, heroIcon, itemIcon, skillIcon, slotIcon, uiIcon } from '../ui/icons'
import { statIcon } from '../ui/format'
import { useController, view } from '../ui/use'
import UtilBar from './UtilBar.vue'
import DepartTab from './village/DepartTab.vue'
import GearTab from './village/GearTab.vue'
import ShopTab from './village/ShopTab.vue'
import SmithyTab from './village/SmithyTab.vue'
import StoreTab from './village/StoreTab.vue'

const c = useController()
const { tab } = c

const TABS: { id: string; name: string }[] = [
  { id: 'smith', name: '铁匠铺' },
  { id: 'gear', name: '装备' },
  { id: 'store', name: '仓库' },
  { id: 'shop', name: '商店' },
  { id: 'depart', name: '出发' },
]
const PANELS: Record<string, Component> = { smith: SmithyTab, gear: GearTab, store: StoreTab, shop: ShopTab, depart: DepartTab }
const panel = computed(() => PANELS[tab.value] ?? SmithyTab)

const readyCount = computed(() => c.v.blueprints.filter(id => canAfford(c.v.bag, BLUEPRINTS[id].cost)).length)
const profile = ref<HTMLDialogElement>()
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
  const compact = matchMedia('(max-width: 680px), (max-height: 510px)').matches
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
  nextTick(() => places.value?.querySelector<HTMLButtonElement>('.active')?.focus({ preventScroll: true }))
}
const home = computed(() => tab.value === 'home')
const facility = computed(() => TABS.findIndex(t => t.id === tab.value))
function selectPlace(index: number) {
  if (home.value) openPlace(index)
  else tab.value = TABS[index].id
}
function navigate(e: KeyboardEvent) {
  if (home.value) return movePlace(e)
  const step = ['ArrowDown', 'ArrowRight'].includes(e.key) ? 1 : ['ArrowUp', 'ArrowLeft'].includes(e.key) ? -1 : 0
  if (!step) return
  e.preventDefault()
  openPlace((facility.value + step + TABS.length) % TABS.length)
}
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
  profile.value?.close()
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
  <div class="village" :class="{ plaza: tab === 'home' }" :data-page="tab">
    <header class="topbar">
      <span class="purse"><svg viewBox="0 0 24 24" width="21" height="21" aria-label="金币">
        <g stroke="currentColor" fill="none" stroke-width="1.4"><circle cx="12" cy="12" r="10"/><circle cx="12" cy="12" r="7.6"/>
        <path d="m12 6 4 6-4 6-4-6zM6 12h12"/></g>
      </svg>{{ c.v.gold }}</span>
      <button class="profile" aria-label="角色总览" @click="profile?.showModal()">角色总览</button>
      <UtilBar />
      <button class="to-title" @click="c.toTitle()">标题</button>
    </header>

      <dialog ref="profile" class="hero panel" aria-label="角色总览" @keydown.stop @click.self="profile?.close()">
        <button class="close btn sm" @click="profile?.close()">关闭</button>
        <div class="portrait">
          <img class="illustration" loading="lazy" src="../art/apprentice.webp" alt="">
          <div class="identity">
            <img class="px face" :src="hero" alt="">
            <div class="who">
              <b>见习铁匠</b>
              <span class="rank"><img class="px s16" :src="uiIcon('anvil')" alt="">锻造 Lv.{{ smith.level }}</span>
            </div>
            <div class="bar sm"><i :style="{ width: xpPct }" /></div>
          </div>
        </div>
        <section class="record">
          <h2>角色总览</h2>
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
        </section>
      </dialog>

    <section class="main" :class="{ square:home }">
      <nav ref="places" class="rail" :class="home ? 'places' : 'tabs'" aria-label="村庄菜单"
        @keydown.esc="!home && goHome()" @keydown="navigate">
        <h1>铁匠村</h1>
        <button v-for="(t,i) in TABS" :key="t.id"
          :class="[t.id, home ? 'place' : 'tab', { chosen:home && current === i, active:tab === t.id }]"
          :aria-pressed="tab === t.id" @pointermove="home && current !== i && focusPlace(i)"
          @focus="cursor=i" @click="selectPlace(i)">
          {{ t.name }}
          <small v-if="t.id === 'smith' && readyCount">{{ readyCount }}</small>
        </button>
        <img v-if="tab === 'gear' && !home" class="outfitter" src="../art/apprentice.webp" alt="">
      </nav>
      <div v-if="home" class="encounter">
        <aside class="speech">
          <b>见习铁匠</b>
          <p v-if="!c.v.stats.runs && !readyCount">先去迷雾森林，赢下首战领取皮帽材料。</p>
          <p v-else-if="c.v.apprenticeReward && !c.v.stats.crafts">狼皮已入库，去铁匠铺打造并穿上皮帽。</p>
          <p v-else>{{ readyCount ? '材料齐了，有 ' + readyCount + ' 张图纸可以打造。' : '远征收集材料，回村锻造装备。' }}</p>
        </aside>
        <div class="traveler">
          <img v-if="c.v.equip.weapon" class="px carried" :src="blueprintIcon(c.v.equip.weapon.bp)" :style="gripStyle('idle', 0, c.v.equip.weapon.bp)" alt="">
          <img class="px figure" :src="hero" alt="">
        </div>
      </div>
      <div v-else class="content" :key="tab"><component :is="panel" /></div>
    </section>
    <footer class="guide">
      <span :key="tab + current">{{ descriptions[home ? current : facility] }}</span>
      <button v-if="!home" class="brand" @click="goHome">返回村庄</button>
      <span v-else class="keys">↑ ↓　选择　　Enter　确认</span>
    </footer>
  </div>
</template>

<style scoped>
.village {
  position:absolute; inset:0; display:grid; grid-template-rows:auto minmax(0,1fr) auto;
  background:linear-gradient(90deg,#110c0be6, #170f0b61 36%,#0b08089c),linear-gradient(#130e0dc7,transparent 40%,#08060659);
  font-variant-numeric:tabular-nums; text-shadow:0 1px 3px #000;
}
.village.plaza { background:linear-gradient(90deg,#0a0605d9,transparent 48%),linear-gradient(#080608a3,transparent 32% 75%,#09070687); }
.topbar,.purse,.who,.rank,.slot,.kit,.stats div,.traits { display:flex; align-items:center; gap:.5rem; }
.topbar { justify-content:end; padding:0 4vw; height:clamp(52px,9vh,84px); gap:1.7rem; }
.purse { min-width:8rem; justify-content:space-between; border-bottom:1px solid var(--line-hi); padding:0 .3rem .3rem; font-size:1.2rem; }
.profile,.to-title,.brand { min-height:38px; }
.profile:hover,.brand:hover,.to-title:hover { color:var(--gold); }
.hero {
  margin:auto; width:min(59rem,94vw); max-height:92dvh; padding:0;
  background:linear-gradient(100deg,#3024216b,#171314d9 48%,#100e10df);
  color:var(--text); border:0; border-block:1px solid var(--line-hi); overflow:auto;
}
.hero[open] { display:grid; grid-template-columns:40% minmax(0,1fr); }
.hero::backdrop { background:#0b08095c; backdrop-filter:blur(5px); }
.hero .close { position:absolute; right:1rem; top:1rem; z-index:2; }
.portrait { position:relative; min-height:min(34rem,78dvh); isolation:isolate; overflow:hidden; }
.portrait::before { content:''; position:absolute; inset:0 0 20%; background:url('../art/seal.svg') center/contain no-repeat; opacity:.38; }
.illustration { position:absolute; inset:3% 0 0; width:100%; height:100%; object-fit:cover; object-position:center top; }
.identity { position:absolute; inset:auto 0 0; padding:4rem 1rem 1.5rem; background:linear-gradient(transparent,#110e10e8 56%); }
.face { width:3rem; float:left; margin-right:.6rem; }
.who { justify-content:space-between; margin-block:.6rem; }
.who b { font:1.35rem var(--display); }
.record { padding:1.25rem 1.6rem; align-self:center; min-width:0; }
.record h2 { font:1.35rem var(--display); letter-spacing:.12em; border-bottom:1px solid var(--line-hi); padding-bottom:.55rem; }
.record .stats div { padding:.35rem 0; border-bottom:1px solid var(--line); }
.record .kit { background:none; border:0; box-shadow:none; }
@media(max-width:760px) {
  .hero[open] { grid-template-columns:minmax(0,1fr); }
  .portrait { min-height:clamp(9rem,29dvh,18rem); }
  .portrait::before { inset:0 40% 0 0; }
  .illustration { width:48%; height:auto; left:0; }
  .identity { left:43%; padding:1rem .75rem; }
  .who { flex-direction:column; align-items:start; }
  .face { display:none; }
  .record { padding:.8rem; }
}
.slots { display:grid; grid-template-columns:repeat(5,1fr); gap:.5rem; margin-block:1rem; }
.slot { flex-direction:column; min-width:0; }
.slot .tile { width:100%; max-width:3rem; height:auto; aspect-ratio:1; }
.hollow img { opacity:.45; }
.stats { display:grid; grid-template-columns:repeat(2,minmax(0,1fr)); gap:.4rem 1rem; }
.stats dd { margin-left:auto; color:var(--gold-hi); }
.kit,.traits { flex-wrap:wrap; margin-top:1rem; }

.main { display:grid; position:relative; min-height:0; grid-template-columns:21% minmax(0,1fr); gap:4vw; padding:1vh 4vw 3vh 4.5vw; }
.content { min-width:0; min-height:0; }
.rail { position:relative; border-left:1px solid var(--line-hi); padding:0 0 0 1vw; }
.rail::before,.rail::after { content:''; position:absolute; left:-.32rem; width:.55rem; height:.55rem; border:1px solid var(--gold); transform:rotate(45deg); }
.rail::before { top:-.55rem; }
.rail::after { bottom:-.55rem; }
.rail h1 { font:2.15rem/1.25 var(--display); margin:0 0 3vh .6rem; }
.rail h1::after { content:''; display:block; height:1rem; margin:.35rem -1vw 0 -4vw; background:var(--needle); }
.rail button { position:relative; display:flex; align-items:center; gap:1rem; width:100%; padding-left:1rem; font:1.22rem var(--font); height:clamp(38px,5.5vh,64px); margin-bottom:1.4vh; }
.rail small { font-size:.86em; }
.tabs button:not(.active) { color:#c5bfb6; }
.rail button:is(.chosen,.active),.tabs button:not(.active):hover { background:var(--path); color:var(--ink); text-shadow:none; outline:none; }
.rail :is(.chosen,.active:focus-visible)::before { content:''; position:absolute; left:-1.65rem; width:1.5rem; height:1.5rem; background:var(--pointer); }
.encounter { position:absolute; left:54%; bottom:10%; width:min(32rem,44vw); transform:translateX(-50%); display:grid; justify-items:center; gap:1.8rem; }
.traveler .carried { position:absolute; height:auto; }
.traveler .figure { position:relative; height:100%; }
.traveler { position:relative; aspect-ratio:1; height:clamp(75px,14vh,150px); filter:drop-shadow(0 5px 3px #241612aa); }
.speech { --paper:polygon(5% 0,95% 0,100% 26%,99% 70%,94% 83%,52% 83%,52% 100%,48% 83%,6% 83%,1% 70%,0 26%); position:relative; isolation:isolate; padding:.7rem 9% 2.4rem; color:#291f19; text-shadow:none; clip-path:var(--paper); background:#4c3928; font:1.26rem/1.48 var(--display); }
.speech::before { content:''; position:absolute; inset:1.5px; clip-path:var(--paper); background:url('../art/paper.svg'),linear-gradient(#f4e8d8,#dfcbb3); z-index:-1; }
.speech b { display:block; font:1rem/1.5 var(--font); color:#4b4643; border-bottom:1px solid #816c5c66; margin:0 0 .3rem -.5rem; }
.guide { display:flex; align-items:center; justify-content:space-between; gap:.7rem; padding:0 5vw; min-height:clamp(42px,6.5vh,70px); border-top:1px solid var(--line-hi); background:#0b0808ce; }
.guide span:first-child::before { content:''; display:inline-block; vertical-align:middle; width:1.1em; height:1.1em; background:var(--pointer); margin-right:.55rem; }
.keys { color:var(--muted); }
@media(max-width:1050px),(max-height:510px) {
  .main:not(.square) { grid-template-columns:minmax(0,1fr); grid-template-rows:auto minmax(0,1fr); gap:.55rem; padding:0 2vw 1vh; }
  .tabs { display:grid; grid-template-columns:repeat(5,1fr); border:0; padding:0; }
  .tabs h1,.tabs::before,.tabs::after,.tabs button small,.tabs button::before { display:none; }
  .tabs button { justify-content:center; margin:0; padding:0; font-size:1.05rem; }
  .tabs button.active,.tabs button:not(.active):hover { background:var(--selection); }
  .guide { min-height:36px; padding-inline:3vw; font-size:.92rem; }
}
@media(max-width:680px),(max-height:510px) {
  .topbar { height:44px; gap:.8rem; padding:0 3vw; }
  .purse { margin-right:auto; min-width:4rem; }
  .keys { display:none; }
  .square { display:flex; flex-direction:column-reverse; gap:1vh; padding:0 5vw 1.5vh; justify-content:space-between; }
  .places { display:grid; grid-template-columns:1fr 1fr; padding:0; border:0; background:var(--glass); }
  .places h1 { position:absolute; bottom:100%; margin:0 0 .45rem; font-size:1.8rem; }
  .places::before,.places::after,.places .chosen::before { display:none; }
  .places button { margin:0; justify-content:center; padding:0; font-size:1.1rem; height:43px; }
  .places .depart { grid-column:1/-1; }
  .places .chosen { background:var(--selection); }
  .encounter { position:static; transform:none; width:100%; margin-top:5vh; gap:.3rem; }
  .speech { font-size:1.12rem; }
  .traveler { height:clamp(48px,10vh,90px); }
}
@media(max-width:680px) and (min-height:511px) {
  .square { justify-content:flex-start; gap:1.2vh; }
  .places { position:static; }
  .places h1 { top:2.5vh; bottom:auto; left:7vw; font-size:2.15rem; }
  .places h1::after { width:46vw; }
  .encounter { margin:0; gap:.5rem; }
  .traveler { height:clamp(48px,9vh,85px); }
  .places .chosen { background:var(--selection); }
}
@media(max-height:510px) {
  .square { flex-direction:row-reverse; align-items:center; }
  .places { width:45%; margin-top:3rem; }
  .encounter { width:50%; margin:0; }
  .guide { min-height:30px; }
  .brand { min-height:30px; }
}
@media(prefers-reduced-motion:no-preference) {
  .speech,.guide span:first-child,.hero[open] { animation:menu-in .16s ease-out; }
}

.outfitter { display:none; }
@media(min-width:941px) and (min-height:640px) {
  .outfitter { display:block; position:absolute; bottom:0; left:-13%; width:130%; height:41%; object-fit:contain; object-position:bottom; mask-image:linear-gradient(black 77%,transparent); pointer-events:none; }
}
</style>
