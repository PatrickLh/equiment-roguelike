import { actors, adventurer } from '../src/view/characters'
import { inventoryArt } from '../src/view/inventoryArt'
import { describe, expect, it } from 'vitest'
import { BLUEPRINTS, MATERIALS, MONSTERS, SKILLS } from '../src/core/data'
import { allMaps, materialSprite, MATERIAL_SHAPES, mapWidth } from '../src/view/sprites'

function check(name: string, map: { rows: readonly string[]; palette: Record<string, string> }): void {
  const width = map.rows[0].length
  map.rows.forEach((row, y) => {
    expect(row.length, `${name} row ${y} is ${row.length} wide`).toBe(width)
    for (const key of row) {
      if (key === '.') continue
      expect(map.palette[key], `${name} uses unknown palette key "${key}"`).toBeTypeOf('string')
    }
  })
}

describe('pixel art data', () => {
  it('has well-formed rows and only uses colours from its palette', () => {
    const maps = allMaps()
    expect(maps.length).toBeGreaterThan(30)
    for (const map of maps) {
      check(map.name, map)
      if (map.name !== 'crown') expect(mapWidth(map)).toBe(16)
    }
  })

  it('covers every monster, skill, material and weapon look', () => {
    const names = new Set(allMaps().map((m) => m.name))
    for (const m of Object.values(MONSTERS)) expect(names.has(m.art), `monster art ${m.art}`).toBe(true)
    for (const s of Object.values(SKILLS)) expect(names.has(s.id), `skill icon ${s.id}`).toBe(true)
    for (const shape of MATERIAL_SHAPES) check(`material:${shape}`, materialSprite(shape, '#ffffff'))
    for (const m of Object.values(MATERIALS)) expect(MATERIAL_SHAPES).toContain(m.shape)
    const artKeys = new Set(Object.values(BLUEPRINTS).filter((b) => b.slot === 'weapon').map((b) => b.art))
    for (const key of artKeys) {
      expect(
        key.startsWith('staff') || key.startsWith('sword') || key === 'club',
        `weapon art ${key} has no sprite`,
      ).toBe(true)
    }
  })
})

it('renders a unique transparent 24px inventory sprite for every item and card', () => {
  const ids = [...Object.keys(BLUEPRINTS), ...Object.keys(MATERIALS), ...Object.keys(SKILLS), 'strike', 'defend']
  const seen = new Set<string>()
  for (const id of ids) {
    const map = inventoryArt[id]
    expect(map, id).toBeDefined()
    expect(map.name).toBe('atlas:' + id)
    expect(map.rows.length).toBe(24)
    expect(mapWidth(map)).toBe(24)
    check(id, map)
    const pixels = map.rows.map(row => [...row].map(k => map.palette[k] ?? '.').join('')).join('/')
    expect(seen.has(pixels), id).toBe(false)
    seen.add(pixels)
    expect(map.rows.some(row => row.includes('.'))).toBe(true)
  }
})

it('gives each enemy its own 28px silhouette and keeps wearable variants distinct', () => {
  const silhouettes = new Set<string>()
  for (const id of Object.keys(MONSTERS)) {
    const map = actors[id]
    expect(map?.name).toBe('actor:' + id)
    check(id, map)
    expect(map.rows.length).toBe(28)
    expect(mapWidth(map)).toBe(28)
    silhouettes.add(map.rows.join('').replace(/[^.]/g, '#'))
  }
  expect(silhouettes.size).toBe(Object.keys(MONSTERS).length)
  const looks = new Set<string>()
  for (const armor of ['cloth_robe', 'leather_armor', 'chainmail']) {
    for (const helmet of ['none', 'leather_cap']) {
      const map = adventurer(armor, helmet)
      check(map.name, map)
      looks.add(map.rows.map(row => [...row].map(k => map.palette[k] ?? '.').join('')).join('/'))
    }
  }
  expect(looks.size).toBe(6)
})
