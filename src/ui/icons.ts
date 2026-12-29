import { atlasIcon, apprenticeIcon } from './atlas'
import { actors } from '../view/characters'
import { inventoryArt } from '../view/inventoryArt'
// Pixel sprites for the HTML interface, as cached data URLs.
import { BLUEPRINTS, MATERIALS, MONSTERS as enemies } from '../core/data'
import { CROWN, GEAR, ICONS, ITEMS, MONSTERS, TILES, UI, WEAPONS, materialSprite } from '../view/sprites'
import type { SpriteMap } from '../view/sprites'
import { heroMap, rasterize, weaponSpriteKey } from '../view/pixel'
import type { Face } from '../view/pixel'

const cache = new Map<string, string>()

// Sprites are looked up by name, so each one is rasterised once.
export function spriteUrl(map: SpriteMap): string {
  let url = cache.get(map.name)
  if (!url) {
    url = rasterize(map).toDataURL()
    cache.set(map.name, url)
  }
  return url
}

export function skillIcon(id: string): string {
  const art = atlasIcon(id === 'strike' ? 'iron_sword' : id === 'defend' ? 'iron_wall' : id)
  if (art) return art
  return spriteUrl(inventoryArt[id] ?? ICONS[id] ?? ICONS.swift_step)
}

export function monsterIcon(id: string): string {
  const art = atlasIcon(id)
  if (art) return art
  return spriteUrl(actors[id] ?? MONSTERS[enemies[id]?.art ?? id] ?? MONSTERS.slime)
}

export function itemIcon(kind: 'potion' | 'scroll' | 'blueprint' | 'gold' | 'pages'): string {
  const art = atlasIcon(kind)
  if (art) return art
  return spriteUrl(ITEMS[kind] ?? ITEMS.blueprint)
}

export function materialIcon(id: string): string {
  const art = atlasIcon(id)
  if (art) return art
  const m = MATERIALS[id]
  return spriteUrl(inventoryArt[id] ?? materialSprite(m?.shape ?? 'gem', m?.color ?? '#ffffff'))
}

export function crownIcon(): string {
  return spriteUrl(CROWN)
}

export function heroIcon(face: Face, armor: string, helmet: string): string {
  if (face === 'down') {
    const art = apprenticeIcon(armor, helmet)
    if (art) return art
  }
  return spriteUrl(heroMap(face, armor, helmet))
}

export function blueprintIcon(bpId: string): string {
  const art = atlasIcon(bpId)
  if (art) return art
  const bp = BLUEPRINTS[bpId]
  if (inventoryArt[bpId]) return spriteUrl(inventoryArt[bpId])
  if (!bp) return itemIcon('blueprint')
  return bp.slot === 'weapon' ? spriteUrl(WEAPONS[weaponSpriteKey(bp.art)]) : spriteUrl(GEAR[bp.slot] ?? GEAR.amulet)
}

export function slotIcon(slot: string): string {
  return spriteUrl(GEAR[slot] ?? GEAR.amulet)
}

export function uiIcon(name: string): string {
  return spriteUrl(UI[name] ?? UI.anvil)
}

export function tileIcon(name: string): string {
  return spriteUrl(TILES[name] ?? TILES.chest)
}
