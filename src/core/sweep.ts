import { DUNGEONS, MONSTERS } from './data'
import { generateRoute, reachableNodes, rollCache, rollChest } from './route'
import type { GameState, VillageState } from './types'
import type { Rng } from './rng'

export function localDay(now = new Date()) {
  return now.getFullYear()*10000 + (now.getMonth()+1)*100 + now.getDate()
}

export function remaining(v: VillageState, id: string, day = localDay()) {
  const record = v.sweeps?.[id]
  if (!v.cleared.includes(id) || (record && record.day > day)) return 0
  return record?.day === day ? Math.max(0, 5 - record.used) : 5
}

export function sweep(st: GameState, rng: Rng, id: string, count: number, day: number) {
  const v = st.village
  const d = DUNGEONS[id]
  const left = remaining(v, id, day)
  if (!d || st.run || st.pending || st.lastResult || !Number.isInteger(count) || count < 1 || count > left) return null
  let gold = 0
  const materials: Record<string,number> = {}
  // Stochastic rounding preserves rare single drops at 80% probability.
  const scale = (n: number) => Math.floor(n * .8 + rng.next())
  for (let i = 0; i < count; i++) {
    const route = generateRoute({ rng, dungeon: d })
    let cursor = -1
    let coins = d.clearGold
    const bag: Record<string,number> = {}
    for (const _layer of route.layers) {
      const node = rng.pick(reachableNodes(route, cursor))
      cursor = node.id
      for (const enemy of node.enemies) {
        const m = MONSTERS[enemy]
        coins += rng.int(m.gold[0], m.gold[1])
        for (const drop of m.drops) if (rng.chance(drop.chance))
          bag[drop.id] = (bag[drop.id] ?? 0) + rng.int(drop.min ?? 1, drop.max ?? 1)
      }
      const items = node.kind === 'chest' ? rollChest(rng,d,[]) : node.event === 'cache' ? rollCache(rng,d) : []
      for (const item of items) {
        if (item.kind === 'gold') coins += item.qty
        if (item.kind === 'material' && item.id) bag[item.id] = (bag[item.id] ?? 0) + item.qty
      }
    }
    gold += scale(coins)
    for (const [key,n] of Object.entries(bag)) {
      const qty = scale(n)
      if (qty) materials[key] = (materials[key] ?? 0) + qty
    }
  }
  v.sweeps ??= {}
  v.sweeps[id] = { day, used: 5-left+count }
  v.gold += gold
  for (const [key,n] of Object.entries(materials)) v.bag[key] = (v.bag[key] ?? 0) + n
  return { name:d.name, count, gold, materials }
}
