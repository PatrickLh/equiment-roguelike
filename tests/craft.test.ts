import { describe, expect, it } from 'vitest'
import { MAX_SMITHING_LEVEL, craftXp, luckOf, rollItem } from '../src/core/craft'
import { BLUEPRINTS } from '../src/core/data'
import { Game } from '../src/core/game'
import { itemScore, refreshRarity, skillDesc } from '../src/core/items'
import type { BlueprintDef, Item } from '../src/core/types'

function sample(bp: BlueprintDef, level: number, n: number): Item[] {
  const g = Game.newGame(1)
  g.st.village.smithing.level = level
  return Array.from({ length: n }, () => rollItem(g.st, bp))
}

describe('crafting rolls', () => {
  it('keeps every roll inside its legal range', () => {
    for (const item of sample(BLUEPRINTS.wooden_staff, 1, 3000)) {
      expect(item.sockets.length).toBeGreaterThanOrEqual(0)
      expect(item.sockets.length).toBeLessThanOrEqual(6)
      expect(item.affixes.length).toBeLessThanOrEqual(4)
      expect(new Set(item.affixes.map((a) => a.id)).size).toBe(item.affixes.length)
      for (const a of item.affixes) expect([1, 2, 3]).toContain(a.strength)
      expect(item.base.atk).toBeGreaterThanOrEqual(5)
      expect(item.base.atk).toBeLessThanOrEqual(6)
      if (item.skill) {
        expect(item.skill.id).toBe('fireball')
        expect([1, 2]).toContain(item.skill.level)
      }
    }
  })

  it('lets every tier roll the full 0 to 6 sockets', () => {
    for (const id of ['wooden_staff', 'mystic_staff']) {
      const seen = new Set(sample(BLUEPRINTS[id], MAX_SMITHING_LEVEL, 6000).map((i) => i.sockets.length))
      expect(seen.has(0)).toBe(true)
      expect(seen.has(6)).toBe(true)
    }
  })

  it('makes a higher smithing level roll better on average', () => {
    const mean = (items: Item[]): number => items.reduce((s, i) => s + itemScore(i), 0) / items.length
    const low = mean(sample(BLUEPRINTS.iron_sword, 1, 4000))
    const high = mean(sample(BLUEPRINTS.iron_sword, 10, 4000))
    expect(high).toBeGreaterThan(low * 1.2)
    expect(luckOf(1)).toBe(0)
  })

  it('gives more skill at higher luck', () => {
    const rate = (level: number): number => sample(BLUEPRINTS.iron_sword, level, 4000).filter((i) => i.skill).length
    expect(rate(10)).toBeGreaterThan(rate(1))
  })
})

describe('rarity is derived, never rolled', () => {
  it('rises as sockets are filled and falls when they are emptied', () => {
    const g = Game.newGame(2)
    const item = rollItem(g.st, BLUEPRINTS.leather_armor)
    while (item.sockets.length < 6) item.sockets.push(null)
    item.affixes = []
    item.skill = undefined
    refreshRarity(item)
    expect(item.rarity).toBe(0)
    for (let i = 0; i < 6; i++) {
      item.sockets[i] = { kind: 'affix', affix: { uid: 100 + i, id: 'power', strength: 3, value: 7 } }
      refreshRarity(item)
    }
    expect(item.rarity).toBe(4)
    item.skill = { uid: 200, id: 'iron_wall', level: 3 }
    refreshRarity(item)
    expect(item.rarity).toBe(5)
    item.sockets[0] = null
    refreshRarity(item)
    expect(item.rarity).toBe(4)
  })

  it('reads naturally at every skill level', () => {
    expect(skillDesc('fireball', 1)).toContain('1.5')
    expect(skillDesc('fireball', 3)).toContain('2.25')
    expect(skillDesc('fireball', 2)).toContain('全体 · 1.875 倍火焰伤害')
    expect(skillDesc('thorn_bind', 3)).toContain('3 回合')
    expect(skillDesc('swift_step', 2)).toContain('+20%')
    expect(skillDesc('swift_step', 2)).not.toContain('{')
  })
})

describe('smithing experience', () => {
  it('pays out mostly on the first craft of a blueprint', () => {
    const g = Game.newGame(3)
    const bp = BLUEPRINTS.wooden_staff
    expect(craftXp(g.st, bp)).toBe(25)
    g.st.village.blueprints.push(bp.id)
    g.st.village.bag = { wood: 100, slime_gel: 100 }
    const beforeLevel = g.st.village.smithing.level
    g.craft(bp.id)
    expect(g.st.village.smithing.level).toBeGreaterThan(beforeLevel)
    expect(craftXp(g.st, bp)).toBe(2)
    for (let i = 0; i < 12; i++) g.craft(bp.id)
    expect(g.st.village.smithing.xp).toBe(29)
  })
})

describe('dismantle and pages', () => {
  it('keeps exactly one rolled trait and returns everything socketed', () => {
    const g = Game.newGame(4)
    const item = rollItem(g.st, BLUEPRINTS.iron_sword)
    item.affixes = [{ uid: 50, id: 'power', strength: 2, value: 4 }]
    item.skill = { uid: 51, id: 'heavy_slash', level: 1 }
    item.sockets = [{ kind: 'affix', affix: { uid: 52, id: 'guard', strength: 1, value: 1 } }]
    g.st.village.warehouse.push(item)
    const taken = g.dismantle(item.uid, { kind: 'affix', index: 0 })
    expect(taken).toBe(item)
    expect(g.st.village.warehouse).toHaveLength(0)
    expect(g.st.village.components.map((c) => (c.kind === 'affix' ? c.affix.id : c.skill.id))).toEqual([
      'guard',
      'power',
    ])
  })

  it('turns surplus blueprints into pages and pages into blueprints', () => {
    const g = Game.newGame(5)
    g.st.village.pages = 8
    expect(g.exchangePages('mithril_sword')).toBe(false)
    expect(g.exchangePages('iron_sword')).toBe(true)
    expect(g.st.village.pages).toBe(0)
    expect(g.st.village.blueprints).toContain('iron_sword')
    expect(g.exchangePages('leather_cap')).toBe(false)
  })
})

describe('card descriptions outside battle', () => {
  it('keeps a socketed skill independent of its original weapon', () => {
    expect(skillDesc('fireball', 1)).not.toContain('点燃')
    expect(skillDesc('fireball', 1, new Set(['ignite_ground']))).toContain('点燃 3 回合')
    expect(skillDesc('lightning', 2)).not.toContain('连锁')
    expect(skillDesc('lightning', 2, new Set(['chain']))).toContain('60%')
    expect(skillDesc('armor_pierce', 2)).toContain('无视防御')
    for (const bp of Object.values(BLUEPRINTS)) {
      expect(bp.trait.desc).not.toMatch(/击退|冷却|沿途|每下一层|格内/)
      for (const id of bp.skills) for (const level of [1, 2, 3]) {
        const desc = skillDesc(id, level)
        expect(desc).not.toBe('')
        expect(desc).not.toMatch(/击退|冷却|直线|周围|格内|[{}]/)
      }
    }
  })
})
