import { describe, expect, it } from 'vitest'
import { DUNGEON_LIST, MONSTERS } from '../src/core/data'
import { generateRoute, layerFloor, reachableNodes, routeLayers, spawnParty } from '../src/core/route'
import { Rng } from '../src/core/rng'
import type { RouteNode } from '../src/core/types'

function build(d: (typeof DUNGEON_LIST)[number], seed: number) {
  return generateRoute({ rng: new Rng(seed * 7919), dungeon: d })
}

describe('route generation', () => {
  for (const d of DUNGEON_LIST) {
    it(`lays out ${d.name} routes that can always be walked to the boss`, () => {
      for (let seed = 1; seed <= 150; seed++) {
        const route = build(d, seed)
        const layers = routeLayers(d)
        expect(route.layers).toHaveLength(layers)

        // The boss stands alone on the last layer with its minions.
        const top = route.layers[layers - 1].map((id) => route.nodes[id])
        expect(top).toHaveLength(1)
        expect(top[0].kind).toBe('boss')
        expect(top[0].enemies[0]).toBe(d.boss)
        expect(top[0].enemies.slice(1)).toEqual(d.bossMinions)

        // The camp before the boss always heals.
        for (const id of route.layers[layers - 2]) {
          const n = route.nodes[id]
          expect(n.kind).toBe('event')
          expect(n.event).toBe('heal')
        }

        // Exactly one elite, somewhere in the middle but never the opening.
        const elites = route.nodes.filter((n) => n.kind === 'elite')
        expect(elites).toHaveLength(1)
        expect(elites[0].layer).toBeGreaterThanOrEqual(2)
        expect(elites[0].layer).toBeLessThan(layers - 2)
        expect(elites[0].enemies[0]).toBe(d.elite)

        // The opening row is plain fights only.
        for (const id of route.layers[0]) expect(route.nodes[id].kind).toBe('combat')

        // Chests stay within the dungeon's budget, and hidden events exist.
        const chests = route.nodes.filter((n) => n.kind === 'chest').length
        expect(chests).toBeGreaterThanOrEqual(1)
        expect(chests).toBeLessThanOrEqual(Math.min(d.chests[1], layers - 4))
        expect(route.nodes.some((n) => n.kind === 'event' && n.event !== 'heal')).toBe(true)

        // Every node is reachable from the start, and only the boss is a dead
        // end: everyone else keeps a way forward.
        let frontier = route.layers[0]
        const seen = new Set<number>(frontier)
        while (frontier.length) {
          const next: number[] = []
          for (const id of frontier) {
            for (const to of route.edges[id] ?? []) {
              expect(route.nodes[to].layer).toBe(route.nodes[id].layer + 1)
              if (!seen.has(to)) {
                seen.add(to)
                next.push(to)
              }
            }
          }
          frontier = next
        }
        expect(seen.size, `seed ${seed}: unreachable node`).toBe(route.nodes.length)
        for (const n of route.nodes) {
          if (n.kind === 'boss') continue
          expect((route.edges[n.id] ?? []).length, `seed ${seed}: node ${n.id} is a dead end`).toBeGreaterThan(0)
        }

        // Edges never cross inside a layer pair and never duplicate.
        for (let layer = 0; layer < layers - 1; layer++) {
          const from = route.layers[layer].map((id) => route.nodes[id])
          const to = route.layers[layer + 1].map((id) => route.nodes[id])
          const pairs: [number, number][] = []
          for (const f of from) {
            const targets = route.edges[f.id] ?? []
            expect(new Set(targets).size).toBe(targets.length)
            for (const t of targets) {
              const pair: [number, number] = [f.slot, to.findIndex((n) => n.id === t)]
              expect(pair[1]).toBeGreaterThanOrEqual(0)
              for (const other of pairs) {
                expect(
                  (pair[0] - other[0]) * (pair[1] - other[1]),
                  `seed ${seed}: crossing edges at layer ${layer}`,
                ).toBeGreaterThanOrEqual(0)
              }
              pairs.push(pair)
            }
          }
        }

        // Every combat node rolls a legal party from this dungeon's table.
        const spawnIds = new Set(d.monsters.map((m) => m.id))
        for (const n of route.nodes) {
          if (n.kind === 'combat' || n.kind === 'elite') {
            expect(n.enemies.length).toBeGreaterThanOrEqual(1)
            expect(n.enemies.length).toBeLessThanOrEqual(3)
            for (const id of n.enemies) {
              if (n.kind === 'elite' && id === d.elite) continue
              expect(spawnIds.has(id), `seed ${seed}: ${id} does not spawn in ${d.id}`).toBe(true)
              const minFloor = d.monsters.find((m) => m.id === id)?.minFloor ?? 1
              expect(n.floor).toBeGreaterThanOrEqual(minFloor)
            }
          }
          if (n.kind === 'chest' || n.kind === 'event') expect(n.enemies).toHaveLength(0)
        }

        // The depth scaling of a node matches its layer.
        for (const n of route.nodes) expect(n.floor).toBe(layerFloor(d, n.layer, layers))
      }
    })
  }

  it('is reproducible from the same seed', () => {
    for (const d of DUNGEON_LIST) {
      const a = JSON.stringify(build(d, 4242))
      const b = JSON.stringify(build(d, 4242))
      expect(a).toBe(b)
    }
  })

  it('scales monster stats with the node floor', () => {
    const node = (floor: number): RouteNode => ({
      id: 0,
      layer: 0,
      slot: 0,
      slots: 2,
      kind: 'combat',
      event: null,
      enemies: ['slime'],
      floor,
      done: false,
    })
    const early = spawnParty(node(1), () => 1)
    const late = spawnParty(node(5), () => 2)
    expect(late[0].maxHp).toBe(Math.round(MONSTERS.slime.hp * (1 + 0.08 * 4)))
    expect(late[0].atk).toBe(Math.round(MONSTERS.slime.atk * (1 + 0.06 * 4)))
    expect(early[0].maxHp).toBe(MONSTERS.slime.hp)
  })
})

describe('reachability', () => {
  it('offers layer 0 before the first step and only adjacent nodes after', () => {
    const d = DUNGEON_LIST[0]
    const route = build(d, 7)
    expect(reachableNodes(route, -1).every((n) => n.layer === 0)).toBe(true)
    const first = reachableNodes(route, -1)[0]
    first.done = true
    const next = reachableNodes(route, first.id)
    expect(next.every((n) => route.edges[first.id].includes(n.id))).toBe(true)
  })
})
