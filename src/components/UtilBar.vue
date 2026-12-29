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
    <button class="btn icon ghost mix-open" aria-label="声音设置" title="声音设置" @click="c.openSystem('sound')">
      <svg width="18" height="18" viewBox="0 0 18 18" fill="currentColor" aria-hidden="true">
        <path d="M1 3h16v1H1zM1 9h16v1H1zM1 15h16v1H1zM4 1h3v5H4zM11 7h3v5h-3zM6 13h3v5H6z" />
      </svg>
    </button>
    <button class="btn icon ghost" aria-label="操作说明" title="操作说明" @click="c.openSystem('keys')">?</button>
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

@media (max-width: 420px) {
  .util { gap: 0; }
  .util .btn.icon { min-width: 32px; width: 32px; }
}
</style>
