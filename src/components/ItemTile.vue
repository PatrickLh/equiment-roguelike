<script setup lang="ts">
import { computed } from 'vue'
import type { Item } from '../core/types'
import { blueprintIcon } from '../ui/icons'
import { blueprintName, rarityName } from '../ui/format'

const props = defineProps<{ item: Item; selected?: boolean; equipped?: boolean; plain?: boolean }>()
const emit = defineEmits<{ pick: [item: Item] }>()

const icon = computed(() => blueprintIcon(props.item.bp))
// One pip per socket, so a glance tells filled sockets from empty ones.
const pips = computed(() => props.item.sockets.map((s) => (s === null ? 'empty' : s.kind === 'skill' ? 'skill' : 'affix')))
const label = computed(() => `${blueprintName(props.item.bp)} · ${rarityName(props.item)}`)
</script>

<template>
  <component
    :is="plain ? 'span' : 'button'"
    class="tile"
    :class="['r' + item.rarity, { selected, plain }]"
    :title="label"
    :aria-label="label"
    @click="!plain && emit('pick', item)"
  >
    <img class="px" :src="icon" alt="">
    <span v-if="item.locked" class="lock">锁</span>
    <i v-if="item.skill" class="born" />
    <span v-if="pips.length" class="pips"><i v-for="(p, i) in pips" :key="i" :class="p" /></span>
    <span v-if="equipped" class="worn">装备中</span>
  </component>
</template>

<style scoped>
.lock { position: absolute; top: 0; left: 0; background: #24182b; color: var(--gold-hi); font-size: 11px; padding: 0 2px; }
.born {
  position: absolute;
  top: 2px;
  right: 2px;
  width: 0.5rem;
  height: 0.5rem;
  border-radius: 50%;
  background: var(--skill);
  box-shadow: 0 0 0 1px #0a0810, 0 0 6px var(--skill);
}
.pips {
  position: absolute;
  left: 0;
  right: 0;
  bottom: 2px;
  display: flex;
  justify-content: center;
  gap: 2px;
}
.pips i {
  width: 0.28rem;
  height: 0.28rem;
  border-radius: 1px;
  background: var(--skill);
}
.pips i.affix {
  background: var(--good);
}
.pips i.empty {
  background: rgba(255, 255, 255, 0.22);
}
.worn {
  position: absolute;
  left: 0;
  right: 0;
  bottom: -1px;
  padding: 0 2px;
  border-radius: 0 0 7px 7px;
  background: rgba(224, 180, 92, 0.92);
  color: #2a1c0a;
  font-size: 0.62rem;
  font-style: normal;
  font-weight: 700;
  line-height: 1.5;
}
.worn ~ .pips {
  display: none;
}
</style>
