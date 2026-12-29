<script setup lang="ts">
import { computed, nextTick, ref, watch } from 'vue'
import { BLUEPRINTS, SKILLS } from '../../core/data'
import { MAX_ACTIVE_SKILLS } from '../../core/formulas'
import { cardCost, contentUid, itemSkills, skillDesc } from '../../core/items'
import { SLOT_NAMES, SLOT_TYPES } from '../../core/types'
import type { Item, SkillInst, SlotType } from '../../core/types'
import { availableActives, previewSocket } from '../../core/village'
import { blueprintIcon, skillIcon, slotIcon } from '../../ui/icons'
import { blueprintName, powerOf, rarityName, socketDesc, socketIcon, socketLabel, socketTag, skillName, skillTag } from '../../ui/format'
import { useController, view } from '../../ui/use'
import ItemCard from '../ItemCard.vue'

const c = useController()
const { tab } = c
// Index of the socket waiting for a part.
const filling = ref<number | null>(null)
const detail = ref<HTMLElement | null>(null)
const picker = ref<HTMLElement | null>(null)

const slots = computed(() => SLOT_TYPES.map((slot) => ({ slot, item: c.v.equip[slot] ?? null })))
const current = computed(() => {
  const uid = view.gearUid
  return slots.value.find((s) => s.item?.uid === uid) ?? slots.value.find((s) => s.item) ?? null
})
const item = computed(() => current.value?.item ?? null)

watch(
  () => item.value?.uid,
  () => {
    filling.value = null
  },
)

// The part list opens below the item, which is often off-screen on a short display.
watch(filling, async (index) => {
  if (index === null) return
  await nextTick()
  picker.value?.scrollIntoView({ block: 'nearest', behavior: 'smooth' })
})

function summary(it: Item): string {
  const parts = [rarityName(it)]
  const filled = it.sockets.filter((s) => s !== null).length
  if (it.sockets.length) parts.push(`插孔 ${filled}/${it.sockets.length}`)
  if (it.skill) parts.push(SKILLS[it.skill.id]?.name ?? '')
  return parts.filter(Boolean).join(' · ')
}

// ---------- skills ----------

const actives = computed(() => availableActives(c.v))
const keyRows = computed(() => {
  const used = c.v.enabled
  return Array.from({ length: MAX_ACTIVE_SKILLS }, (_, i) => {
    const uid = used[i]
    const inst = uid === undefined ? undefined : actives.value.find((a) => a.uid === uid)
    return { key: i + 1, inst: inst ?? null }
  })
})
const idle = computed(() => actives.value.filter((a) => !c.v.enabled.includes(a.uid)))
const full = computed(() => c.v.enabled.length >= MAX_ACTIVE_SKILLS)

const passives = computed(() => {
  const out: { icon: string; name: string; tag: string; desc: string; from: string }[] = []
  for (const { item: it } of slots.value) {
    if (!it) continue
    const bp = BLUEPRINTS[it.bp]
    if (bp?.trait.id) out.push({ icon: blueprintIcon(it.bp), name: bp.trait.name, tag: '固有', desc: bp.trait.desc, from: bp.name })
    for (const s of itemSkills(it)) {
      if (SKILLS[s.id]?.kind === 'passive') out.push({ icon: skillIcon(s.id), name: skillName(s), tag: '被动', desc: skillDesc(s.id, s.level), from: bp?.name ?? '' })
    }
  }
  return out
})

const energy = (inst: SkillInst) => cardCost(inst.id, c.stats.value.traits)

// ---------- actions ----------

function pick(uid: number | null, slot: SlotType): void {
  if (uid === null) {
    view.storeSlot = slot
    view.storeUid = null
    tab.value = 'store'
    return
  }
  view.gearUid = uid
  nextTick(() => {
    if (matchMedia('(max-width:700px)').matches) detail.value?.scrollIntoView({ block: 'nearest', behavior: 'instant' })
    else if (detail.value) detail.value.scrollTop = 0
  })
}

const candidate = ref<number | null>(null)
const forecast = ref<HTMLElement | null>(null)
watch(candidate, async uid => {
  if (uid === null) return
  await nextTick()
  forecast.value?.scrollIntoView({ block: 'nearest' })
})
watch(filling, () => { candidate.value = null })
const preview = computed(() => {
  const comp = c.v.components.find(part => contentUid(part) === candidate.value)
  if (!item.value || !comp || filling.value === null) return null
  const result = previewSocket(c.state.value, item.value.slot, filling.value, comp)
  if (!result) return null
  const before = c.stats.value.stats
  const fields = { atk: '攻击', def: '防御', maxHp: '生命', crit: '暴击', dodge: '闪避', fire: '火焰伤害', gold: '金币加成', salvage: '抢救格', dmgTaken: '承伤比例' }
  const changes = (Object.keys(fields) as (keyof typeof fields)[]).flatMap(key => {
    if (before[key] === result.stats[key]) return []
    const fmt = (n: number) => key === 'dmgTaken' ? Math.round(n * 100) + '%'
      : ['crit', 'dodge', 'fire', 'gold'].includes(key) ? n + '%' : String(n)
    return [fields[key] + ' ' + fmt(before[key]) + ' → ' + fmt(result.stats[key])]
  })
  const active = comp.kind === 'skill' && SKILLS[comp.skill.id]?.kind === 'active'
  const deck = active ? (result.enabled.includes(contentUid(comp)) ? '将加入牌库' : '未加入牌库，请检查同名技能或启用上限') : ''
  return { comp, after: result.item, changes, deck }
})

function fill(): void {
  if (!item.value || !preview.value || filling.value === null) return
  c.socket(item.value.uid, filling.value, contentUid(preview.value.comp))
  filling.value = null
}

function take(index: number): void {
  const it = item.value
  if (it) c.unsocket(it.uid, index)
}

function unequip(): void {
  const s = current.value
  if (s) c.unequip(s.slot)
}
</script>

<template>
  <div class="gear">
    <aside class="worn panel scroll">
      <h3 class="section-title"><img class="px" :src="slotIcon('armor')" alt="">身上的装备</h3>
      <button
        v-for="s in slots"
        :key="s.slot"
        class="row"
        :class="{ active: current?.slot === s.slot }"
        @click="pick(s.item?.uid ?? null, s.slot)"
      >
        <span v-if="s.item" class="tile plain" :class="'r' + s.item.rarity">
          <img class="px" :src="blueprintIcon(s.item.bp)" alt="">
        </span>
        <span v-else class="tile plain hollow"><img class="px" :src="slotIcon(s.slot)" alt=""></span>
        <span class="text">
          <b v-if="s.item" class="rt">{{ blueprintName(s.item.bp) }}</b>
          <b v-else class="dim">{{ SLOT_NAMES[s.slot] }}：空</b>
          <small v-if="s.item">{{ summary(s.item) }}</small>
          <small v-else class="dim">去仓库挑一件</small>
        </span>
      </button>

    </aside>
    <section ref="detail" class="detail scroll">
      <header v-if="current" class="equipped">
        <img class="px s24" :src="slotIcon(current.slot)" alt="">
        {{ SLOT_NAMES[current.slot] }}
        <small>{{ item ? '身上的装备' : '空' }}</small>
      </header>
      <ItemCard v-if="item" :key="item.uid" :item="item">
        <template #socket="{ content, index }">
          <span v-if="content" class="hole filled">
            <img class="px s16" :src="socketIcon(content)" alt="">
            <span>
              <b>{{ socketLabel(content) }} <em class="tag" :class="content.kind === 'affix' ? 'affix' : 'active'">{{ socketTag(content) }}</em></b>
              <small>{{ socketDesc(content) }}</small>
            </span>
            <button class="btn sm" @click="take(index)">取出</button>
          </span>
          <button v-else class="hole open" :class="{ picking: filling === index }" @click="filling = filling === index ? null : index">
            ＋ 镶嵌
          </button>
        </template>
        <template #actions>
          <button class="btn" :aria-pressed="!!item.locked" @click="c.setItemLock(item.uid, !item.locked)">{{ item.locked ? '解锁' : '锁定' }}</button>
          <button class="btn" @click="view.storeSlot = item.slot; view.storeUid = null; tab = 'store'">同部位对比</button>
          <button class="btn" data-action="unequip" @click="unequip">卸下</button>
        </template>
      </ItemCard>

      <div v-if="item && filling !== null" ref="picker" class="picker panel">
        <h3 class="section-title">镶进第 {{ filling + 1 }} 个插孔 <em>随时可以免费取出</em></h3>
        <button v-for="comp in c.v.components" :key="contentUid(comp)" class="part" :aria-pressed="candidate === contentUid(comp)" @click="candidate = contentUid(comp)">
          <span class="tile plain"><img class="px" :src="socketIcon(comp)" alt=""></span>
          <span class="text">
            <b>{{ socketLabel(comp) }} <em class="tag" :class="comp.kind === 'affix' ? 'affix' : 'active'">{{ socketTag(comp) }}</em></b>
            <small>{{ socketDesc(comp) }}</small>
          </span>
        </button>
        <p v-if="!c.v.components.length" class="dim small">配件盒是空的。拆解装备可以得到技能和词条。</p>
        <div v-if="preview" ref="forecast" class="forecast" aria-live="polite">
          <b>{{ socketLabel(preview.comp) }} · 镶嵌预览</b>
          <p>装备战力 {{ powerOf(item) }} → {{ powerOf(preview.after) }} · {{ rarityName(item) }} → {{ rarityName(preview.after) }}</p>
          <p v-for="line in preview.changes" :key="line" class="good">{{ line }}</p>
          <p v-if="preview.deck">{{ preview.deck }}</p>
          <button class="btn primary" @click="fill">确认镶嵌</button>
        </div>
        <button class="btn ghost sm" @click="filling = null">取消</button>
      </div>

      <p v-else-if="!item" class="empty panel">
        <img class="px s64" :src="slotIcon('amulet')" alt="">
        身上还没有装备。点上方的部位去仓库挑一件。
      </p>
    </section>

    <aside class="abilities scroll">
      <h3 class="section-title gap">
        <img class="px" :src="skillIcon('fireball')" alt="">主动技能
        <em>{{ c.v.enabled.length }} / {{ MAX_ACTIVE_SKILLS }}</em>
      </h3>
      <div class="keys">
        <div v-for="row in keyRows" :key="row.key" class="key" :class="{ on: row.inst }">
          <span class="num">{{ row.key }}</span>
          <template v-if="row.inst">
            <img class="px s32" :src="skillIcon(row.inst.id)" alt="">
            <span class="text">
              <b>{{ skillName(row.inst) }}</b>
              <small>Lv.{{ row.inst.level }} · {{ energy(row.inst) }} 能量</small>
              <small class="wrap">{{ skillDesc(row.inst.id, row.inst.level, c.stats.value.traits) }}</small>
            </span>
            <button class="btn icon ghost sm" title="关闭" aria-label="关闭" @click="c.toggleSkill(row.inst.uid)">✕</button>
          </template>
          <span v-else class="dim small">空</span>
        </div>
      </div>
      <button v-for="a in idle" :key="a.uid" class="row" :disabled="full" @click="c.toggleSkill(a.uid)">
        <span class="tile plain"><img class="px" :src="skillIcon(a.id)" alt=""></span>
        <span class="text">
          <b>{{ skillName(a) }} <em class="tag active">{{ skillTag(a.id) }}</em></b>
          <small>Lv.{{ a.level }} · {{ energy(a) }} 能量</small>
          <small class="wrap">{{ skillDesc(a.id, a.level, c.stats.value.traits) }}</small>
        </span>
        <span class="btn sm">启用</span>
      </button>
      <p v-if="full && idle.length" class="dim small">最多同时启用 {{ MAX_ACTIVE_SKILLS }} 个，先关掉一个。</p>
      <p v-if="!actives.length" class="dim small">身上还没有带主动技能的装备。</p>
      <div v-if="passives.length" class="traits">
        <h3 class="section-title"><img class="px" :src="skillIcon('iron_wall')" alt="">被动与固有特性</h3>
        <div v-for="(p, i) in passives" :key="i" class="passive">
          <img class="px s20" :src="p.icon" alt="">
          <div>
            <b>{{ p.name }} <em class="tag" :class="p.tag === '被动' ? 'passive' : 'done'">{{ p.tag }}</em></b>
            <p>{{ p.desc }}</p>
            <i>来自 {{ p.from }}</i>
          </div>
        </div>
        <p class="dim small">被动技能穿着就生效，不占主动技能的名额。</p>
      </div>
    </aside>
  </div>
</template>

<style scoped>
.gear {
  display: grid;
  grid-template-areas: 'worn worn' 'detail abilities';
  grid-template-rows:auto minmax(0,1fr);
  grid-template-columns:minmax(0,1.3fr) minmax(0,1fr);
  gap: 0.55rem;
  height: 100%;
  min-height: 0;
}
.worn {
  grid-area: worn;
}
.detail {
  grid-area: detail;
}
.abilities {
  grid-area: abilities;
  background:var(--glass);
}
aside,
section {
  display: flex;
  flex-direction: column;
  gap: 0.3rem;
  min-height: 0;
  padding: 0.5rem;
}
.section-title em {
  margin-left: auto;
  color: var(--muted);
  font-size: 0.86em;
  font-style: normal;
  font-weight: 400;
}
.section-title.gap {
  margin-top: 0.7rem;
}
.row {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  width: 100%;
  padding: 0.2rem 0.3rem;
  border: 1px solid transparent;
  border-radius: 0;
  text-align: left;
  transition: background 0.15s ease, border-color 0.15s ease;
}

.row:disabled {
  opacity: 0.5;
}
.row:is(.active,:hover,:focus-visible):not(:disabled) {
  --dim:#534c42;
  --muted:#50493f;
  background:var(--selection);
  color:var(--ink);
  text-shadow:none;
}
.row:is(.active,:hover,:focus-visible):not(:disabled) .text b { color:var(--ink); }
.row .tile {
  width: 2.4rem;
  height: 2.4rem;
}
.hollow :deep(img) {
  opacity: 0.35;
}
.text {
  display: grid;
  flex: 1;
  min-width: 0;
}
.text b {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.text small {
  overflow: hidden;
  color: var(--muted);
  font-size: 0.76rem;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.text small.wrap {
  white-space: normal;
}
.row > .btn {
  flex: none;
}

.keys {
  display: grid;
  gap: 0.25rem;
}
.key {
  position: relative;
  display: flex;
  align-items: center;
  gap: 0.5rem;
  min-height: 2.4rem;
  padding: 0.2rem 0.3rem 0.2rem 1.9rem;
  border: 1px dashed var(--line-hi);
  border-radius: 8px;
}
.key.on {
  border-style: solid;
  border-color: #6a4a9a;
  background: rgba(184, 119, 255, 0.08);
}
.num {
  position: absolute;
  left: 0.4rem;
  display: grid;
  place-items: center;
  width: 1.25rem;
  height: 1.25rem;
  border: 1px solid var(--line-hi);
  border-radius: 4px;
  background: #0b0910;
  font-size: 0.78rem;
  font-weight: 700;
}
.key.on .num {
  border-color: var(--skill);
  color: var(--skill);
}
.passive {
  display: flex;
  align-items: flex-start;
  gap: 0.4rem;
  padding: 0.2rem 0.3rem;
  font-size: 0.88rem;
}
.passive b {
  display: flex;
  align-items: center;
  gap: 0.4em;
}
.passive p {
  color: var(--muted);
}
.passive i {
  color: var(--dim);
  font-size: 0.76rem;
  font-style: normal;
}
.traits > .dim {
  margin-top: auto;
}

.hole {
  display: inline-flex;
  align-items: center;
  gap: 0.4em;
  min-height: 2rem;
  padding: 0.15rem 0.5rem;
  border: 1px dashed var(--line-hi);
  border-radius: 6px;
  color: var(--gold);
  font-size: 0.84rem;
}
.hole.filled {
  border-style: solid;
  border-color: var(--good);
  background: rgba(92, 194, 106, 0.08);
  color: var(--text);
}
.hole.filled > span {
  display: grid;
}
.hole.filled b {
  display: flex;
  align-items: center;
  gap: 0.4em;
}
.hole.filled small {
  color: var(--muted);
  font-size: 0.76rem;
}
.hole.open:hover,
.hole.picking {
  border-color: var(--gold);
  background: rgba(224, 180, 92, 0.12);
}
.picker {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 0.3rem;
  padding: 0.6rem;
  animation: rise-in 0.2s ease-out;
}
.part {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  width: 100%;
  padding: 0.2rem 0.3rem;
  border: 1px solid transparent;
  border-radius: 0;
  text-align: left;
}
.part:hover {
  border-color: var(--gold);
  background: rgba(224, 180, 92, 0.08);
}
.part .tile {
  width: 2.2rem;
  height: 2.2rem;
}
.part small {
  color: var(--muted);
  font-size: 0.8rem;
}
.empty {
  display: grid;
  place-content: center;
  justify-items: center;
  gap: 0.4rem;
  height: 100%;
  color: var(--muted);
  text-align: center;
}

.part[aria-pressed="true"], .forecast {
  background: #302515;
  box-shadow: inset 3px 0 var(--gold);
}
.forecast { padding: 0.7rem; line-height: 1.6; }
.forecast b { color: var(--gold-hi); }
.forecast .btn { margin-top: 5px; min-height: 40px; }
@media (pointer: coarse) {
  .gear .hole.open, .gear .part, .gear .hole .btn { min-height: 40px; }
}


.gear .worn {
  display:grid; grid-template-columns:repeat(5,minmax(0,1fr)); gap:0;
  background:none; border:0; box-shadow:none; padding:0 0 .65rem;
}
.worn .section-title { display:none; }
.worn .row {
  display:flex; flex-direction:column; justify-content:center; gap:.25rem; min-width:0;
  background:#17120fba; border-inline:1px solid var(--line); padding:.55rem .2rem .85rem;
  clip-path:polygon(0 0,100% 0,100% 91%,50% 100%,0 91%);
}
.worn .row.active { background:var(--selection); transform:translateY(.45rem); }
.worn .row:hover { background:var(--selection); }
.worn .text { text-align:center; width:100%; }
.worn .text small { display:none; }
.worn .text b { font-weight:400; }
.abilities .section-title { margin:0 0 .6rem; padding:.3rem .6rem; color:var(--ink); background:#dbd7cecf; text-shadow:none; font:1.06rem var(--font); }
.abilities .section-title em { color:inherit; }
.abilities .key { border:0; border-bottom:1px solid var(--line); border-radius:0; }
.abilities .traits { margin-top:1rem; }
.gear .detail { padding:0; }
@media(max-width:700px) {
  .gear { display:block; overflow:auto; }
  .gear .detail,.abilities { display:block; overflow:visible; margin-bottom:.65rem; }
  .worn .row .tile { width:2rem; height:2rem; }
  .worn .text b { font-size:.9rem; }
  .worn .row { padding-inline:0; }
}

.equipped { display:flex; align-items:center; gap:.6rem; padding:.35rem .65rem; border-bottom:1px solid var(--line-hi); font:1.18rem var(--display); }
.equipped small { margin-left:auto; color:var(--gold); }
.gear .worn .row:is(:hover,.active) :is(b,.dim) { color:var(--ink); text-shadow:none; }
@media(min-width:701px) {
  .gear { gap:1.2rem; }
  .gear .detail,.gear .abilities { align-self:start; max-height:100%; border-block:1px solid var(--line-hi); }
  .gear .abilities { padding:0; }
  .abilities .key { min-height:2.65rem; padding-inline:2.25rem .75rem; }
  .abilities .traits { padding-bottom:.7rem; }
  .gear .worn { gap:.38rem; }
}
@media(prefers-reduced-motion:no-preference) {
  .gear .worn .row { transition:transform .16s ease-out; }
  .gear .detail > :nth-child(2) { animation:menu-in .16s ease-out; }
}
</style>
