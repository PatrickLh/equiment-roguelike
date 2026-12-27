import { cardView, enemiesOf, intentDamage } from './battle'
import { SKILLS } from './data'
import { skillMult } from './formulas'
import { computeStats } from './items'
import { reachableNodes } from './route'
import type { Game } from './game'
import type { BattleCard, LootEntry, RouteNode } from './types'

// A headless player used for balance simulation and regression tests. It walks
// the node route like a person would: it reads its health, prefers a campfire
// when hurt, hunts chests, avoids the elite unless healthy, and fights the
// boss of the last layer only when it trusts its remaining health.

export interface SimPolicy {
  // 'healthy' takes the boss when arriving at the last layer above 65% hp.
  boss?: 'never' | 'healthy'
  // Take every fight, including elites, instead of sneaking past what can be avoided.
  aggressive?: boolean
}

export interface SimResult {
  outcome: 'dead' | 'escaped' | 'cleared'
  steps: number
  total: number
  level: number
  kills: number
  bossKilled: boolean
}

function salvagePriority(e: LootEntry): number {
  if (e.kind === 'blueprint') return 0
  if (e.kind === 'material') return e.id === 'rotroot_heart' || e.id === 'magma_core' ? 1 : 2
  if (e.kind === 'gold') return 3
  return 4
}

export class Bot {
  constructor(
    private g: Game,
    private policy: SimPolicy,
  ) {}

  step(): void {
    const run = this.g.st.run
    if (!run || run.status !== 'active') return
    if (run.battle) {
      this.battleStep()
      return
    }
    this.routeStep()
  }

  // ---------- the card battle ----------

  private battleStep(): void {
    const g = this.g
    const run = g.st.run!
    const b = run.battle!
    const view = computeStats(g.st.village, run.player.level)
    const p = run.player

    if (p.hp < view.stats.maxHp * 0.35 && g.st.village.potions > 0) {
      g.battlePotion()
      return
    }

    const foes = enemiesOf(run)
    const incoming = foes.reduce((sum, m) => {
      const d = m.intent ? intentDamage(view.stats.def, m, m.intent) : null
      return sum + (d ? (d.min + d.max) / 2 : 0)
    }, 0)

    const playable = b.hand
      .map((card) => ({ card, view: cardView(card, view) }))
      .filter((h) => h.view.cost <= b.energy)

    // A card that finishes an enemy outright is always best.
    for (const h of playable) {
      if (h.view.id === 'defend') continue
      const victim = foes.find((m) => m.hp <= this.cardDamage(h.card, view.stats.atk, m.def))
      if (victim) {
        g.playCard(h.card.uid, h.view.targeted ? victim.uid : undefined)
        return
      }
    }

    // Blocking is worth a third of the health bar or more, or the going is
    // getting tough: the block covers the whole enemy phase at once.
    if (incoming >= p.hp * 0.3 || p.hp < view.stats.maxHp * 0.35) {
      const guardCard = playable.find((h) => h.view.id === 'defend')
      if (guardCard) {
        g.playCard(guardCard.card.uid)
        return
      }
    }

    // Area skills shine when several enemies stand; otherwise hit the weakest.
    const area = playable.find((h) => h.view.hits === 'all' && h.view.id !== 'defend')
    if (area && foes.length >= 2) {
      g.playCard(area.card.uid)
      return
    }
    const strike = playable.find((h) => h.view.id === 'strike')
    const weakest = [...foes].sort((a, b) => a.hp - b.hp)[0]
    if (strike && weakest) {
      g.playCard(strike.card.uid, strike.view.targeted ? weakest.uid : undefined)
      return
    }
    const skill = playable.find((h) => h.view.id !== 'defend')
    if (skill && weakest) {
      g.playCard(skill.card.uid, skill.view.targeted ? weakest.uid : undefined)
      return
    }

    // Nothing left to swing with: bank the block, then the turn ends.
    const defend = playable.find((h) => h.view.id === 'defend')
    if (defend) {
      g.playCard(defend.card.uid)
      return
    }
    g.endBattleTurn()
  }

  // Rough damage one card would deal to a given defence, ignoring the ±15% roll.
  private cardDamage(card: BattleCard, atk: number, def: number): number {
    if (card.id === 'defend') return 0
    if (card.id === 'strike') return Math.max(1, Math.round(atk * 0.75) - def)
    const e = SKILLS[card.id]?.effect
    if (!e) return 0
    const ignore = 'ignoreDef' in e && !!e.ignoreDef
    return Math.max(1, Math.round(atk * skillMult(e.mult, card.level)) - (ignore ? 0 : def))
  }

  // ---------- the route ----------

  private hpRatio(): number {
    const run = this.g.st.run!
    const max = computeStats(this.g.st.village, run.player.level).stats.maxHp
    return run.player.hp / Math.max(1, max)
  }

  private routeStep(): void {
    const g = this.g
    const st = g.st
    const run = st.run!

    if (run.event) {
      // A merchant is worth one potion if the purse allows it.
      if (run.event.kind === 'shop') {
        const wares = run.event.wares
        const idx = wares.findIndex((w) => !w.sold && w.price <= run.loot.gold && w.kind === 'potion')
        if (idx >= 0 && g.buyWare(idx)) return
      }
      g.leaveEvent()
      return
    }

    const hp = this.hpRatio()
    if (hp < 0.35 && st.village.potions > 0) {
      g.potion()
      return
    }

    const options = reachableNodes(run.route, run.cursor)
    if (!options.length) {
      // Nothing left to walk to: leave if possible.
      if (st.village.scrolls > 0) g.scroll()
      return
    }

    const wantsBoss = this.policy.boss === 'healthy' && hp >= 0.65
    const score = (n: RouteNode): number => {
      if (n.kind === 'boss') return wantsBoss ? 100 : -100
      if (n.kind === 'event') return n.event === 'heal' ? (hp < 0.7 ? 90 : 40) : 55
      if (n.kind === 'chest') return 70
      if (n.kind === 'elite') return this.policy.aggressive || hp >= 0.6 ? 65 : 20
      return hp >= 0.5 ? 60 : 45
    }

    // Badly hurt with an escape route: bank the loot instead of risking it.
    if (hp < 0.3 && st.village.scrolls > 0 && !options.some((n) => n.kind === 'boss' && wantsBoss)) {
      g.scroll()
      return
    }

    let best = options[0]
    let bestScore = -Infinity
    for (const n of options) {
      const s = score(n)
      if (s > bestScore) {
        bestScore = s
        best = n
      }
    }
    // Only the boss remains and the bot refuses it: escape if it can.
    if (best.kind === 'boss' && !wantsBoss) {
      if (st.village.scrolls > 0) {
        g.scroll()
        return
      }
    }
    g.moveTo(best.id)
  }
}

// Answers whatever the run left open: the salvage choice and the first-clear blueprint.
function resolveAftermath(g: Game, firstChoice: number): void {
  const pending = g.st.pending
  if (pending?.type === 'salvage') {
    const picks = g.salvageCandidates().sort((a, b) => salvagePriority(a) - salvagePriority(b))
    g.salvage(picks.slice(0, pending.cap))
  }
  const after = g.st.pending
  if (after?.type === 'firstClear') g.chooseFirstClear(after.choices[firstChoice] ?? after.choices[0])
}

export function autoResolve(g: Game, firstChoice = 0): void {
  resolveAftermath(g, firstChoice)
  g.dismissResult()
  g.takeEvents()
}

const STEP_LIMIT = 2000

// Plays one dungeon to the end and resolves the aftermath.
// Returns null if the dungeon is locked or the bot could not finish the run.
export function playDungeon(
  g: Game,
  dungeonId: string,
  policy: SimPolicy = {},
  firstChoice = 0,
): SimResult | null {
  if (!g.enterDungeon(dungeonId)) return null
  const bot = new Bot(g, policy)
  let guard = 0
  while (g.st.run && g.st.run.status === 'active' && guard++ < STEP_LIMIT) bot.step()
  const finished = !g.st.run || g.st.run.status !== 'active'
  resolveAftermath(g, firstChoice)
  const result = g.st.lastResult
  g.dismissResult()
  g.takeEvents()
  if (!result || !finished) return null
  return {
    outcome: result.outcome,
    steps: result.steps,
    total: result.total,
    level: result.level,
    kills: result.kills,
    bossKilled: result.bossKilled,
  }
}
