<script setup lang="ts">
import { ref } from 'vue'
import { defaultLevels, type Channel } from '../audio/sfx'
import { useController } from '../ui/use'

const c = useController()
const { muted, levels } = c
const mixer = ref<HTMLDialogElement | null>(null)
const channels: { id: Channel; label: string }[] = [
  { id: 'music', label: '背景音乐' }, { id: 'effects', label: '操作音效' }, { id: 'ambience', label: '环境声' },
]
function reset(): void {
  for (const { id } of channels) c.setLevel(id, defaultLevels[id])
}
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
    <button class="btn icon ghost mix-open" aria-label="声音设置" title="声音设置" @click="mixer?.showModal()">
      <svg width="18" height="18" viewBox="0 0 18 18" fill="currentColor" aria-hidden="true">
        <path d="M1 3h16v1H1zM1 9h16v1H1zM1 15h16v1H1zM4 1h3v5H4zM11 7h3v5h-3zM6 13h3v5H6z" />
      </svg>
    </button>
    <Teleport to="body">
      <dialog ref="mixer" class="panel mixer" aria-label="声音设置" @keydown.stop @click.self="mixer?.close()">
        <section>
          <header><h2>声音设置</h2><button class="btn" :aria-pressed="muted" @click="c.toggleMute()">{{ muted ? '取消静音' : '全部静音' }}</button></header>
          <p v-if="muted" class="gold">已静音，音量调整仍会保存。</p>
          <label v-for="ch in channels" :key="ch.id">
            <span>{{ ch.label }}</span><b>{{ levels[ch.id] }}%</b>
            <input type="range" min="0" max="100" :name="ch.id" :aria-label="ch.label" :value="levels[ch.id]"
              @input="c.setLevel(ch.id, ($event.target as HTMLInputElement).valueAsNumber)"
              @change="ch.id === 'effects' && c.audio.play('pickup')">
          </label>
          <footer><button class="btn" @click="reset">恢复默认音量</button><button class="btn primary" @click="mixer?.close()">完成</button></footer>
        </section>
      </dialog>
    </Teleport>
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
.mixer {
  margin: auto;
  padding: 0;
  width: min(340px, 92vw);
  max-height: 92dvh;
  color: var(--text);
  border: 2px solid #976b38;
  background: var(--glass);
}
.mixer::backdrop { background: #07061175; backdrop-filter: blur(2px); }
.mixer section { display: grid; gap: 10px; padding: 16px; }
.mixer header, .mixer footer { display: flex; justify-content: space-between; align-items: center; }
.mixer h2, .mixer b { color: var(--gold-hi); }
.mixer label { display: grid; grid-template-columns: 1fr auto; align-items: center; }
.mixer input { grid-column: 1 / -1; width: 100%; height: 36px; accent-color: var(--gold); cursor: pointer; }
.mixer .btn { min-height: 40px; }
@media (max-width: 420px) {
  .util { gap: 0; }
  .util .btn.icon { min-width: 32px; width: 32px; }
}
</style>
