import { MONSTERS } from './data'
import { damageRoll, xpToNext } from './formulas'
import { computeStats } from './items'
import type { Ctx } from './ctx'
import type { Elem, Monster, RunState, Stats } from './types'

export interface PlayerView {
  stats: Stats
  traits: Set<string>
}

export const MAX_LEVEL = 30

export function playerView(c: Ctx): PlayerView {
  const run: RunState = c.st.run!
  const { stats, traits } = computeStats(c.st.village, run.player.level)
  return { stats, traits }
}

export function elementMultiplier(view: PlayerView, elem: Elem): number {
  if (elem !== 'fire') return 1
  return 1 + view.stats.fire / 100 + (view.traits.has('fire_power') ? 0.3 : 0)
}

// Damage from the player to a monster. Returns the amount dealt.
export function hitMonster(
  c: Ctx,
  m: Monster,
  mult: number,
  elem: Elem,
  opts: { ignoreDef?: boolean; canCrit?: boolean } = {},
): number {
  const view = playerView(c)
  let amount = damageRoll(
    c.rng,
    view.stats.atk,
    m.def,
    mult * elementMultiplier(view, elem),
    opts.ignoreDef,
  )
  const crit = (opts.canCrit ?? true) && c.rng.chance(Math.min(0.75, view.stats.crit / 100))
  if (crit) amount = Math.round(amount * 1.6)
  amount = Math.max(1, amount)
  m.hp -= amount
  c.emit({ t: 'hit', amount, crit, player: false, elem, uid: m.uid })
  if (crit) c.emit({ t: 'shake', power: 4 })
  return amount
}

export function gainXp(c: Ctx, amount: number): void {
  const p = c.st.run!.player
  p.xp += amount
  while (p.level < MAX_LEVEL && p.xp >= xpToNext(p.level)) {
    p.xp -= xpToNext(p.level)
    p.level++
    p.hp = playerView(c).stats.maxHp
    c.emit({ t: 'levelup', level: p.level })
    c.note(`升到 ${p.level} 级，生命全满。`, 'good')
  }
}

// Damage from a monster to the player. Returns 0 when dodged.
export function mitigatedDamage(view: PlayerView, hp: number, amount: number): number {
  if (view.traits.has('last_stand') && hp < view.stats.maxHp * 0.3) amount = Math.max(1, Math.round(amount / 2))
  return Math.max(1, Math.round(amount * view.stats.dmgTaken))
}

export function hitPlayer(c: Ctx, attacker: Monster, mult = 1): number {
  const p = c.st.run!.player
  const view = playerView(c)
  if (c.rng.chance(Math.min(0.6, view.stats.dodge / 100))) {
    c.emit({ t: 'miss' })
    return 0
  }
  let amount = damageRoll(c.rng, attacker.atk, view.stats.def, mult)
  amount = mitigatedDamage(view, p.hp, amount)

  // Card battles absorb damage with block first.
  const b = c.st.run?.battle
  if (b && b.block > 0) {
    const absorbed = Math.min(b.block, amount)
    b.block -= absorbed
    amount -= absorbed
    if (absorbed > 0) {
      c.emit({ t: 'status', text: `格挡 ${absorbed}`, color: 0x9fc8ff })
      c.emit({ t: 'block', amount: absorbed })
    }
    if (amount <= 0) return 0
  }

  p.hp -= amount
  c.emit({ t: 'hit', amount, player: true })

  const def = MONSTERS[attacker.id]
  if (def?.poison && p.poison < def.poison) {
    p.poison = def.poison
    c.emit({ t: 'status', text: '中毒', color: 0x9be36a })
  }
  if (def?.burn && p.burn < def.burn) {
    p.burn = def.burn
    c.emit({ t: 'status', text: '着火', color: 0xff8a3c })
  }
  // In a card battle every attacker is standing next to the hero, so thorns
  // always bites back.
  if (view.traits.has('thorns') && c.st.run?.battle && attacker.hp > 0) {
    attacker.hp -= 2
    c.emit({ t: 'hit', amount: 2, player: false, uid: attacker.uid })
  }
  return amount
}

// Lingering damage never kills outright: it leaves the player at 1 hp.
export function tickPlayer(c: Ctx, amount: number): void {
  const p = c.st.run!.player
  if (p.hp <= 1) return
  const dealt = Math.min(amount, p.hp - 1)
  p.hp -= dealt
  c.emit({ t: 'hit', amount: dealt, player: true })
}
