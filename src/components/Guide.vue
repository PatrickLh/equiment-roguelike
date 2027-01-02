<script setup lang="ts">
import { computed, ref, watchEffect } from 'vue'
import { useController } from '../ui/use'
const c = useController()
const dialog = ref<HTMLDialogElement>()
const tips = {
  home: ['铁匠的第一场远征','你的目标是击败迷雾森林的首领，解锁废弃矿坑。先去森林找材料，回村后到铁匠铺打造武器，在装备页穿戴并启用技能。仓库可以比较装备。','前往出发页'],
  depart: ['准备出发','先选迷雾森林。推荐数值仅供参考，初始装备也能出发。受伤时可用药水，想提前带回收获就用回程券。','查看整备'],
  route: ['沿路线向上探索','点亮起的节点查看详情，再确认前进。宝箱能补充物资，精英会掉落图纸。先挑一条有宝箱的路线，逐步接近首领。','选择路线'],
  battle: ['先看敌人的意图','用手牌右侧的数字判断能量消耗。敌人准备攻击时，先打出格挡抵消伤害，再选打击并点选敌人。结束回合后轮到敌人行动。','开始战斗'],
  result: ['把收获变成战力','查看本次带回的材料。回村后去铁匠铺找可打造的图纸，再到装备页更换装备、调整技能。通关后可在出发页每天扫荡该副本 5 次。','查看结算'],
}
const step = computed(() => {
  const seen = c.state.value.village.guide
  if (!seen || seen.includes('skip') || c.overlay.on || c.busy.value || c.help.value) return
  const s = c.screen.value
  const key = s === 'village' ? c.tab.value : s === 'dungeon' ? (c.battle.value ? 'battle' : 'route') : s
  if (key in tips && !seen.includes(key)) return key as keyof typeof tips
})
watchEffect(() => {
  if (step.value) dialog.value?.showModal()
  else dialog.value?.close()
})
function advance() {
  const key = step.value
  if (!key) return
  c.guideDone(key)
  if (key === 'home') c.tab.value = 'depart'
}
</script>
<template>
  <dialog ref="dialog" class="mentor" @cancel.prevent="advance">
    <template v-if="step">
      <small>◇　师父的叮嘱</small>
      <h2>{{ tips[step][0] }}</h2>
      <p>{{ tips[step][1] }}</p>
      <footer><button @click="c.guideDone('skip')">跳过全部</button><button class="primary" @click="advance">{{ tips[step][2] }}</button></footer>
    </template>
  </dialog>
</template>
<style scoped>
.mentor { margin:auto; width:min(90vw,26rem); padding:1.35rem; background:linear-gradient(125deg,#392e29fa,#151218fa); color:#fff5db; border:1px solid #ceaf79; outline:1px solid #ceaf7966; outline-offset:-5px; }
.mentor::backdrop { background:#09070b80; }
small { color:#e9c888; }
h2 { margin:.5rem 0; font:1.55rem var(--display); }
p { line-height:1.75; margin:1rem 0; }
footer { display:flex; justify-content:space-between; gap:.5rem; }
button { min-height:44px; }
</style>
