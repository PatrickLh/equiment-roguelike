<script setup lang="ts">
import { computed, ref } from 'vue'
import { DUNGEONS } from '../core/data'
import { lootEntries } from '../core/run'
import type { LootEntry } from '../core/types'
import { heroIcon, slotIcon } from '../ui/icons'
import { lootIcon, lootName, sameLoot, sortByValue } from '../ui/format'
import { useController } from '../ui/use'

const c = useController()
const run = computed(() => c.state.value.run)
const cap = computed(() => {
  const p = c.state.value.pending
  return p && p.type === 'salvage' ? p.cap : 0
})
// Most valuable first, so the first entries are the ones worth keeping.
const entries = computed(() => (run.value ? sortByValue(lootEntries(run.value.loot)) : []))
const isKept = (e: LootEntry): boolean => kept.value.some((k) => sameLoot(k, e))

// The most valuable entries fill the cap to start with; every entry is still optional.
const kept = ref<LootEntry[]>(entries.value.slice(0, cap.value))
const lost = computed(() => entries.value.filter(e => !isKept(e)))
const full = computed(() => kept.value.length >= cap.value)
const reviewing = ref(false)
const lootKey = (e: LootEntry): string => `${e.kind}:${e.id ?? ''}:${e.qty}`

function toggle(e: LootEntry): void {
  reviewing.value = false
  if (isKept(e)) kept.value = kept.value.filter((k) => !sameLoot(k, e))
  else if (kept.value.length < cap.value) kept.value = [...kept.value, e]
}
</script>

<template>
  <div class="salvage">
    <div class="panel box scroll">
      <header class="head">
        <div class="fallen"><img class="px" :src="heroIcon('down', c.look.value.armor, c.look.value.helmet)" alt=""></div>
        <div>
          <h1>你倒下了</h1>
          <p class="muted">
            {{ DUNGEONS[run?.dungeon ?? '']?.name }} · 推进 {{ run?.steps ?? 0 }} / {{ run?.route.layers.length ?? 1 }} 站 · 击杀 {{ run?.kills ?? 0 }} · 等级 {{ run?.player.level ?? 1 }}
          </p>
        </div>
        <img class="px s64 mark" :src="slotIcon('pouch')" alt="">
      </header>

      <p class="lead">
        永久装备已保留。可抢救 <b class="gold">{{ cap }}</b> 格，每项占一格。<span v-if="full && lost.length">格子已满，先点已选物品腾出位置。</span><span v-else>点选要带回的物品。</span>
      </p>

      <div class="loot">
        <button
          v-for="e in entries"
          :key="lootKey(e)"
          class="entry"
          :class="{ kept: isKept(e) }"
          :aria-pressed="isKept(e)"
          :disabled="full && !isKept(e)"
          @click="toggle(e)"
        >
          <span class="tile plain"><img class="px" :src="lootIcon(e)" alt=""></span>
          <span class="text"><b>{{ lootName(e) }}</b><small>×{{ e.qty }}</small></span>
          <i class="flag">{{ isKept(e) ? '带回' : '丢失' }}</i>
        </button>
        <p v-if="!entries.length" class="dim">这次没有拾取任何战利品。</p>
      </div>

      <footer>
        <div aria-live="polite">
          <b class="gold">已选 {{ kept.length }} / {{ cap }}</b>
          <span v-if="lost.length" class="bad"> · 将失去 {{ lost.length }} 项</span>
          <p v-if="reviewing" class="small">放弃{{ lost.map(e => lootName(e) + ' ×' + e.qty).join('、') }}</p>
        </div>
        <button v-if="reviewing" class="btn" @click="reviewing = false">重新选择</button>
        <button class="btn primary lg" :disabled="c.busy.value" @click="lost.length && !reviewing ? reviewing = true : c.salvage(kept)">
          {{ reviewing ? '确认放弃并结算' : lost.length ? '核对损失' : '全部带回' }}
        </button>
      </footer>
    </div>
  </div>
</template>

<style scoped>
.salvage {
  position: absolute;
  inset: 0;
  display: grid;
  place-items: center;
  padding: 1rem;
  background: radial-gradient(ellipse at 50% 50%, rgba(90, 16, 24, 0.35), rgba(8, 6, 14, 0.75) 75%);
}
.box {
  display: grid;
  grid-template-rows: auto auto minmax(0, 1fr) auto;
  gap: 0.7rem;
  width: min(46rem, 100%);
  max-height: 100%;
  padding: 1rem 1.2rem;
  border-color: #5a2a33;
  animation: rise-in 0.4s ease-out;
}
.head {
  display: grid;
  grid-template-columns: auto minmax(0, 1fr) auto;
  align-items: center;
  gap: 1rem;
}
.fallen {
  display: grid;
  place-items: center;
  width: 5.2rem;
  height: 4rem;
  overflow: hidden;
  border: 1px solid #5a2a33;
  border-radius: 10px;
  background: radial-gradient(circle at 50% 100%, #3a141c, #15121f);
}
.fallen .px {
  width: 3.6rem;
  height: 3.6rem;
  margin-top: 1.2rem;
  transform: rotate(90deg);
  filter: grayscale(0.8);
}
h1 {
  color: #ff8a92;
  font-size: 1.8rem;
  font-weight: 800;
  letter-spacing: 0.2em;
  line-height: 1.2;
}
.mark {
  opacity: 0.8;
}
.lead {
  max-width: 40rem;
  color: var(--muted);
  font-size: 0.92rem;
}
.loot {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(14.5rem, 1fr));
  align-content: start;
  gap: 0.45rem;
  min-height: 0;
  overflow: auto;
}
.entry {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  padding: 0.3rem 0.4rem;
  border: 1px solid #5a2a33;
  border-radius: 8px;
  background: rgba(30, 12, 18, 0.6);
  text-align: left;
  transition: border-color 0.15s ease, background 0.15s ease, opacity 0.15s ease;
}
.entry .tile {
  width: 2.4rem;
  height: 2.4rem;
}
.text {
  display: grid;
  flex: 1;
  min-width: 0;
  opacity: 0.5;
}
.entry b {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.text small {
  color: var(--muted);
  font-size: 0.8rem;
}
.flag {
  padding: 0 0.4em;
  border: 1px solid currentColor;
  border-radius: 4px;
  color: var(--dim);
  font-size: 0.72rem;
  font-style: normal;
  line-height: 1.5;
}
.entry.kept {
  border-color: #b88a3a;
  background: linear-gradient(180deg, rgba(224, 180, 92, 0.14), rgba(224, 180, 92, 0.04));
}
.entry.kept .text {
  opacity: 1;
}
.entry.kept .flag {
  color: var(--gold);
}
.entry:hover {
  border-color: var(--gold);
}
footer {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 0.6rem;
  padding-top: 0.6rem;
  border-top: 1px solid var(--line);
}
footer { flex-wrap: wrap; }
footer div { flex: 1 1 10rem; }
footer p { max-height: 5rem; overflow: auto; }
.entry:disabled { cursor: default; opacity: .74; }
.box { max-height: calc(100dvh - 2rem); }
@media (max-height: 480px) {
  .box { grid-template-rows: auto auto minmax(7rem, 1fr) auto; }
  .mark { display: none; }
}
</style>
