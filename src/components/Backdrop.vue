<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref } from 'vue'
import { forgeScene, villageScene } from '../view/scene'

const props = withDefaults(defineProps<{ kind?: 'village' | 'forge' }>(), { kind: 'village' })

const el = ref<HTMLCanvasElement | null>(null)
let stop = (): void => {}

onMounted(() => {
  const canvas = el.value!
  const ctx = canvas.getContext('2d')!
  const scene = props.kind === 'forge' ? forgeScene() : villageScene()
  canvas.width = scene.w
  canvas.height = scene.h
  let frame = 0
  let last = 0
  const loop = (now: number): void => {
    frame = requestAnimationFrame(loop)
    // 25 frames a second is plenty for embers and keeps the main thread free for the game.
    if (now - last < 40) return
    last = now
    scene.draw(ctx, now / 1000)
  }
  frame = requestAnimationFrame(loop)
  stop = (): void => cancelAnimationFrame(frame)
})

onBeforeUnmount(stop)
</script>

<template>
  <canvas ref="el" class="backdrop" aria-hidden="true" />
</template>

<style scoped>
.backdrop {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  object-fit: cover;
  image-rendering: pixelated;
  image-rendering: crisp-edges;
}
</style>
