import { expect, it } from 'vitest'
import { blueprintIcon, heroIcon, itemIcon, materialIcon, monsterIcon } from '../src/ui/icons'
import { readFileSync } from 'node:fs'

it('routes all sample assets to distinct PNGs with the expected canvas sizes', () => {
  const sizes = new Map<string, number>()
  for (const armor of ['cloth_robe', 'leather_armor', 'chainmail']) {
    for (const helmet of ['none', 'leather_cap']) sizes.set(heroIcon('down', armor, helmet), 96)
  }
  for (const [id, size] of Object.entries({ slime: 80, wolf: 112, treant: 160,
    goblin: 96, spore: 96, goblin_chief: 128, bat: 96, skeleton: 96, crab: 96,
    salamander: 96, skeleton_captain: 128, magma_golem: 160, })) sizes.set(monsterIcon(id), size)
  for (const id of ['old_club', 'leather_cap']) sizes.set(blueprintIcon(id), 64)
  for (const id of ['potion', 'scroll'] as const) sizes.set(itemIcon(id), 48)
  for (const id of ['wood', 'wolf_pelt', 'iron_ore', 'slime_gel', 'rotroot_heart']) sizes.set(materialIcon(id), 48)
  expect(sizes.size).toBe(27)
  for (const [url, size] of sizes) {
    expect(url).toMatch(/^\/src\/art\/sprites\//)
    const png = readFileSync('.' + url)
    expect([png.readUInt32BE(16), png.readUInt32BE(20)]).toEqual([size, size])
  }
})
