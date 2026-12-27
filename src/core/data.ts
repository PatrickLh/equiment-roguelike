import skillsJson from '../content/skills.json'
import affixesJson from '../content/affixes.json'
import materialsJson from '../content/materials.json'
import blueprintsJson from '../content/blueprints.json'
import monstersJson from '../content/monsters.json'
import dungeonsJson from '../content/dungeons.json'
import itemsJson from '../content/items.json'
import type {
  AffixDef,
  BlueprintDef,
  ConsumableDef,
  DungeonDef,
  MaterialDef,
  MonsterDef,
  SkillDef,
} from './types'

function index<K extends string, V extends { id: K }>(list: V[]): Record<K, V> {
  return Object.fromEntries(list.map((d) => [d.id, d])) as Record<K, V>
}

export const SKILLS = index(skillsJson as unknown as SkillDef[])
export const AFFIXES = index(affixesJson as unknown as AffixDef[])
export const MATERIALS = index(materialsJson as unknown as MaterialDef[])
export const BLUEPRINTS = index(blueprintsJson as unknown as BlueprintDef[])
export const MONSTERS = index(monstersJson as unknown as MonsterDef[])
export const DUNGEONS = index(dungeonsJson as unknown as DungeonDef[])
export const DUNGEON_LIST = dungeonsJson as unknown as DungeonDef[]
export const CONSUMABLES = itemsJson as unknown as Record<string, ConsumableDef>

export function skillName(id: string): string {
  return SKILLS[id]?.name ?? id
}

export function materialName(id: string): string {
  return MATERIALS[id]?.name ?? id
}

export function monsterName(id: string): string {
  return MONSTERS[id]?.name ?? id
}

export function blueprintName(id: string): string {
  return BLUEPRINTS[id]?.name ?? id
}
