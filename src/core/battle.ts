// Card battle rules, 月圆之夜 style. The route map and everything the
// village does stay exactly as in the movement mode; only the way violence is
// resolved changes: entering a combat node freezes the route and starts a
// battle of energy, hands and a cycling deck.
//
// The numbers all come from the same content the grid mode uses: monster stats
// and drops from monsters.json, skill multipliers from skills.json, and the
// player's stats from the worn equipment, so crafting still drives every card.
import { MONSTERS, SKILLS } from './data'
import { damageBounds, skillMult } from './formulas'
import { type PlayerView, elementMultiplier, mitigatedDamage, hitMonster, hitPlayer, playerView, tickPlayer } from './combat'
import type { Ctx } from './ctx'
import { spawnMonster } from './route'
import type { BattleCard, BattleState, Intent, Monster, SkillEffect } from './types'
import { availableActives } from './village'

export const MAX_ENERGY = 3
export const HAND_SIZE = 5
export const BASIC_COPIES = 4
export const SKILL_COPIES = 3
// How many enemies may stand in one battle. The boss fight allows one extra.
export const MAX_ENEMIES = 3
export const MAX_BOSS_ENEMIES = 4
export const BLOCK_BASE = 4
export const BLOCK_PER_DEF = 0.5
// Basic strikes land at three quarters of the grid mode's bump attack: three
// energy a turn would otherwise triple the player's damage output.
export const STRIKE_MULT = 0.75

export interface CardView {
  uid: number
  id: string
  name: string
  cost: number
  desc: string
  icon: string
  kind: 'basic' | 'skill'
  // Single-target cards need an enemy picked when more than one stands.
  targeted: boolean
  hits: 'one' | 'all'
}

export function blockGain(def: number): number {
  return BLOCK_BASE + Math.round(def * BLOCK_PER_DEF)
}

// The deck a run fights with: basic strikes and blocks plus three copies of
// every enabled active skill. Skills that are merely worn but not enabled do
// not enter the deck, exactly like the hotkeys of the movement mode.
export function buildDeck(c: Ctx): BattleCard[] {
  const v = c.st.village
  const deck: BattleCard[] = []
  const add = (id: string, level: number): void => {
    for (let i = 0; i < (id === 'strike' || id === 'defend' ? BASIC_COPIES : SKILL_COPIES); i++) {
      deck.push({ uid: c.st.nextUid++, id, level })
    }
  }
  add('strike', 1)
  add('defend', 1)
  for (const uid of v.enabled) {
    const inst = availableActives(v).find((s) => s.uid === uid)
    if (inst && SKILLS[inst.id]?.effect) add(inst.id, inst.level)
  }
  return deck
}

// A card's cost follows the skill's old cooldown: quick skills stay cheap,
// heavy ones cost the whole turn's energy.
function cardCost(id: string, traits: Set<string>): number {
  if (id === 'strike' || id === 'defend') return 1
  if (id === 'armor_pierce' && traits.has('pierce_cd')) return 0
  const def = SKILLS[id]
  return (def?.cooldown ?? 3) >= 4 ? 2 : 1
}

function cardDesc(card: BattleCard, view: ReturnType<typeof playerView>): string {
  const traits = view.traits
  if (card.id === 'strike') {
    const lines = [`造成 ${Math.round(STRIKE_MULT * 100)}% 攻击力的物理伤害。`]
    if (traits.has('burn_on_hit')) lines.push('炽刃：点燃敌人 3 回合。')
    if (traits.has('knockback')) lines.push('冲击：20% 几率使敌人眩晕 1 回合。')
    return lines.join('\n')
  }
  if (card.id === 'defend') {
    return `获得 ${blockGain(view.stats.def)} 点格挡，抵消本回合受到的伤害。`
  }
  const def = SKILLS[card.id]
  const e = def?.effect
  if (!e) return ''
  const mult = skillMult(e.mult, card.level).toFixed(2)
  const lines: string[] = []
  const who = e.type === 'around' || (e.type === 'line' && !e.firstOnly) ? '所有敌人' : '一名敌人'
  const elem = e.element === 'fire' ? '火焰' : e.element === 'lightning' ? '雷电' : '物理'
  lines.push(`对${who}造成 ${mult}× ${elem}伤害。`)
  if ('ignoreDef' in e && e.ignoreDef) lines.push('无视防御。')
  if (e.type === 'adjacent' && e.knockback) lines.push('击退改为眩晕 1 回合。')
  if (e.type === 'around' && e.stun) lines.push(`使其眩晕 ${e.stun + Math.floor((card.level - 1) / 2)} 回合。`)
  if (e.type === 'around' && e.burn) lines.push(`点燃 ${e.burn + card.level - 1} 回合。`)
  if (card.id === 'fireball' && traits.has('ignite_ground')) lines.push('余烬：额外点燃所有敌人 3 回合。')
  if (card.id === 'lightning' && traits.has('chain')) lines.push('连锁：同时击中另一名敌人（60% 伤害）。')
  if (card.id === 'armor_pierce' && traits.has('pierce_cd')) lines.push('连贯：本牌不消耗能量。')
  return lines.join('\n')
}

export function cardView(card: BattleCard, view: ReturnType<typeof playerView>): CardView {
  const def = SKILLS[card.id]
  const e = def?.effect
  const hits: 'one' | 'all' = e ? (e.type === 'around' || (e.type === 'line' && !e.firstOnly) ? 'all' : 'one') : 'one'
  return {
    uid: card.uid,
    id: card.id,
    name: card.id === 'strike' ? '打击' : card.id === 'defend' ? '格挡' : (def?.name ?? card.id),
    cost: cardCost(card.id, view.traits),
    desc: cardDesc(card, view),
    icon: card.id,
    kind: card.id === 'strike' || card.id === 'defend' ? 'basic' : 'skill',
    targeted: card.id !== 'defend' && hits === 'one',
    hits,
  }
}

// ---------- intents ----------

// The damage a telegraphed attack would do right now, before block. Shown as a
// range because the roll inside damageRoll varies ±15%.
export function intentDamage(def: number, m: Monster, intent: Intent): { min: number; max: number } | null {
  if (intent.kind !== 'attack' && intent.kind !== 'sweep') return null
  return damageBounds(m.atk, def, intent.mult ?? (intent.kind === 'sweep' ? 1.5 : 1))
}

// Direct attacks only, assuming no dodges. A previous hit can activate last stand.
export function incomingDamage(view: PlayerView, foes: Monster[], hp: number, block: number) {
  let min = 0
  let max = 0
  for (const foe of foes) {
    if (foe.stun > 0 || foe.hp <= (foe.burn > 0 ? 3 : 0)) continue
    const hit = intentDamage(view.stats.def, foe, foe.intent ?? { kind: 'attack' })
    if (!hit) continue
    const low = mitigatedDamage(view, hp - Math.max(0, max - block), hit.min)
    const high = mitigatedDamage(view, hp - Math.max(0, min - block), hit.max)
    min += low
    max += high
  }
  return { min: Math.max(0, min - block), max: Math.max(0, max - block) }
}

export function directDamage(view: PlayerView, card: BattleCard, foe: Monster) {
  const effect = SKILLS[card.id]?.effect
  if (!effect && card.id !== 'strike') return null
  const mult = effect ? skillMult(effect.mult, card.level) : STRIKE_MULT
  const def = effect && 'ignoreDef' in effect && effect.ignoreDef ? 0 : foe.def
  return damageBounds(view.stats.atk, def, mult * elementMultiplier(view, effect?.element ?? 'physical'))
}

// What this monster will do in the coming enemy phase. The player sees the
// intent before playing a single card, so attacks can be planned around.
export function rollIntent(c: Ctx, m: Monster): Intent {
  const run = c.st.run!
  const def = MONSTERS[m.id]
  if (m.stun > 0) return { kind: 'idle' }
  if (m.charge) return { kind: 'sweep', mult: def?.aoe?.mult ?? 1.5 }
  if (def?.slow && m.timer % 2 === 1) return { kind: 'idle' }
  if (def?.summon && (m.timer + 1) % def.summon.every === 0) {
    const alive = run.monsters.filter((x) => x.hp > 0 && x.id === def.summon!.id).length
    if (alive < def.summon.max && (run.battle?.enemies.length ?? 0) < MAX_BOSS_ENEMIES) {
      return { kind: 'summon' }
    }
  }
  if (def?.aoe && (m.timer + 1) % def.aoe.every === 0) return { kind: 'charge' }
  return { kind: 'attack', mult: 1 }
}

// ---------- battle state ----------

export function enemiesOf(run: NonNullable<Ctx['st']['run']>): Monster[] {
  const b = run.battle
  if (!b) return []
  return b.enemies
    .map((uid) => run.monsters.find((m) => m.uid === uid && m.hp > 0))
    .filter((m): m is Monster => !!m)
}

// Refills the hand, reshuffling the discard pile when the deck runs dry.
export function drawHand(c: Ctx): void {
  const b = c.st.run!.battle!
  while (b.hand.length < HAND_SIZE) {
    if (!b.draw.length) {
      if (!b.discard.length) return
      c.rng.shuffle(b.discard)
      b.draw = b.discard
      b.discard = []
    }
    b.hand.push(b.draw.shift()!)
  }
}

// The battle begins with the node's whole party: without a map there is no
// pulling packs apart, so the encounter is rolled when the route is built.
export function initBattle(c: Ctx, uids: number[], from: BattleState['from']): BattleState {
  const run = c.st.run!
  const deck = buildDeck(c)
  c.rng.shuffle(deck)
  const b: BattleState = {
    enemies: uids,
    from,
    round: 1,
    energy: MAX_ENERGY,
    maxEnergy: MAX_ENERGY,
    block: 0,
    hand: [],
    draw: deck,
    discard: [],
  }
  run.battle = b
  for (const m of enemiesOf(run)) {
    m.intent = rollIntent(c, m)
  }
  drawHand(c)
  return b
}

// ---------- playing cards ----------

// Applies one card. Deaths are reaped by the caller (run.ts), which owns the
// drop and victory rules.
export function applyCard(c: Ctx, card: BattleCard, target: Monster | null): void {
  const run = c.st.run!
  const b = run.battle!
  const view = playerView(c)
  const traits = view.traits
  const foes = enemiesOf(run)
  const e: SkillEffect | undefined = SKILLS[card.id]?.effect

  const cost = cardCost(card.id, traits)
  c.emit({ t: 'card', uid: card.uid, id: card.id, target: card.id === 'defend' ? undefined : target?.uid, cost })
  if (card.id === 'defend') {
    const amount = blockGain(view.stats.def)
    b.block += amount
    c.emit({ t: 'block', amount })
    c.note(`举起盾牌，格挡 +${amount}。`)
    return
  }

  if (card.id === 'strike') {
    if (target) {
      hitMonster(c, target, STRIKE_MULT, 'physical')
      if (target.hp > 0 && traits.has('knockback') && c.rng.chance(0.2)) target.stun = Math.max(target.stun, 1)
      if (target.hp > 0 && traits.has('burn_on_hit')) target.burn = Math.max(target.burn, 3)
    }
    return
  }

  if (!e) return
  c.note(`打出 ${SKILLS[card.id]?.name ?? card.id}！`, 'skill')

  const mult = skillMult(e.mult, card.level)
  const all = e.type === 'around' || (e.type === 'line' && !e.firstOnly)

  if (!all) {
    // Single target: heavy slash, lightning and their kin hit one enemy.
    const first = target ?? foes[0]
    if (!first) return
    hitMonster(c, first, mult, e.element, { ignoreDef: 'ignoreDef' in e && !!e.ignoreDef })
    if (first.hp > 0 && e.type === 'adjacent' && e.knockback) first.stun = Math.max(first.stun, 1)
    if (card.id === 'lightning' && traits.has('chain')) {
      const second = foes.find((m) => m !== first)
      if (second) {
        c.emit({ t: 'status', text: '连锁', color: 0x4ad0ff, uid: second.uid })
        hitMonster(c, second, mult * 0.6, e.element)
      }
    }
    return
  }

  // Fireball, the pierce and the sweeps hit every enemy standing in the battle.
  for (const m of foes) {
    hitMonster(c, m, mult, e.element, { ignoreDef: 'ignoreDef' in e && !!e.ignoreDef })
    if (m.hp <= 0) continue
    if (e.type === 'around') {
      if (e.stun) m.stun = Math.max(m.stun, e.stun + Math.floor((card.level - 1) / 2))
      if (e.burn) m.burn = Math.max(m.burn, e.burn + card.level - 1)
    }
  }
  if (card.id === 'fireball' && traits.has('ignite_ground')) {
    for (const m of foes) if (m.hp > 0) m.burn = Math.max(m.burn, 3)
  }
}

// ---------- the enemy phase ----------

function summonInBattle(c: Ctx, m: Monster): void {
  const run = c.st.run!
  const def = MONSTERS[m.id]
  const s = def?.summon
  if (!s) return
  if ((run.battle?.enemies.length ?? 0) >= MAX_BOSS_ENEMIES) return
  const minion = spawnMonster(1, c.st.nextUid++, s.id)
  minion.intent = { kind: 'idle' }
  run.monsters.push(minion)
  run.battle?.enemies.push(minion.uid)
  c.emit({ t: 'status', text: '召唤', color: 0xb877ff, uid: minion.uid })
  c.note(`${def?.name}召唤出了${MONSTERS[s.id]?.name}！`, 'bad')
}

// Every living enemy acts on the intent it telegraphed. The caller (run.ts)
// reaps the dead and routes a fallen player to the death flow.
export function enemyPhase(c: Ctx): void {
  const run = c.st.run!

  // Burning enemies tick first, mirroring the burning ground of the grid mode.
  for (const m of enemiesOf(run)) {
    if (m.burn > 0) {
      m.burn--
      m.hp -= 3
      c.emit({ t: 'hit', amount: 3, player: false, elem: 'fire', uid: m.uid })
    }
  }

  for (const m of [...enemiesOf(run)]) {
    if (m.hp <= 0) continue
    const intent = m.intent ?? { kind: 'attack' as const, mult: 1 }
    if (m.stun > 0) {
      m.stun--
      c.note(`${MONSTERS[m.id]?.name}被缠住了，动弹不得。`)
      continue
    }
    m.timer++
    if (intent.kind === 'attack') {
      hitPlayer(c, m, intent.mult ?? 1)
    } else if (intent.kind === 'sweep') {
      c.emit({ t: 'flash', color: 0xff5533 })
      c.emit({ t: 'shake', power: 6 })
      hitPlayer(c, m, intent.mult ?? 1.5)
      c.note(`${MONSTERS[m.id]?.name}横扫过来！`, 'bad')
    } else if (intent.kind === 'charge') {
      m.charge = true
      c.emit({ t: 'status', text: '蓄力', color: 0xff5533, uid: m.uid })
      c.note(`${MONSTERS[m.id]?.name}开始蓄力，下一回合会横扫！`, 'bad')
    } else if (intent.kind === 'summon') {
      summonInBattle(c, m)
    }
  }

  // Player poison and burn tick per battle round while the fight lasts, and
  // like the grid mode they never kill outright.
  const p = run.player
  if (p.poison > 0) {
    p.poison--
    tickPlayer(c, 1)
  }
  if (p.burn > 0) {
    p.burn--
    tickPlayer(c, 2)
  }
}

// Prepares the next player round: block fades, energy refills, intents re-roll.
export function nextRound(c: Ctx): void {
  const run = c.st.run!
  const b = run.battle!
  b.round++
  b.energy = b.maxEnergy
  b.block = 0
  b.discard.push(...b.hand)
  b.hand = []
  drawHand(c)
  for (const m of enemiesOf(run)) m.intent = rollIntent(c, m)
}
