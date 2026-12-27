import { AFFIXES } from './data'
import { smithXpToNext } from './formulas'
import { rarityIndex } from './items'
import { Rng } from './rng'
import type { Ctx } from './ctx'
import type { BlueprintDef, GameState, Item, SkillInst } from './types'

export const MAX_SMITHING_LEVEL = 12
const AFFIX_IDS = Object.keys(AFFIXES)

// Luck is how far a higher smithing level tilts every craft roll.
export function luckOf(level: number): number {
  return Math.min(0.45, (level - 1) * 0.03)
}

// Chance that a craft from a blueprint with a skill pool comes with one.
export function skillChance(level: number): number {
  return Math.min(0.9, 0.35 + luckOf(level))
}

// One craft = one set of rolls. The blueprint fixes what the item is; everything else varies.
export function rollItem(state: GameState, bp: BlueprintDef): Item {
  const rng = new Rng(state.rng)
  const k = luckOf(state.village.smithing.level)
  const t = bp.tier

  const offset = rng.range(-0.1, 0.1 + 0.2 * k)
  const scale = (n: number) => Math.round(n * (1 + offset))
  const base = { atk: scale(bp.base.atk ?? 0), def: scale(bp.base.def ?? 0), hp: scale(bp.base.hp ?? 0) }

  const countWeights =
    t === 1
      ? [Math.max(2, 22 - 40 * k), 46, 24 + 20 * k, 8 + 22 * k]
      : [Math.max(2, 14 - 20 * k), 40, 30 + 18 * k, 16 + 20 * k]
  const count = rng.weighted(countWeights.map((w, i) => [i, w] as [number, number]))
  const strengthWeights =
    t === 1
      ? [Math.max(5, 62 - 40 * k), 30, 8 + 40 * k]
      : [Math.max(5, 38 - 30 * k), 42, 20 + 30 * k]
  const ids = rng.shuffle([...AFFIX_IDS]).slice(0, count)
  const affixes = ids.map((id) => {
    const strength = rng.weighted([
      [1, strengthWeights[0]],
      [2, strengthWeights[1]],
      [3, strengthWeights[2]],
    ])
    return { uid: state.nextUid++, id, strength, value: AFFIXES[id].values[strength - 1] }
  })

  let skill: SkillInst | undefined
  if (bp.skills.length && rng.chance(skillChance(state.village.smithing.level))) {
    let level = 1
    if (rng.chance(0.28 + k)) level = 2
    if (t >= 2 && level === 2 && rng.chance(0.18 + k / 2)) level = 3
    skill = { uid: state.nextUid++, id: rng.pick(bp.skills), level }
  }

  const socketWeights = t === 1 ? [28, 34, 22, 11, 4, 1, 0.3] : [16, 30, 26, 16, 7.5, 3, 1.2]
  const sockets = rng.weighted(socketWeights.map((w, i) => [i, w * (1 + k * i)] as [number, number]))

  const item: Item = {
    uid: state.nextUid++,
    bp: bp.id,
    slot: bp.slot,
    tier: t,
    base,
    offset,
    affixes,
    skill,
    sockets: Array.from({ length: sockets }, () => null),
    rarity: 0,
  }
  item.rarity = rarityIndex(item)
  state.rng = rng.s
  return item
}

// First craft of a blueprint is worth most of the smithing experience it will ever give.
export function craftXp(st: GameState, bp: BlueprintDef): number {
  const first = !st.village.crafted.includes(bp.id)
  return (first ? 25 : 2) * bp.tier
}

export function gainSmithXp(c: Ctx, amount: number): void {
  const s = c.st.village.smithing
  s.xp += amount
  while (s.level < MAX_SMITHING_LEVEL && s.xp >= smithXpToNext(s.level)) {
    s.xp -= smithXpToNext(s.level)
    s.level++
    c.emit({ t: 'smithLevel', level: s.level })
    c.note(`锻造等级提升到 ${s.level}！打造出好结果的概率提高了。`, 'good')
  }
  if (s.level >= MAX_SMITHING_LEVEL) s.xp = Math.min(s.xp, smithXpToNext(s.level) - 1)
}
