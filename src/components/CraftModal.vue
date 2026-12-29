<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { BLUEPRINTS } from '../core/data'
import { sellPrice } from '../core/items'
import type { Item } from '../core/types'
import { blueprintIcon, uiIcon } from '../ui/icons'
import { rarityName, slotName, tierName } from '../ui/format'
import { useController } from '../ui/use'
import ItemCard from './ItemCard.vue'

const props = defineProps<{ item: Item; again: boolean; smithBefore: number }>()
const emit = defineEmits<{ close: []; scrap: [item: Item]; more: [] }>()

const c = useController()
const FORGE_MS = 950
const HIT_AT = [0.11, 0.33, 0.55]
const forging = ref(true)
const confirming = ref(false)
const timers: number[] = []

const name = computed(() => BLUEPRINTS[props.item.bp]?.name ?? props.item.bp)
const worn = computed(() => c.v.equip[props.item.slot])
function equip(): void {
  c.equip(props.item.uid)
  if (worn.value?.uid === props.item.uid) emit('close')
}

const anvil = computed(() => uiIcon('anvil'))
// Three waves of sparks, one per hammer blow, fanning upwards from the anvil.
const sparks = Array.from({ length: 30 }, (_, i) => {
  const spread = (i % 10) / 10 + ((i * 0.37) % 0.08)
  const angle = -Math.PI * (0.08 + 0.84 * spread)
  const reach = 2.4 + ((i * 0.618) % 1) * 2.6
  return { tx: `${(Math.cos(angle) * reach).toFixed(2)}rem`, ty: `${(Math.sin(angle) * reach).toFixed(2)}rem`, wave: Math.floor(i / 10) }
})

function reveal(): void {
  if (!forging.value) return
  for (const t of timers) window.clearTimeout(t)
  timers.length = 0
  forging.value = false
  c.audio.play(props.item.rarity >= 4 ? 'levelup' : props.item.rarity >= 2 ? 'learn' : 'pickup')
}

function restart(): void {
  for (const t of timers) window.clearTimeout(t)
  timers.length = 0
  confirming.value = false
  forging.value = true
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return reveal()
  for (const at of HIT_AT) timers.push(window.setTimeout(() => c.audio.play('hammer'), at * FORGE_MS))
  timers.push(window.setTimeout(reveal, FORGE_MS))
}

// Scrapping is final, so it takes a second click within a few seconds.
function scrap(): void {
  if (!confirming.value) {
    confirming.value = true
    timers.push(
      window.setTimeout(() => {
        confirming.value = false
      }, 3500),
    )
    return
  }
  emit('scrap', props.item)
}

function onKey(e: KeyboardEvent): void {
  if (e.key === 'Escape' && !forging.value) {
    e.preventDefault()
    emit('close')
  }
}

watch(() => props.item.uid, restart)

onMounted(() => {
  restart()
  window.addEventListener('keydown', onKey)
})

onBeforeUnmount(() => {
  for (const t of timers) window.clearTimeout(t)
  window.removeEventListener('keydown', onKey)
})
</script>

<template>
  <div class="craft" @click.self="!forging && emit('close')">
    <i v-if="forging" class="flash" />
    <div v-if="forging" class="forge" aria-label="打造中">
      <div class="hammer"><i class="handle" /><i class="head" /></div>
      <img class="px anvil" :src="anvil" alt="">
      <i v-for="(s, i) in sparks" :key="i" class="spark" :class="`w${s.wave}`" :style="{ '--tx': s.tx, '--ty': s.ty }" />
      <button class="doing" @click="reveal">锻造中 · 点击跳过</button>
    </div>
    <div v-else class="reveal" role="dialog" aria-label="锻造完成" :class="`r${item.rarity}`">
      <div class="showcase">
        <i class="rays" />
        <i class="seal" aria-hidden="true" />
        <div class="quality" aria-hidden="true">
          <i v-for="n in 6 + item.rarity * 4" :key="n"
            :style="{ '--angle': n * 137.5 + 'deg', '--distance': (3 + n % 4 * 0.65) + 'rem', animationDelay: n % 5 * 30 + 'ms' }" />
        </div>
        <span class="tile plain big"><img class="px" :src="blueprintIcon(item.bp)" alt=""></span>
        <div class="titles">
          <p class="forged">锻造完成<span v-if="c.v.smithing.level > smithBefore"> · 锻造等级提升至 {{ c.v.smithing.level }}</span></p>
          <p class="rt">{{ name }}</p>
          <p class="muted"><b class="rt">{{ rarityName(item) }}</b> · {{ slotName[item.slot] }} · {{ tierName(item.tier) }}</p>
          <p class="muted small">{{ worn ? '对比已装备的' + BLUEPRINTS[worn.bp].name : '该部位尚未装备' }}</p>
        </div>
      </div>
      <ItemCard showcase :item="item" :compare="worn" class="detail scroll" />
      <div class="acts">
        <button class="btn danger" @click="scrap">
          {{ confirming ? `确定销毁？+${sellPrice(item)} 金币` : `熔掉 +${sellPrice(item)} 金币` }}
        </button>
        <button v-if="again" class="btn" @click="emit('more')">保留并再造</button>
        <button class="btn" @click="emit('close')">存入仓库</button>
        <button class="btn primary" @click="equip">直接装备</button>
      </div>
    </div>
  </div>
</template>

<style scoped>
.craft {
  position: fixed;
  inset: 0;
  z-index: 50;
  display: grid;
  place-items: center;
  padding: 0.8rem;
  background: #060b145c;
  backdrop-filter: blur(2px);
}
.forge {
  position: relative;
  display: grid;
  place-items: center;
  width: 19rem;
  height: 13rem;
  border: 1px solid #5a3a1a;
  border-radius: 0;
  background:
    radial-gradient(ellipse at 50% 62%, rgba(255, 140, 50, 0.28), transparent 62%),
    linear-gradient(180deg, #241a16, #130e14);
  box-shadow: 0 0 40px rgba(255, 122, 42, 0.18), 0 14px 34px rgba(0, 0, 0, 0.5);
  animation: jolt 0.95s linear both;
}
.anvil {
  position: absolute;
  left: 50%;
  top: 50%;
  width: 6rem;
  height: 6rem;
  transform: translate(-50%, -50%);
}
/* The hammer swings down onto the anvil's face; the pivot is the end of the handle. */
.hammer {
  position: absolute;
  left: calc(50% - 4.7rem);
  top: calc(50% - 3rem);
  width: 5rem;
  height: 1.7rem;
  transform-origin: 0.3rem 90%;
  transform: rotate(-75deg);
  animation: strike 0.95s linear both;
}
.hammer i {
  position: absolute;
  display: block;
}
.head {
  left: 2.6rem;
  top: 0;
  width: 2.4rem;
  height: 1.7rem;
  border: 2px solid #1a1423;
  border-radius: 0.35rem;
  background: linear-gradient(180deg, #eef2f8, #68758a);
  box-shadow: inset 0 -0.3rem 0 #4d5568;
}
.handle {
  left: 0.1rem;
  top: 0.55rem;
  width: 2.9rem;
  height: 0.6rem;
  border: 2px solid #1a1423;
  border-radius: 0.3rem;
  background: linear-gradient(180deg, #c9946a, #8a5f35);
}
.flash {
  position: fixed;
  inset: 0;
  background: radial-gradient(circle at 50% 50%, rgba(255, 243, 196, 0.5), rgba(255, 243, 196, 0) 55%);
  opacity: 0;
  animation: flash 0.95s linear both;
  pointer-events: none;
}
.spark {
  position: absolute;
  left: calc(50% + 1.2rem);
  top: calc(50% - 1.5rem);
  width: 0.34rem;
  height: 0.34rem;
  border-radius: 1px;
  background: #ffd166;
  box-shadow: 0 0 6px #ff7a2a;
  opacity: 0;
  animation: fly 0.42s ease-out both;
}
.spark.w0 {
  animation-delay: 0.105s;
}
.spark.w1 {
  animation-delay: 0.313s;
}
.spark.w2 {
  animation-delay: 0.52s;
}
.spark:nth-child(odd) {
  background: #ff8a3a;
}
.doing {
  position: absolute;
  left: 0;
  right: 0;
  bottom: 0.5rem;
  color: var(--gold);
  font-size: 0.9rem;
  letter-spacing: 0.3em;
  text-align: center;
}

.reveal {
  overflow: hidden;
  display: grid;
  grid-template-rows: auto minmax(0, 1fr) auto;
  gap: 0.7rem;
  width: min(31rem, 100%);
  max-height: calc(100dvh - 1.6rem);
  padding: 0.8rem;
  border: 1px solid color-mix(in srgb, var(--rc) 55%, var(--line));
  border-radius: 0;
  background:
    radial-gradient(ellipse at 22% 12%, color-mix(in srgb, var(--rc) 20%, transparent), transparent 55%),
    var(--glass);
  box-shadow: 0 0 34px color-mix(in srgb, var(--rc) 30%, transparent), 0 18px 44px rgba(0, 0, 0, 0.55);
  animation: menu-in .24s ease-out;
}
.showcase {
  position: relative;
  display: flex;
  align-items: center;
  gap: 1rem;
  padding: 0.2rem 0.4rem 0.2rem 0.9rem;
}
.rays {
  position: absolute;
  left: -2.6rem;
  top: 50%;
  width: 11rem;
  height: 11rem;
  transform: translateY(-50%);
  background: repeating-conic-gradient(from 0deg, color-mix(in srgb, var(--rc) 60%, transparent) 0 7deg, transparent 7deg 24deg);
  mask: radial-gradient(circle, #000 0 28%, transparent 68%);
  animation: spin 12s steps(48) infinite;
  pointer-events: none;
}
.reveal.r0 .rays,
.reveal.r1 .rays {
  opacity: 0.35;
}
.big {
  position: relative;
  width: 5rem;
  height: 5rem;
  border-width: 2px;
}
.big :deep(.px) {
  width: 80%;
  height: 80%;
}
.titles {
  position: relative;
}
.titles .rt {
  font-size: 1.5rem;
  font-weight: 800;
  line-height: 1.2;
}
.detail {
  min-height: 0;
}
.acts {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 0.5rem;
}

.doing {
  background: #17101a;
  border: 0;
  cursor: pointer;
  padding: 0.65rem;
  letter-spacing: 0.1em;
}
.reveal, .forge {
  outline: 2px solid #100c14;
  outline-offset: -4px;
  border-width: 3px;
}
.reveal .btn, .big {
  border-radius: 0;
  box-shadow: inset 0 -3px #0004, inset 0 2px #fff2;
}
.reveal .btn:active {
  transform: translateY(2px);
  box-shadow: inset 0 2px #0005;
}
.acts .danger {
  grid-column: 1 / -1;
  font-size: 0.9rem;
}
.acts:has(> :nth-child(4)) .danger {
  grid-column: auto;
}
@media (max-height: 500px) and (min-width: 600px) {
  .reveal {
    width: min(60rem, 100%);
    grid-template-columns: 24rem minmax(0, 1fr);
    grid-template-rows: minmax(0, 1fr) auto;
  }
  .detail { grid-column: 2; grid-row: 1 / 3; }
  .showcase { overflow: hidden; }
}
@media (prefers-reduced-motion: reduce) {
  .reveal, .rays, .forge, .hammer, .spark, .flash { animation: none; }
}

@keyframes strike {
  0%,
  22%,
  44%,
  100% {
    transform: rotate(-70deg);
  }
  11%,
  33%,
  55% {
    transform: rotate(6deg);
  }
}
@keyframes flash {
  0%,
  18%,
  40%,
  62%,
  100% {
    opacity: 0;
  }
  11%,
  33% {
    opacity: 0.4;
  }
  55% {
    opacity: 0.5;
  }
}
@keyframes fly {
  0% {
    opacity: 1;
    transform: translate(0, 0) scale(1.3);
  }
  100% {
    opacity: 0;
    transform: translate(var(--tx), var(--ty)) scale(0.4);
  }
}
@keyframes jolt {
  0%,
  18%,
  40%,
  62%,
  100% {
    translate: 0 0;
  }
  13%,
  35% {
    translate: 0 3px;
  }
  57% {
    translate: 0 4px;
  }
}
@keyframes spin {
  to {
    transform: translateY(-50%) rotate(1turn);
  }
}
.quality {
  position: absolute;
  left: 3.4rem;
  top: 50%;
  pointer-events: none;
  z-index: 1;
}
.quality i {
  position: absolute;
  height: 4px;
  width: 4px;
  background: var(--rc);
  box-shadow: 0 0 5px var(--rc);
  animation: reveal-pixel 620ms steps(15) both;
}
.quality i:nth-child(3n) { background: #fff5ce; }
@keyframes reveal-pixel {
  from { opacity: 0; transform: rotate(var(--angle)) translateX(1rem); }
  25% { opacity: 1; }
  to { opacity: 0; transform: rotate(var(--angle)) translateX(var(--distance)) scale(.4); }
}
@media (prefers-reduced-motion: reduce) {
  .quality { display: none; }
}
.showcase { isolation:isolate; padding-block:.65rem; border-bottom:1px solid var(--line-hi); }
.showcase .big { flex:none; background:transparent; box-shadow:none; border:0; }
.showcase .big img { filter:drop-shadow(0 3px 4px #080608); }
.showcase .titles { min-width:0; }
.showcase .titles .muted .rt { font-size:1rem; }
.showcase .forged { font:.92rem var(--display); color:var(--gold-hi); letter-spacing:.25em; margin-bottom:.18rem; }
.seal {
  position:absolute; left:3.4rem; top:50%; width:4.1rem; aspect-ratio:1;
  translate:-50% -50%; rotate:45deg; border:1px solid var(--rc);
  outline:1px solid #eed4a475; outline-offset:4px;
  background:radial-gradient(circle,#16111375,#171018de);
  box-shadow:0 0 20px color-mix(in srgb,var(--rc) 42%,transparent);
}
.reveal .detail :deep(.head) { display:flex; align-items:center; justify-content:space-between; }
.reveal .detail :deep(.names .offset) { font-size:.92rem; }
@media(prefers-reduced-motion:no-preference) {
  .showcase .big img { animation:temper .56s cubic-bezier(.2,.75,.3,1) both; }
  .seal { animation:stamp .46s ease-out both; }
  .showcase .titles { animation:inscribe .32s .08s both; }
  .reveal .detail { animation:inscribe .3s .15s both; }
  @keyframes temper {
    from { scale:1.55; translate:0 -8px; opacity:0; filter:brightness(3); }
    50% { scale:.93; opacity:1; filter:brightness(1.6) drop-shadow(0 0 6px var(--rc)); }
    to { scale:1; }
  }
  @keyframes stamp { from { rotate:0deg; scale:.46; opacity:0; } }
  @keyframes inscribe { from { opacity:0; translate:0 5px; } }
}
</style>
