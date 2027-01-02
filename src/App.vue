<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, watch } from 'vue'
import { DUNGEONS } from './core/data'
import { warmSprites } from './ui/atlas'
import Guide from './components/Guide.vue'
import BattleEffects from './components/BattleEffects.vue'
import WorldScene from './components/WorldScene.vue'
import HelpModal from './components/HelpModal.vue'
import ResultScreen from './components/ResultScreen.vue'
import RouteScreen from './components/RouteScreen.vue'
import SalvageScreen from './components/SalvageScreen.vue'
import TitleScreen from './components/TitleScreen.vue'
import VillageScreen from './components/VillageScreen.vue'
import { Controller } from './ui/controller'
import { peekController, provideController } from './ui/use'

const c = peekController() ?? Controller.create()
provideController(c)
const { screen, overlay, toasts, help } = c

// In the dungeon the log already lists everything, so only the noteworthy lines float up as well.
const shown = computed(() => (screen.value === 'dungeon' ? toasts.value.filter((n) => n.kind !== 'info') : toasts.value))

// Class methods lose their `this` when handed to addEventListener, so go through arrows.
const unlock = (): void => c.unlock()
const gestures = ['pointerup', 'touchend'] as const

// Fetch only the upcoming scene's artwork while its transition is playing.
watch(() => overlay.on, showing => {
  if (!showing) return
  const d = DUNGEONS[overlay.destination]
  const ids = d
    ? [d.boss, d.elite, ...d.monsters.map(m => m.id), ...d.bossMinions]
    : c.v.blueprints
  warmSprites(ids)
})

// Capture before Vue handlers replace the button or stop propagation.
// Native click covers touch, mouse and keyboard activation exactly once.
function onClick(event: MouseEvent): void {
  unlock()
  const button = event.target instanceof Element && event.target.closest('button, [role="button"], summary')
  if (button && !button.matches(':disabled, [aria-disabled="true"]')) c.audio.play('click')
}

function onKey(e: KeyboardEvent): void {
  c.unlock()
  if (e.key === '?' || e.key === 'F1') {
    e.preventDefault()
    c.openSystem('keys')
  } else if (e.key === 'Escape' && help.value) {
    help.value = false
  }
}

const visibility = () => c.audio.setHidden(document.hidden)
onMounted(() => {
  visibility()
  document.addEventListener('visibilitychange', visibility)
  window.addEventListener('pageshow', visibility)
  for (const gesture of gestures) window.addEventListener(gesture, unlock, { passive:true, capture:true })
  window.addEventListener('click', onClick, true)
  window.addEventListener('keydown', onKey)
})

onBeforeUnmount(() => {
  document.removeEventListener('visibilitychange', visibility)
  window.removeEventListener('pageshow', visibility)
  for (const gesture of gestures) window.removeEventListener(gesture, unlock, true)
  window.removeEventListener('click', onClick, true)
  window.removeEventListener('keydown', onKey)
})
</script>

<template>
  <WorldScene v-if="screen !== 'dungeon'" />
  <div v-if="screen !== 'dungeon'" class="shade" />
  <main class="stage">
    <Guide />
    <TitleScreen v-if="screen === 'title'" />
    <VillageScreen v-else-if="screen === 'village'" />
    <RouteScreen v-else-if="screen === 'dungeon'" />
    <SalvageScreen v-else-if="screen === 'salvage'" />
    <ResultScreen v-else />
  </main>
  <BattleEffects />
  <TransitionGroup name="toast" tag="div" class="toasts">
    <div v-for="n in shown" :key="n.id" class="toast" :class="n.kind">{{ n.text }}</div>
  </TransitionGroup>
  <Transition name="veil">
    <div v-if="overlay.on" class="veil" :class="`tone-${overlay.tone}`">
      <div v-if="overlay.destination" class="vista" :class="overlay.destination" aria-hidden="true" />
      <div class="veil-card">
        <h1>{{ overlay.title }}</h1>
        <p v-if="overlay.sub">{{ overlay.sub }}</p>
      </div>
    </div>
  </Transition>
  <HelpModal v-if="help" />
</template>

<style scoped>
.stage {
  position: absolute;
  inset: 0;
}
.shade {
  position: absolute;
  inset: 0;
  pointer-events: none;
  background:
    radial-gradient(ellipse at 50% 40%, transparent 30%, rgba(8, 6, 14, 0.6) 100%),
    linear-gradient(180deg, rgba(8, 6, 14, 0.3), transparent 30%, transparent 68%, rgba(8, 6, 14, 0.55));
}
.toasts {
  position: fixed;
  z-index: 40;
  top: 3.4rem;
  left: 50%;
  transform: translateX(-50%);
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 0.3rem;
  width: max-content;
  max-width: min(34rem, 92vw);
  pointer-events: none;
}
.toast {
  padding: 0.3rem 0.8rem;
  border: 1px solid var(--line-hi);
  border-radius: 8px;
  background: rgba(20, 16, 30, 0.93);
  font-size: 0.9rem;
  text-align: center;
  box-shadow: 0 6px 18px rgba(0, 0, 0, 0.4);
  animation: rise-in 0.25s ease-out;
}
.toast.good {
  border-color: #3f7a4a;
  color: #b9f0c0;
}
.toast.bad {
  border-color: #8a2f3a;
  color: #ffb3b8;
}
.toast.skill {
  border-color: #6a4a9a;
  color: #dcc6ff;
}
.toast-leave-active {
  transition: opacity 0.3s ease;
}
.toast-leave-to {
  opacity: 0;
}

.veil {
  position: fixed;
  inset: 0;
  z-index: 60;
  display: grid;
  place-items: center;
  text-align: center;
  background: radial-gradient(ellipse at 50% 50%, #1a1428, #08060d 70%);
}
.veil.tone-gold {
  background: radial-gradient(ellipse at 50% 50%, #3a2a12, #0d0906 70%);
}
.veil.tone-red {
  background: radial-gradient(ellipse at 50% 50%, #4a0f16, #12050a 70%);
}
.veil.tone-light {
  background: radial-gradient(ellipse at 50% 50%, #fff6dc, #d9c7a0 75%);
  color: #3a2a14;
}
.veil-enter-active {
  transition: opacity 0.45s ease;
}
.veil-leave-active {
  transition: opacity 0.5s ease;
}
.veil-enter-from,
.veil-leave-to {
  opacity: 0;
}
.veil-card {
  display: grid;
  gap: 0.6rem;
  justify-items: center;
  animation: veil-rise 0.7s ease-out both;
}
.veil-card::before,
.veil-card::after {
  content: '';
  width: 12rem;
  height: 1px;
  background: linear-gradient(90deg, transparent, currentColor, transparent);
  opacity: 0.7;
}
.veil-card h1 {
  margin-right: -0.28em;
  color: var(--gold);
  font-size: clamp(1.8rem, 5vw, 3rem);
  font-weight: 700;
  letter-spacing: 0.28em;
}
.tone-dark .veil-card h1 {
  color: #e8e2d6;
}
.tone-red .veil-card h1 {
  color: #ff6b74;
}
.tone-light .veil-card h1 {
  color: #4a2e10;
}
.veil-card p {
  font-size: 1rem;
  letter-spacing: 0.12em;
  opacity: 0.8;
}
@keyframes veil-rise {
  from {
    opacity: 0;
    transform: translateY(12px);
  }
}
@media(max-width:640px) {
  .stage:has(.battle) ~ .toasts { top: 6rem; }
  .stage:has(.battle) ~ .toasts .toast { font-size:.8rem; }
  .stage:has(.battle) ~ .toasts .toast:not(:last-child) { display:none; }
}

.veil { overflow:hidden; isolation:isolate; }
.vista {
  position:absolute; inset:0; z-index:-1; opacity:.52;
  background:url('./art/world.webp') center top / max(100vw,200dvh) auto no-repeat;
  mask-image:linear-gradient(transparent,#000 26%,#0005 50%,#000 76%,transparent);
}
.vista.mist_forest { background-position:center bottom; }
.vista.old_mine { background:url('./art/mine.webp') center / cover; }
.tone-light .vista { opacity:.18; }
.veil-card { max-width:92vw; text-shadow:0 2px 8px #09070a; }
.tone-light .veil-card { text-shadow:none; }
.veil-card::before { height:1.7rem; width:14rem; background:url('./art/crest.svg') center/contain no-repeat; opacity:1; }
@media(prefers-reduced-motion:no-preference) {
  .vista { animation: vista-in 2.6s cubic-bezier(.18,.66,.3,1) both; }
  .veil-card::after { animation: rule-in .72s ease-out both; }
  @keyframes vista-in { from { transform:scale(1.14) translateY(2%); } to { transform:scale(1.025); } }
  @keyframes rule-in { from { scale:0 1; } }
}
@media(prefers-reduced-motion:reduce) {
  .veil-card { animation:none; }
  .veil-enter-active,.veil-leave-active { transition-duration:.12s; }
}

</style>
