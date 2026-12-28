import { describe, expect, it } from 'vitest'
import { Game } from '../src/core/game'
import { computeStats } from '../src/core/items'
import { cardView, directDamage, incomingDamage } from '../src/core/battle'
import { skillMult } from '../src/core/formulas'
import { MAX_ENERGY, HAND_SIZE, BASIC_COPIES, SKILL_COPIES } from '../src/core/battle'
import { reachableNodes } from '../src/core/route'
import type { Item, Monster } from '../src/core/types'
import { syncEnabled } from '../src/core/village'

let nextUid = 5000

function weapon(bp: string, over: Partial<Item> = {}): Item {
  return { uid: ++nextUid, bp, slot: 'weapon', tier: 1, base: { atk: 5, def: 0, hp: 0 }, offset: 0, affixes: [], sockets: [], rarity: 0, ...over }
}

function enter(seed: number, dungeon = 'mist_forest'): Game {
  const g = Game.newGame(seed)
  g.enterDungeon(dungeon)
  return g
}

// Starts a battle on a reachable combat node with exactly these foes. The
// node's party is rewritten before the step, so the test controls the fight.
function combat(g: Game, ids: string[], over: Partial<Monster> = {}): Monster[] {
  const run = g.st.run!
  const node = reachableNodes(run.route, run.cursor).find((n) => n.kind === 'combat')!
  node.enemies = [...ids]
  g.moveTo(node.id)
  for (const m of g.st.run!.monsters) Object.assign(m, over)
  return g.st.run!.monsters
}

function firstCard(g: Game, id: string) {
  const hand = g.st.run!.battle!.hand
  const found = hand.find(h => h.id === id)
  if (found) return found
  // Exercise the requested card independently of route generation's RNG consumption.
  const draw = g.st.run!.battle!.draw
  const index = draw.findIndex(h => h.id === id)
  if (index < 0) throw new Error('Card absent from deck: ' + id)
  ;[hand[0], draw[index]] = [draw[index], hand[0]]
  return hand[0]
}

describe('the deck', () => {
  it('is built from basics plus three copies of every enabled skill', () => {
    const g = Game.newGame(1)
    g.st.village.equip.weapon = weapon('iron_sword', { skill: { uid: 9001, id: 'heavy_slash', level: 2 } })
    syncEnabled(g.st, true)
    g.enterDungeon('mist_forest')
    combat(g, ['slime'])
    const b = g.st.run!.battle!
    const ids = [...b.draw, ...b.hand, ...b.discard].map((x) => x.id)
    expect(ids.filter((x) => x === 'strike')).toHaveLength(BASIC_COPIES)
    expect(ids.filter((x) => x === 'defend')).toHaveLength(BASIC_COPIES)
    expect(ids.filter((x) => x === 'heavy_slash')).toHaveLength(SKILL_COPIES)
    expect(b.hand).toHaveLength(HAND_SIZE)
    expect(b.energy).toBe(MAX_ENERGY)
    expect(b.from).toBe('node')
  })
})

describe('playing cards', () => {
  it('spends energy, discards the card and damages the target', () => {
    const g = enter(21)
    const [m] = combat(g, ['slime'], { hp: 100, maxHp: 100 })
    const b = g.st.run!.battle!
    const strike = b.hand.find((h) => h.id === 'strike')!
    const before = m.hp
    g.playCard(strike.uid, m.uid)
    expect(b.energy).toBe(MAX_ENERGY - 1)
    expect(b.hand.find((h) => h.uid === strike.uid)).toBeUndefined()
    expect(b.discard.some((h) => h.uid === strike.uid)).toBe(true)
    expect(m.hp).toBeLessThan(before)
  })

  it('refuses cards the energy cannot pay for', () => {
    const g = enter(22)
    const [m] = combat(g, ['slime'])
    const b = g.st.run!.battle!
    b.energy = 0
    const card = b.hand[0]
    const hp = m.hp
    g.playCard(card.uid, m.uid)
    expect(m.hp).toBe(hp)
    expect(b.hand.some((h) => h.uid === card.uid)).toBe(true)
  })

  it('gives block from defend and block eats the incoming attack', () => {
    const g = enter(23)
    const [m] = combat(g, ['slime'], { atk: 3 })
    const b = g.st.run!.battle!
    m.intent = { kind: 'attack', mult: 1 }
    const hp = g.st.run!.player.hp
    const defend = firstCard(g, 'defend')
    g.takeEvents()
    g.playCard(defend.uid)
    const events = g.takeEvents()
    expect(events.filter(e => e.t === 'card')).toEqual([{ t: 'card', uid: defend.uid, id: 'defend', cost: 1 }])
    expect(events[0].t).toBe('card')
    expect(b.block).toBeGreaterThan(0)
    g.endBattleTurn()
    // The weak attack was fully absorbed and the block is spent.
    expect(g.st.run!.player.hp).toBe(hp)
    expect(b.block).toBe(0)
  })

  it('scales skill cards by the crafted skill level', () => {
    const g = enter(24)
    g.st.village.equip.weapon = weapon('wooden_staff', { skill: { uid: 9002, id: 'fireball', level: 3 } })
    syncEnabled(g.st, true)
    const [m] = combat(g, ['slime'], { hp: 500, maxHp: 500, def: 0 })
    const fireball = firstCard(g, 'fireball')
    const before = m.hp
    g.playCard(fireball.uid)
    // damageRoll varies ±15%, but a level 3 fireball is far above a strike.
    const dealt = before - m.hp
    expect(dealt).toBeGreaterThanOrEqual(Math.round(7 * skillMult(1.5, 3) * 0.85) - 1)
  })

  it('stuns and burns through card riders', () => {
    const g = enter(25)
    g.st.village.equip.weapon = weapon('magma_greatsword', { skill: { uid: 9003, id: 'magma_slash', level: 1 } })
    syncEnabled(g.st, true)
    const [m] = combat(g, ['slime'], { hp: 500, maxHp: 500 })
    const magma = firstCard(g, 'magma_slash')
    g.playCard(magma.uid)
    expect(m.burn).toBe(3)
    // The burn ticks at the start of the enemy phase.
    const before = m.hp
    g.endBattleTurn()
    expect(m.hp).toBeLessThan(before)
  })
})

describe('rounds and intents', () => {
  it('ends the turn: enemies act, then a fresh hand is drawn with new intents', () => {
    const g = enter(26)
    const [m] = combat(g, ['slime'], { atk: 5 })
    const b = g.st.run!.battle!
    expect(m.intent?.kind).toBe('attack')
    const round = b.round
    const hand = b.hand.map((h) => h.uid)
    const hp = g.st.run!.player.hp
    g.endBattleTurn()
    expect(g.st.run!.player.hp).toBeLessThan(hp)
    expect(b.round).toBe(round + 1)
    expect(b.energy).toBe(MAX_ENERGY)
    expect(b.hand).toHaveLength(HAND_SIZE)
    // The spent hand is somewhere in the cycle again: hand, draw or discard.
    const cycle = [...b.hand, ...b.draw, ...b.discard].map((h) => h.uid)
    expect(cycle).toEqual(expect.arrayContaining(hand))
  })

  it('respects the slow monster resting turn', () => {
    const g = enter(27)
    // crab is slow: it acts every other round
    const [m] = combat(g, ['crab'], { atk: 20, timer: 0 })
    m.intent = { kind: 'idle' }
    const hp = g.st.run!.player.hp
    g.endBattleTurn()
    expect(g.st.run!.player.hp).toBe(hp)
  })

  it('resolves a stun: the enemy loses its action', () => {
    const g = enter(28)
    const [m] = combat(g, ['wolf'], { atk: 20 })
    m.stun = 2
    const hp = g.st.run!.player.hp
    g.endBattleTurn()
    expect(g.st.run!.player.hp).toBe(hp)
    expect(m.stun).toBe(1)
  })
})

describe('battles start and end', () => {
  it('fields the whole party the node rolled', () => {
    const g = enter(29)
    const foes = combat(g, ['slime', 'wolf', 'slime'])
    expect(g.st.run!.battle!.enemies).toHaveLength(3)
    expect(foes.map((m) => m.id)).toEqual(['slime', 'wolf', 'slime'])
  })

  it('ends in victory, reaps the drops and steps the route forward', () => {
    const g = enter(30)
    const [m] = combat(g, ['slime'])
    const b = g.st.run!.battle!
    while (g.st.run?.battle) {
      const strike = b.hand.find((h) => h.id === 'strike' && b.energy > 0)
      if (strike) g.playCard(strike.uid, m.uid)
      else if (g.st.run.battle) g.endBattleTurn()
    }
    expect(g.st.run!.battle).toBeNull()
    // A slime always drops a coin or two.
    expect(g.st.run!.loot.gold).toBeGreaterThanOrEqual(1)
    expect(g.st.run!.kills).toBe(1)
    const run = g.st.run!
    expect(run.cursor).toBeGreaterThanOrEqual(0)
    expect(run.route.nodes[run.cursor].done).toBe(true)
    expect(run.route.nodes[run.cursor].kind).toBe('combat')
  })

  it('ends in death and salvage when the player falls', () => {
    const g = enter(32)
    combat(g, ['wolf'], { atk: 99 })
    g.st.run!.player.hp = 5
    g.endBattleTurn()
    expect(g.st.run!.status).toBe('dead')
    expect(g.st.run!.battle).toBeNull()
    expect(g.st.pending?.type).toBe('salvage')
    expect(g.st.village.stats.deaths).toBe(1)
  })

  it('blocks the return scroll inside a battle', () => {
    const g = enter(33)
    combat(g, ['slime'])
    g.scroll()
    expect(g.st.run!.status).toBe('active')
    expect(g.st.village.scrolls).toBe(1)
    expect(g.st.lastResult).toBeNull()
  })

  it('heals with a potion as a free action during a battle', () => {
    const g = enter(34)
    combat(g, ['slime'])
    const b = g.st.run!.battle!
    g.st.run!.player.hp = 10
    g.st.village.potions = 1
    const round = b.round
    const energy = b.energy
    g.battlePotion()
    expect(g.st.run!.player.hp).toBeGreaterThan(10)
    expect(g.st.village.potions).toBe(0)
    expect(b.round).toBe(round)
    expect(b.energy).toBe(energy)
  })
})

describe('battle forecasts', () => {
  it('does not require an enemy for a defensive card', () => {
    const view = computeStats(Game.newGame(2).st.village, 1)
    expect(cardView({ uid: 1, id: 'defend', level: 1 }, view).targeted).toBe(false)
  })

  it('bounds direct strikes without advancing the seeded game', () => {
    for (let seed = 1; seed <= 24; seed++) {
      const g = enter(seed)
      const [foe] = combat(g, ['slime'], { hp: 100, maxHp: 100 })
      const card = firstCard(g, 'strike')
      const before = g.serialize()
      const range = directDamage(computeStats(g.st.village, 1), card, foe)!
      expect(g.serialize()).toBe(before)
      g.playCard(card.uid, foe.uid)
      expect(100 - foe.hp).toBeGreaterThanOrEqual(range.min)
      expect(100 - foe.hp).toBeLessThanOrEqual(range.max)
    }
  })

  it('subtracts shared block once and skips stunned and burning casualties', () => {
    const g = enter(3)
    const foes = combat(g, ['slime', 'wolf', 'wolf'], { atk: 10, intent: { kind: 'attack' } })
    const view = computeStats(g.st.village, 1)
    view.stats.def = 0
    foes[2].stun = 1
    expect(incomingDamage(view, foes, 30, 4)).toEqual({ min: 14, max: 20 })
    Object.assign(foes[1], { burn: 1, hp: 3 })
    expect(incomingDamage(view, foes, 30, 4)).toEqual({ min: 5, max: 8 })
    expect(incomingDamage(view, foes, 30, 30)).toEqual({ min: 0, max: 0 })
  })
})
