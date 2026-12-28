// Turns the pixel data in sprites.ts into canvases for the HTML interface, so
// the game ships without image assets. This is the only place that draws
// sprites.
import { adventurer } from './characters'
import { HERO, HERO_PAL, mapWidth } from './sprites'
import type { Palette, PixelRows, SpriteMap } from './sprites'

export const TILE = 16

export const FACES = ['down', 'up', 'side'] as const
export type Face = (typeof FACES)[number]

function makeCanvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const el = document.createElement('canvas')
  el.width = w
  el.height = h
  const ctx = el.getContext('2d')
  if (!ctx) throw new Error('2D canvas is unavailable')
  ctx.imageSmoothingEnabled = false
  return [el, ctx]
}

export function rasterize(map: SpriteMap): HTMLCanvasElement {
  const [el, ctx] = makeCanvas(mapWidth(map), map.rows.length)
  map.rows.forEach((row, y) => {
    for (let x = 0; x < row.length; x++) {
      const key = row[x]
      if (key === '.') continue
      ctx.fillStyle = map.palette[key] ?? '#ff00ff'
      ctx.fillRect(x, y, 1, 1)
    }
  })
  return el
}

// What the hero wears shows on the sprite: armour dyes the tunic and cape, a helmet covers the hair.
const ARMOR_DYE: Record<string, [string, string]> = {
  leather_armor: ['#8a5f35', '#63421f'],
  chainmail: ['#9aa6b6', '#68758a'],
}
const HELMET_DYE: Record<string, string> = { leather_cap: '#8d3f2a' }

export function heroMap(face: Face, armor: string, helmet: string): SpriteMap {
  if (face === 'down') return adventurer(armor, helmet)
  const palette: Palette = { ...HERO_PAL }
  const dye = ARMOR_DYE[armor]
  if (dye) {
    palette.t = dye[0]
    palette.d = dye[1]
    palette.c = dye[0]
  }
  if (HELMET_DYE[helmet]) palette.h = HELMET_DYE[helmet]
  return { name: `hero:${face}:${armor}:${helmet}`, rows: HERO[face] as PixelRows, palette }
}

// Which weapon sprite the hero holds, from a blueprint's art key.
export function weaponSpriteKey(art: string): string {
  if (art.startsWith('staff')) return 'staff'
  if (art.includes('greatsword') || art === 'sword_magma') return 'greatsword'
  if (art.startsWith('sword')) return 'sword'
  return 'club'
}
