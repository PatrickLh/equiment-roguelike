<script setup lang="ts">
import { ref } from 'vue'
import Backdrop from './Backdrop.vue'
import mineUrl from '../art/mine.webp'

defineProps<{ forest?: boolean; mine?: boolean; combat?: boolean; boss?: boolean }>()
const ready = ref(false)
</script>

<template>
  <div class="world" :class="{ forest, mine, combat, showdown: boss }" aria-hidden="true">
    <Backdrop v-if="mine && !ready" kind="mine" />
    <div class="landscape">
      <img v-if="mine" class="cavern" :class="{ ready }" :src="mineUrl" alt="" @load="ready = true">
      <div class="light" />
      <div class="mist" />
      <div class="rays" />
    </div>
    <div class="dust">
      <i v-for="i in 23" :key="i" :style="{ left: (i * 37 % 97) + '%', top: (28 + i * 17 % 65) + '%', animationDelay: -i * 1.37 + 's' }" />
    </div>
    <div class="near" />
  </div>
</template>

<style scoped>
.world {
  position:absolute; inset:0; contain:strict; pointer-events:none; container-type:size;
  --spark:#ffe0a0; --halo:#ffa642;
}
.landscape {
  position:absolute; left:50%; top:50%; transform:translate(-50%,-50%);
  width:max(100cqw,200cqh); aspect-ratio:2; background:url('../art/world.webp') center top/100% 200%;
  filter:saturate(.88);
}
.forest .landscape { background-position:center bottom; }
.mine { --spark:#d1faff; --halo:#61caff; }
.mine .landscape { background:none; width:max(100cqw,177.78cqh); aspect-ratio:1672/941; }
.cavern { width:100%; height:100%; display:block; opacity:0; }
.cavern.ready { opacity:1; }
.light,.mist,.rays,.world::after,.near,.dust { position:absolute; inset:0; }
.light {
  background:radial-gradient(ellipse 9% 17% at 83.5% 70%,#ffae42a8,transparent),
    radial-gradient(ellipse 5% 10% at 18% 32%,#ffd17991,transparent),
    radial-gradient(ellipse 19% 4% at 62% 88%,#ffb15f61,transparent);
  mix-blend-mode:screen;
}
.mist { background:radial-gradient(ellipse 34% 8% at 49% 43%,#f5d8d138,transparent); }
.forest .mist,.mine .mist {
  background:radial-gradient(ellipse 36% 6% at 60% 57%,#a6ebeb48,transparent),
    radial-gradient(ellipse 28% 5% at 28% 61%,#acf5f225,transparent);
}
.forest .light { background:radial-gradient(ellipse 28% 9% at 57% 71%,#f3dc7a4a,transparent); }
.mine .light {
  background:radial-gradient(ellipse 7% 15% at 93% 48%,#ff9a308c,transparent),
    radial-gradient(ellipse 6% 12% at 9.5% 32%,#ffbb5b80,transparent),
    radial-gradient(ellipse 11% 19% at 73% 42%,#38cdff68,transparent);
}
.forest .rays,.mine .rays {
  background:linear-gradient(118deg,transparent 37%,#fffbd431 38%,transparent 39%,#ffefbd24 42%,transparent 43%,transparent 45%,#ffedbe32 46%,transparent 49%);
  mask-image:linear-gradient(#000,transparent 75%); mix-blend-mode:screen;
}
.mine .rays { filter:hue-rotate(154deg); left:12%; }
.near {
  background:url('../art/fern.webp') center bottom/100% 100% no-repeat;
  top:32%; filter:blur(1.7px) brightness(.63); transform-origin:bottom;
}
.world:not(.forest) .near { top:50%; filter:blur(2px) brightness(.57) sepia(.3); }
.world.mine .near {
  inset:0; background:url('../art/mine.webp') center bottom/cover;
  mask-image:radial-gradient(ellipse 27% 34% at left bottom,#000 40%,transparent 78%),
    radial-gradient(ellipse 34% 38% at right bottom,#000 40%,transparent 77%);
  filter:blur(2px) brightness(.72);
}
.world::after {
  content:''; background:radial-gradient(ellipse, transparent 40%, #0c0b1a50 82%, #090917ad),
    linear-gradient(#11142942, transparent 26% 69%, #08091bb3);
}
@media(max-width:640px) and (min-height:500px) {
  /* The vertical HUD starts halfway down the screen. Keep the arena under the actors. */
  .combat { bottom:34%; }
  .combat::after { background:linear-gradient(#05091970,transparent 40% 60%,#080c1b 98%); }
  .mine .landscape { left:clamp(calc(100% - 88.9cqh),32%,50%); }
  .world.mine .near { background-position:65% bottom; }
  .near { top:48%; }
}
@media(prefers-reduced-motion:no-preference) {
  .light { animation:flicker 3.6s ease-in-out infinite alternate; }
  .mist { animation:drift 17s ease-in-out infinite alternate; }
  .rays { animation:drift 23s ease-in-out infinite alternate-reverse; }
  .world:not(.mine) .near { animation:sway 11s ease-in-out infinite alternate; }
  .dust i {
    position:absolute; width:3px; height:3px; background:var(--spark);
    box-shadow:0 0 6px 2px var(--halo); animation:mote 8s linear infinite;
  }
  .dust i:nth-child(3n) { animation-duration:13s; width:2px; height:2px; }
  .mine .dust i { animation-direction:reverse; }
}
@keyframes flicker { 0%,75% {opacity:.52} 25%,100% {opacity:.94} 45% {opacity:.7} }
@keyframes drift { from { transform:translateX(-3%); opacity:.52 } to { transform:translateX(3%); opacity:1 } }
@keyframes sway { from { transform:scale(1.015) } to { transform:scale(1.045) skewX(.7deg) } }
@keyframes mote {
  0%,100% { opacity:0; }
  30%,70% { opacity:.82; }
  50% { transform:translate(15px,-40px); }
  100% { transform:translate(-8px,-90px); }
}

@media(prefers-reduced-motion:no-preference) {
  .landscape,.near { transition:scale .72s cubic-bezier(.2,.7,.25,1),translate .72s ease-out; }
  .landscape { scale:1.025; }
  .combat .landscape { scale:1.09; translate:-1.1% .6%; }
  .combat .near { scale:1.18; translate:-3% 3%; }
  .combat.showdown .landscape { animation:approach 1.05s ease-out; scale:1.13; }
  @keyframes approach {
    from { scale:1.025; }
    38% { scale:1.16; }
    43% { scale:1.155; translate:-1.1% 1.1%; }
    49% { translate:-1.1% .3%; }
    to { scale:1.13; }
  }
}

</style>
