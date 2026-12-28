import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { rollItem } from '../src/core/craft'
import { BLUEPRINTS } from '../src/core/data'
import { Game } from '../src/core/game'
import { itemScore } from '../src/core/items'
import { autoResolve, playDungeon } from '../src/core/sim'
import type { SimPolicy, SimResult } from '../src/core/sim'
import { canAfford, syncEnabled } from '../src/core/village'

const RUNS = Number(process.env.SIM_N ?? 60)

type Build = 'sword' | 'staff'

// Dresses the save in crafted gear of a tier, picked from 15 rolls per blueprint.
function outfit(g: Game, tier: 1 | 2, smithing: number, build: Build, pick: 'median' | 'best'): void {
  const v = g.st.village
  v.smithing.level = smithing
  const weapon =
    tier === 1 ? (build === 'sword' ? 'iron_sword' : 'wooden_staff') : build === 'sword' ? 'mithril_sword' : 'mystic_staff'
  const ids = [
    weapon,
    'leather_cap',
    tier === 1 ? 'leather_armor' : 'chainmail',
    'traveler_amulet',
    tier === 1 ? 'cloth_pouch' : 'leather_pouch',
  ]
  for (const id of ids) {
    const bp = BLUEPRINTS[id]
    const rolls = Array.from({ length: 15 }, () => rollItem(g.st, bp)).sort((a, b) => itemScore(a) - itemScore(b))
    v.equip[bp.slot] = pick === 'best' ? rolls[rolls.length - 1] : rolls[Math.floor(rolls.length / 2)]
  }
  v.enabled = []
  syncEnabled(g.st, true)
}

interface Row {
  name: string
  gear: 'starter' | 't1' | 't2'
  build: Build
  pick: 'median' | 'best'
  dungeon: string
  policy: SimPolicy
}

const rows: Row[] = [
  { name: '一阶最佳 · 剑 · 废弃矿坑', gear: 't1', build: 'sword', pick: 'best', dungeon: 'old_mine', policy: { boss: 'healthy' } },
  { name: '初始装备 · 迷雾森林', gear: 'starter', build: 'sword', pick: 'median', dungeon: 'mist_forest', policy: { boss: 'healthy' } },
  { name: '初始装备 · 迷雾森林（避战撤离）', gear: 'starter', build: 'sword', pick: 'median', dungeon: 'mist_forest', policy: { boss: 'never' } },
  { name: '一阶中位 · 剑 · 迷雾森林', gear: 't1', build: 'sword', pick: 'median', dungeon: 'mist_forest', policy: { boss: 'healthy' } },
  { name: '一阶中位 · 杖 · 迷雾森林', gear: 't1', build: 'staff', pick: 'median', dungeon: 'mist_forest', policy: { boss: 'healthy' } },
  { name: '一阶中位 · 剑 · 废弃矿坑（越级挑战 Boss）', gear: 't1', build: 'sword', pick: 'median', dungeon: 'old_mine', policy: { boss: 'healthy' } },
  { name: '一阶中位 · 剑 · 废弃矿坑（避 Boss 撤离）', gear: 't1', build: 'sword', pick: 'median', dungeon: 'old_mine', policy: { boss: 'never' } },
  { name: '二阶中位 · 剑 · 废弃矿坑', gear: 't2', build: 'sword', pick: 'median', dungeon: 'old_mine', policy: { boss: 'healthy' } },
  { name: '二阶最佳 · 杖 · 废弃矿坑', gear: 't2', build: 'staff', pick: 'best', dungeon: 'old_mine', policy: { boss: 'healthy' } },
]

// A fresh save for one simulated run: unlocked dungeons, the row's gear and a realistic kit.
function makeGame(row: Row, seed: number): Game {
  const g = Game.newGame(seed * 101)
  g.st.village.unlocked.push('old_mine')
  if (row.gear !== 'starter') outfit(g, row.gear === 't1' ? 1 : 2, row.gear === 't1' ? 3 : 6, row.build, row.pick)
  g.st.village.potions = row.gear === 'starter' ? 2 : 3
  g.st.village.scrolls = 1
  return g
}

describe('balance simulation', () => {
  it('prints a report for each gear tier and dungeon', () => {
    const lines: string[] = []
    for (const row of rows) {
      const results: SimResult[] = []
      let ready = 0
      let repeats = 0
      let turns = 0
      for (let seed = 1; seed <= RUNS; seed++) {
        const g = makeGame(row, seed)
        const endTurn = g.endBattleTurn.bind(g)
        g.endBattleTurn = () => { turns++; endTurn() }
        const result = playDungeon(g, row.dungeon, row.policy)
        const v = g.st.village
        if (v.blueprints.some(id => canAfford(v.bag, BLUEPRINTS[id].cost))) ready++
        if (v.bag.wolf_pelt >= 2 * BLUEPRINTS.leather_cap.cost.wolf_pelt) repeats++
        expect(result, `${row.name} seed ${seed} did not finish`).not.toBeNull()
        results.push(result!)
      }
      const pct = (f: (r: SimResult) => boolean): string => `${Math.round((100 * results.filter(f).length) / results.length)}%`
      const avg = (f: (r: SimResult) => number): string => (results.reduce((s, r) => s + f(r), 0) / results.length).toFixed(1)
      const deaths = results.filter((r) => r.outcome === 'dead')
      const deathStep = deaths.length ? (deaths.reduce((s, r) => s + r.steps, 0) / deaths.length).toFixed(1) : '-'
      if (row.gear === 'starter') console.log(`${row.name} 平均结束回合 ${(turns/RUNS).toFixed(1)}，可打造 ${ready}/${RUNS}，可造两顶皮帽 ${repeats}/${RUNS}`)
      lines.push(
        `${row.name}: 通关 ${pct((r) => r.outcome === 'cleared')} · 撤离 ${pct((r) => r.outcome === 'escaped')} · 阵亡 ${pct((r) => r.outcome === 'dead')}（平均倒在第 ${deathStep} 站）· 平均等级 ${avg((r) => r.level)} · 平均击杀 ${avg((r) => r.kills)}`,
      )
    }
    console.log('\n=== 平衡模拟（每组 ' + RUNS + ' 局）===\n' + lines.join('\n') + '\n')
  }, 120000)
})

describe('the rule core stays portable', () => {
  it('never touches the browser, the renderer or the clock', () => {
    const dir = fileURLToPath(new URL('../src/core', import.meta.url))
    const banned = [
      'Math.random',
      'document.',
      'window.',
      'localStorage',
      'Date.now',
      'performance.now',
      'pixi.js',
      "from 'vue",
      'setTimeout',
      'requestAnimationFrame',
      'process.',
      'console.',
    ]
    for (const file of readdirSync(dir)) {
      if (!file.endsWith('.ts')) continue
      const source = readFileSync(join(dir, file), 'utf8')
      for (const needle of banned) expect(source, `${file} uses ${needle}`).not.toContain(needle)
    }
  })
})

describe('enabled skills stay valid through a save', () => {
  it('round-trips an outfitted save', () => {
    const g = Game.newGame(5)
    outfit(g, 2, 6, 'staff', 'best')
    const back = Game.deserialize(g.serialize())!
    expect(back.st.village.enabled).toEqual(g.st.village.enabled)
    expect(back.st.village.enabled.length).toBeGreaterThan(0)
    expect(back.st.village.enabled.length).toBeLessThanOrEqual(4)
    syncEnabled(back.st, false)
    expect(back.st.village.enabled).toEqual(g.st.village.enabled)
    autoResolve(g)
  })
})
