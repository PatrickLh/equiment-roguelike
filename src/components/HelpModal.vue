<script setup lang="ts">
import { onMounted, ref } from 'vue'
import { defaultLevels, type Channel } from '../audio/sfx'
import { useController } from '../ui/use'

const c = useController()

const keys: [string, string][] = [
  ['← → / A D', '在可走的节点之间左右切换选择'],
  ['空格 / 回车', '确认：走上选中的节点；战斗中为结束回合'],
  ['1 – 9', '打出对应位置的手牌（能量不够时无法打出）'],
  ['P', '喝药水：战斗中是免费动作，不消耗能量也不结束回合'],
  ['R', '用回程券（节点图上才能用，战斗中无效；会先确认）'],
  ['Esc', '取消选牌目标、节点详情或确认框'],
  ['? / F1', '打开或关闭这份说明'],
]

const touch: string[] = [
  '节点图上：点亮的是下一步能去的节点，点一下看详情，再点「前往」前进。',
  '战斗中：点手牌打出；单击目标牌后点亮敌人选择目标；点「结束回合」让敌人行动。',
  '敌人头顶的气泡是它下一回合的行动预告，先看清再决定攻防。',
  '篝火会恢复生命并清掉毒与火；行商收的是这次远征捡到的金币。',
]

const rules: [string, string][] = [
  ['节点远征', '副本是一条向上的节点路线：战斗、精英、宝箱和事件。每一步选一个相邻节点，走到最上层就是 Boss，击败它即通关。'],
  ['卡牌战斗', '踩上战斗节点即遭遇战：每回合 3 点能量、手牌 5 张，牌库抽空后把弃牌洗回。胜利后路线解冻；被打倒则进入死亡抢救。'],
  ['牌库', '打击×4、格挡×4，加上每个启用的主动技能×3。武器的攻击力决定打击伤害，护甲的防御决定格挡量，技能等级决定技能牌倍率。'],
  ['意图', '敌人头顶的气泡预告它下回合的行动和伤害。格挡可抵消多次攻击，耗尽或下回合开始时清零。'],
  ['战斗节点', '敌人都来自当前副本，数量 1 到 3 名，越往上越强。精英节点必掉图纸。'],
  ['事件节点', '问号节点到了才知道是什么：篝火（恢复生命并解毒火）、行商（买补给）或散落的物资（金币与材料）。'],
  ['宝箱节点', '金币、材料，可能有图纸、药水或回程券。'],
  ['退出副本', '右上角选择退出，可在战斗中放弃远征。无需回程券，本次所得全部丢弃，已使用的补给不返还。'],
  ['回程券', '节点图上随时可用，带着全部战利品回村。只算撤离，不算通关。战斗中无法使用。'],
  ['状态', '眩晕使敌人跳过行动。燃烧的敌人在行动前失去 3 点生命。重复施加同种状态保留较长的剩余时间。'],
  ['阵亡', '打造过的装备永久保留；这次拾取的战利品按格抢救，格数 = 锻造等级 + 腰包加成。'],
  ['图纸', '首通必得一张，其余来自精英怪和宝箱。重复的转成残页，8 张可以换一张。'],
  ['锻造等级', '每张图纸第一次打造给大量经验。等级越高，越容易出技能、多插槽和强词条。'],
  ['技能', '只有身上装备带的主动技能才能启用，最多 4 个；被动技能穿着就生效。启用的技能会变成手牌。'],
  ['品质', '精良 → 高级 → 史诗 → 神话 → 世界 → 唯一。镶上词条和技能会让装备升级品质。'],
]
const { muted, levels } = c

const channels: { id: Channel; label: string }[] = [
  { id: 'music', label: '背景音乐' }, { id: 'effects', label: '操作音效' }, { id: 'ambience', label: '环境声' },
]
function reset(): void {
  for (const { id } of channels) c.setLevel(id, defaultLevels[id])
}

const menu = ref<HTMLDialogElement>()
const page = c.systemPage
const pages = [
  { id:'guide', title:'冒险指南', hint:'查看远征、锻造和装备的基本流程。' },
  { id:'keys', title:'操作说明', hint:'查看键盘快捷键和触屏操作。' },
  { id:'rules', title:'战斗与装备', hint:'查看战斗规则和物品的获取方式。' },
  { id:'sound', title:'声音设置', hint:'拖动滑杆或使用方向键调整音量。' },
] as const
function closeShortcut(e: KeyboardEvent) {
  if (e.key === 'F1' || e.key === '?') {
    e.preventDefault()
    menu.value?.close()
  }
}
function step(direction: number) {
  const i = pages.findIndex(p => p.id === page.value)
  const next = (i + direction + pages.length) % pages.length
  page.value = pages[next].id
  menu.value?.querySelectorAll<HTMLButtonElement>('nav button')[next].focus()
}
onMounted(() => {
  menu.value?.showModal()
  menu.value?.querySelector<HTMLButtonElement>('[aria-current=true]')?.focus()
})
</script>

<template>
  <dialog ref="menu" class="system" :class="{ mixer:page === 'sound' }" aria-label="系统菜单"
    @keydown.stop="closeShortcut" @close="c.help.value = false">
    <div class="book">
      <nav @keydown.up.prevent="step(-1)" @keydown.down.prevent="step(1)">
        <h2>系统</h2>
        <button v-for="entry in pages" :key="entry.id" :aria-current="entry.id === page" @click="page=entry.id">
          {{ entry.title }}
        </button>
      </nav>
      <section :key="page" class="page scroll">
        <template v-if="page === 'sound'">
          <header><span>声音</span><button class="btn" :aria-pressed="muted" @click="c.toggleMute()">{{ muted ? '取消静音' : '全部静音' }}</button></header>

          <label v-for="ch in channels" :key="ch.id">
            <span>{{ ch.label }}</span><b>{{ levels[ch.id] }}%</b>
            <input type="range" min="0" max="100" :name="ch.id" :aria-label="ch.label" :value="levels[ch.id]"
              @input="c.setLevel(ch.id, ($event.target as HTMLInputElement).valueAsNumber)"
              @change="ch.id === 'effects' && c.audio.play('pickup')">
          </label>
        </template>
        <template v-else-if="page === 'guide'">
          <h3>冒险指南</h3>
          <ol class="loop">
            <li><b>打造</b>在铁匠铺用材料打造装备。每次结果都不同，废装可以拆出技能和词条。</li>
            <li><b>出发</b>沿节点路线向上推进，踩上战斗节点打一场卡牌战，最上层击败 Boss 即通关。</li>
            <li><b>带回</b>活着回来带走全部战利品；倒下了只能抢救一部分。</li>
            <li><b>变强</b>更换、镶嵌、拆解，然后挑战下一个副本。</li>
          </ol>
        </template>
        <template v-else-if="page === 'keys'">
          <h3>键盘操作</h3>
          <table>
            <tbody>
              <tr v-for="[k, v] in keys" :key="k">
                <th>{{ k }}</th>
                <td>{{ v }}</td>
              </tr>
            </tbody>
          </table>
          <h3>手机</h3>
          <ul class="bullets">
            <li v-for="line in touch" :key="line">{{ line }}</li>
          </ul>
        </template>
        <template v-else>
          <h3>战斗与装备</h3>
          <dl class="rules">
            <template v-for="[k, v] in rules" :key="k">
              <dt>{{ k }}</dt>
              <dd>{{ v }}</dd>
            </template>
          </dl>
        </template>
      </section>
      <p class="description">{{ page === 'sound' && muted ? '已静音，音量调整仍会保存。' : pages.find(e => e.id === page)?.hint }}</p>
    </div>
    <footer>
      <button v-if="page === 'sound'" class="reset" @click="reset">恢复默认音量</button>
      <button class="primary" @click="menu?.close()">返回</button>
    </footer>
  </dialog>
</template>

<style scoped>
.system { margin:0; padding:0; width:100%; max-width:100%; height:100dvh; max-height:100dvh; border:0; color:var(--text); background:linear-gradient(90deg,#100c0bc7,transparent 65%); font:1.12rem var(--font); }
.system[open] { display:grid; grid-template-rows:minmax(0,1fr) auto; }
.system::backdrop { background:#140e0d73; backdrop-filter:blur(5px); }
.book { min-height:0; display:grid; grid-template-columns:26% minmax(0,1fr); grid-template-rows:minmax(0,1fr) auto; gap:3vh 5%; padding:6vh 5vw 5vh; }
nav { grid-row:1/3; border-left:1px solid var(--line-hi); padding-left:1vw; }
h2 { font:2rem var(--display); margin-bottom:3vh; }
h2::after { content:''; display:block; height:1rem; margin:.3rem 0 0 -3vw; background:var(--needle); }
nav button { display:block; width:100%; text-align:left; min-height:42px; padding:.45rem 1rem; margin-bottom:1.2vh; }
nav button[aria-current=true] { background:var(--path); color:var(--ink); }
button:focus-visible { outline:1px solid var(--gold); outline-offset:1px; }
.page { min-height:0; align-self:start; max-height:100%; background:#161210bd; }
header,label,li,dt,dd,th,td { padding:.7rem 1rem; border-bottom:1px solid var(--line-hi); }
header,label { min-height:clamp(50px,7.4vh,84px); display:grid; align-items:center; grid-template-columns:1fr 4em 48%; }
header button { grid-column:3; justify-self:end; width:48%; min-width:7em; }
header button[aria-pressed=true] { background:var(--selection); color:var(--ink); }
label b { font-weight:400; font-variant-numeric:tabular-nums; }
label:focus-within,header:focus-within { background:linear-gradient(90deg,#fff2,transparent); box-shadow:inset 3px 0 #ede7d7; }
input { width:100%; height:32px; cursor:pointer; accent-color:#eee6d6; }
h3 { font:1.38rem var(--display); padding:.35rem 1rem; color:var(--ink); background:#e3dececa; }
.loop li { display:grid; grid-template-columns:5rem 1fr; }
table { border-collapse:collapse; width:100%; text-align:left; }
.rules { display:grid; grid-template-columns:auto 1fr; }
dt,th,.loop b { white-space:nowrap; color:var(--gold-hi); font:1.17rem var(--font); }
td,dd,li,.description { font:1.28rem/1.6 var(--display); }
.description { border-top:1px solid var(--line-hi); background:#171110a6; padding:.75rem 1rem; min-height:10vh; }
footer { display:flex; min-height:44px; background:#090705da; border-top:1px solid var(--line-hi); padding:0 5vw; }
footer button { min-height:42px; }
footer .primary { margin-left:auto; }
footer .primary::before { content:''; display:inline-block; width:1em; height:1em; margin-right:.5em; background:var(--pointer); vertical-align:middle; }
@media(max-width:720px),(max-height:510px) {
  .book { padding:1rem; gap:.7rem; grid-template-columns:1fr; grid-template-rows:auto minmax(0,1fr) auto; }
  nav { grid-row:1; display:flex; padding:0; border:0; }
  nav button { font-size:.95rem; margin:0; padding:.2rem; text-align:center; }
  nav button[aria-current=true] { background:var(--selection); }
  h2 { display:none; }
  header,label,li,dt,dd,th,td { padding:.5rem; font-size:1rem; }
  label { grid-template-columns:1fr 3.5em 43%; }
  .description { min-height:0; font-size:1.1rem; }
}
@media(prefers-reduced-motion:no-preference) { .page { animation:menu-in 150ms ease-out; } }
</style>
