<script setup lang="ts">
import { uiIcon } from '../ui/icons'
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
  ['意图', '敌人头顶的气泡预告它下回合的行动和伤害。格挡能抵消一次攻击，回合开始时清零。'],
  ['战斗节点', '敌人都来自当前副本，数量 1 到 3 名，越往上越强。精英节点必掉图纸。'],
  ['事件节点', '问号节点到了才知道是什么：篝火（恢复生命并解毒火）、行商（买补给）或散落的物资（金币与材料）。'],
  ['宝箱节点', '金币、材料，可能有图纸、药水或回程券。'],
  ['回程券', '节点图上随时可用，带着全部战利品回村。只算撤离，不算通关。战斗中无法使用。'],
  ['阵亡', '打造过的装备永久保留；这次拾取的战利品按格抢救，格数 = 锻造等级 + 腰包加成。'],
  ['图纸', '首通必得一张，其余来自精英怪和宝箱。重复的转成残页，8 张可以换一张。'],
  ['锻造等级', '每张图纸第一次打造给大量经验。等级越高，越容易出技能、多插槽和强词条。'],
  ['技能', '只有身上装备带的主动技能才能启用，最多 4 个；被动技能穿着就生效。启用的技能会变成手牌。'],
  ['品质', '精良 → 高级 → 史诗 → 神话 → 世界 → 唯一。镶上词条和技能会让装备升级品质。'],
]
</script>

<template>
  <div class="help" @click.self="c.help.value = false">
    <div class="panel box scroll">
      <header>
        <h2><img class="px s24" :src="uiIcon('anvil')" alt="">操作说明</h2>
        <button class="btn icon ghost" aria-label="关闭" @click="c.help.value = false">✕</button>
      </header>
      <div class="cols">
        <section class="loop-col">
          <h3 class="section-title">循环</h3>
          <ol class="loop">
            <li><b>打造</b>在铁匠铺用材料打造装备。每次结果都不同，废装可以拆出技能和词条。</li>
            <li><b>出发</b>沿节点路线向上推进，踩上战斗节点打一场卡牌战，最上层击败 Boss 即通关。</li>
            <li><b>带回</b>活着回来带走全部战利品；倒下了只能抢救一部分。</li>
            <li><b>变强</b>更换、镶嵌、拆解，然后挑战下一个副本。</li>
          </ol>
          <h3 class="section-title gap">手机</h3>
          <ul class="bullets">
            <li v-for="line in touch" :key="line">{{ line }}</li>
          </ul>
        </section>
        <section class="keys-col">
          <h3 class="section-title">电脑</h3>
          <table>
            <tbody>
              <tr v-for="[k, v] in keys" :key="k">
                <th>{{ k }}</th>
                <td>{{ v }}</td>
              </tr>
            </tbody>
          </table>
        </section>
        <section class="rules-col">
          <h3 class="section-title">规则</h3>
          <dl class="rules">
            <template v-for="[k, v] in rules" :key="k">
              <dt>{{ k }}</dt>
              <dd>{{ v }}</dd>
            </template>
          </dl>
        </section>
      </div>
    </div>
  </div>
</template>

<style scoped>
.help {
  position: absolute;
  inset: 0;
  z-index: 70;
  display: grid;
  place-items: center;
  padding: 1rem;
  background: #060a155e;
  backdrop-filter: blur(2px);
  animation: fade-in 0.2s ease-out;
}
.box {
  display: grid;
  gap: 0.6rem;
  width: min(64rem, 100%);
  max-height: min(88vh, 46rem);
  padding: 0.8rem 1rem 1rem;
}
header {
  display: flex;
  align-items: center;
  justify-content: space-between;
}
h2 {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  color: var(--gold-hi);
  letter-spacing: 0.12em;
}
.cols {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(18rem, 1fr));
  gap: 1rem;
}
.gap {
  margin-top: 0.6rem;
}
.loop {
  display: grid;
  gap: 0.3rem;
  counter-reset: step;
  font-size: 0.9rem;
}
.loop li {
  display: flex;
  gap: 0.5rem;
  color: var(--muted);
}
.loop b {
  color: var(--text);
}
.loop li::before {
  counter-increment: step;
  content: counter(step);
  flex: none;
  width: 1.2rem;
  height: 1.2rem;
  border: 1px solid var(--line-hi);
  border-radius: 50%;
  color: var(--gold);
  font-size: 0.72rem;
  font-weight: 700;
  line-height: 1.15rem;
  text-align: center;
}
.bullets {
  display: grid;
  gap: 0.25rem;
  color: var(--muted);
  font-size: 0.86rem;
}
table {
  width: 100%;
  border-collapse: collapse;
  font-size: 0.86rem;
}
th {
  padding: 0.2rem 0.6rem 0.2rem 0;
  color: var(--gold);
  font-weight: 700;
  text-align: left;
  vertical-align: top;
  white-space: nowrap;
}
td {
  padding: 0.2rem 0;
  color: var(--muted);
  vertical-align: top;
}
.rules {
  display: grid;
  grid-template-columns: auto 1fr;
  gap: 0.15rem 0.6rem;
  font-size: 0.86rem;
}
dt {
  color: var(--gold);
  font-weight: 700;
  white-space: nowrap;
}
dd {
  color: var(--muted);
}
@keyframes fade-in {
  from {
    opacity: 0;
  }
}
</style>
