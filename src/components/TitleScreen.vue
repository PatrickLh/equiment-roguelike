<script setup lang="ts">
import { computed, ref } from 'vue'
import { DUNGEONS } from '../core/data'
import { useController } from '../ui/use'
import UtilBar from './UtilBar.vue'

const c = useController()
const { hasSave } = c
const confirming = ref(false)

const saveLine = computed(() => {
  const st = c.state.value
  const run = st.run
  if (run && run.status === 'active') return `远征进行中：${DUNGEONS[run.dungeon]?.name ?? ''} · 推进 ${run.steps} / ${run.route.layers.length} 站`
  return `铁匠村 · 锻造等级 ${st.village.smithing.level} · 金币 ${st.village.gold}`
})

function move(event: KeyboardEvent, direction: number) {
  const buttons = Array.from((event.currentTarget as HTMLElement).querySelectorAll('button'))
  const index = buttons.indexOf(event.target as HTMLButtonElement)
  buttons[(index + direction + buttons.length) % buttons.length].focus()
}

// A new game replaces the save, so with one present it takes a second click.
function newGame(): void {
  if (hasSave.value && !confirming.value) {
    confirming.value = true
    return
  }
  c.startNew()
}
</script>

<template>
  <div class="title">
    <section class="intro">
      <div class="wordmark"><h1 class="logo">余烬与迷雾</h1>
      <p class="latin">EMBER &amp; MIST</p></div>

      <nav class="menu" aria-label="标题菜单" @keydown.up.prevent="move($event,-1)" @keydown.down.prevent="move($event,1)">
        <button v-if="hasSave" class="btn primary lg entry" @click="c.continueGame()">
          <span>继续游戏</span>
        </button>
        <button class="btn lg entry" :class="{ danger: confirming }" @click="newGame">
          <span>{{ confirming ? '再点一次，覆盖现有存档' : '新的游戏' }}</span>
        </button>
        <button v-if="confirming" class="btn ghost" @click="confirming = false">取消</button>
        <button class="btn lg entry" @click="c.openSystem('keys')"><span>操作说明</span></button>
      </nav>
    </section>
    <footer class="foot">
      <span v-if="hasSave" class="save-line">{{ saveLine }}</span>
      <span v-else>自动存档</span>
      <UtilBar />
    </footer>
  </div>
</template>

<style scoped>
.title { position:absolute; inset:0; background:radial-gradient(ellipse at 50% 40%,transparent 5%,#150c0e45 48%,#080609cf),linear-gradient(#0a060b66,transparent 45%,#0907098a); }
.intro { height: 100%; display:flex; flex-direction:column; justify-content:space-evenly; align-items:center; padding-bottom:5vh; }
.wordmark { text-align:center; color:#fff5d9; text-shadow:0 3px 8px #080714,0 0 30px #e5c08880; }
.logo { font: 400 clamp(2.5rem,min(7.8vw,13vh),9rem)/1.35 var(--display); letter-spacing:.08em; }
.latin { font: 1rem Georgia,serif; letter-spacing:.58em; padding-left:.58em; }
.wordmark::after { content:''; display:block; height:1rem; margin:.7rem auto 0; width:80%; background:var(--needle); }
.menu { display:grid; gap:.35rem; min-width:min(23rem,90vw); }
.menu .entry { display:grid; gap:.12em; font: 1.18rem var(--font); letter-spacing:.16em; color:var(--text); text-shadow:0 2px 4px black; border:0; border-block:1px solid transparent; background:linear-gradient(90deg,transparent,#090b17a6 24% 76%,transparent); box-shadow:none; }
.save-line { font:1rem var(--display); }
.menu .entry:not(.danger):is(:hover,:focus-visible), .menu:not(:has(button:hover,button:focus-visible)) .entry:first-child { color:var(--ink); text-shadow:none; background:linear-gradient(90deg,transparent,#f3eedc 18% 82%,transparent); border-block:1px solid transparent; border-image:linear-gradient(90deg,transparent,#ffe4a3,transparent) 1; }
.menu .entry.danger { color:#ffc1b5; background:#3f101acc; }
.foot { position:absolute; inset:auto 3% 2%; display:flex; align-items:center; justify-content:space-between; gap:.6rem; font-size:.85rem; }
@media(max-width:760px) { .intro { width:100%; justify-content:space-around; gap:0; padding:5vh 0; } .title { background:linear-gradient(#0a0b2288,transparent 50%,#090814bf); } }
@media(max-height:500px) { .intro { width:100%; flex-direction:row; padding:0; gap:1rem; } .menu { min-width:0; } .logo { font-size:5vw; } .latin { font-size:.7rem; } }
</style>
