import { expect, it } from 'vitest'
import { BLUEPRINTS, MATERIALS, SKILLS } from '../src/core/data'
import { atlasIcon } from '../src/ui/atlas'
import { actions, steps, heading, gripStyle, offensivePose } from '../src/ui/motion'
import { skillIcon, blueprintIcon, heroIcon, itemIcon, materialIcon, monsterIcon } from '../src/ui/icons'
import { readFileSync } from 'node:fs'

it('routes all sample assets to distinct lossless WebPs with the expected canvas sizes', () => {
  const sizes = new Map<string, number>()
  for (const armor of ['cloth_robe', 'leather_armor', 'chainmail']) {
    for (const helmet of ['none', 'leather_cap']) sizes.set(heroIcon('down', armor, helmet), 96)
  }
  for (const [id, size] of Object.entries({ slime: 80, wolf: 112, treant: 160,
    goblin: 96, spore: 96, goblin_chief: 128, bat: 96, skeleton: 96, crab: 96,
    salamander: 96, skeleton_captain: 128, magma_golem: 160,  })) {
    sizes.set(monsterIcon(id), size)
    sizes.set(atlasIcon('act-' + id)!, size)
  }
  for (const id of Object.keys(BLUEPRINTS)) sizes.set(blueprintIcon(id), 64)
  for (const id of ['potion', 'scroll', 'blueprint', 'pages', 'gold'] as const) sizes.set(itemIcon(id), 48)
  for (const id of Object.keys(MATERIALS)) sizes.set(materialIcon(id), 48)
  for (const id of Object.keys(SKILLS)) sizes.set(skillIcon(id), 48)
  for (const sequence of Object.values({ ...actions, ...steps })) {
    for (const src of sequence) sizes.set(src, 96)
  }
  expect(sizes.size).toBe(99)
  for (const [url, size] of sizes) {
    expect(url).toMatch(/^\/src\/art\/runtime\/.+\.webp$/)
    const webp = readFileSync('.' + url)
    expect(webp.toString('ascii', 12, 16)).toBe('VP8L')
    const bits = webp.readUInt32LE(21)
    expect([1 + (bits & 16383), 1 + ((bits >>> 14) & 16383)]).toEqual([size, size])
  }
})

it('tracks map direction and gives each weapon a grip during attacks', () => {
  expect([heading(1,-3), heading(5,1), heading(0,3), heading(-2,-1)]).toEqual(['up','right','down','left'])
  expect(offensivePose('iron_sword', 'strike')).toBe('attack')
  expect(offensivePose('iron_sword', 'lightning')).toBe('cast')
  expect(offensivePose('wooden_staff', 'strike')).toBe('cast')
  for (const bp of Object.values(BLUEPRINTS).filter(b => b.slot === 'weapon')) {
    for (const i of [0,1,2,3]) {
      expect(gripStyle('attack', i, bp.id).transform).toContain('rotate')
      expect(gripStyle('fall', i, bp.id).display).toBe('none')
    }
  }
})
