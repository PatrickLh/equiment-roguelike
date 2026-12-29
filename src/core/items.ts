import { AFFIXES, BLUEPRINTS, SKILLS } from './data'
import { levelStats, skillMult } from './formulas'
import { SLOT_TYPES } from './types'
import type {
  AffixInst,
  Item,
  SkillDef,
  SkillInst,
  SocketContent,
  Stats,
  TraitDef,
  VillageState,
} from './types'

export const RARITY_NAMES = ['精良', '高级', '史诗', '神话', '世界', '唯一']
export const RARITY_COLORS = ['#9aa4ad', '#5cc26a', '#4aa8ff', '#b877ff', '#ffa640', '#ff5f6d']
const RARITY_THRESHOLDS = [0, 3, 7, 12, 18, 25]

// Rarity is derived from what the item actually rolled, never rolled itself.
export function itemScore(item: Item): number {
  let score = 0
  for (const a of item.affixes) score += a.strength
  for (const s of item.sockets) {
    if (!s) continue
    score += 0.5
    score += s.kind === 'affix' ? s.affix.strength : 1.5 * s.skill.level
  }
  if (item.skill) score += 1.5 * item.skill.level
  return score
}

export function rarityIndex(item: Item): number {
  const score = itemScore(item)
  let idx = 0
  RARITY_THRESHOLDS.forEach((t, i) => {
    if (score >= t) idx = i
  })
  return idx
}

export function refreshRarity(item: Item): void {
  item.rarity = rarityIndex(item)
}

export interface Bonuses {
  atk: number
  def: number
  hp: number
  crit: number
  dodge: number
  fire: number
}

function addAffix(b: Bonuses, a: AffixInst): void {
  const def = AFFIXES[a.id]
  if (!def) return
  switch (def.stat) {
    case 'atk':
      b.atk += a.value
      break
    case 'def':
      b.def += a.value
      break
    case 'hp':
      b.hp += a.value
      break
    case 'crit':
      b.crit += a.value
      break
    case 'dodge':
      b.dodge += a.value
      break
    case 'fire':
      b.fire += a.value
      break
  }
}

export function itemBonuses(item: Item): Bonuses {
  const b: Bonuses = { atk: item.base.atk, def: item.base.def, hp: item.base.hp, crit: 0, dodge: 0, fire: 0 }
  for (const a of item.affixes) addAffix(b, a)
  for (const s of item.sockets) if (s?.kind === 'affix') addAffix(b, s.affix)
  return b
}

export function itemSkills(item: Item): SkillInst[] {
  const out: SkillInst[] = []
  if (item.skill) out.push(item.skill)
  for (const s of item.sockets) if (s?.kind === 'skill') out.push(s.skill)
  return out
}

export function equippedItems(v: VillageState): Item[] {
  return SLOT_TYPES.map((s) => v.equip[s]).filter((i): i is Item => !!i)
}

export function traitOf(item: Item): TraitDef | undefined {
  return BLUEPRINTS[item.bp]?.trait
}

// crit and dodge are percentages; dmgTaken is a multiplier on damage received.
export function computeStats(v: VillageState, level: number): { stats: Stats; traits: Set<string> } {
  const base = levelStats(level)
  const stats: Stats = {
    maxHp: base.maxHp,
    atk: base.atk,
    def: base.def,
    crit: 0,
    dodge: 0,
    fire: 0,
    salvage: 0,
    gold: 0,
    dmgTaken: 1,
  }
  const traits = new Set<string>()
  for (const item of equippedItems(v)) {
    const b = itemBonuses(item)
    stats.atk += b.atk
    stats.def += b.def
    stats.maxHp += b.hp
    stats.crit += b.crit
    stats.dodge += b.dodge
    stats.fire += b.fire
    const trait = traitOf(item)
    if (trait?.id) {
      traits.add(trait.id)
      if (trait.id === 'salvage') stats.salvage += trait.value ?? 0
      if (trait.id === 'gold_bonus') stats.gold += 30
    }
    for (const s of itemSkills(item)) {
      const def = SKILLS[s.id]
      if (def?.kind !== 'passive' || !def.passive) continue
      const val = def.passive.value + def.passive.perLevel * (s.level - 1)
      if (def.passive.type === 'dodge') stats.dodge += val * 100
      else stats.dmgTaken *= Math.max(0.5, 1 - val)
    }
  }
  return { stats, traits }
}

const STRENGTH_MARKS = ['Ⅰ', 'Ⅱ', 'Ⅲ']

export function affixLine(a: AffixInst): string {
  const def = AFFIXES[a.id]
  if (!def) return a.id
  return `${def.desc.replace('{v}', String(a.value))}（${def.name}·${STRENGTH_MARKS[a.strength - 1] ?? a.strength}）`
}

export function cardCost(id: string, traits?: ReadonlySet<string>): number {
  if (id === 'armor_pierce' && traits?.has('pierce_cd')) return 0
  return SKILLS[id]?.energy ?? 1
}

export function skillEffect(id: string, level: number, traits?: ReadonlySet<string>) {
  const e = SKILLS[id]?.effect
  if (!e) return
  return {
    ...e, mult: skillMult(e.mult, level),
    stun: e.stun ? e.stun + (id === 'thorn_bind' ? Math.floor((level - 1) / 2) : 0) : 0,
    burn: id === 'fireball' && traits?.has('ignite_ground') ? 3 : e.burn ? e.burn + level - 1 : 0,
    chain: id === 'lightning' && traits?.has('chain') ? .6 : 0,
  }
}

export function skillDesc(id: string, level: number, traits?: ReadonlySet<string>): string {
  const def = SKILLS[id]
  if (!def) return ''
  if (def.passive) {
    const val = def.passive.value + def.passive.perLevel * (level - 1)
    return (def.desc ?? '').replace('{v}', Math.round(val * 100) + '%')
  }
  const e = skillEffect(id, level, traits)
  if (!e) return ''
  const element = e.element === 'fire' ? '火焰' : e.element === 'lightning' ? '雷电' : '物理'
  const parts = [(e.target === 'all' ? '全体' : '单体') + ' · ' + Number(e.mult.toFixed(3)) + ' 倍' + element + '伤害']
  if (e.ignoreDef) parts.push('无视防御')
  if (e.stun) parts.push('眩晕 ' + e.stun + ' 回合')
  if (e.burn) parts.push('点燃 ' + e.burn + ' 回合')
  if (e.chain) parts.push('连锁另一目标（倍率 ' + e.chain * 100 + '%）')
  return parts.join('，') + '。'
}

export function sellPrice(item: Item): number {
  return 5 + item.tier * 8 + item.rarity * 6
}

export function contentUid(s: SocketContent): number {
  return s.kind === 'affix' ? s.affix.uid : s.skill.uid
}

export function findSkillDef(id: string): SkillDef | undefined {
  return SKILLS[id]
}
