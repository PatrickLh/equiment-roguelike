// Names, numbers and orderings the interface shows. Everything here derives from
// the rules data; nothing decides game outcomes.
import { craftXp, luckOf, skillChance } from '../core/craft'
import { AFFIXES, BLUEPRINTS, DUNGEON_LIST, MATERIALS, MONSTERS, SKILLS } from '../core/data'
import { itemBonuses, itemScore, itemSkills, RARITY_COLORS, RARITY_NAMES, skillDesc } from '../core/items'
import type { Bonuses } from '../core/items'
import { SLOT_NAMES } from '../core/types'
import type { DungeonDef, GameState, Item, LootEntry, MaterialDef, MonsterDef, SkillInst, SocketContent, VillageState } from '../core/types'
import { generalBlueprints } from '../core/village'
import { ICONS, UI, WEAPONS } from '../view/sprites'
import type { SpriteMap } from '../view/sprites'
import { blueprintIcon, itemIcon, materialIcon, skillIcon, spriteUrl, uiIcon } from './icons'

// The one blueprint a new save starts with, framed as a gift from the master.
export const HANDED_DOWN = 'leather_cap'
const STRENGTH_MARKS = ['Ⅰ', 'Ⅱ', 'Ⅲ']
const STAT_KEYS = ['atk', 'def', 'hp', 'crit', 'dodge', 'fire'] as const

export type StatKey = keyof Bonuses
export const STAT_NAMES: Record<StatKey, string> = {
  atk: '攻击',
  def: '防御',
  hp: '生命',
  crit: '暴击率',
  dodge: '闪避率',
  fire: '火焰伤害',
}
const STAT_ART = { atk: WEAPONS.sword, def: UI.shield, hp: UI.heart, crit: UI.crit, dodge: UI.boot, fire: ICONS.fireball } as const satisfies Record<StatKey, SpriteMap>
const statIcons = new Map<StatKey, string>()

export function statIcon(key: StatKey): string {
  let url = statIcons.get(key)
  if (!url) {
    url = spriteUrl(STAT_ART[key])
    statIcons.set(key, url)
  }
  return url
}

export function statUnit(key: StatKey): string {
  return key === 'crit' || key === 'dodge' || key === 'fire' ? '%' : ''
}

export const slotName = SLOT_NAMES
export const tierName = (tier: number): string => `${['一', '二', '三', '四', '五'][tier - 1] ?? tier}阶`
export const rarityName = (item: Item): string => RARITY_NAMES[item.rarity] ?? ''
export const rarityColor = (item: Item): string => RARITY_COLORS[item.rarity] ?? RARITY_COLORS[0]
export const blueprintName = (id: string): string => BLUEPRINTS[id]?.name ?? id
export const goldIcon = (): string => itemIcon('gold')

// ---------- items ----------

export interface StatRow {
  key: StatKey
  label: string
  icon: string
  value: number
  text: string
  // Difference against the item being compared with; absent when there is nothing to compare.
  delta?: number
}

export function statRows(b: Bonuses, against?: Bonuses | null): StatRow[] {
  const rows: StatRow[] = []
  for (const key of STAT_KEYS) {
    const delta = against ? b[key] - against[key] : undefined
    if (b[key] === 0 && !delta) continue
    rows.push({
      key,
      label: STAT_NAMES[key],
      icon: statIcon(key),
      value: b[key],
      text: `${Math.round(b[key] * 10) / 10}${statUnit(key)}`,
      delta,
    })
  }
  return rows
}

export function deltaText(delta: number, unit = ''): string {
  return `${delta > 0 ? '+' : ''}${Math.round(delta * 10) / 10}${unit}`
}

// A rough number for comparing gear at a glance. Display only: the rules never use it.
export function powerOf(item: Item): number {
  const b = itemBonuses(item)
  const skills = itemSkills(item).reduce((sum, s) => sum + (SKILLS[s.id]?.kind === 'active' ? 8 : 5) * s.level, 0)
  const socketed = item.sockets.filter((s) => s !== null).length * 3
  return Math.round(b.atk * 4 + b.def * 3 + b.hp + b.crit * 0.6 + b.dodge * 0.6 + b.fire * 0.4 + skills + socketed)
}

const BP_ORDER = Object.keys(BLUEPRINTS)

// Higher tier first, items of one blueprint together, best rarity first inside a group.
export function sortItems(items: Item[]): Item[] {
  const rank = (id: string): number => {
    const i = BP_ORDER.indexOf(id)
    return i < 0 ? BP_ORDER.length : i
  }
  return [...items].sort(
    (a, b) => b.tier - a.tier || rank(a.bp) - rank(b.bp) || b.rarity - a.rarity || itemScore(b) - itemScore(a) || a.uid - b.uid,
  )
}

export function socketLabel(s: SocketContent): string {
  if (s.kind === 'skill') return `${SKILLS[s.skill.id]?.name ?? s.skill.id} Lv.${s.skill.level}`
  const def = AFFIXES[s.affix.id]
  return def ? `${def.name}·${STRENGTH_MARKS[s.affix.strength - 1] ?? s.affix.strength}` : s.affix.id
}

export function socketDesc(s: SocketContent): string {
  if (s.kind === 'skill') return skillDesc(s.skill.id, s.skill.level)
  const def = AFFIXES[s.affix.id]
  return def ? def.desc.replace('{v}', String(s.affix.value)) : ''
}

export function socketIcon(s: SocketContent): string {
  if (s.kind === 'skill') return skillIcon(s.skill.id)
  const stat = AFFIXES[s.affix.id]?.stat
  return stat ? statIcon(stat) : uiIcon('crit')
}

export function socketTag(s: SocketContent): string {
  if (s.kind === 'affix') return '词条'
  return SKILLS[s.skill.id]?.kind === 'active' ? '主动' : '被动'
}

export const skillName = (inst: SkillInst): string => SKILLS[inst.id]?.name ?? inst.id
export const skillTag = (id: string): '主动' | '被动' => (SKILLS[id]?.kind === 'active' ? '主动' : '被动')

// ---------- loot and materials ----------

export function lootName(e: LootEntry): string {
  switch (e.kind) {
    case 'material':
      return MATERIALS[e.id ?? '']?.name ?? e.id ?? '材料'
    case 'blueprint':
      return `${BLUEPRINTS[e.id ?? '']?.name ?? e.id ?? '装备'}图纸`
    case 'gold':
      return '金币'
    case 'pages':
      return '图纸残页'
  }
}

export function lootIcon(e: LootEntry): string {
  if (e.kind === 'material') return materialIcon(e.id ?? '')
  if (e.kind === 'blueprint') return blueprintIcon(e.id ?? '')
  return itemIcon(e.kind)
}

// What a salvager would grab first: blueprints, then rare materials, then the rest.
export function lootValue(e: LootEntry): number {
  if (e.kind === 'blueprint') return 1000
  if (e.kind === 'material') {
    const m = MATERIALS[e.id ?? '']
    return (m?.boss ? 800 : 500 + (m?.tier ?? 1) * 60) + e.qty
  }
  if (e.kind === 'pages') return 400 + e.qty * 8
  return 300 + Math.min(e.qty, 200)
}

// Each kind of entry appears at most once in a loot list, so value equality identifies an entry.
export function sameLoot(a: LootEntry, b: LootEntry): boolean {
  return a.kind === b.kind && a.id === b.id && a.qty === b.qty
}

export function sortByValue(entries: LootEntry[]): LootEntry[] {
  return [...entries].sort((a, b) => lootValue(b) - lootValue(a))
}

export interface MatNeed {
  id: string
  name: string
  icon: string
  tier: number
  need: number
  have: number
  ok: boolean
}

export function materialNeeds(cost: Record<string, number>, bag: Record<string, number>): MatNeed[] {
  return Object.entries(cost).map(([id, need]) => {
    const def = MATERIALS[id]
    const have = bag[id] ?? 0
    return { id, name: def?.name ?? id, icon: materialIcon(id), tier: def?.tier ?? 1, need, have, ok: have >= need }
  })
}

export function ownedMaterials(bag: Record<string, number>): MaterialDef[] {
  return Object.values(MATERIALS)
    .filter((m) => (bag[m.id] ?? 0) > 0)
    .sort((a, b) => a.tier - b.tier)
}

export function dungeonMonsters(d: DungeonDef): MonsterDef[] {
  const ids = [...d.monsters.map((s) => s.id), d.elite, d.boss]
  return ids.map((id) => MONSTERS[id]).filter((m): m is MonsterDef => !!m)
}

export function dungeonMaterials(d: DungeonDef): MaterialDef[] {
  const ids = new Set(d.floorItems.map((f) => f.id))
  for (const m of dungeonMonsters(d)) for (const drop of m.drops) ids.add(drop.id)
  return [...ids].map((id) => MATERIALS[id]).filter((m): m is MaterialDef => !!m)
}

export function materialSources(id: string): string[] {
  const out: string[] = []
  for (const d of DUNGEON_LIST) {
    const who = dungeonMonsters(d)
      .filter((m) => m.drops.some((drop) => drop.id === id))
      .map((m) => m.name)
    if (d.floorItems.some((f) => f.id === id)) who.push('地上拾取')
    if (who.length) out.push(`${d.name}：${who.join('、')}`)
  }
  return out
}

// ---------- smithing ----------

export const luckPercent = (level: number): number => Math.round(luckOf(level) * 100)
export const skillPercent = (level: number): number => Math.round(skillChance(level) * 100)
export const xpForCraft = (st: GameState, bpId: string): number => craftXp(st, BLUEPRINTS[bpId])

// General blueprints of dungeons already unlocked that the player does not own: what pages can buy.
export function exchangeable(v: VillageState): string[] {
  return v.unlocked.flatMap((d) => generalBlueprints(d)).filter((id) => !v.blueprints.includes(id))
}
