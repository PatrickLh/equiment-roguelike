import { localDay, sweep } from './sweep'
import { BLUEPRINTS, DUNGEON_LIST } from './data'
import type { Ctx } from './ctx'
import type { BlueprintDef } from './types'
import { Rng } from './rng'
import * as R from './run'
import type { DismantleChoice } from './village'
import * as V from './village'
import type { Ev, GameState, Item, LootEntry, SlotType } from './types'

export const SAVE_VERSION = 2

function starterItem(bp: BlueprintDef, uid: number): Item {
  return {
    uid,
    bp: bp.id,
    slot: bp.slot,
    tier: bp.tier,
    base: { atk: bp.base.atk ?? 0, def: bp.base.def ?? 0, hp: bp.base.hp ?? 0 },
    offset: 0,
    affixes: [],
    sockets: [],
    rarity: 0,
  }
}

// The single entry point for every rule in the game. The UI and the renderer
// only call methods here and read `st`; they never mutate state themselves.
export class Game {
  st: GameState
  events: Ev[] = []
  private rng: Rng
  private ctx: Ctx

  private constructor(st: GameState, rng: Rng) {
    this.st = st
    this.rng = rng
    this.ctx = {
      st,
      rng,
      emit: (e) => this.events.push(e),
      note: (text, kind) => this.events.push({ t: 'msg', text, kind }),
    }
  }

  static newGame(seed: number): Game {
    const g = new Game(
      {
        v: SAVE_VERSION,
        nextUid: 1,
        rng: seed >>> 0,
        village: {
          gold: 60,
          bag: {},
          // Handed down by the master: blueprints otherwise only come from a first clear,
          // which starter gear cannot reach, so the crafting loop would never open up.
          blueprints: ['leather_cap'],
          pages: 0,
          warehouse: [],
          components: [],
          equip: {
            weapon: starterItem(BLUEPRINTS.old_club, 1),
            armor: starterItem(BLUEPRINTS.cloth_robe, 2),
          },
          enabled: [],
          smithing: { level: 1, xp: 0 },
          potions: 2,
          scrolls: 1,
          unlocked: [DUNGEON_LIST[0].id],
          cleared: [],
          bossKilled: [],
          crafted: [],
          stats: { crafts: 0, runs: 0, deaths: 0, clears: 0 },
        },
        run: null,
        pending: null,
        lastResult: null,
      },
      new Rng(1),
    )
    g.st.nextUid = 3
    return g
  }

  sweep(id: string, count: number, day = localDay()) {
    return sweep(this.st, this.rng, id, count, day)
  }

  serialize(): string {
    this.flush()
    return JSON.stringify(this.st)
  }

  static deserialize(json: string): Game | null {
    let parsed: GameState | null = null
    try {
      parsed = JSON.parse(json) as GameState
    } catch {
      return null
    }
    if (!parsed || parsed.v !== SAVE_VERSION || !parsed.village) return null
    return new Game(parsed, new Rng(parsed.run?.rng ?? 1))
  }

  takeEvents(): Ev[] {
    return this.events.splice(0, this.events.length)
  }

  private begin(): void {
    this.events.length = 0
  }

  private flush(): void {
    if (this.st.run) this.st.run.rng = this.rng.s
  }

  private drawVillage(): number {
    const r = new Rng(this.st.rng)
    const value = r.int(1, 0x7fffffff)
    this.st.rng = r.s
    return value
  }

  // ---------- village ----------

  craft(bpId: string): Item | null {
    this.begin()
    return V.craftItem(this.ctx, bpId)
  }

  equip(uid: number): boolean {
    this.begin()
    return V.equipItem(this.ctx, uid)
  }

  unequip(slot: SlotType): boolean {
    this.begin()
    return V.unequipSlot(this.ctx, slot)
  }

  dismantle(uid: number, choice: DismantleChoice): Item | null {
    this.begin()
    return V.dismantleItem(this.ctx, uid, choice)
  }

  socket(itemUid: number, socketIndex: number, compUid: number): boolean {
    this.begin()
    return V.socketItem(this.ctx, itemUid, socketIndex, compUid)
  }

  unsocket(itemUid: number, socketIndex: number): boolean {
    this.begin()
    return V.unsocketItem(this.ctx, itemUid, socketIndex)
  }

  toggleSkill(uid: number): void {
    this.begin()
    V.toggleSkill(this.ctx, uid)
  }

  buy(kind: 'potion' | 'scroll'): boolean {
    this.begin()
    return V.buyItem(this.ctx, kind)
  }

  setItemLock(uid: number, locked: boolean): boolean {
    this.begin()
    return V.setItemLock(this.ctx, uid, locked)
  }

  sell(uid: number): number {
    this.begin()
    return V.sellItem(this.ctx, uid)
  }

  exchangePages(bpId: string): boolean {
    this.begin()
    return V.exchangePages(this.ctx, bpId)
  }

  chooseFirstClear(bpId: string): void {
    this.begin()
    V.chooseFirstClear(this.ctx, bpId)
  }

  dismissResult(): void {
    if (this.st.pending) return
    this.st.lastResult = null
  }

  // ---------- dungeon ----------

  enterDungeon(dungeonId: string): boolean {
    this.begin()
    if (this.st.run) return false
    this.rng.s = this.drawVillage()
    return R.enterDungeon(this.ctx, dungeonId)
  }

  moveTo(nodeId: number): void {
    this.begin()
    R.moveTo(this.ctx, nodeId)
    this.flush()
  }

  buyWare(index: number): boolean {
    this.begin()
    const ok = R.buyWare(this.ctx, index)
    this.flush()
    return ok
  }

  leaveEvent(): void {
    this.begin()
    R.leaveEvent(this.ctx)
    this.flush()
  }

  playCard(cardUid: number, targetUid?: number): void {
    this.begin()
    R.playCard(this.ctx, cardUid, targetUid)
    this.flush()
  }

  endBattleTurn(): void {
    this.begin()
    R.endBattleTurn(this.ctx)
    this.flush()
  }

  battlePotion(): void {
    this.begin()
    R.battlePotion(this.ctx)
    this.flush()
  }

  potion(): void {
    this.begin()
    R.usePotion(this.ctx)
    this.flush()
  }

  abandonRun(): void {
    this.begin()
    R.abandonRun(this.ctx)
  }

  scroll(): void {
    this.begin()
    R.useScroll(this.ctx)
  }

  cancel(): void {
    this.begin()
    R.cancelPending(this.ctx)
  }

  salvageCandidates(): LootEntry[] {
    return this.st.run ? R.lootEntries(this.st.run.loot) : []
  }

  salvage(kept: LootEntry[]): void {
    const pending = this.st.pending
    if (!pending || pending.type !== 'salvage' || kept.length > pending.cap) return
    this.begin()
    R.finishRun(this.ctx, 'dead', kept)
  }
}
