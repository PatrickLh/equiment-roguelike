<script setup lang="ts">
defineProps<{ forest?: boolean }>()
</script>

<template>
  <div class="world" :class="{ forest }" aria-hidden="true">
    <i v-for="i in 18" :key="i" :style="{ left: (i * 37 % 97) + '%', top: (42 + i * 17 % 57) + '%', animationDelay: -i * 1.37 + 's' }" />
  </div>
</template>

<style scoped>
.world {
  position: absolute;
  inset: 0;
  overflow: hidden;
  pointer-events: none;
  background: url('../art/world.png') 50% top / max(100vw, 202dvh) auto no-repeat;
  filter: saturate(.82);
}
.forest { background-position: center bottom; }
.world::after {
  content: '';
  position: absolute;
  inset: 0;
  background: radial-gradient(ellipse, transparent 36%, #0c0b1a54 80%, #090917ba),
    linear-gradient(#11142942, transparent 26% 69%, #08091bc2);
}
@media (prefers-reduced-motion: no-preference) {
  i {
    position: absolute;
    width: 3px;
    height: 3px;
    background: #ffe0a0;
    box-shadow: 0 0 6px 2px #ffa642;
    animation: mote 8s linear infinite;
  }
}
@keyframes mote {
  0%, 100% { opacity: 0; }
  30%, 70% { opacity: .8; }
  50% { transform: translate(15px, -40px); }
  100% { transform: translate(-8px, -90px); }
}
</style>
