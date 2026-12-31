<script setup lang="ts">
import { computed } from 'vue'
import type { Item } from '../core/types'
import { affixLine, itemBonuses, skillDesc, traitOf } from '../core/items'
import { blueprintIcon } from '../ui/icons'
import { blueprintName, powerOf, rarityName, socketLabel, socketDesc, statRows, statUnit, deltaText, skillName } from '../ui/format'

const props = defineProps<{ item: Item; compare: Item }>()
const pair = computed(() => [props.compare, props.item])
const rows = computed(() => {
  const left = itemBonuses(props.compare)
  const right = itemBonuses(props.item)
  return [
    { label:'战力', a:powerOf(props.compare), b:powerOf(props.item), unit:'' },
    ...statRows(right, left).map(r => ({ label:r.label, a:left[r.key], b:right[r.key], unit:statUnit(r.key) })),
  ]
})
function lines(it: Item) {
  const trait = traitOf(it)
  const skill = it.skill
  return [
    trait?.id ? trait.name + ' · ' + trait.desc : '无特性',
    skill ? skillName(skill) + ' Lv.' + skill.level + ' · ' + skillDesc(skill.id, skill.level, new Set([trait?.id ?? ''])) : '无技能',
    it.affixes.map(affixLine).join('\n') || '无词条',
    it.sockets.map(s => s ? socketLabel(s) + ' · ' + socketDesc(s) : '空插孔').join('\n') || '无插孔',
  ]
}
const details = computed(() => pair.value.map(lines))
</script>
<template>
  <div class="comparison">
    <header>
      <div v-for="(it,i) in pair" :key="it.uid">
        <small>{{ i ? '仓库装备' : '当前穿戴' }} · {{ rarityName(it) }}</small>
        <b><img class="px s24" :src="blueprintIcon(it.bp)" alt="">{{ blueprintName(it.bp) }}</b>
      </div>
    </header>
    <div class="values scroll">
    <div v-for="r in rows" :key="r.label" class="row-stat">
      <span>{{ r.label }}　{{ r.a }}{{ r.unit }}</span>
      <span>{{ r.b }}{{ r.unit }} <b v-if="r.a !== r.b" :class="r.b > r.a ? 'good' : 'bad'">{{ r.b > r.a ? '↑' : '↓' }} {{ deltaText(r.b-r.a,r.unit) }}</b></span>
    </div>
    <div v-for="(label,i) in ['特性','技能','词条','插孔']" :key="label" class="pair">
      <span v-for="(d,j) in details" :key="j"><small>{{ label }}</small>{{ d[i] }}</span>
    </div>
    </div>
    <slot name="warning" />
    <footer><slot name="actions" /></footer>
  </div>
</template>
<style scoped>
.values { flex:1; min-height:0; }
.comparison { display:flex; flex-direction:column; height:100%; background:#130f12cc; width:100%; }
header,.row-stat,.pair { display:grid; grid-template-columns:repeat(2,minmax(0,1fr)); border-bottom:1px solid var(--line); }
header,footer { flex:none; background:#201b1a; }
header { border-color:var(--line-hi); }
header b { display:flex; align-items:center; gap:.35rem; }
small { display:block; color:var(--gold-hi); }
header div,.pair span,.row-stat span { padding:.34rem .6rem; white-space:pre-line; overflow-wrap:anywhere; }
:is(header,.row-stat,.pair)>:last-child { border-left:1px solid var(--line-hi); background:#b8905d0e; }
.row-stat { font-variant-numeric:tabular-nums; }
.row-stat b { margin-left:.3rem; }
footer { display:grid; grid-template-columns:repeat(2,minmax(0,1fr)); gap:3px; padding:.3rem; border-top:1px solid var(--line-hi); }
footer :deep(button) { padding:.18rem; min-height:40px; white-space:normal; }
</style>
