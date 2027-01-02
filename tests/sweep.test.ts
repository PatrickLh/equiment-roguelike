import { describe, it, expect } from 'vitest'
import { Game } from '../src/core/game'
import { remaining } from '../src/core/sweep'

describe('daily sweeps', () => {
  const forest = 'mist_forest', mine = 'old_mine'
  it('requires a clear and persists separate quotas through midnight', () => {
    const g = Game.newGame(25)
    expect(g.sweep(forest,1,20261231)).toBeNull()
    g.st.village.cleared.push(forest,mine)
    for (const n of [0,-1,1.5,6,NaN]) expect(g.sweep(forest,n,20261231)).toBeNull()
    const before = g.st.village.gold
    const loot = g.sweep(forest,5,20261231)!
    expect(g.st.village.gold).toBe(before + loot.gold)
    expect(g.st.village.bag).toEqual(loot.materials)
    const saved = Game.deserialize(g.serialize())!
    expect(saved.sweep(forest,1,20261231)).toBeNull()
    expect(saved.sweep(mine,5,20261231)?.gold).toBeGreaterThan(0)
    expect(saved.sweep(forest,1,20270101)).toBeTruthy()
    expect(remaining(saved.st.village,forest,20270101)).toBe(4)
  })
  it('batches the same routes and rewards as individual runs', () => {
    for (const id of [forest,mine]) for (let seed=1; seed<=50; seed++) {
      const a = Game.newGame(seed), b = Game.newGame(seed)
      for (const g of [a,b]) g.st.village.cleared.push(id)
      a.sweep(id,5)
      for (let i=0;i<5;i++) b.sweep(id,1)
      expect(a.st.village).toEqual(b.st.village)
    }
  })
})
