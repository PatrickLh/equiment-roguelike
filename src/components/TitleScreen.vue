<script setup lang="ts">
import { computed, ref } from 'vue'
import { DUNGEONS } from '../core/data'
import { heroIcon, monsterIcon } from '../ui/icons'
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
const hero = computed(() => heroIcon('down', c.look.value.armor, c.look.value.helmet))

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
      <p class="kicker">打造 · 远征 · 带回材料 · 更强的装备</p>
      <h1 class="logo">余烬与迷雾</h1>
      <p class="latin">EMBER &amp; MIST</p>
      <p class="mode-chip">卡牌战斗 · 节点远征版（对照组见 glm / glm-v1 目录）</p>
      <nav class="menu">
        <button v-if="hasSave" class="btn primary lg entry" @click="c.continueGame()">
          <span>继续游戏</span>
          <small>{{ saveLine }}</small>
        </button>
        <button class="btn lg entry" :class="{ danger: confirming }" @click="newGame">
          <span>{{ confirming ? '再点一次，覆盖现有存档' : '新的游戏' }}</span>
        </button>
        <button v-if="confirming" class="btn ghost" @click="confirming = false">取消</button>
        <button class="btn lg entry" @click="c.help.value = true"><span>操作说明</span></button>
      </nav>
    </section>
    <section class="scene">
      <img class="px mate left" :src="monsterIcon('slime')" alt="">
      <div class="halo"><img class="px hero" :src="hero" alt=""></div>
      <img class="px mate right" :src="monsterIcon('beast')" alt="">
    </section>
    <footer class="foot">
      <span>原型 v0.1 · 自动存档</span>
      <UtilBar />
    </footer>
  </div>
</template>

<style scoped>
.title {
  position: absolute;
  inset: 0;
  display: grid;
  grid-template-columns: minmax(0, 1.05fr) minmax(0, 1fr);
}
.intro {
  display: flex;
  flex-direction: column;
  justify-content: center;
  gap: 0.4rem;
  height: 100%;
  padding: 3vh 4vw;
  background: linear-gradient(90deg, rgba(8, 6, 14, 0.82), rgba(8, 6, 14, 0.4) 78%, transparent);
}
.kicker {
  color: var(--muted);
  font-size: 0.85rem;
  letter-spacing: 0.18em;
}
.logo {
  color: #f6dfae;
  font-size: clamp(2.6rem, 7.5vw, 5rem);
  font-weight: 800;
  letter-spacing: 0.16em;
  line-height: 1.15;
  margin-right: -0.16em;
  text-shadow:
    0 0 26px rgba(255, 170, 60, 0.45),
    0 3px 0 #6b3d10,
    0 8px 20px rgba(0, 0, 0, 0.6);
}
.latin {
  color: var(--gold);
  font-size: 0.85rem;
  letter-spacing: 0.55em;
}
.mode-chip {
  margin-top: 0.35rem;
  padding: 0.2rem 0.7rem;
  border: 1px solid #6e5a2c;
  border-radius: 99px;
  background: rgba(46, 34, 12, 0.6);
  color: #ffd9a0;
  font-size: 0.78rem;
  letter-spacing: 0.08em;
  width: fit-content;
}
.menu {
  display: grid;
  gap: 0.55rem;
  justify-items: start;
  margin-top: 1.3rem;
}
.entry {
  display: grid;
  justify-items: start;
  min-width: 14rem;
  text-align: left;
}
.entry small {
  font-size: 0.78rem;
  font-weight: 400;
  opacity: 0.85;
}

.scene {
  position: relative;
  height: 100%;
}
.halo {
  position: absolute;
  left: 50%;
  bottom: 11%;
  display: grid;
  place-items: end center;
  width: 13rem;
  height: 12rem;
  transform: translateX(-50%);
  background: radial-gradient(ellipse at 50% 100%, rgba(255, 150, 60, 0.4), transparent 66%);
}
.hero {
  width: 10rem;
  height: 10rem;
  filter: drop-shadow(0 8px 8px rgba(0, 0, 0, 0.55));
  animation: bob 1.7s ease-in-out infinite;
}
.mate {
  position: absolute;
  bottom: 10%;
  width: 4rem;
  height: 4rem;
  opacity: 0.92;
  filter: drop-shadow(0 4px 4px rgba(0, 0, 0, 0.5));
}
.mate.left {
  left: 13%;
}
.mate.right {
  right: 12%;
}
.foot {
  position: absolute;
  left: 1rem;
  right: 1rem;
  bottom: 0.5rem;
  display: flex;
  align-items: center;
  justify-content: space-between;
  color: var(--dim);
  font-size: 0.8rem;
}

@media (max-width: 760px) {
  .title {
    grid-template-columns: minmax(0, 1.5fr) minmax(0, 1fr);
  }
  .logo {
    font-size: clamp(2rem, 9vw, 3rem);
  }
  .halo {
    width: 8rem;
    height: 8rem;
  }
  .hero {
    width: 6.5rem;
    height: 6.5rem;
  }
  .mate {
    width: 3rem;
    height: 3rem;
  }
}
</style>
