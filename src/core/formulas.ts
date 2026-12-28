import type { Rng } from './rng'

export const MAX_ACTIVE_SKILLS = 4
export const POTION_CAP = 5
export const SCROLL_CAP = 3
export const PAGES_PER_BLUEPRINT = 8
export const FOV_RADIUS = 7

// Steep on purpose: level-ups heal to full, so they must stay rare within a run.
export function xpToNext(level: number): number {
  return 14 + level * 7
}

export function levelStats(level: number): { maxHp: number; atk: number; def: number } {
  return { maxHp: 18 + level * 7, atk: 2 + Math.ceil(level * 0.7), def: Math.floor(level / 3) }
}

export function smithXpToNext(level: number): number {
  return 20 + 12 * (level - 1)
}

export function salvageBase(smithingLevel: number): number {
  return 1 + Math.floor((smithingLevel - 1) / 3)
}

export function floorScale(floor: number): { hp: number; atk: number } {
  return { hp: 1 + 0.08 * (floor - 1), atk: 1 + 0.06 * (floor - 1) }
}

// Damage before elemental traits and passives. Never below 1.
export function damageBounds(atk: number, def: number, mult: number) {
  return {
    min: Math.max(1, Math.round(atk * 0.85 * mult - def * 1.15)),
    max: Math.max(1, Math.round(atk * 1.15 * mult - def * 0.85)),
  }
}

export function damageRoll(rng: Rng, atk: number, def: number, mult = 1, ignoreDef = false): number {
  const raw = atk * rng.range(0.85, 1.15) * mult
  const mitigation = ignoreDef ? 0 : def * rng.range(0.85, 1.15)
  return Math.max(1, Math.round(raw - mitigation))
}

export function skillMult(mult: number, level: number): number {
  return mult * (1 + 0.25 * (level - 1))
}
