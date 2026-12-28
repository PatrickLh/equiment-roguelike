// The node map of a run, 杀戮尖塔 style: a chain of layers, each holding a
// few nodes, joined by non-crossing edges. The hero starts below layer 0 and
// climbs to the boss at the top. Node kinds: combat (a card battle against
// 1-3 monsters rolled from the dungeon's spawn table), elite (the dungeon's
// elite plus a minion, guaranteed blueprint), chest (treasure), event (a
// hidden heal / merchant / cache) and boss.
//
// Generation is fully seeded: same run seed, same route, same enemy rolls.
import { MONSTERS } from './data'
import { floorScale } from './formulas'
import { Rng } from './rng'
import type { DungeonDef, EventKind, FloorItem, Monster, NodeKind, RouteMap, RouteNode } from './types'

// Two stops per floor including the final boss. Saved routes keep their generated layers.
export function routeLayers(d: DungeonDef): number {
  return d.floors * 2
}

// The dungeon floor a layer's monsters are scaled to, so depth still sharpens
// the enemies exactly like the floors of the grid mode did.
export function layerFloor(d: DungeonDef, layer: number, layers: number): number {
  if (layers <= 1) return d.floors
  return Math.min(d.floors, 1 + Math.round((layer / (layers - 1)) * (d.floors - 1)))
}

export function nodeOf(route: RouteMap, id: number): RouteNode | null {
  return route.nodes.find((n) => n.id === id) ?? null
}

// The nodes the hero may step to right now: layer 0 before the first step,
// the current node's otherwise-done targets afterwards.
export function reachableNodes(route: RouteMap, cursor: number): RouteNode[] {
  if (cursor < 0) return route.layers[0].map((id) => nodeOf(route, id)!).filter((n) => !n.done)
  const next = route.edges[cursor] ?? []
  return next.map((id) => nodeOf(route, id)!).filter((n) => n && !n.done)
}

export function spawnMonster(floor: number, uid: number, id: string): Monster {
  const def = MONSTERS[id]
  const sc = floorScale(floor)
  const hp = Math.round(def.hp * sc.hp)
  return {
    uid,
    id,
    hp,
    maxHp: hp,
    atk: Math.round(def.atk * sc.atk),
    def: def.def,
    elite: def.kind === 'elite',
    boss: def.kind === 'boss',
    stun: 0,
    burn: 0,
    timer: 0,
    charge: false,
    intent: null,
  }
}

// Builds the Monster party of a node when it is entered.
export function spawnParty(node: RouteNode, uid: () => number): Monster[] {
  return node.enemies.map((id) => spawnMonster(node.floor, uid(), id))
}

function weightedMaterial(rng: Rng, d: DungeonDef): string {
  return rng.weighted(d.floorItems.map((f) => [f.id, f.weight] as [string, number]))
}

// A treasure chest: gold, materials, and a chance at potion, scroll or a
// blueprint from the dungeon's unlearned pool.
export function rollChest(rng: Rng, d: DungeonDef, pool: string[]): FloorItem[] {
  const out: FloorItem[] = [{ kind: 'gold', qty: rng.int(6, 14) * d.tier }]
  const n = rng.int(1, 2)
  for (let i = 0; i < n; i++) out.push({ kind: 'material', id: weightedMaterial(rng, d), qty: rng.int(1, 2) })
  if (rng.chance(0.3)) out.push({ kind: 'potion', qty: 1 })
  if (rng.chance(0.18)) out.push({ kind: 'scroll', qty: 1 })
  if (pool.length && rng.chance(0.45)) {
    const i = rng.int(0, pool.length - 1)
    out.push({ kind: 'blueprint', id: pool.splice(i, 1)[0], qty: 1 })
  }
  return out
}

// The scattered supplies of a cache event: a little gold plus a material.
export function rollCache(rng: Rng, d: DungeonDef): FloorItem[] {
  return [
    { kind: 'gold', qty: rng.int(3, 8) * d.tier },
    { kind: 'material', id: weightedMaterial(rng, d), qty: rng.int(1, 2) },
  ]
}

// The merchant's table: a potion, a scroll and a material bundle of the
// dungeon's own produce, priced from the run's loot purse.
export interface WareInput {
  kind: 'potion' | 'scroll' | 'material'
  id: string | null
  qty: number
  price: number
}

export function rollWares(rng: Rng, d: DungeonDef): WareInput[] {
  const materialPrice = 8 + d.tier * 8 + rng.int(0, 4)
  return [
    { kind: 'potion', id: null, qty: 1, price: 24 + rng.int(0, 6) },
    { kind: 'scroll', id: null, qty: 1, price: 55 + rng.int(0, 10) },
    { kind: 'material', id: weightedMaterial(rng, d), qty: 2, price: materialPrice },
  ]
}

// ---------- generation ----------

const NODES_IN_LAYER = [2, 3, 4]

function rollEnemies(rng: Rng, d: DungeonDef, floor: number, elite: boolean): string[] {
  const kinds = d.monsters.filter((m) => !m.minFloor || floor >= m.minFloor)
  const pick = (): string => rng.weighted(kinds.map((k) => [k.id, k.weight] as [string, number]))
  if (elite) return [d.elite, pick()]
  // Weaker packs early, fuller packs later: 1-3 monsters, never exceeding the
  // battle's enemy cap.
  const cap = floor <= 2 ? 2 : 3
  const count = Math.min(cap, rng.weighted([
    [1, floor <= 2 ? 4 : 2],
    [2, 3],
    [3, floor <= 2 ? 0 : 2],
  ] as [number, number][]))
  return Array.from({ length: count }, pick)
}

interface Placed {
  layer: number
  slot: number
  slots: number
  kind: NodeKind
  event: EventKind | null
  enemies: string[]
  floor: number
}

// Distributes the node kinds over the layers. The shape of a run:
// layer 0 is always a plain fight, one elite around 55% depth, a campfire
// before the boss, and chests and hidden events sprinkled between the fights
// (never a whole layer of them, so every row mixes its offers).
function rollKinds(rng: Rng, d: DungeonDef, layers: number, counts: number[]): { kinds: Placed[]; chests: number } {
  const kinds: Placed[] = []
  const floorOf = (layer: number): number => layerFloor(d, layer, layers)

  const eliteLayer = Math.max(2, Math.round((layers - 1) * 0.55))
  const restLayer = layers - 2 // the camp before the boss
  const chestsWanted = Math.min(rng.int(d.chests[0], d.chests[1]), layers - 4)

  // Every node starts as a fight; the specials are carved out afterwards.
  for (let layer = 0; layer < layers; layer++) {
    const n = counts[layer]
    for (let slot = 0; slot < n; slot++) {
      kinds.push({ layer, slot, slots: n, kind: 'combat', event: null, enemies: [], floor: floorOf(layer) })
    }
  }

  // The nodes that may become a chest or a hidden event: anything above the
  // opening fight and below the camp, except the elite itself.
  const candidates = kinds.filter(
    (k) => k.layer >= 1 && k.layer < restLayer && !(k.layer === eliteLayer && k.slot === 0),
  )
  rng.shuffle(candidates)
  const chests = candidates.splice(0, Math.min(chestsWanted, candidates.length))
  const eventsWanted = Math.max(1, Math.round(candidates.length * 0.3))
  const events = candidates.splice(0, Math.min(eventsWanted, candidates.length))

  for (const k of chests) k.kind = 'chest'
  for (const k of events) {
    k.kind = 'event'
    k.event = rng.weighted([
      ['heal', 4],
      ['shop', 3],
      ['cache', 3],
    ] as [EventKind, number][])
  }
  // Short routes can otherwise roll only campfires.
  if (events.length && events.every(e => e.event === 'heal')) events[0].event = 'cache'
  // The campfire row right before the boss, and the boss row itself.
  for (const k of kinds) {
    if (k.layer === restLayer) {
      k.kind = 'event'
      k.event = 'heal'
    } else if (k.layer === layers - 1) {
      k.kind = 'boss'
    } else if (k.layer === eliteLayer && k.slot === 0) {
      k.kind = 'elite'
    }
  }

  for (const k of kinds) {
    if (k.kind === 'combat') k.enemies = rollEnemies(rng, d, k.floor, false)
    else if (k.kind === 'elite') k.enemies = rollEnemies(rng, d, k.floor, true)
    else if (k.kind === 'boss') k.enemies = [d.boss, ...d.bossMinions]
  }
  return { kinds, chests: chestsWanted }
}

// Straight edges between two sorted columns cross only when their endpoints
// disagree about the order, so this is all a crossing check needs.
function crosses(a: [number, number], b: [number, number]): boolean {
  return (a[0] - b[0]) * (a[1] - b[1]) < 0
}

// Links every node of a layer to one or two nodes of the next layer. The base
// link maps each slot monotonically onto the next layer, which can never
// cross; extra links are added only while they keep the layer pair planar.
function linkLayers(rng: Rng, from: number[], to: number[], edges: Map<number, number[]>): void {
  const a = from.length
  const b = to.length
  const base = (j: number): number => Math.round((j * (b - 1)) / Math.max(1, a - 1))
  const existing: [number, number][] = []

  for (let j = 0; j < a; j++) {
    const k = base(j)
    edges.get(from[j])!.push(to[k])
    existing.push([j, k])
  }
  // Everyone below must be reachable from somewhere.
  const hasIncoming = new Set(existing.map(([, k]) => k))
  for (let k = 0; k < b; k++) {
    if (hasIncoming.has(k)) continue
    const j = Math.round((k * (a - 1)) / Math.max(1, b - 1))
    edges.get(from[j])!.push(to[k])
    existing.push([j, k])
  }

  // A second outgoing link for variety, kept planar and deduped.
  for (let j = 0; j < a; j++) {
    const list = edges.get(from[j])!
    const first = to.indexOf(list[0])
    for (const k of [first - 1, first + 1]) {
      if (k < 0 || k >= b) continue
      const target = to[k]
      if (list.includes(target)) continue
      const edge: [number, number] = [j, k]
      if (existing.some((e) => crosses(edge, e))) continue
      if (rng.chance(0.35)) {
        list.push(target)
        existing.push(edge)
      }
      break
    }
  }
}

export interface RouteInput {
  rng: Rng
  dungeon: DungeonDef
}

export function generateRoute(g: RouteInput): RouteMap {
  const { rng, dungeon: d } = g
  const layers = routeLayers(d)
  const counts: number[] = []
  for (let layer = 0; layer < layers; layer++) {
    if (layer === layers - 1) counts.push(1)
    else if (layer === layers - 2) counts.push(rng.int(1, 2))
    else if (layer === 0) counts.push(rng.int(2, 3))
    else counts.push(NODES_IN_LAYER[rng.int(0, NODES_IN_LAYER.length - 1)])
  }

  const { kinds } = rollKinds(rng, d, layers, counts)

  const nodes: RouteNode[] = kinds.map((k, i) => ({
    id: i,
    layer: k.layer,
    slot: k.slot,
    slots: k.slots,
    kind: k.kind,
    event: k.event,
    enemies: k.enemies,
    floor: k.floor,
    done: false,
  }))

  const edges = new Map<number, number[]>()
  for (const n of nodes) edges.set(n.id, [])
  for (let layer = 0; layer < layers - 1; layer++) {
    linkLayers(rng, nodes.filter((n) => n.layer === layer).map((n) => n.id), nodes.filter((n) => n.layer === layer + 1).map((n) => n.id), edges)
  }

  // Nobody may be stranded: every node is reachable from layer 0.
  const seen = new Set<number>()
  const queue = [...nodes.filter((n) => n.layer === 0).map((n) => n.id)]
  while (queue.length) {
    const id = queue.shift()!
    if (seen.has(id)) continue
    seen.add(id)
    for (const next of edges.get(id) ?? []) queue.push(next)
  }
  for (const n of nodes) {
    if (!seen.has(n.id)) {
      const below = nodes.filter((o) => o.layer === n.layer - 1)
      const source = below[Math.min(below.length - 1, n.slot)] ?? below[below.length - 1]
      if (source) edges.get(source.id)!.push(n.id)
    }
  }

  return {
    nodes,
    layers: Array.from({ length: layers }, (_, layer) => nodes.filter((n) => n.layer === layer).map((n) => n.id)),
    edges: Object.fromEntries([...edges.entries()].map(([id, list]) => [id, [...new Set(list)].sort((a, b) => a - b)])),
  }
}
