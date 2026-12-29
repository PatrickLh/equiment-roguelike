import {
  MAX_BOSS_ENEMIES,
  applyCard,
  cardView,
  enemiesOf,
  enemyPhase,
  initBattle,
  nextRound,
} from './battle'
import { gainXp, playerView } from './combat'
import type { Ctx } from './ctx'
import {
  BLUEPRINTS,
  CONSUMABLES,
  DUNGEONS,
  DUNGEON_LIST,
  MONSTERS,
  blueprintName,
  materialName,
} from './data'
import { computeStats } from './items'
import { generateRoute, nodeOf, reachableNodes, rollCache, rollChest, rollWares, routeLayers, spawnParty } from './route'
import type { EventKind, FloorItem, Loot, LootEntry, Monster, RunState, RunStatus, Ware } from './types'
import { addMaterial, generalBlueprints, learnBlueprint, salvageCapOf } from './village'

// A campfire before the boss restores this share of maximum health. The node
// route cannot be sneaked through like the grid map, so the pre-boss rest is
// the run's main safety valve.
export const CAMPFIRE_HEAL = 1

export function activeRun(c: Ctx): RunState | null {
  const r = c.st.run
  return r && r.status === 'active' ? r : null
}

export function pickupText(it: FloorItem): string {
  switch (it.kind) {
    case 'material':
      return `拾取 ${materialName(it.id ?? '')} ×${it.qty}`
    case 'gold':
      return `拾取 ${it.qty} 金币`
    case 'blueprint':
      return `捡到图纸：${blueprintName(it.id ?? '')}`
    case 'pages':
      return `拾取图纸残页 ×${it.qty}`
    case 'potion':
      return '拾取治疗药水'
    case 'scroll':
      return '拾取回程券'
  }
}

function collect(c: Ctx, it: FloorItem, quiet = false): void {
  const run = c.st.run!
  const v = c.st.village
  switch (it.kind) {
    case 'material':
      if (it.id) addMaterial(run.loot.materials, it.id, it.qty)
      break
    case 'gold':
      run.loot.gold += it.qty
      break
    case 'blueprint':
      if (it.id) run.loot.blueprints.push(it.id)
      break
    case 'pages':
      run.loot.pages += it.qty
      break
    case 'potion':
      if (v.potions >= CONSUMABLES.potion.max) {
        c.note('药水已经带满，没法再拿。', 'bad')
        return
      }
      v.potions++
      run.foundPotions = (run.foundPotions ?? 0) + 1
      break
    case 'scroll':
      if (v.scrolls >= CONSUMABLES.scroll.max) {
        c.note('回程券已经带满，没法再拿。', 'bad')
        return
      }
      v.scrolls++
      run.foundScrolls = (run.foundScrolls ?? 0) + 1
      break
  }
  c.emit({ t: 'pickup', kind: it.kind, id: it.id, qty: it.qty })
  if (!quiet) c.note(pickupText(it))
}

function bossBlueprint(dungeonId: string): string | undefined {
  return Object.values(BLUEPRINTS).find((b) => b.boss && b.dungeon === dungeonId)?.id
}

function takeBlueprint(c: Ctx): string | null {
  const pool = c.st.run!.bpPool
  if (!pool.length) return null
  return pool.splice(c.rng.int(0, pool.length - 1), 1)[0]
}

function onMonsterDeath(c: Ctx, m: Monster): void {
  const run = c.st.run!
  const def = MONSTERS[m.id]
  run.kills++
  c.emit({ t: 'die', uid: m.uid, boss: m.boss })
  gainXp(c, def.xp)

  const gains: string[] = []
  const gold = c.rng.int(def.gold[0], def.gold[1])
  if (gold > 0) {
    collect(c, { kind: 'gold', qty: gold }, true)
    gains.push(`${gold} 金币`)
  }
  for (const drop of def.drops) {
    if (!c.rng.chance(drop.chance)) continue
    const qty = c.rng.int(drop.min ?? 1, drop.max ?? 1)
    collect(c, { kind: 'material', id: drop.id, qty }, true)
    gains.push(`${materialName(drop.id)} ×${qty}`)
  }
  c.note(gains.length ? `击败了${def.name}，获得 ${gains.join('、')}` : `击败了${def.name}。`, 'good')

  if (m.elite) {
    const bp = takeBlueprint(c)
    if (bp) collect(c, { kind: 'blueprint', id: bp, qty: 1 })
    else collect(c, { kind: 'pages', qty: 3 })
  }
  if (m.boss) {
    c.emit({ t: 'shake', power: 10 })
    if (!run.bossDead) {
      run.bossDead = true
      const bp = bossBlueprint(run.dungeon)
      if (bp) {
        const first = !c.st.village.bossKilled.includes(run.dungeon)
        collect(c, { kind: 'blueprint', id: bp, qty: 1 })
        if (!first) c.note('这张 Boss 图纸已经学过，带回去会转成残页。')
      }
    }
  }
}

function reap(c: Ctx): void {
  const run = c.st.run!
  if (!run.monsters.some((m) => m.hp <= 0)) return
  const dead = run.monsters.filter((m) => m.hp <= 0)
  run.monsters = run.monsters.filter((m) => m.hp > 0)
  for (const m of dead) onMonsterDeath(c, m)
}

export function enterDungeon(c: Ctx, dungeonId: string): boolean {
  const st = c.st
  const v = st.village
  const d = DUNGEONS[dungeonId]
  if (st.run || !d || !v.unlocked.includes(dungeonId)) return false
  st.run = {
    dungeon: dungeonId,
    rng: c.rng.s,
    route: generateRoute({ rng: c.rng, dungeon: d }),
    cursor: -1,
    event: null,
    player: {
      hp: computeStats(v, 1).stats.maxHp,
      level: 1,
      xp: 0,
      poison: 0,
      burn: 0,
    },
    monsters: [],
    loot: { materials: {}, blueprints: [], gold: 0, pages: 0 },
    bossDead: false,
    bpPool: generalBlueprints(dungeonId).filter((b) => !v.blueprints.includes(b)),
    status: 'active',
    battle: null,
    steps: 0,
    kills: 0,
  }
  st.pending = null
  st.lastResult = null
  v.stats.runs++
  const layers = routeLayers(d)
  c.note(`进入${d.name}：沿节点一路向上，最上层是${MONSTERS[d.boss]?.name ?? 'Boss'}。`)
  c.note(`路线共 ${layers} 层节点，战斗、宝箱和事件都在路上。`, 'info')
  return true
}

function die(c: Ctx): void {
  const run = c.st.run!
  run.status = 'dead'
  c.st.village.stats.deaths++
  c.emit({ t: 'playerDie' })
  c.note('你倒下了。打造过的装备都还在，但这次拾取的战利品只能抢救一部分。', 'bad')
  c.st.pending = { type: 'salvage', cap: salvageCapOf(c.st) }
}

// ---------- moving along the route ----------

// Which node a battle belongs to, so victory can finish the run at the boss.
function currentNode(c: Ctx) {
  const run = c.st.run!
  return run.cursor >= 0 ? nodeOf(run.route, run.cursor) : null
}

function startNodeBattle(c: Ctx, node: NonNullable<ReturnType<typeof currentNode>>): void {
  const run = c.st.run!
  const boss = node.kind === 'boss'
  const foes = spawnParty(node, () => c.st.nextUid++).slice(0, boss ? MAX_BOSS_ENEMIES : undefined)
  run.monsters = foes
  initBattle(c, foes.map((m) => m.uid), boss ? 'boss' : 'node')
  c.emit({ t: 'battleStart', boss, enemies: foes.map((m) => m.uid) })
  const names = foes.map((m) => MONSTERS[m.id]?.name).join('、')
  if (boss) c.note(`${names}挡在出口前，最后的战斗开始了！`, 'bad')
  else c.note(`与${names}遭遇，战斗开始！`, 'skill')
}

function resolveEventNode(c: Ctx, event: EventKind): void {
  const run = c.st.run!
  const d = DUNGEONS[run.dungeon]
  if (event === 'heal') {
    const max = playerView(c).stats.maxHp
    const amount = Math.min(max - run.player.hp, Math.round(max * CAMPFIRE_HEAL))
    run.player.poison = 0
    run.player.burn = 0
    if (amount > 0) {
      run.player.hp += amount
      c.emit({ t: 'heal', amount })
      c.note(`在篝火边睡了一觉，恢复 ${amount} 点生命。`, 'good')
    } else {
      c.note('在篝火边睡了一觉，毒与火都散了。', 'good')
    }
    return
  }
  if (event === 'cache') {
    c.note('翻检一堆散落的行囊……', 'info')
    for (const it of rollCache(c.rng, d)) collect(c, it)
    return
  }
  // shop
  const wares: Ware[] = rollWares(c.rng, d).map((w) => ({ ...w, sold: false }))
  run.event = { nodeId: run.cursor, kind: 'shop', wares }
  c.note('路边支着一座行商的帐篷，愿意用金币换补给。', 'info')
}

// Steps to a reachable node and resolves whatever waits there. Combat and
// elite nodes freeze the route behind a card battle; the boss node ends the
// run with victory; chests and events resolve on the spot.
export function moveTo(c: Ctx, nodeId: number): void {
  const run = activeRun(c)
  if (!run || c.st.pending || run.battle || run.event) return
  const node = nodeOf(run.route, nodeId)
  if (!node || node.done) return
  const legal = reachableNodes(run.route, run.cursor).some((n) => n.id === nodeId)
  if (!legal) return

  run.cursor = nodeId
  node.done = true
  run.steps++
  c.emit({ t: 'node', id: nodeId, kind: node.kind })

  if (node.kind === 'combat' || node.kind === 'elite' || node.kind === 'boss') {
    startNodeBattle(c, node)
    return
  }
  if (node.kind === 'chest') {
    const d = DUNGEONS[run.dungeon]
    c.note('打开了宝箱。', 'good')
    for (const it of rollChest(c.rng, d, run.bpPool)) collect(c, it)
    return
  }
  resolveEventNode(c, node.event ?? 'cache')
}

// Buys one ware of the merchant event with the run's loot purse.
export function buyWare(c: Ctx, index: number): boolean {
  const run = activeRun(c)
  const ev = run?.event
  if (!run || !ev || ev.kind !== 'shop') return false
  const ware = ev.wares[index]
  if (!ware || ware.sold) return false
  if (run.loot.gold < ware.price) {
    c.note('口袋里的金币不够。', 'bad')
    return false
  }
  const v = c.st.village
  if (ware.kind === 'potion' && v.potions >= CONSUMABLES.potion.max) {
    c.note('药水已经带满。', 'bad')
    return false
  }
  if (ware.kind === 'scroll' && v.scrolls >= CONSUMABLES.scroll.max) {
    c.note('回程券已经带满。', 'bad')
    return false
  }
  run.loot.gold -= ware.price
  ware.sold = true
  if (ware.kind === 'potion') {
    v.potions++
    run.foundPotions = (run.foundPotions ?? 0) + 1
    c.note(`买下治疗药水（${ware.price} 金币）。`, 'good')
  } else if (ware.kind === 'scroll') {
    v.scrolls++
    run.foundScrolls = (run.foundScrolls ?? 0) + 1
    c.note(`买下回程券（${ware.price} 金币）。`, 'good')
  } else if (ware.kind === 'material' && ware.id) {
    collect(c, { kind: 'material', id: ware.id, qty: ware.qty })
    c.note(`买下 ${materialName(ware.id)} ×${ware.qty}（${ware.price} 金币）。`, 'good')
  }
  return true
}

// Leaves the merchant's tent; the node is already resolved.
export function leaveEvent(c: Ctx): void {
  const run = activeRun(c)
  if (!run?.event) return
  run.event = null
  c.note('收拾行装，继续赶路。', 'info')
}

// ---------- card battles ----------

// Ends a battle that the player won: the route wakes up again, the fallen are
// already reaped, and the boss node completes the run.
function battleVictory(c: Ctx): void {
  const run = c.st.run!
  run.battle = null
  run.monsters = []
  c.emit({ t: 'battleEnd', won: true })
  c.note('战斗胜利！', 'good')
  const v = c.st.village
  if (run.dungeon === 'mist_forest' && !v.apprenticeReward && !v.stats.crafts && !v.stats.clears) {
    const qty = BLUEPRINTS.leather_cap.cost.wolf_pelt
    addMaterial(v.bag, 'wolf_pelt', qty)
    v.apprenticeReward = true
    run.apprenticePelts = qty
    c.note(`首战奖励！师父已将狼皮 ×${qty} 存入村庄，可打造皮帽。`, 'good')
  }
  const node = currentNode(c)
  const { stats, traits } = playerView(c)
  if (node?.kind !== 'boss' && traits.has('rest_on_descend')) {
    const amount = Math.min(stats.maxHp - run.player.hp, Math.round(stats.maxHp * .15))
    if (amount > 0) {
      run.player.hp += amount
      c.emit({ t: 'heal', amount })
      c.note(`安稳恢复了 ${amount} 点生命。`, 'good')
    }
  }
  if (node?.kind === 'boss') {
    c.emit({ t: 'clear' })
    finishRun(c, 'cleared')
  }
}

function checkBattleEnd(c: Ctx): boolean {
  const run = c.st.run
  if (!run?.battle) return true
  if (!enemiesOf(run).length) {
    battleVictory(c)
    return true
  }
  return false
}

// Plays one card from the hand. `targetUid` picks the victim of single-target
// cards; without it the front enemy takes the hit.
export function playCard(c: Ctx, cardUid: number, targetUid?: number): void {
  const run = activeRun(c)
  if (!run?.battle) return
  const b = run.battle
  const idx = b.hand.findIndex((h) => h.uid === cardUid)
  if (idx < 0) return
  const card = b.hand[idx]
  const view = playerView(c)
  const cv = cardView(card, view)
  if (b.energy < cv.cost) {
    c.note('能量不够了。', 'bad')
    return
  }
  const foes = enemiesOf(run)
  let target: Monster | null = null
  if (cv.hits === 'one') {
    const picked = targetUid !== undefined ? foes.find((m) => m.uid === targetUid) : undefined
    target = picked ?? foes[0] ?? null
    if (!target) return
  }
  b.energy -= cv.cost
  b.hand.splice(idx, 1)
  b.discard.push(card)
  applyCard(c, card, target)
  reap(c)
  checkBattleEnd(c)
}

// Ends the player's turn: the enemies act on their telegraphed intents, then a
// fresh hand is drawn and new intents are shown.
export function endBattleTurn(c: Ctx): void {
  const run = activeRun(c)
  if (!run?.battle) return
  const b = run.battle
  b.discard.push(...b.hand)
  b.hand = []
  enemyPhase(c)
  reap(c)
  if (run.player.hp <= 0) {
    run.battle = null
    die(c)
    return
  }
  if (checkBattleEnd(c)) return
  nextRound(c)
}

// A potion inside a battle is a free action: it never spends energy or the turn.
export function battlePotion(c: Ctx): boolean {
  const run = activeRun(c)
  if (!run?.battle) return false
  const v = c.st.village
  if (v.potions <= 0) {
    c.note('没有药水了。', 'bad')
    return false
  }
  const p = run.player
  const max = playerView(c).stats.maxHp
  if (p.hp >= max) {
    c.note('生命是满的。', 'bad')
    return false
  }
  v.potions--
  if (run.foundPotions) run.foundPotions--
  const amount = Math.min(max - p.hp, Math.round(max * (CONSUMABLES.potion.healPct ?? 0.4)))
  p.hp += amount
  c.emit({ t: 'heal', amount })
  c.note(`喝下治疗药水，恢复 ${amount} 点生命。`, 'good')
  return true
}

export function usePotion(c: Ctx): void {
  const run = activeRun(c)
  if (!run || c.st.pending || run.event) return
  if (run.battle) {
    battlePotion(c)
    return
  }
  const v = c.st.village
  if (v.potions <= 0) {
    c.note('没有药水了。', 'bad')
    return
  }
  const p = run.player
  const max = playerView(c).stats.maxHp
  if (p.hp >= max) {
    c.note('生命是满的。', 'bad')
    return
  }
  v.potions--
  if (run.foundPotions) run.foundPotions--
  const amount = Math.min(max - p.hp, Math.round(max * (CONSUMABLES.potion.healPct ?? 0.4)))
  p.hp += amount
  c.emit({ t: 'heal', amount })
  c.note(`喝下治疗药水，恢复 ${amount} 点生命。`, 'good')
}

// Abandonment skips banking, salvage, boss credit and clear rewards.
export function abandonRun(c: Ctx): void {
  const run = activeRun(c)
  if (!run || c.st.pending || run.player.hp <= 0) return
  const v = c.st.village
  v.potions = Math.max(0, v.potions - (run.foundPotions ?? 0))
  v.scrolls = Math.max(0, v.scrolls - (run.foundScrolls ?? 0))
  if (run.apprenticePelts) {
    const left = (v.bag.wolf_pelt ?? 0) - run.apprenticePelts
    if (left > 0) v.bag.wolf_pelt = left
    else delete v.bag.wolf_pelt
    v.apprenticeReward = false
  }
  c.st.run = null
  c.st.lastResult = null
  c.note('已退出副本，未带回战利品。', 'info')
}

export function useScroll(c: Ctx): void {
  const run = activeRun(c)
  if (!run || c.st.pending) return
  if (run.battle) {
    c.note('战斗中用不了回程券！', 'bad')
    return
  }
  if (run.event) {
    c.note('先离开帐篷再考虑回程。', 'info')
    return
  }
  if (c.st.village.scrolls <= 0) {
    c.note('没有回程券。', 'bad')
    return
  }
  c.st.village.scrolls--
  c.emit({ t: 'escape' })
  finishRun(c, 'escaped')
}

export function cancelPending(c: Ctx): void {
  const pending = c.st.pending
  if (!pending) return
  // Death and the first-clear reward must be resolved; anything else can be dismissed.
  if (pending.type === 'salvage' || pending.type === 'firstClear') return
  c.st.pending = null
}

export function lootEntries(loot: Loot): LootEntry[] {
  const out: LootEntry[] = []
  for (const [id, qty] of Object.entries(loot.materials)) if (qty > 0) out.push({ kind: 'material', id, qty })
  for (const id of loot.blueprints) out.push({ kind: 'blueprint', id, qty: 1 })
  if (loot.gold > 0) out.push({ kind: 'gold', qty: loot.gold })
  if (loot.pages > 0) out.push({ kind: 'pages', qty: loot.pages })
  return out
}

// Each kind of entry appears at most once in a loot list, so value equality identifies an entry.
function sameEntry(a: LootEntry, b: LootEntry): boolean {
  return a.kind === b.kind && a.id === b.id && a.qty === b.qty
}

// Moves loot into the village. Returns what the player actually got, after the
// gold trait and duplicate-blueprint conversion.
function bankLoot(c: Ctx, entries: LootEntry[]): LootEntry[] {
  const v = c.st.village
  const view = playerView(c)
  const gained: LootEntry[] = []
  for (const e of entries) {
    if (e.kind === 'material' && e.id) {
      addMaterial(v.bag, e.id, e.qty)
      gained.push(e)
    } else if (e.kind === 'gold') {
      const amount = Math.round(e.qty * (1 + view.stats.gold / 100))
      v.gold += amount
      gained.push({ ...e, qty: amount })
    } else if (e.kind === 'pages') {
      v.pages += e.qty
      gained.push(e)
    } else if (e.kind === 'blueprint' && e.id) {
      const fresh = !v.blueprints.includes(e.id)
      learnBlueprint(c, e.id)
      gained.push(fresh ? e : { kind: 'pages', qty: 3 })
    }
  }
  return gained
}

export function finishRun(c: Ctx, outcome: Exclude<RunStatus, 'active'>, kept?: LootEntry[]): void {
  const st = c.st
  const run = st.run!
  const v = st.village
  const d = DUNGEONS[run.dungeon]
  const all = lootEntries(run.loot)
  const keptList = kept ?? all
  const lost = kept ? all.filter((e) => !kept.some((k) => sameEntry(k, e))) : []
  const gained = bankLoot(c, keptList)

  const firstClear = outcome === 'cleared' && !v.cleared.includes(run.dungeon)
  if (outcome === 'cleared') {
    v.stats.clears++
    if (!v.cleared.includes(run.dungeon)) v.cleared.push(run.dungeon)
    v.gold += d.clearGold
    const index = DUNGEON_LIST.findIndex((x) => x.id === run.dungeon)
    const next = DUNGEON_LIST[index + 1]
    if (next && !v.unlocked.includes(next.id)) {
      v.unlocked.push(next.id)
      c.note(`解锁了新副本：${next.name}！`, 'good')
    }
  }
  if (run.bossDead && !v.bossKilled.includes(run.dungeon)) v.bossKilled.push(run.dungeon)

  st.lastResult = {
    apprenticePelts: run.apprenticePelts,
    dungeon: run.dungeon,
    outcome,
    steps: run.steps,
    total: run.route.layers.length,
    kills: run.kills,
    level: run.player.level,
    gained,
    lost,
    bossKilled: run.bossDead,
    firstClear,
  }
  st.run = null
  st.pending = firstClear ? { type: 'firstClear', choices: d.firstChoice } : null
}
