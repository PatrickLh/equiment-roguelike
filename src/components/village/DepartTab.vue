<script setup lang="ts">
import { computed } from 'vue'
import { routeLayers } from '../../core/route'
import { BLUEPRINTS, DUNGEON_LIST, MONSTERS, SKILLS } from '../../core/data'
import { MAX_ACTIVE_SKILLS, POTION_CAP, SCROLL_CAP } from '../../core/formulas'
import { BASIC_COPIES, SKILL_COPIES } from '../../core/battle'
import { availableActives } from '../../core/village'
import { blueprintIcon, crownIcon, itemIcon, materialIcon, monsterIcon, skillIcon, tileIcon, uiIcon } from '../../ui/icons'
import { STAT_NAMES, blueprintName, dungeonMaterials, dungeonMonsters, statIcon, tierName } from '../../ui/format'
import { useController } from '../../ui/use'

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
  <div class="depart scroll">
    <div class="kit panel">
      <span class="dim small">出发前的行囊</span>
      <button v-for="k in kit" :key="k.label" class="chip" @click="tab = k.go">
        <img v-if="k.icon" class="px" :src="k.icon" alt="">{{ k.label }}
        <b :class="k.have ? 'gold' : 'bad'">{{ k.have }}</b>/{{ k.max }}
      </button>
      <span class="dim small">点一下可以跳去补充</span>
    </div>

    <div class="kit deck panel">
      <span class="dim small">本次远征的牌库</span>
      <span v-for="d in deck" :key="d.label" class="chip static">
        <img class="px" :src="d.icon" alt="">{{ d.label }}
        <b class="gold">×{{ d.count }}</b>
      </span>
      <span class="dim small">遭遇敌人时抽牌战斗：每回合 3 能量、手牌 5 张；沿节点一路向上，击败最上层的 Boss 即通关</span>
    </div>

    <article v-for="k in cards" :key="k.d.id" class="dungeon panel" :data-theme="k.d.id" :class="{ locked: !k.unlocked }">
      <header>
        <span class="gate" :class="{ shut: !k.unlocked }">
          <img class="px" :src="tileIcon(k.unlocked ? 'portal0' : 'door')" alt="">
        </span>
        <div class="title">
          <h2>
            {{ k.d.name }}
            <em class="tag">{{ tierName(k.d.tier) }} · {{ routeLayers(k.d) }} 站</em>
            <em v-if="k.cleared" class="tag done">已通关</em>
            <em v-if="k.bossSlain" class="tag boss">Boss 已击败</em>
          </h2>
          <p class="muted">{{ k.d.desc }}</p>
          <div class="summit">
            <img class="px s32" :src="monsterIcon(k.boss.id)" alt="">
            <b>首领 · {{ k.boss.name }}</b>
            <span v-if="k.unlocked">未学图纸 {{ k.unknown }} / {{ k.blueprints.length }}</span>
          </div>
          <p v-if="k.unlocked" class="reward" :class="{ claimed: k.cleared }">
            <img class="px s20" :src="itemIcon('blueprint')" alt="">
            <template v-if="k.cleared">首通奖励已领取<template v-if="k.nextName">，「{{ k.nextName }}」已解锁</template></template>
            <template v-else>
              首通奖励：<span v-for="b in k.first" :key="b.name" class="prize"><img class="px s20" :src="b.icon" alt="">{{ b.name }}</span>二选一
              <i>·</i>另得 {{ k.d.clearGold }} 金币<template v-if="k.nextName">，并解锁「{{ k.nextName }}」</template>
            </template>
          </p>
        </div>
        <button class="btn primary lg go" :disabled="!k.unlocked || busy" @click="c.enterDungeon(k.d.id)">
          <img class="px s24" :src="tileIcon('portal0')" alt="">{{ k.unlocked ? '进入' : '未解锁' }}
        </button>
      </header>

      <div v-if="k.unlocked" class="facts">
        <section>
          <h3 class="section-title">出发评估 · {{ k.rec.every(r => r.ok) ? '达到推荐' : '建议补强' }}</h3>
          <ul class="rec">
            <li v-for="r in k.rec" :key="r.label">
              <img class="px s16" :src="r.icon" alt=""><span>{{ r.label }}</span>
              <b :class="r.ok ? 'good' : 'bad'">{{ r.have }} / {{ r.need }}</b><small>{{ r.ok ? '达标' : '还差 ' + (r.need - r.have) }}</small>
            </li>
          </ul>
          <p class="hint">当前值 / 推荐值，未达标也可进入。通关需要击败最上层的 Boss。</p>
        </section>

        <section>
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

        <section>
          <h3 class="section-title">产出材料</h3>
          <ul class="loot">
            <li v-for="m in k.materials" :key="m.name">
              <span class="tile plain small"><img class="px" :src="m.icon" alt=""></span><small>{{ m.name }}</small>
            </li>
          </ul>
        </section>

        <section>
          <h3 class="section-title">图纸</h3>
          <ul class="bps">
            <li v-for="b in k.blueprints" :key="b.name" :class="{ boss: b.boss }">
              <img class="px s24" :src="b.icon" alt="">
              <span>{{ b.name }}<small>{{ b.note }}</small></span>
              <em v-if="b.known" class="tag done">已学</em>
            </li>
          </ul>
        </section>
      </div>

      <p v-else class="shut-note">
        <img class="px s24" :src="tileIcon('door')" alt="">通关「{{ k.prevName }}」后解锁。浓雾后面隐约传来更深的轰鸣。
      </p>
    </article>
  </div>
</template>

<style scoped>
.depart {
  display: grid;
  align-content: start;
  gap: 0.55rem;
  height: 100%;
  min-height: 0;
  padding-right: 0.2rem;
}
.kit {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.4rem;
  padding: 0.3rem 0.6rem;
}
.kit > span {
  flex: none;
  white-space: nowrap;
}
.kit .chip:hover {
  border-color: var(--gold);
}
.kit .chip.static {
  cursor: default;
}
.kit .chip.static:hover {
  border-color: var(--line);
}
.dungeon {
  display: grid;
  gap: 0.6rem;
  padding: 0.7rem 0.8rem;
}
.dungeon.locked {
  opacity: 0.8;
}
header {
  display: grid;
  grid-template-columns: auto minmax(0, 1fr) auto;
  align-items: center;
  gap: 0.8rem;
}
.gate {
  display: grid;
  place-items: center;
  width: 3.8rem;
  height: 3.8rem;
  border: 1px solid var(--line-hi);
  border-radius: 0;
  background: radial-gradient(circle at 50% 50%, #2a3550, #15121f);
}
.gate.shut {
  background: radial-gradient(circle at 50% 50%, #2a2230, #15121f);
  filter: saturate(0.4);
}
.gate .px {
  width: 3.1rem;
  height: 3.1rem;
}
h2 {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  gap: 0.4em;
  font-size: 1.2rem;
  line-height: 1.3;
}
.reward {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.35em;
  margin-top: 0.15rem;
  color: var(--gold-hi);
  font-size: 0.86rem;
}
.reward.claimed {
  color: var(--dim);
}
.prize {
  display: inline-flex;
  align-items: center;
  gap: 0.15em;
  font-weight: 700;
}
.prize + .prize::before {
  content: '/';
  margin-right: 0.25em;
  color: var(--muted);
  font-weight: 400;
}
.reward i {
  color: var(--dim);
  font-style: normal;
}
.go {
  min-width: 7.5rem;
}
.facts {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(15rem, 1fr));
  gap: 0.6rem 1.2rem;
}
.hint {
  margin-top: 0.25rem;
  color: var(--dim);
  font-size: 0.78rem;
}
.rec {
  display: grid;
  gap: 0.15rem;
}
.rec li {
  display: flex;
  align-items: center;
  gap: 0.4em;
}
.rec b {
  margin-left: auto;
}
.rec small {
  color: var(--dim);
  font-size: 0.8rem;
}
.cast {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(7.6rem, 1fr));
  gap: 0.3rem 0.6rem;
}
.cast li {
  display: flex;
  align-items: center;
  gap: 0.4rem;
  min-width: 0;
}
.portrait {
  position: relative;
  display: grid;
  place-items: center;
  flex: none;
  width: 2rem;
  height: 2rem;
  border: 1px solid var(--line);
  border-radius: 6px;
  background: radial-gradient(circle at 50% 30%, #2c2542, #16121f);
}
.portrait.elite {
  border-color: #b88a3a;
}
.portrait.boss {
  border-color: #a03040;
  box-shadow: 0 0 10px rgba(255, 95, 109, 0.35);
}
.portrait .px {
  width: 1.6rem;
  height: 1.6rem;
}
.crown {
  position: absolute;
  top: -0.4rem;
  left: 50%;
  transform: translateX(-50%);
}
.crown .px {
  width: 0.8rem;
  height: 0.8rem;
}
.cast small,
.loot small {
  color: var(--muted);
  font-size: 0.84rem;
}
.loot {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(6.6rem, 1fr));
  gap: 0.25rem 0.5rem;
}
.loot li {
  display: flex;
  align-items: center;
  gap: 0.35rem;
  min-width: 0;
}
.small {
  width: 1.8rem;
  height: 1.8rem;
}
.small :deep(.px) {
  width: 1.4rem;
  height: 1.4rem;
}
.bps {
  display: grid;
  gap: 0.2rem;
  font-size: 0.9rem;
}
.bps li {
  display: flex;
  align-items: center;
  gap: 0.4em;
}
.bps span {
  display: grid;
}
.bps small {
  color: var(--dim);
  font-size: 0.74rem;
}
.bps .tag {
  margin-left: auto;
}
.bps .boss {
  color: #ff9aa2;
}
.shut-note {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  color: var(--muted);
}
.dungeon { --accent: #81c6a0; border-top: 3px solid var(--accent); }
.dungeon[data-theme="old_mine"] { --accent: #ef9659; }
.summit { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; color: var(--accent); }
.summit span { color: var(--text); font-size: 0.9rem; }
.hint { color: var(--muted); }
@media (max-width: 620px) {
  .depart { grid-template-columns: minmax(0, 1fr); }
  header { grid-template-columns: minmax(0, 1fr); gap: 6px; }
  .gate { display: none; }
  .go { min-height: 44px; }
}
</style>
