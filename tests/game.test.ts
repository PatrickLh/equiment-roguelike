import { describe, expect, it } from 'vitest'
import { DUNGEONS } from '../src/core/data'
import { Game } from '../src/core/game'
import { reachableNodes } from '../src/core/route'
import { playDungeon } from '../src/core/sim'
import type { BattleCard, Item } from '../src/core/types'
import { computeStats, contentUid } from '../src/core/items'
import { previewSocket, syncEnabled } from '../src/core/village'

function weapon(bp: string, over: Partial<Item> = {}): Item {
  return { uid: 900, bp, slot: 'weapon', tier: 1, base: { atk: 5, def: 0, hp: 0 }, offset: 0, affixes: [], sockets: [], rarity: 0, ...over }
}

function enter(seed: number, dungeon = 'mist_forest'): Game {
  const g = Game.newGame(seed)
  g.enterDungeon(dungeon)
  return g
}

// Ends any running battle the blunt way: the participants vanish without
// drops and the victory rules run.
function resolveBattles(g: Game): void {
  let guard = 0
  const run = g.st.run
  while (run?.battle && guard++ < 100) {
    const uids = new Set(run.battle!.enemies)
    run.monsters = run.monsters.filter((m) => !uids.has(m.uid))
    g.endBattleTurn()
  }
}

// Walks the route upward, avoiding the boss until only it is left.
function climb(g: Game): void {
  let guard = 0
  while (g.st.run?.status === 'active' && guard++ < 100) {
    const run = g.st.run
    if (run.battle) {
      resolveBattles(g)
      continue
    }
    if (run.event) {
      g.leaveEvent()
      continue
    }
    const reach = reachableNodes(run.route, run.cursor)
    const next = reach.find((n) => n.kind !== 'boss')
    if (!next) return
    g.moveTo(next.id)
  }
}

// The boss node is always the single node of the last layer.
function bossNode(g: Game) {
  const run = g.st.run!
  return reachableNodes(run.route, run.cursor).find((n) => n.kind === 'boss')
    ?? run.route.nodes.find((n) => n.kind === 'boss')!
}

// Starts a fight the player cannot lose this turn, for setup.
function enterCombat(g: Game): void {
  const run = g.st.run!
  const node = reachableNodes(run.route, run.cursor).find((n) => n.kind === 'combat')!
  g.moveTo(node.id)
  expect(run.battle).not.toBeNull()
}

// The player dies inside a battle with an overwhelming foe.
function die(g: Game): void {
  const run = g.st.run!
  enterCombat(g)
  const wolf = run.monsters[0]
  wolf.atk = 999
  run.player.hp = 1
  g.endBattleTurn()
}

// Moves a card from the draw or discard pile into the hand, so a test can play
// a specific card without waiting for the shuffle to offer it.
function drawIntoHand(g: Game, id: string): BattleCard {
  const b = g.st.run!.battle!
  const inHand = b.hand.find((h) => h.id === id)
  if (inHand) return inHand
  for (const pile of [b.draw, b.discard]) {
    const i = pile.findIndex((h) => h.id === id)
    if (i >= 0) {
      const card = pile.splice(i, 1)[0]
      b.hand.push(card)
      return card
    }
  }
  throw new Error(`no ${id} card in the deck`)
}

describe('a new game', () => {
  it('starts with starter gear, a small purse and only the first dungeon', () => {
    const g = Game.newGame(1)
    const v = g.st.village
    expect(v.equip.weapon?.bp).toBe('old_club')
    expect(v.equip.armor?.bp).toBe('cloth_robe')
    expect(v.gold).toBe(60)
    expect(v.unlocked).toEqual(['mist_forest'])
    expect(v.smithing.level).toBe(1)
    expect(g.st.run).toBeNull()
    expect(g.enterDungeon('old_mine')).toBe(false)
    expect(g.enterDungeon('mist_forest')).toBe(true)
    expect(g.st.run?.player.hp).toBe(29)
  })

  it('previews sockets without changing inventory and matches the committed stats and deck', () => {
    const g = Game.newGame(2)
    const v = g.st.village
    const w = v.equip.weapon!
    w.sockets = [null, null, null]
    v.components = [
      { kind: 'affix', affix: { uid: 901, id: 'power', strength: 1, value: 2 } },
      { kind: 'skill', skill: { uid: 902, id: 'fireball', level: 1 } },
      { kind: 'skill', skill: { uid: 903, id: 'fireball', level: 2 } },
    ]
    for (const [index, comp] of [...v.components].entries()) {
      const before = g.serialize()
      const preview = previewSocket(g.st, 'weapon', index, comp)!
      expect(g.serialize()).toBe(before)
      expect(g.socket(w.uid, index, contentUid(comp))).toBe(true)
      expect(v.equip.weapon).toEqual(preview.item)
      expect(computeStats(v, 1).stats).toEqual(preview.stats)
      expect(v.enabled).toEqual(preview.enabled)
      expect(previewSocket(g.st, 'weapon', index, comp)).toBeNull()
    }
    expect(v.enabled).toContain(902)
    expect(v.enabled).not.toContain(903)
    expect(g.unsocket(w.uid, 0)).toBe(true)
    expect(v.equip.weapon?.sockets[0]).toBeNull()
  })

  it('protects locked items through equipment changes and saves', () => {
    const g = Game.newGame(2)
    g.st.village.bag.wolf_pelt = 3
    const { uid } = g.craft('leather_cap')!
    expect(g.setItemLock(uid, true)).toBe(true)
    expect(g.sell(uid)).toBe(0)
    expect(g.equip(uid)).toBe(true)
    const restored = Game.deserialize(g.serialize())!
    expect(restored.dismantle(uid, { kind: 'skill' })).toBeNull()
    expect(restored.st.village.equip.helmet?.locked).toBe(true)
    restored.unequip('helmet')
    expect(restored.sell(uid)).toBe(0)
    expect(restored.setItemLock(uid, false)).toBe(true)
    expect(restored.sell(uid)).toBeGreaterThan(0)
  })

  it('equips consecutive forge results and returns the previous item to storage', () => {
    const g = Game.newGame(2)
    const v = g.st.village
    v.bag.wolf_pelt = 6
    const first = g.craft('leather_cap')!
    expect(g.equip(first.uid)).toBe(true)
    const next = g.craft('leather_cap')!
    expect(g.equip(next.uid)).toBe(true)
    expect(v.equip.helmet?.uid).toBe(next.uid)
    expect(v.warehouse.filter(item => item.uid === first.uid)).toHaveLength(1)
    expect(v.warehouse.some(item => item.uid === next.uid)).toBe(false)
  })

  it('hands down one blueprint so the first craft is within reach', () => {
    const g = Game.newGame(2)
    const v = g.st.village
    expect(v.blueprints).toEqual(['leather_cap'])
    expect(g.craft('leather_cap')).toBeNull()
    v.bag.wolf_pelt = 3
    const cap = g.craft('leather_cap')
    expect(cap?.bp).toBe('leather_cap')
    expect(v.bag.wolf_pelt).toBe(0)
    expect(v.crafted).toEqual(['leather_cap'])
    // An owned blueprint must not also drop as a duplicate.
    expect(g.enterDungeon('mist_forest')).toBe(true)
    expect(g.st.run!.bpPool).not.toContain('leather_cap')
    expect(g.st.run!.bpPool).toContain('iron_sword')
  })
})

describe('walking the route', () => {
  it('only allows steps onto reachable, unfinished nodes', () => {
    const g = enter(10)
    const run = g.st.run!
    const reach = reachableNodes(run.route, run.cursor)
    expect(reach.length).toBeGreaterThan(0)
    // A node of a later layer is not yet legal.
    const far = run.route.nodes.find((n) => n.layer > 0 && !reach.some((r) => r.id === n.id))!
    const before = run.cursor
    g.moveTo(far.id)
    expect(run.cursor).toBe(before)
    // A finished node cannot be re-entered.
    const first = reach[0]
    g.moveTo(first.id)
    resolveBattles(g)
    g.moveTo(first.id)
    expect(run.cursor).toBe(first.id)
    expect(run.steps).toBe(1)
  })

  it('resolves chest and event nodes on the spot', () => {
    const g = enter(101)
    const run = g.st.run!
    // Script the whole route as free of fighting: chests and events only.
    for (const n of run.route.nodes) {
      if (n.layer === run.route.layers.length - 1) continue
      if (n.kind === 'combat' || n.kind === 'elite') n.kind = 'chest'
    }
    let guard = 0
    while (guard++ < 50) {
      if (run.event) {
        g.leaveEvent()
        continue
      }
      const reach = reachableNodes(run.route, run.cursor)
      const next = reach.find((n) => n.kind !== 'boss')
      if (!next) break
      g.moveTo(next.id)
    }
    expect(run.battle).toBeNull()
    expect(run.loot.gold).toBeGreaterThan(0)
    // Every layer was stepped through: one node per layer.
    expect(run.steps).toBe(run.route.layers.length - 1)
  })
})

describe('the boss node and unlocking', () => {
  it('clears the run on the boss victory and unlocks the next dungeon', () => {
    const g = enter(11)
    climb(g)
    const run = g.st.run!
    expect(run.status).toBe('active')
    const boss = bossNode(g)
    run.player.hp = 99999
    g.moveTo(boss.id)
    expect(run.battle?.from).toBe('boss')
    expect(run.battle!.enemies).toHaveLength(1 + DUNGEONS.mist_forest.bossMinions.length)
    // The scroll is useless in the middle of the final battle.
    g.scroll()
    expect(run.status).toBe('active')
    expect(g.st.village.scrolls).toBe(1)

    for (const m of run.monsters) m.hp = 0
    g.endBattleTurn()
    expect(run.bossDead).toBe(true)
    expect(run.loot.blueprints).toContain('rotroot_staff')
    expect(g.st.run).toBeNull()
    expect(g.st.lastResult?.outcome).toBe('cleared')
    expect(g.st.lastResult?.firstClear).toBe(true)
    expect(g.st.lastResult?.bossKilled).toBe(true)
    expect(g.st.village.unlocked).toContain('old_mine')
    // Climbing the route collects loot on the way, so the purse holds more than the clear bonus.
    expect(g.st.village.gold).toBeGreaterThanOrEqual(60 + DUNGEONS.mist_forest.clearGold)
    expect(g.st.pending?.type).toBe('firstClear')
    g.chooseFirstClear('wooden_staff')
    // The boss drop and any elite blueprint were banked with the rest of the loot.
    expect(g.st.village.blueprints).toContain('rotroot_staff')
    expect(g.st.village.blueprints).toContain('wooden_staff')
    expect(g.st.village.blueprints[0]).toBe('leather_cap')
    expect(g.st.village.bossKilled).toEqual(['mist_forest'])
    expect(g.st.village.cleared).toEqual(['mist_forest'])

    // A second clear is no longer a first clear and does not ask again.
    g.enterDungeon('mist_forest')
    climb(g)
    g.moveTo(bossNode(g).id)
    for (const m of g.st.run!.monsters) m.hp = 0
    g.endBattleTurn()
    expect(g.st.lastResult?.firstClear).toBe(false)
    expect(g.st.pending).toBeNull()
  })
})

describe('death and salvage', () => {
  it('keeps gear, lets the player choose what to save, and loses the rest', () => {
    const g = enter(12)
    const run = g.st.run!
    run.loot.materials.wood = 7
    run.loot.materials.wolf_pelt = 2
    run.loot.gold = 33
    run.loot.blueprints.push('traveler_amulet')
    die(g)
    expect(run.status).toBe('dead')
    expect(g.st.pending).toEqual({ type: 'salvage', cap: 1 })
    const candidates = g.salvageCandidates()
    expect(candidates).toHaveLength(4)
    const blueprint = candidates.find((e) => e.kind === 'blueprint')!
    g.salvage(candidates)
    expect(g.st.pending?.type).toBe('salvage')
    g.salvage([blueprint])
    expect(g.st.run).toBeNull()
    expect(g.st.lastResult?.outcome).toBe('dead')
    expect(g.st.lastResult?.gained).toEqual([blueprint])
    expect(g.st.lastResult?.lost).toHaveLength(3)
    expect(g.st.village.blueprints).toContain('traveler_amulet')
    expect(g.st.village.bag).toEqual({})
    expect(g.st.village.gold).toBe(60)
    expect(g.st.village.equip.weapon?.bp).toBe('old_club')
    expect(g.st.village.stats.deaths).toBe(1)
  })

  it('raises the salvage cap with the smithing level and a pouch', () => {
    const g = enter(13)
    g.st.village.smithing.level = 7
    g.st.village.equip.pouch = { ...weapon('cloth_pouch'), slot: 'pouch', base: { atk: 0, def: 0, hp: 0 } }
    die(g)
    expect(g.st.pending).toEqual({ type: 'salvage', cap: 4 })
  })
})

describe('the merchant event', () => {
  it('sells wares for the run purse and closes when leaving', () => {
    const g = enter(14)
    const run = g.st.run!
    // Turn the first step into a merchant visit.
    const node = reachableNodes(run.route, run.cursor)[0]
    node.kind = 'event'
    node.event = 'shop'
    node.enemies = []
    g.moveTo(node.id)
    const ev = run.event!
    expect(ev.kind).toBe('shop')
    expect(ev.wares).toHaveLength(3)
    // Nothing is affordable without gold.
    expect(g.buyWare(0)).toBe(false)
    run.loot.gold = 200
    g.st.village.potions = 0
    expect(g.buyWare(0)).toBe(true)
    expect(ev.wares[0].sold).toBe(true)
    expect(g.st.village.potions).toBe(1)
    expect(run.loot.gold).toBeLessThan(200)
    // A sold ware is not for sale twice.
    expect(g.buyWare(0)).toBe(false)
    g.leaveEvent()
    expect(run.event).toBeNull()
    // The tent is gone: the node is done and cannot be re-entered.
    g.moveTo(node.id)
    expect(run.event).toBeNull()
  })
})

describe('return scroll', () => {
  it('banks everything gathered', () => {
    const g = enter(15)
    g.st.run!.loot.materials.wood = 5
    g.st.village.potions = 0
    g.scroll()
    expect(g.st.lastResult?.outcome).toBe('escaped')
    expect(g.st.village.scrolls).toBe(0)
    expect(g.st.village.bag.wood).toBe(5)
    expect(g.st.village.stats.runs).toBe(1)
    g.scroll()
    expect(g.st.village.stats.runs).toBe(1)
  })

  it('pays the amulet gold trait as the thirty percent its text promises', () => {
    const g = enter(151)
    g.st.village.equip.amulet = { ...weapon('traveler_amulet'), slot: 'amulet', base: { atk: 0, def: 1, hp: 5 } }
    g.st.run!.loot.gold = 100
    g.scroll()
    expect(g.st.village.gold).toBe(60 + 130)
  })
})

describe('saving mid-run', () => {
  it('round-trips exactly and the reloaded game plays out identically', () => {
    const g = enter(16)
    const step = (game: Game): void => {
      const run = game.st.run
      if (!run || run.status !== 'active') return
      if (run.event) {
        game.leaveEvent()
        return
      }
      const reach = reachableNodes(run.route, run.cursor)
      if (!reach.length) return
      game.moveTo(reach[0].id)
      resolveBattles(game)
    }
    for (let i = 0; i < 20; i++) step(g)
    const json = g.serialize()
    const back = Game.deserialize(json)
    expect(back).not.toBeNull()
    expect(back!.serialize()).toBe(json)
    expect(Game.deserialize('{not json')).toBeNull()
    expect(Game.deserialize(JSON.stringify({ v: 99 }))).toBeNull()

    const g2 = Game.deserialize(json)!
    for (let i = 0; i < 40; i++) {
      step(g)
      step(g2)
    }
    expect(g2.serialize()).toBe(g.serialize())
  })
})

describe('skills and enabled slots', () => {
  it('enables at most four actives and drops skills that are no longer worn', () => {
    const g = Game.newGame(17)
    const v = g.st.village
    v.equip.weapon = weapon('iron_sword', { skill: { uid: 901, id: 'heavy_slash', level: 1 } })
    syncEnabled(g.st, true)
    expect(v.enabled).toEqual([901])
    v.equip.weapon = weapon('iron_sword')
    syncEnabled(g.st, true)
    expect(v.enabled).toEqual([])
    v.enabled = [1, 2, 3, 4]
    g.toggleSkill(905)
    expect(v.enabled).toEqual([1, 2, 3, 4])
  })

  it('plays the fireball card, and the staff trait burns every enemy', () => {
    const g = enter(18)
    const run = g.st.run!
    g.st.village.equip.weapon = weapon('wooden_staff', { skill: { uid: 911, id: 'fireball', level: 1 } })
    syncEnabled(g.st, true)
    const node = reachableNodes(run.route, run.cursor).find((n) => n.kind === 'combat')!
    node.enemies = ['slime']
    g.moveTo(node.id)
    const m = run.monsters[0]
    m.hp = 500
    m.maxHp = 500
    const fireball = drawIntoHand(g, 'fireball')
    g.playCard(fireball.uid)
    expect(m.hp).toBeLessThan(500)
    // The staff's own trait sets the survivors ablaze.
    expect(m.burn).toBe(3)
  })

  it('only burns through the trait while the staff with it is worn', () => {
    const g = enter(181)
    const run = g.st.run!
    g.st.village.equip.weapon = weapon('old_club', {
      sockets: [{ kind: 'skill', skill: { uid: 912, id: 'fireball', level: 1 } }],
    })
    syncEnabled(g.st, true)
    const node = reachableNodes(run.route, run.cursor).find((n) => n.kind === 'combat')!
    node.enemies = ['slime']
    g.moveTo(node.id)
    const m = run.monsters[0]
    m.hp = 500
    m.maxHp = 500
    const fireball = drawIntoHand(g, 'fireball')
    g.playCard(fireball.uid)
    expect(m.hp).toBeLessThan(500)
    expect(m.burn).toBe(0)
  })
})

describe('the headless player', () => {
  it('finishes dungeon runs without getting stuck', () => {
    for (let seed = 20; seed < 60; seed++) {
      const g = Game.newGame(seed)
      g.st.village.potions = 5
      const result = playDungeon(g, 'mist_forest', { boss: 'healthy' })
      expect(result).not.toBeNull()
      expect(['dead', 'escaped', 'cleared']).toContain(result!.outcome)
      expect(g.st.run).toBeNull()
      expect(g.st.pending).toBeNull()
      expect(g.st.lastResult).toBeNull()
      expect(g.st.village.stats.runs).toBe(1)
    }
  })
})

describe('apprentice materials', () => {
  it('banks the gift once, across a save and a second expedition', () => {
    const g = enter(17)
    const run = g.st.run!
    expect(run.route.layers).toHaveLength(10)
    g.moveTo(reachableNodes(run.route, -1)[0].id)
    resolveBattles(g)
    expect(g.st.village.bag.wolf_pelt).toBe(3)
    expect(run.loot.materials.wolf_pelt).toBeUndefined()
    const restored = Game.deserialize(g.serialize())!
    restored.scroll()
    expect(restored.st.lastResult?.apprenticePelts).toBe(3)
    restored.dismissResult()
    restored.enterDungeon('mist_forest')
    restored.moveTo(reachableNodes(restored.st.run!.route, -1)[0].id)
    resolveBattles(restored)
    expect(restored.st.village.bag.wolf_pelt).toBe(3)
    expect(restored.st.run!.apprenticePelts).toBeUndefined()
  })

  it('does not pay on immediate retreat and reports saved route length', () => {
    const g = enter(19)
    const layers = g.st.run!.route.layers
    while (layers.length < 16) layers.push([])
    const restored = Game.deserialize(g.serialize())!
    restored.scroll()
    expect(restored.st.lastResult?.total).toBe(16)
    expect(restored.st.village.bag.wolf_pelt).toBeUndefined()
  })
})
