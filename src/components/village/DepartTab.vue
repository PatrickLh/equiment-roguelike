<script setup lang="ts">
import { localDay, remaining } from '../../core/sweep'
import { materialName } from '../../core/data'
import { computed, ref, onUnmounted } from 'vue'
import { routeLayers } from '../../core/route'
import { BLUEPRINTS, DUNGEON_LIST, MONSTERS, SKILLS } from '../../core/data'
import { MAX_ACTIVE_SKILLS, POTION_CAP, SCROLL_CAP } from '../../core/formulas'
import { BASIC_COPIES, SKILL_COPIES } from '../../core/battle'
import { availableActives } from '../../core/village'
import { blueprintIcon, crownIcon, itemIcon, materialIcon, monsterIcon, skillIcon, tileIcon, uiIcon } from '../../ui/icons'
import { STAT_NAMES, blueprintName, dungeonMaterials, dungeonMonsters, statIcon, tierName } from '../../ui/format'
import { useController } from '../../ui/use'

const day = ref(localDay())
const clock = window.setInterval(() => day.value = localDay(), 1000)
onUnmounted(() => clearInterval(clock))
const receipt = ref<ReturnType<typeof c.sweep>>()
const choices = ref<HTMLDialogElement>()
const summary = ref<HTMLDialogElement>()
function raid(id: string, count: number) {
  day.value = localDay()
  receipt.value = c.sweep(id, count)
  if (receipt.value) {
    choices.value?.close()
    summary.value?.showModal()
  }
}
const destination = ref(0)
const page = ref(0)
const pages = ['整备', '敌情', '材料', '图纸']
const c = useController()
const { tab, busy } = c

// The deck a run fights with: strikes and blocks plus the enabled skill cards.
const deck = computed(() => {
  const v = c.v
  const out = [
    { label: '打击', icon: uiIcon('crit'), count: BASIC_COPIES },
    { label: '格挡', icon: uiIcon('shield'), count: BASIC_COPIES },
  ]
  for (const uid of v.enabled) {
    const inst = availableActives(v).find((s) => s.uid === uid)
    const def = inst ? SKILLS[inst.id] : undefined
    if (inst && def?.effect) out.push({ label: def.name, icon: skillIcon(inst.id), count: SKILL_COPIES })
  }
  return out
})

const kit = computed(() => {
  const v = c.v
  const first = v.enabled.map((uid) => availableActives(v).find((s) => s.uid === uid)).find(Boolean)
  return [
    { label: '药水', have: v.potions, max: POTION_CAP, icon: itemIcon('potion'), go: 'shop' },
    { label: '回程券', have: v.scrolls, max: SCROLL_CAP, icon: itemIcon('scroll'), go: 'shop' },
    { label: '技能牌', have: v.enabled.length, max: MAX_ACTIVE_SKILLS, icon: first ? skillIcon(first.id) : tileIcon('stairs'), go: 'gear' },
  ]
})

const cards = computed(() =>
  DUNGEON_LIST.map((d, i) => {
    const v = c.v
    const s = c.stats.value.stats
    const blueprints = Object.values(BLUEPRINTS).filter((b) => b.dungeon === d.id && !b.starter)
    return {
      d,
      boss: MONSTERS[d.boss],
      unknown: blueprints.filter(b => !v.blueprints.includes(b.id)).length,
      unlocked: v.unlocked.includes(d.id),
      prevName: DUNGEON_LIST[i - 1]?.name ?? '',
      nextName: DUNGEON_LIST[i + 1]?.name ?? '',
      left: remaining(v,d.id,day.value),
      cleared: v.cleared.includes(d.id),
      bossSlain: v.bossKilled.includes(d.id),
      monsters: dungeonMonsters(d).map((m) => ({ name: m.name, icon: monsterIcon(m.id), kind: m.kind })),
      materials: dungeonMaterials(d).map((m) => ({ name: m.name, icon: materialIcon(m.id) })),
      blueprints: blueprints.map((b) => ({
        name: b.name,
        icon: blueprintIcon(b.id),
        known: v.blueprints.includes(b.id),
        note: b.boss ? '击败 Boss 掉落' : '精英怪和宝箱掉落',
        boss: !!b.boss,
      })),
      first: d.firstChoice.map((id) => ({ name: blueprintName(id), icon: blueprintIcon(id) })),
      rec: (['atk', 'def', 'hp'] as const).map((k) => {
        const have = k === 'hp' ? s.maxHp : k === 'atk' ? s.atk : s.def
        const need = d.recommended[k]
        return { icon: statIcon(k), label: STAT_NAMES[k], need, have, ok: have >= need }
      }),
    }
  }),
)
</script>

<template>
  <div class="depart" :data-theme="cards[destination].d.id">
    <nav class="routes" aria-label="远征目的地">
      <button v-for="(k, i) in cards" :key="k.d.id" :aria-pressed="i === destination"
        @click="destination = i; page = 0">
        <img class="px s24" :src="tileIcon(k.unlocked ? 'portal0' : 'door')" alt="">
        {{ k.d.name }} <small>{{ routeLayers(k.d) }} 站</small>
      </button>
    </nav>
    <article v-for="(k,i) in cards" v-show="destination === i" :key="k.d.id" class="dungeon">
      <div class="vista">
        <div class="summary">
          <h2>{{ k.d.name }} <em class="tag">{{ tierName(k.d.tier) }} · {{ routeLayers(k.d) }} 站</em></h2>
          <p>{{ k.d.desc }}</p>
          <div class="summit"><img class="px s32" :src="monsterIcon(k.boss.id)" alt="">
            首领 · {{ k.boss.name }} <span v-if="k.bossSlain">已击败</span>
          </div>
        </div>
      </div>
      <div class="brief">
        <nav v-if="k.unlocked" class="pages" aria-label="远征情报">
          <button v-for="(name,j) in pages" :key="name" :aria-pressed="page === j" @click="page = j">{{ name }}</button>
        </nav>
        <div v-if="k.unlocked" :key="page" class="facts scroll">
        <section v-if="page === 0">
          <h3 class="section-title">出发评估 · {{ k.rec.every(r => r.ok) ? '达到推荐' : '建议补强' }}</h3>
          <ul class="rec">
            <li v-for="r in k.rec" :key="r.label">
              <img class="px s16" :src="r.icon" alt=""><span>{{ r.label }}</span>
              <b :class="r.ok ? 'good' : 'bad'">{{ r.have }} / {{ r.need }}</b><small>{{ r.ok ? '达标' : '还差 ' + (r.need - r.have) }}</small>
            </li>
          </ul>
          <p class="hint">当前值 / 推荐值 · 未达标也可进入</p>
    <div class="kit panel">
      <span class="dim small">行囊</span>
      <button v-for="k in kit" :key="k.label" class="chip" @click="tab = k.go">
        <img v-if="k.icon" class="px" :src="k.icon" alt="">{{ k.label }}
        <b :class="k.have ? 'gold' : 'bad'">{{ k.have }}</b>/{{ k.max }}
      </button>

    </div>

    <div class="kit deck panel">
      <span class="dim small">牌库</span>
      <span v-for="d in deck" :key="d.label" class="chip static">
        <img class="px" :src="d.icon" alt="">{{ d.label }}
        <b class="gold">×{{ d.count }}</b>
      </span>
      <span class="dim small">每回合 3 能量 · 抽取 5 张手牌</span>
    </div>


        </section>

        <section v-if="page === 1">
          <h3 class="section-title">怪物</h3>
          <ul class="cast">
            <li v-for="m in k.monsters" :key="m.name">
              <span class="portrait" :class="m.kind">
                <img class="px" :src="m.icon" alt="">
                <i v-if="m.kind !== 'normal'" class="crown"><img class="px" :src="crownIcon()" alt=""></i>
              </span>
              <small>{{ m.kind === 'boss' ? 'Boss · ' : m.kind === 'elite' ? '精英 · ' : '' }}{{ m.name }}</small>
            </li>
          </ul>
        </section>

        <section v-if="page === 2">
          <h3 class="section-title">产出材料</h3>
          <ul class="loot">
            <li v-for="m in k.materials" :key="m.name">
              <span class="tile plain small"><img class="px" :src="m.icon" alt=""></span><small>{{ m.name }}</small>
            </li>
          </ul>
        </section>

        <section v-if="page === 3">
          <h3 class="section-title">图纸</h3>
          <ul class="bps">
            <li v-for="b in k.blueprints" :key="b.name" :class="{ boss: b.boss }">
              <img class="px s24" :src="b.icon" alt="">
              <span>{{ b.name }}<small>{{ b.note }}</small></span>
              <em v-if="b.known" class="tag done">已学</em>
            </li>
          </ul>
        </section>

          <p v-if="page === 3" class="hint">未学图纸 {{ k.unknown }} / {{ k.blueprints.length }}</p>
          <p v-if="page === 0 || page === 3" class="reward" :class="{ claimed: k.cleared }">
            <img class="px s20" :src="itemIcon('blueprint')" alt="">
            <template v-if="k.cleared">首通奖励已领取<template v-if="k.nextName">，「{{ k.nextName }}」已解锁</template></template>
            <template v-else>
              首通奖励：<span v-for="b in k.first" :key="b.name" class="prize"><img class="px s20" :src="b.icon" alt="">{{ b.name }}</span>二选一
              <i>·</i>另得 {{ k.d.clearGold }} 金币<template v-if="k.nextName">，并解锁「{{ k.nextName }}」</template>
            </template>
          </p>

        </div>
        <p v-else class="locked">通关「{{ k.prevName }}」后解锁。</p>
        <div class="depart-actions">
          <button v-if="k.cleared" class="btn sweep-open" :disabled="busy || !k.left" @click="choices?.showModal()">
            {{ k.left ? '扫荡 ' + k.left + '/5' : '今日已扫荡' }}
          </button>
          <button class="btn primary lg go" :disabled="!k.unlocked || busy" @click="c.enterDungeon(k.d.id)">
            {{ k.unlocked ? '启程' : '未解锁' }}
          </button>
        </div>
      </div>
    </article>
  </div>
  <Teleport to="body">
    <dialog ref="choices" class="rewards" aria-label="选择扫荡次数">
      <h2>{{ cards[destination].d.name }} · 扫荡</h2>
      <p>今日剩余 {{ cards[destination].left }}/5 次，零点重置。</p>
      <p>获得约 80% 的通关金币和材料。</p>
      <div class="raid">
        <button class="btn" :disabled="busy || !cards[destination].left" @click="raid(cards[destination].d.id, 1)">扫荡一次</button>
        <button class="btn primary" :disabled="busy || !cards[destination].left" @click="raid(cards[destination].d.id, cards[destination].left)">全部扫荡 ×{{ cards[destination].left }}</button>
      </div>
      <button class="btn ghost" @click="choices?.close()">取消</button>
    </dialog>
    <dialog ref="summary" class="rewards">
      <template v-if="receipt">
        <h2>{{ receipt.name }} · 扫荡 ×{{ receipt.count }}</h2>
        <p>金币 +{{ receipt.gold }}</p>
        <p v-for="(n,id) in receipt.materials" :key="id"><img class="px s24" :src="materialIcon(String(id))" alt="">{{ materialName(String(id)) }} ×{{ n }}</p>
        <button class="primary" @click="summary?.close()">已入库 · 确认</button>
      </template>
    </dialog>
  </Teleport>
</template>
<style scoped>
.depart { height:100%; display:grid; grid-template-rows:auto minmax(0,1fr); gap:1rem; }
.routes,.pages,.routes button,.kit,.summit,.rec li,.loot li,.bps li,.cast li,.prize { display:flex; align-items:center; gap:.55rem; }
.routes button { padding:.65rem 1rem; font:1.18rem var(--display); color:#d8dbe0; }
.routes small,.hint,.bps small { font:.86rem/1.6 var(--font); color:var(--muted); }
.dungeon { min-height:0; min-width:0; display:grid; grid-template-columns:minmax(0,1.25fr) minmax(24rem,1fr); background:#080f1ade; }
.vista { display:flex; align-items:end; padding:clamp(1rem,3vw,4rem); background:linear-gradient(transparent 35%,#07111cef),url('../../art/world.webp') 50% bottom / auto 202% no-repeat; }
[data-theme="old_mine"] .vista { filter:grayscale(.85); background:radial-gradient(ellipse at 50% 35%,#756553,#111725 75%); }
.summary h2 { font:500 clamp(1.8rem,3vw,3.5rem) var(--display); letter-spacing:.12em; }
.summary .tag { letter-spacing:0; font:1rem var(--font); color:var(--gold-hi); padding:.1rem .45rem; }
.summary p { margin:.75rem 0; line-height:1.8; }
.summit,.reward,.section-title { color:var(--gold-hi); }
.brief { min-height:0; min-width:0; display:grid; grid-template-rows:auto minmax(0,1fr) auto; padding:clamp(.65rem,2vw,2.2rem); gap:1rem; }
.pages { gap:0; }
.pages button { flex:1; padding:.65rem 0; font:1.15rem var(--display); }
button[aria-pressed] { border-block:1px solid transparent; }
button[aria-pressed=true],button[aria-pressed]:hover { background:var(--selection); --muted:#504a41; border-color:transparent; color:var(--ink); text-shadow:none; }
.facts { min-width:0; line-height:1.65; }
.facts .section-title { font:1.18rem var(--display); margin-bottom:.8rem; }
.rec li,.bps li,.loot li,.cast li { padding:.45rem 0; border-bottom:1px solid #fff2; }
.rec b,.bps em { margin-left:auto; }
.rec small { width:4rem; text-align:right; }
.kit.panel { flex-wrap:wrap; padding:0; border:0; background:none; margin-top:1rem; box-shadow:none; gap:.35rem; }
.kit .chip { background:none; padding:.25rem; border-color:#fff2; }
.kit .chip img { width:1.2rem; height:1.2rem; }
.deck > span:last-child { width:100%; }
.hint { margin:.45rem 0; }
.portrait,.tile { position:relative; width:2.4rem; height:2.4rem; }
.portrait img { width:100%; }
.crown { position:absolute; top:-.1rem; right:0; width:1rem; }
.bps small { display:block; }
.reward { margin-top:1rem; padding-top:.75rem; border-top:1px solid #e3cf9955; font-size:.93rem; }
.prize { display:inline-flex; vertical-align:middle; gap:.2rem; }
.depart-actions { grid-row:3; display:flex; gap:.6rem; }
.depart-actions .btn { flex:1; min-width:0; min-height:44px; padding-inline:.4rem; white-space:nowrap; }
.sweep-open { color:#ffe3a4; border:1px solid #c7a674; background:#392d20dc; }
.locked { align-self:center; grid-row:2; text-align:center; }
@media(max-width:760px) {
  .depart { gap:.4rem; }
  .routes button { flex:1; justify-content:center; font-size:1rem; padding:.45rem 0; }
  .dungeon { grid-template-columns:minmax(0,1fr); grid-template-rows:auto minmax(0,1fr); }
  .vista { padding:.8rem 1rem; background-image:linear-gradient(90deg,#070f1fde,#0c162686),url('../../art/world.webp'); background-size:cover,100% auto; background-position:center,center 78%; }
  .summary h2 { font-size:1.6rem; }
  .summary p { margin:.2rem 0; font-size:.85rem; line-height:1.4; }
  .brief { gap:.45rem; }
  .kit.panel { margin-top:.55rem; }
  .rec li { padding:.25rem 0; }
}
@media(max-height:500px) {
  .depart,.brief { gap:.25rem; }
  .brief,.routes button,.pages button { padding:.35rem; }
  .summary p { margin:.25rem 0; }
}
@media(prefers-reduced-motion:no-preference) { .facts,.summary { animation:menu-in .2s ease-out; } }
.bps,.loot,.cast { display:grid; grid-template-columns:repeat(auto-fit,minmax(min(100%,12rem),1fr)); column-gap:.8rem; }
.bps li { flex-wrap:wrap; }
@media(min-width:761px) and (max-height:680px) {
  .brief { padding:.75rem; gap:.5rem; }
  .rec li,.bps li,.loot li,.cast li { padding:.25rem 0; }
  .kit.panel,.reward { margin-top:.5rem; }
}
</style>

<style scoped>
.raid { display:grid; grid-template-columns:1fr 1fr; gap:.45rem; margin-bottom:.8rem; }
.raid .btn { padding-inline:.25rem; min-height:44px; }
.rewards { margin:auto; padding:1.5rem; color:#fff3d6; background:#211b1af7; border:1px solid #c4a678; width:min(90vw,25rem); max-height:85dvh; }
.rewards::backdrop { background:#09070b99; }
.rewards p { display:flex; align-items:center; gap:.6rem; padding:.45rem; border-bottom:1px solid #c4a67855; }
.rewards button { width:100%; margin-top:1rem; }
</style>
