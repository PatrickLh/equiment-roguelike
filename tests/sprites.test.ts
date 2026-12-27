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
