<script setup lang="ts">
import { useController } from '../ui/use'

const c = useController()
const { muted } = c
</script>

<template>
  <div class="util">
    <button
      class="btn icon ghost"
      :aria-label="muted ? '开启声音' : '关闭声音'"
      :title="muted ? '开启声音' : '关闭声音'"
      @click="c.toggleMute()"
    >
      <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">
        <path d="M4 9h4l5-4v14l-5-4H4z" fill="currentColor" />
        <path
          v-if="!muted"
          d="M16 8.5a5 5 0 0 1 0 7M18.5 6a8.5 8.5 0 0 1 0 12"
          fill="none"
          stroke="currentColor"
          stroke-width="2"
          stroke-linecap="round"
        />
        <path v-else d="M16.5 9.5l5 5M21.5 9.5l-5 5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" />
      </svg>
    </button>
    <button class="btn icon ghost" aria-label="操作说明" title="操作说明" @click="c.help.value = true">?</button>
  </div>
</template>

<style scoped>
.util {
  display: flex;
  gap: 0.2rem;
  color: var(--muted);
}
.util .btn:hover:not(:disabled) {
  color: var(--gold);
}
</style>
