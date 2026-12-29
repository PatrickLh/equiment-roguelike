<script setup lang="ts">
import { computed } from 'vue'
import { AFFIXES, BLUEPRINTS, SKILLS } from '../core/data'
import { cardCost, affixLine, itemBonuses, sellPrice, skillDesc, traitOf } from '../core/items'
import type { Item } from '../core/types'
import { blueprintIcon, skillIcon } from '../ui/icons'
import { deltaText, powerOf, rarityName, slotName, socketLabel, statIcon, statRows, statUnit, tierName } from '../ui/format'

const props = withDefaults(defineProps<{ item: Item; compare?: Item | null; showcase?: boolean; compact?: boolean; sticky?: boolean }>(), {
  compare: null,
  compact: false,
  // Keeps the action row in view while the rest of the card scrolls.
  sticky: false,
})

const name = computed(() => BLUEPRINTS[props.item.bp]?.name ?? props.item.bp)
const rows = computed(() => statRows(itemBonuses(props.item), props.compare ? itemBonuses(props.compare) : null))
const trait = computed(() => traitOf(props.item))
const ownTraits = computed(() => new Set(trait.value?.id ? [trait.value.id] : []))
const power = computed(() => powerOf(props.item))
const powerDelta = computed(() => (props.compare ? power.value - powerOf(props.compare) : 0))
// How far the craft rolled from the blueprint's base numbers.
const offsetText = computed(() => {
  const pct = Math.round(props.item.offset * 100)
  return pct === 0 ? '' : `${pct > 0 ? '+' : ''}${pct}%`
})
const filled = computed(() => props.item.sockets.filter((s) => s !== null).length)
</script>

<template>
  <article class="card" :class="['r' + item.rarity, { compact }]">
    <header class="head">
      <span v-if="!showcase" class="tile plain" :class="'r' + item.rarity"><img class="px" :src="blueprintIcon(item.bp)" alt=""></span>
      <div class="names">
        <h3 class="rt">
          {{ showcase ? "装备属性" : name }}
          <small v-if="offsetText" class="offset">基础属性浮动 {{ offsetText }}</small>
        </h3>
        <p v-if="!showcase" class="sub"><b class="rt">{{ rarityName(item) }}</b> · {{ slotName[item.slot] }} · {{ tierName(item.tier) }}</p>
      </div>
      <div v-if="!compact" class="power" title="参考战力：按属性、技能和插孔估算，只用来比较">
        <span>战力</span>
        <b>{{ power }}</b>
        <em v-if="compare && powerDelta" :class="powerDelta > 0 ? 'good' : 'bad'">{{ deltaText(powerDelta) }}</em>
      </div>
    </header>

    <ul class="stats">
      <li v-for="s in rows" :key="s.key">
        <img class="px s16" :src="s.icon" alt=""><span>{{ s.label }}</span><b>{{ s.text }}</b>
        <em v-if="s.delta" :class="s.delta > 0 ? 'good' : 'bad'">{{ deltaText(s.delta, statUnit(s.key)) }}</em>
      </li>
    </ul>

    <p v-if="trait" class="trait"><b>固有特性 · {{ trait.name }}</b><span>{{ trait.desc }}</span></p>

    <div v-if="item.skill" class="skill">
      <img class="px s24" :src="skillIcon(item.skill.id)" alt="">
      <div>
        <b>{{ SKILLS[item.skill.id]?.name }} <i>Lv.{{ item.skill.level }}</i> <em class="tag" :class="SKILLS[item.skill.id]?.kind === 'active' ? 'active' : 'passive'">{{ SKILLS[item.skill.id]?.kind === 'active' ? cardCost(item.skill.id, ownTraits) + ' 能量' : '被动' }}</em></b>
        <p>{{ skillDesc(item.skill.id, item.skill.level, ownTraits) }}</p>
      </div>
    </div>

    <ul v-if="item.affixes.length" class="affixes">
      <li v-for="a in item.affixes" :key="a.uid">
        <img class="px s16" :src="statIcon(AFFIXES[a.id]?.stat ?? 'atk')" alt="">{{ affixLine(a) }}
      </li>
    </ul>

    <div v-if="item.sockets.length" class="sockets">
      <p class="label">插孔 {{ filled }}/{{ item.sockets.length }}</p>
      <div class="holes">
        <template v-for="(s, i) in item.sockets" :key="i">
          <slot name="socket" :content="s" :index="i">
            <span v-if="s" class="hole filled">
              <img class="px s16" :src="s.kind === 'skill' ? skillIcon(s.skill.id) : statIcon(AFFIXES[s.affix.id]?.stat ?? 'atk')" alt="">
              {{ socketLabel(s) }}
            </span>
            <span v-else class="hole">空</span>
          </slot>
        </template>
      </div>
    </div>
    <p v-else-if="!compact" class="noshole dim small">没有插孔</p>

    <footer v-if="!compact" class="foot" :class="{ sticky }">
      <span class="muted small">出售可得 <b class="gold">{{ sellPrice(item) }}</b> 金币</span>
      <div class="acts"><slot name="actions" /></div>
    </footer>
  </article>
</template>

<style scoped>
.card {
  --rc: var(--line-hi);
  display: grid;
  gap: 0.5rem;
  align-content: start;
  padding: 0.7rem;
  border: 1px solid color-mix(in srgb, var(--rc) 45%, var(--line));
  border-radius: var(--radius);
  background:
    radial-gradient(ellipse at 0% 0%, color-mix(in srgb, var(--rc) 12%, transparent), transparent 60%),
    linear-gradient(180deg, rgba(34, 28, 50, 0.95), rgba(26, 22, 20, 0.97));
}
.card.r3,
.card.r4,
.card.r5 {
  box-shadow: 0 0 18px color-mix(in srgb, var(--rc) 22%, transparent);
}
.head {
  display: grid;
  grid-template-columns: auto minmax(0, 1fr) auto;
  align-items: center;
  gap: 0.6rem;
}
.names {
  min-width: 0;
}
h3 {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  gap: 0.4em;
  font-size: 1.1rem;
  line-height: 1.3;
}
.offset {
  color: var(--dim);
  font-size: 0.74rem;
  font-weight: 400;
}
.sub {
  color: var(--muted);
  font-size: 0.86rem;
}
.sub b {
  font-weight: 700;
}
.power {
  display: grid;
  justify-items: center;
  padding: 0.15rem 0.5rem;
  border: 1px solid var(--line);
  border-radius: 8px;
  background: rgba(13, 11, 18, 0.55);
  font-size: 0.74rem;
  line-height: 1.25;
}
.power span {
  color: var(--dim);
}
.power b {
  font-size: 1rem;
}
.power em {
  font-style: normal;
  font-weight: 700;
}
.stats {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(8.2rem, 1fr));
  gap: 0.1rem 0.8rem;
  font-size: 0.92rem;
}
.stats li {
  display: flex;
  align-items: center;
  gap: 0.35em;
}
.stats span {
  color: var(--muted);
}
.stats b {
  margin-left: auto;
}
.stats em {
  min-width: 2.4em;
  font-style: normal;
  font-weight: 700;
  text-align: right;
}
.trait {
  display: grid;
  gap: 0.1rem;
  padding: 0.35rem 0.55rem;
  border-left: 2px solid var(--gold);
  background: rgba(224, 180, 92, 0.07);
  font-size: 0.9rem;
}
.trait b {
  color: var(--gold);
}
.skill {
  display: flex;
  gap: 0.5rem;
  align-items: flex-start;
  font-size: 0.9rem;
}
.skill b {
  display: flex;
  align-items: center;
  gap: 0.4em;
}
.skill i {
  color: var(--muted);
  font-style: normal;
  font-size: 0.82rem;
}
.skill p {
  color: var(--muted);
}
.affixes {
  display: grid;
  gap: 0.15rem;
  font-size: 0.9rem;
}
.affixes li {
  display: flex;
  align-items: center;
  gap: 0.4em;
  color: #b6e8bd;
}
.sockets {
  display: grid;
  gap: 0.3rem;
}
.label {
  color: var(--dim);
  font-size: 0.78rem;
}
.holes {
  display: flex;
  flex-wrap: wrap;
  gap: 0.3rem;
}
.hole {
  display: inline-flex;
  align-items: center;
  gap: 0.3em;
  min-height: 1.8rem;
  padding: 0.1rem 0.5rem;
  border: 1px dashed var(--line-hi);
  border-radius: 6px;
  color: var(--dim);
  font-size: 0.84rem;
}
.hole.filled {
  border-style: solid;
  border-color: var(--good);
  background: rgba(92, 194, 106, 0.08);
  color: var(--text);
}
.noshole {
  padding: 0.1rem 0;
}
.foot {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 0.4rem;
  padding-top: 0.5rem;
  border-top: 1px solid var(--line);
}
.acts {
  display: flex;
  flex-wrap: wrap;
  gap: 0.4rem;
  margin-left: auto;
}
.foot.sticky {
  position: sticky;
  bottom: 0;
  padding-top: 0.8rem;
  background: linear-gradient(180deg, rgba(26, 22, 20, 0), rgba(26, 22, 20, 0.97) 38%);
}
.compact {
  padding: 0.55rem;
  gap: 0.35rem;
}
.compact .stats {
  grid-template-columns: repeat(auto-fill, minmax(7rem, 1fr));
}
.card { min-width:0; background:linear-gradient(120deg,#27211db3,#1512109c); border:0; border-top:1px solid color-mix(in srgb,var(--rc) 65%,transparent); border-radius:0; box-shadow:none; }
.card .power { background:none; border:0; border-left:1px solid #e5d6b752; border-radius:0; }
.card .head { padding-block:.35rem .65rem; border-bottom:1px solid #fff2; }
.card .stats { grid-template-columns:repeat(auto-fit,minmax(min(100%,8.2rem),1fr)); }
.card h3 { overflow-wrap:anywhere; font:1.46rem var(--display); }
.card.r0 .rt { color:var(--text); }
.trait span,.skill p { font:1.14rem/1.6 var(--display); }
</style>
