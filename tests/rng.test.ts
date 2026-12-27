import { describe, expect, it } from 'vitest'
import { Game } from '../src/core/game'
import { Rng } from '../src/core/rng'
import { reachableNodes } from '../src/core/route'

describe('Rng', () => {
  it('replays the same sequence from the same seed', () => {
    const a = new Rng(42)
    const b = new Rng(42)
    for (let i = 0; i < 500; i++) expect(a.next()).toBe(b.next())
  })

  it('differs across seeds', () => {
    const a = new Rng(1)
    const b = new Rng(2)
    const seqA = Array.from({ length: 20 }, () => a.next())
    const seqB = Array.from({ length: 20 }, () => b.next())
    expect(seqA).not.toEqual(seqB)
  })

  it('keeps int() inside its inclusive range', () => {
    const rng = new Rng(7)
    for (let i = 0; i < 2000; i++) {
      const n = rng.int(3, 6)
      expect(n).toBeGreaterThanOrEqual(3)
      expect(n).toBeLessThanOrEqual(6)
      expect(Number.isInteger(n)).toBe(true)
    }
  })

  it('never returns a weightless choice', () => {
    const rng = new Rng(9)
    for (let i = 0; i < 500; i++) expect(rng.weighted([[1, 0], [2, 0], [3, 5]] as [number, number][])).toBe(3)
  })
})

describe('a run is reproducible', () => {
  it('produces identical state for the same seed and the same commands', () => {
    const run = (seed: number): string => {
      const g = Game.newGame(seed)
      g.enterDungeon('mist_forest')
      const pick = (): number | null => {
        const r = g.st.run
        if (!r || r.status !== 'active' || r.battle || r.event) return null
        const reach = reachableNodes(r.route, r.cursor)
        return reach.length ? reach[reach.length - 1].id : null
      }
      for (let i = 0; i < 60; i++) {
        if (!g.st.run) break
        if (g.st.run?.event) g.leaveEvent()
        const id = pick()
        if (id !== null) {
          g.moveTo(id)
          // End fights the deterministic blunt way: no drops, no rolls.
          let guard = 0
          while (g.st.run?.battle && guard++ < 20) {
            const b = g.st.run.battle
            g.st.run.monsters = g.st.run.monsters.filter((m) => !b.enemies.includes(m.uid))
            g.endBattleTurn()
          }
        }
      }
      return g.serialize()
    }
    expect(run(1234)).toBe(run(1234))
    expect(run(1234)).not.toBe(run(1235))
  })
})
