// Bridges the rules (Game) and the interface: one command in, one fresh
// snapshot out, plus sound, notes and the save file.
import { computed, reactive, ref, shallowRef } from 'vue'
import type { ComputedRef, ShallowRef } from 'vue'
import { contact } from './motion'
import { Game } from '../core/game'
import { cardView, enemiesOf, intentDamage } from '../core/battle'
import { BLUEPRINTS, CONSUMABLES, DUNGEONS, MONSTERS, materialName } from '../core/data'
import { computeStats } from '../core/items'
import { floorScale } from '../core/formulas'
import { nodeOf, reachableNodes } from '../core/route'
import type { DismantleChoice } from '../core/village'
import type { BattleCard, EventKind, Ev, GameState, Intent, Item, LootEntry, NodeKind, NoteKind, RouteNode, SlotType, VillageState, Ware } from '../core/types'
import { AudioEngine, defaultLevels, readLevels, type Channel } from '../audio/sfx'
import type { Sfx } from '../audio/sfx'
import { itemIcon, materialIcon, monsterIcon, tileIcon, uiIcon } from './icons'

export const SAVE_KEY = 'west-roguelike-glm-v2-save'
const LEVEL_KEY = 'west-roguelike-glm-v2-levels'
const MUTE_KEY = 'west-roguelike-glm-v2-muted'

export interface Note {
  id: number
  text: string
  kind: NoteKind
}

// What the hero wears, so the portrait matches the equipment chosen in the village.
export interface Look {
  armor: string
  helmet: string
  weapon: string
}

export interface EnemyView {
  species: string
  uid: number
  name: string
  icon: string
  hp: number
  maxHp: number
  atk: number
  def: number
  elite: boolean
  boss: boolean
  stun: number
  burn: number
  intent: { kind: Intent['kind']; label: string; damage: string | null }
  targetable: boolean
}

export interface HandView {
  uid: number
  id: string
  name: string
  cost: number
  desc: string
  icon: string
  kind: 'basic' | 'skill'
  targeted: boolean
  hits: 'one' | 'all'
  index: number
  playable: boolean
}

export interface BattleView {
  from: 'node' | 'boss'
  round: number
  energy: number
  maxEnergy: number
  block: number
  enemies: EnemyView[]
  hand: HandView[]
  draw: number
  discard: number
  potions: number
}

// One node of the route as the map wants to draw it: a position in a 100-unit
// wide coordinate space plus everything the player is allowed to know.
export interface NodeView {
  id: number
  kind: NodeKind
  event: EventKind | null
  x: number
  y: number
  done: boolean
  reachable: boolean
  current: boolean
  icon: string
  title: string
  danger: boolean
  unknown: boolean
}

export interface EdgeView {
  from: number
  to: number
  x1: number
  y1: number
  x2: number
  y2: number
  active: boolean
  walked: boolean
}

export interface RouteView {
  origin: { x: number; y: number }
  nodes: NodeView[]
  edges: EdgeView[]
  height: number
  layers: number
  progress: number
  current: number
  reachCount: number
}

// The enemy list of a node the sheet is describing.
export interface FoePreview {
  name: string
  icon: string
  hp: number
  atk: number
  def: number
  elite: boolean
  boss: boolean
  desc: string
}

export interface NodeInfo {
  id: number
  kind: NodeKind
  title: string
  lines: string[]
  danger: boolean
  icon: string
  foes: FoePreview[]
  reachable: boolean
}

export interface WareView {
  kind: Ware['kind']
  name: string
  desc: string
  icon: string
  price: number
  sold: boolean
  affordable: boolean
}

export type Screen = 'title' | 'village' | 'dungeon' | 'salvage' | 'result'
export type Tone = 'dark' | 'gold' | 'red' | 'light'
type Listener = (events: Ev[]) => void

const delay = (ms: number): Promise<void> => new Promise((resolve) => window.setTimeout(resolve, ms))
const freshSeed = (): number => (Date.now() ^ Math.floor(Math.random() * 0x7fffffff)) >>> 0

function readSave(): Game | null {
  try {
    const raw = localStorage.getItem(SAVE_KEY)
    return raw ? Game.deserialize(raw) : null
  } catch {
    return null
  }
}

const EVENT_SFX: Partial<Record<Ev['t'], Sfx>> = {
  miss: 'miss',
  die: 'die',
  pickup: 'pickup',
  levelup: 'levelup',
  equip: 'equip',
  smithLevel: 'levelup',
  learn: 'learn',
  escape: 'passage',
  playerDie: 'death',
}

const SKILL_SFX: Record<string, Sfx> = {
  fireball: 'fire',
  lightning: 'lightning',
  heavy_slash: 'slash',
  armor_pierce: 'pierce',
  thorn_bind: 'thorns',
  magma_slash: 'fire',
}

export const NODE_TITLES: Record<NodeKind, string> = {
  combat: '战斗',
  elite: '精英战',
  chest: '宝箱',
  event: '事件',
  boss: 'Boss',
}

function nodeTitle(n: RouteNode): string {
  if (n.kind === 'event') {
    if (!n.done) return '未知事件'
    return n.event === 'heal' ? '篝火' : n.event === 'shop' ? '行商' : '散落的行囊'
  }
  if (n.kind === 'boss') return 'Boss'
  if (n.kind === 'elite') return '精英战'
  if (n.kind === 'chest') return '宝箱'
  return '战斗'
}

function nodeIconOf(n: RouteNode, dungeon: string): string {
  switch (n.kind) {
    case 'event':
      if (!n.done) return tileIcon('stairs')
      return n.event === 'heal' ? uiIcon('heart') : n.event === 'shop' ? itemIcon('gold') : tileIcon('chest')
    case 'combat':
      return monsterIcon(n.enemies[0] ?? 'slime')
    case 'elite':
      return monsterIcon(DUNGEONS[dungeon]?.elite ?? 'goblin')
    case 'chest':
      return tileIcon('chest')
    case 'boss':
      return monsterIcon(DUNGEONS[dungeon]?.boss ?? 'treant')
    default:
      return tileIcon('stairs')
  }
}

export class Controller {
  game: Game
  readonly state: ShallowRef<GameState>
  readonly screen: ComputedRef<Screen>
  readonly stats: ComputedRef<ReturnType<typeof computeStats>>
  readonly boss: ComputedRef<{ name: string; hp: number; maxHp: number; id: string } | null>
  readonly battle: ComputedRef<BattleView | null>
  readonly route: ComputedRef<RouteView | null>
  readonly shop: ComputedRef<WareView[] | null>
  readonly look: ComputedRef<Look>

  readonly started = ref(false)
  readonly hasSave = ref(false)
  readonly busy = ref(false)
  readonly dying = ref(false)
  readonly selecting = ref<number | null>(null)
  readonly askScroll = ref(false)
  readonly notes = ref<Note[]>([])
  readonly toasts = ref<Note[]>([])
  readonly lastCraft = ref<Item | null>(null)
  readonly levels = reactive({ ...defaultLevels })
  readonly muted = ref(false)
  readonly help = ref(false)
  readonly systemPage = ref<'guide' | 'sound' | 'keys' | 'rules'>('guide')

  openSystem(page: typeof this.systemPage.value): void {
    this.systemPage.value = page
    this.help.value = true
  }

  readonly tab = ref('home')
  readonly overlay = reactive({ on: false, title: '', sub: '', destination: '', tone: 'dark' as Tone })
  readonly audio = new AudioEngine()
  // The node whose sheet is open, and the cycle index for keyboard selection.
  readonly picking = ref<number | null>(null)

  private noteId = 0
  private listeners: Listener[] = []

  private constructor(game: Game, saved: boolean) {
    this.game = game
    this.state = shallowRef({ ...game.st })
    this.hasSave.value = saved
    try {
      Object.assign(this.levels, readLevels(localStorage.getItem(LEVEL_KEY)))
      this.muted.value = localStorage.getItem(MUTE_KEY) === '1'
    } catch {
      this.muted.value = false
    }
    this.audio.setLevels(this.levels)
    this.audio.setMuted(this.muted.value)
    const st = this.state
    this.screen = computed<Screen>(() => {
      if (!this.started.value) return 'title'
      if (st.value.run && (st.value.run.status === 'active' || this.dying.value)) return 'dungeon'
      if (st.value.pending?.type === 'salvage') return 'salvage'
      if (st.value.lastResult) return 'result'
      return 'village'
    })
    this.stats = computed(() => computeStats(st.value.village, st.value.run?.player.level ?? 1))
    this.boss = computed(() => {
      const run = st.value.run
      if (!run) return null
      // During the boss battle the overlay tracks the boss itself.
      if (run.battle?.from === 'boss') {
        const m = enemiesOf(run).find((x) => x.boss)
        const def = m ? MONSTERS[m.id] : undefined
        return m && def ? { name: def.name, hp: m.hp, maxHp: m.maxHp, id: def.id } : null
      }
      return null
    })
    this.battle = computed(() => {
      const run = st.value.run
      const b = run?.battle
      if (!run || !b || run.status !== 'active') return null
      const view = computeStats(st.value.village, run.player.level)
      const foes = enemiesOf(run)
      const labelOf = (m: (typeof foes)[number]): EnemyView['intent'] => {
        if (m.burn > 0 && m.hp <= 3) return { kind: 'idle', label: '燃烧致死', damage: null }
        if (m.stun > 0) return { kind: 'idle', label: '眩晕', damage: null }
        const it = m.intent ?? { kind: 'idle' as const }
        if (it.kind === 'attack' || it.kind === 'sweep') {
          const d = intentDamage(view.stats.def, m, it)
          return {
            kind: it.kind,
            label: it.kind === 'sweep' ? '横扫' : '攻击',
            damage: d ? `~${Math.round((d.min + d.max) / 2)}` : null,
          }
        }
        if (it.kind === 'charge') return { kind: it.kind, label: '蓄力', damage: null }
        if (it.kind === 'summon') return { kind: it.kind, label: '召唤', damage: null }
        return { kind: 'idle', label: MONSTERS[m.id]?.slow ? '休整' : '待机', damage: null }
      }
      const enemies: EnemyView[] = foes.map((m) => {
        const def = MONSTERS[m.id]
        return {
          uid: m.uid,
          species: m.id,
          name: def?.name ?? m.id,
          icon: monsterIcon(def?.id ?? 'slime'),
          hp: m.hp,
          maxHp: m.maxHp,
          atk: m.atk,
          def: m.def,
          elite: m.elite,
          boss: m.boss,
          stun: m.stun,
          burn: m.burn,
          intent: labelOf(m),
          targetable: true,
        }
      })
      const hand: HandView[] = b.hand.map((card: BattleCard, i: number) => {
        const cv = cardView(card, view)
        return { ...cv, index: i + 1, playable: cv.cost <= b.energy }
      })
      return {
        from: b.from,
        round: b.round,
        energy: b.energy,
        maxEnergy: b.maxEnergy,
        block: b.block,
        enemies,
        hand,
        draw: b.draw.length,
        discard: b.discard.length,
        potions: st.value.village.potions,
      }
    })
    this.route = computed(() => {
      const run = st.value.run
      if (!run || run.status !== 'active') return null
      const layers = run.route.layers.length
      const reachable = new Set(reachableNodes(run.route, run.cursor).map((n) => n.id))
      // The geometry of the strip: 100 units wide, one layer every 38 units,
      // padded at both ends so the HUD never covers the first or last node
      // (the bottom padding is deep enough for the potion/scroll dock).
      // The component's viewBox must use this same height.
      const SPREAD = 38
      const TOP_PAD = 36
      const BOTTOM_PAD = 46
      const height = TOP_PAD + BOTTOM_PAD + (layers - 1) * SPREAD
      // The map is drawn bottom-up: layer 0 sits at the bottom.
      const posOf = (n: RouteNode): { x: number; y: number } => ({
        x: n.slots === 1 ? 50 : 12 + (n.slot * 76) / (n.slots - 1),
        y: height - BOTTOM_PAD - n.layer * SPREAD,
      })
      const nodes: NodeView[] = run.route.nodes.map((n) => {
        const p = posOf(n)
        return {
          id: n.id,
          kind: n.kind,
          event: n.event,
          x: p.x,
          y: p.y,
          done: n.done,
          reachable: reachable.has(n.id) && !run.battle && !run.event,
          current: n.id === run.cursor,
          icon: nodeIconOf(n, run.dungeon),
          title: nodeTitle(n),
          danger: n.kind === 'boss' || n.kind === 'elite',
          unknown: n.kind === 'event' && !n.done,
        }
      })
      // The visual entrance uses the same origin as the travel animation.
      const origin = { x: 50, y: height - 18 }
      const edges: EdgeView[] = nodes.filter(n => run.route.layers[0].includes(n.id)).map(n => ({
        from: -1, to: n.id, x1: origin.x, y1: origin.y, x2: n.x, y2: n.y,
        active: run.cursor < 0 && n.reachable, walked: n.done,
      }))
      for (const n of run.route.nodes) {
        const p = posOf(n)
        for (const to of run.route.edges[n.id] ?? []) {
          const q = posOf(nodeOf(run.route, to)!)
          edges.push({
            from: n.id,
            to,
            x1: p.x,
            y1: p.y,
            x2: q.x,
            y2: q.y,
            active: reachable.has(to) && n.id === run.cursor,
            walked: n.done && !!nodeOf(run.route, to)?.done,
          })
        }
      }
      return {
        origin,
        nodes,
        edges,
        height,
        layers,
        progress: run.steps,
        current: run.cursor,
        reachCount: reachable.size,
      }
    })
    this.shop = computed(() => {
      const run = st.value.run
      const ev = run?.event
      if (!run || !ev || ev.kind !== 'shop') return null
      return ev.wares.map((w) => ({
        kind: w.kind,
        name: wareName(w),
        desc: wareDesc(w),
        icon: wareIcon(w),
        price: w.price,
        sold: w.sold,
        affordable: run.loot.gold >= w.price,
      }))
    })
    this.look = computed(() => {
      const equip = st.value.village.equip
      return {
        armor: equip.armor?.bp ?? 'none',
        helmet: equip.helmet?.bp ?? 'none',
        weapon: BLUEPRINTS[equip.weapon?.bp ?? '']?.art ?? 'club',
      }
    })
  }

  static create(): Controller {
    const saved = readSave()
    return saved ? new Controller(saved, true) : new Controller(Game.newGame(freshSeed()), false)
  }

  get v(): VillageState {
    return this.state.value.village
  }

  onEvents(listener: Listener): () => void {
    this.listeners.push(listener)
    return () => {
      this.listeners = this.listeners.filter((l) => l !== listener)
    }
  }

  // ---------- plumbing ----------

  // Runs one rules command and publishes everything that follows from it.
  private act(fn: (g: Game) => void): void {
    fn(this.game)
    this.publish()
  }

  private publish(): void {
    const events = this.game.takeEvents()
    this.state.value = { ...this.game.st }
    this.addNotes(events)
    this.sound(events)
    this.persist()
    this.syncMusic(events)
    for (const l of this.listeners) l(events)
    if (events.some((e) => e.t === 'playerDie')) void this.death()
  }

  private persist(): void {
    if (!this.started.value) return
    try {
      localStorage.setItem(SAVE_KEY, this.game.serialize())
    } catch {
      // Storage can be unavailable (private mode) or full; the session still works.
    }
  }

  private addNotes(events: Ev[]): void {
    const fresh: Note[] = []
    for (const e of events) {
      if (e.t !== 'msg') continue
      fresh.push({ id: ++this.noteId, text: e.text, kind: e.kind ?? 'info' })
    }
    if (!fresh.length) return
    this.notes.value = [...this.notes.value, ...fresh].slice(-80)
    // Arrival details and battle ribbons replace generic notifications, not the log.
    const arrival = events.some(e => e.t === 'node' && (e.kind === 'event' || e.kind === 'chest'))
    const ribbon = events.some(e => e.t === 'battleStart' || (e.t === 'battleEnd' && e.won && this.state.value.lastResult))
    const forging = events.some(e => e.t === 'craft')
    const visible = ribbon || forging ? [] : fresh.filter(n => arrival ? n.kind === 'bad' : n.kind !== 'skill')
    this.toasts.value = arrival || ribbon || forging ? visible : [...this.toasts.value.slice(-3), ...visible].slice(-4)
    for (const n of visible) {
      window.setTimeout(() => {
        this.toasts.value = this.toasts.value.filter((t) => t.id !== n.id)
      }, 2800)
    }
  }

  private sound(events: Ev[]): void {
    // Simultaneous area damage shares one impact. Staggered attacks land separately.
    const moving = !matchMedia('(prefers-reduced-motion: reduce)').matches
    const played = new Set<string>()
    let impactAt = 0
    let enemy = 0
    const playOnce = (sound: Sfx, ms = 0) => {
      const key = sound + '/' + ms
      if (played.has(key)) return
      played.add(key)
      this.audio.play(sound, moving ? ms : 0)
    }
    const arrival = events.find(e => e.t === 'node')
    const discovery = arrival && (arrival.kind === 'event' || arrival.kind === 'chest')
    if (discovery) {
      const run = this.state.value.run
      const event = run && nodeOf(run.route, arrival.id)?.event
      playOnce(arrival.kind === 'chest' ? 'chest' : event === 'heal' ? 'camp' : event === 'shop' ? 'coin' : 'pickup')
    }
    for (const e of events) {
      if (discovery && (e.t === 'pickup' || e.t === 'heal')) continue
      if (e.t === 'card') {
        if (e.id !== 'defend') impactAt = contact.hero
        playOnce(SKILL_SFX[e.id] ?? (e.id === 'defend' ? 'block' : 'slash'))
      } else if (e.t === 'block') {
        playOnce('block', impactAt)
      } else if (e.t === 'enemyAction') {
        impactAt = contact.foe + enemy++ * contact.stagger
      } else if (e.t === 'chain') {
        impactAt += contact.chain
      } else if (e.t === 'battleStart') {
        this.audio.play(e.boss ? 'door' : 'warn')
      } else if (e.t === 'battleEnd') {
        if (!e.won) playOnce('death', impactAt + 90)
      } else if (e.t === 'hit') {
        playOnce(e.player ? 'hurt' : e.crit ? 'crit' : 'hit', impactAt)
      } else if (e.t === 'pickup' && e.kind === 'gold') {
        playOnce('coin', impactAt + 45)
      } else {
        const sfx = EVENT_SFX[e.t]
        if (sfx) playOnce(sfx, impactAt)
      }
    }
  }

  private syncMusic(events: Ev[] = []): void {
    const st = this.state.value
    const run = st.run
    if (!this.started.value) return this.audio.music('title')
    const dungeon = run && DUNGEONS[run.dungeon]
    const terrain = dungeon?.theme === 'mine' ? 'mine' : 'forest'
    const lost = events.some(e => e.t === 'playerDie')
    const won = st.lastResult?.outcome === 'cleared' && events.some(e => e.t === 'clear')
    if (lost || won) {
      this.audio.music(terrain, terrain, lost ? 'defeat' : 'victory', 0, () => this.syncMusic())
      return
    }
    if (run && dungeon && run.status === 'active') {
      const exploration = dungeon.music ?? dungeon.id
      if (run.battle?.from === 'boss') {
        const boss = enemiesOf(run).find(m => m.boss)
        const hp = boss ? boss.hp / boss.maxHp : 0
        this.audio.music('boss', terrain, dungeon.bossMusic ?? exploration + '_boss', hp <= .2 ? 2 : hp <= .5 ? 1 : 0)
      } else if (run.battle) {
        const elite = nodeOf(run.route, run.cursor)?.kind === 'elite'
        this.audio.music(terrain, terrain, elite ? 'elite' : 'battle')
      } else this.audio.music(terrain, terrain, exploration)
      return
    }
    this.audio.music(st.pending?.type === 'salvage' || st.lastResult?.outcome === 'dead' ? 'off' : 'village')
  }

  setLevel(channel: Channel, value: number): void {
    if (!Number.isFinite(value)) return
    this.levels[channel] = Math.max(0, Math.min(100, Math.round(value)))
    this.audio.setLevels(this.levels)
    try {
      localStorage.setItem(LEVEL_KEY, JSON.stringify(this.levels))
    } catch { /* Keep the live mix when storage is unavailable. */ }
  }

  toggleMute(): void {
    this.muted.value = !this.muted.value
    this.audio.setMuted(this.muted.value)
    if (!this.muted.value) this.audio.unlock()
    try {
      localStorage.setItem(MUTE_KEY, this.muted.value ? '1' : '0')
    } catch {
      // The choice simply does not survive a reload without storage.
    }
  }

  // ---------- title and screens ----------

  // Browsers only allow sound after a gesture, so the first tap or key anywhere calls this.
  unlock(): void {
    this.audio.unlock()
  }

  sweep(id: string, count: number) {
    if (this.busy.value || this.screen.value !== 'village') return null
    const result = this.game.sweep(id, count)
    if (result) {
      this.publish()
    }
    return result
  }

  guideDone(step: string) {
    this.game.st.village.guide?.push(step)
    this.publish()
  }

  startNew(): void {
    this.tab.value = 'home'
    this.game = Game.newGame(freshSeed())
    this.game.st.village.guide = []
    this.notes.value = []
    this.lastCraft.value = null
    this.started.value = true
    void this.arrive('铁匠村', '炉火未熄，出发前先打造装备', 'gold', () => this.publish(), 1300)
  }

  continueGame(): void {
    this.started.value = true
    const run = this.state.value.run
    if (run && run.status === 'active') {
      void this.arrive(DUNGEONS[run.dungeon]?.name ?? '', this.progressLine(), 'dark', () => this.publish(), 1000, run.dungeon)
    } else {
      this.publish()
    }
  }

  toTitle(): void {
    this.started.value = false
    // Every screen that can lead here has already written the save.
    this.hasSave.value = true
    this.syncMusic()
  }

  // Covers the screen, swaps what is underneath while it is hidden, then reveals it.
  private async arrive(title: string, sub: string, tone: Tone, change: () => void, hold: number, destination = 'village'): Promise<void> {
    if (this.busy.value) return
    this.busy.value = true
    this.selecting.value = null
    this.askScroll.value = false
    this.picking.value = null
    Object.assign(this.overlay, { title, sub, tone, destination, on: true })
    this.audio.play('passage')
    await delay(480)
    change()
    await delay(hold)
    this.overlay.on = false
    await delay(560)
    this.busy.value = false
  }

  private async death(): Promise<void> {
    this.busy.value = true
    this.dying.value = true
    this.selecting.value = null
    this.askScroll.value = false
    this.picking.value = null
    await delay(1100)
    const run = this.state.value.run
    Object.assign(this.overlay, {
      title: '你倒下了',
      sub: run ? `倒在第 ${run.steps} 站` : '',
      tone: 'red',
      destination: '',
      on: true,
    })
    await delay(1000)
    this.dying.value = false
    await delay(300)
    this.overlay.on = false
    await delay(560)
    this.busy.value = false
  }

  // ---------- village ----------

  craft(bpId: string): Item | null {
    let made: Item | null = null
    this.act((g) => {
      made = g.craft(bpId)
    })
    if (made) this.lastCraft.value = made
    return made
  }

  equip(uid: number): void {
    this.act((g) => g.equip(uid))
  }

  unequip(slot: SlotType): void {
    this.act((g) => g.unequip(slot))
  }

  dismantle(uid: number, choice: DismantleChoice): void {
    this.act((g) => g.dismantle(uid, choice))
  }

  socket(itemUid: number, index: number, compUid: number): void {
    let ok = false
    this.act((g) => {
      ok = g.socket(itemUid, index, compUid)
    })
    if (ok) this.audio.play('socket')
  }

  unsocket(itemUid: number, index: number): void {
    let ok = false
    this.act((g) => {
      ok = g.unsocket(itemUid, index)
    })
    if (ok) this.audio.play('socket')
  }

  toggleSkill(uid: number): void {
    this.act((g) => g.toggleSkill(uid))
  }

  buy(kind: 'potion' | 'scroll'): void {
    this.act((g) => g.buy(kind))
  }

  setItemLock(uid: number, locked: boolean): void {
    this.act(g => g.setItemLock(uid, locked))
  }

  sell(uid: number): void {
    this.act((g) => g.sell(uid))
  }

  exchangePages(bpId: string): void {
    this.act((g) => g.exchangePages(bpId))
  }

  chooseFirstClear(bpId: string): void {
    this.act((g) => g.chooseFirstClear(bpId))
  }

  dismissResult(destination: 'home' | 'smith' = 'home'): void {
    this.tab.value = destination
    void this.arrive('铁匠村', '炉火未熄，出发前先打造装备', 'gold', () => this.act((g) => g.dismissResult()), 1100)
  }

  enterDungeon(id: string): void {
    if (this.busy.value) return
    const d = DUNGEONS[id]
    if (!d) return
    this.audio.unlock()
    void this.arrive(d.name, `节点远征 · 最上层是 ${MONSTERS[d.boss]?.name ?? 'Boss'}`, 'dark', () => this.act((g) => g.enterDungeon(id)), 1300, id)
  }

  // ---------- the route ----------

  progressLine(): string {
    const run = this.state.value.run
    if (!run) return ''
    const layers = run.route.layers.length
    return `推进 ${run.steps} / ${layers - 1} 站`
  }

  // Opens or closes the sheet of a node; only reachable nodes can be picked.
  pick(nodeId: number | null): void {
    if (this.busy.value || this.dying.value) return
    if (nodeId === null) {
      this.picking.value = null
      return
    }
    const run = this.state.value.run
    if (!run || run.battle || run.event) return
    if (!reachableNodes(run.route, run.cursor).some((n) => n.id === nodeId)) return
    this.picking.value = this.picking.value === nodeId ? null : nodeId
  }

  // Steps to the node the sheet is showing.
  go(nodeId: number): void {
    const run = this.state.value.run
    if (!run || this.busy.value || this.dying.value) return
    if (run.battle || run.event) return
    if (!reachableNodes(run.route, run.cursor).some((n) => n.id === nodeId)) return
    this.picking.value = null
    this.act((g) => g.moveTo(nodeId))
  }

  buyWare(index: number): void {
    const run = this.state.value.run
    if (!run?.event || this.busy.value) return
    this.act((g) => g.buyWare(index))
  }

  leaveEvent(): void {
    const run = this.state.value.run
    if (!run?.event || this.busy.value) return
    this.act((g) => g.leaveEvent())
  }

  potion(): void {
    if (this.busy.value) return
    this.act((g) => g.potion())
  }

  // ---------- card battle ----------

  // Pressing a hand card: single-target cards with several enemies standing
  // wait for an enemy to be picked; everything else fires at once.
  pressCard(cardUid: number): void {
    const b = this.battle.value
    if (!b || this.busy.value) return
    const card = b.hand.find((h) => h.uid === cardUid)
    if (!card || !card.playable) return
    if (card.targeted && b.enemies.length > 1) {
      // Pressing the same card again puts it back down.
      this.selecting.value = this.selecting.value === cardUid ? null : cardUid
      return
    }
    this.selecting.value = null
    const target = card.targeted ? b.enemies[0]?.uid : undefined
    this.act((g) => g.playCard(cardUid, target))
  }

  // Clicking an enemy: either it is the target of the card being aimed, or it
  // starts nothing (enemies are never engaged from the overlay by clicking).
  targetEnemy(uid: number): void {
    const cardUid = this.selecting.value
    const b = this.battle.value
    if (cardUid === null || !b || this.busy.value) return
    const card = b.hand.find((h) => h.uid === cardUid)
    if (!card || !b.enemies.some((e) => e.uid === uid)) return
    this.selecting.value = null
    this.act((g) => g.playCard(cardUid, uid))
  }

  // Keyboard shortcut: play the n-th card against the front enemy.
  quickCard(n: number): void {
    const b = this.battle.value
    if (!b || this.busy.value) return
    const card = b.hand[n - 1]
    if (!card || !card.playable) return
    if (card.targeted && b.enemies.length > 1) {
      this.selecting.value = this.selecting.value === card.uid ? null : card.uid
      return
    }
    this.selecting.value = null
    const target = card.targeted ? b.enemies[0]?.uid : undefined
    this.act((g) => g.playCard(card.uid, target))
  }

  endBattleTurn(): void {
    const run = this.state.value.run
    if (!run?.battle || this.busy.value) return
    this.selecting.value = null
    this.act((g) => g.endBattleTurn())
  }

  battlePotion(): void {
    if (!this.state.value.run?.battle || this.busy.value) return
    this.act((g) => g.battlePotion())
  }

  abandonRun(): void {
    const { run, pending } = this.state.value
    if (this.busy.value || this.dying.value || pending || run?.status !== 'active' || run.player.hp <= 0) return
    void this.arrive('返回铁匠村', '已放弃本次远征，未带回战利品', 'dark', () => this.act(g => g.abandonRun()), 800)
  }

  // A scroll ends the run, so it always asks first.
  scroll(): void {
    if (this.busy.value) return
    const run = this.state.value.run
    if (!run || run.status !== 'active' || this.state.value.pending) return
    if (run.battle || run.event) {
      this.act((g) => g.scroll())
      return
    }
    if (this.v.scrolls <= 0) {
      this.act((g) => g.scroll())
      return
    }
    this.askScroll.value = !this.askScroll.value
  }

  confirmScroll(): void {
    this.askScroll.value = false
    void this.arrive('安全撤离', '带着战利品回到村庄', 'light', () => this.act((g) => g.scroll()), 1100)
  }

  cancelScroll(): void {
    this.askScroll.value = false
  }

  cancel(): void {
    if (this.askScroll.value) {
      this.askScroll.value = false
      return
    }
    if (this.selecting.value !== null) {
      this.selecting.value = null
      return
    }
    if (this.picking.value !== null) {
      this.picking.value = null
      return
    }
  }

  salvage(kept: LootEntry[]): void {
    if (this.busy.value) return
    void this.arrive('清点战利品', '能带回去的都在这里了', 'dark', () => this.act((g) => g.salvage(kept)), 900)
  }

  // The sheet contents of the node being picked.
  nodeInfo(nodeId: number): NodeInfo | null {
    const run = this.state.value.run
    if (!run || run.status !== 'active') return null
    const node = nodeOf(run.route, nodeId)
    if (!node) return null
    const reachable = reachableNodes(run.route, run.cursor).some((n) => n.id === nodeId)
    const foes: FoePreview[] = node.enemies.map((id) => {
      const def = MONSTERS[id]
      const sc = floorScale(node.floor)
      return {
        name: def?.name ?? id,
        icon: monsterIcon(def?.id ?? 'slime'),
        hp: Math.round((def?.hp ?? 0) * sc.hp),
        atk: Math.round((def?.atk ?? 0) * sc.atk),
        def: def?.def ?? 0,
        elite: def?.kind === 'elite',
        boss: def?.kind === 'boss',
        desc: def?.desc ?? '',
      }
    })
    let title = nodeTitle(node)
    const lines: string[] = []
    let danger = false
    switch (node.kind) {
      case 'combat':
        lines.push('遭遇战：敌人的数量与种类已探明。')
        break
      case 'elite':
        title = `精英 · ${MONSTERS[node.enemies[0]]?.name ?? ''}`
        lines.push('击败精英必定掉落一张图纸。')
        danger = true
        break
      case 'chest':
        lines.push('打开宝箱：金币、材料，可能有图纸与补给。')
        break
      case 'event':
        lines.push('到了才知道是什么：可能是篝火、行商或物资。')
        break
      case 'boss':
        title = `Boss · ${MONSTERS[node.enemies[0]]?.name ?? ''}`
        lines.push('打赢就是通关。这一战没有回头路。')
        danger = true
        break
    }
    return {
      id: node.id,
      kind: node.kind,
      title,
      lines,
      danger,
      icon: nodeIconOf(node, run.dungeon),
      foes,
      reachable,
    }
  }

  floorLevel(): { floor: number; floors: number; name: string } {
    const run = this.state.value.run
    const d = run ? DUNGEONS[run.dungeon] : undefined
    return { floor: run?.steps ?? 0, floors: run?.route.layers.length ?? 0, name: d?.name ?? '' }
  }
}

function wareName(w: Ware): string {
  if (w.kind === 'potion') return CONSUMABLES.potion.name
  if (w.kind === 'scroll') return CONSUMABLES.scroll.name
  return `${materialName(w.id ?? '')} ×${w.qty}`
}

function wareDesc(w: Ware): string {
  if (w.kind === 'potion') return CONSUMABLES.potion.desc
  if (w.kind === 'scroll') return CONSUMABLES.scroll.desc
  return '本副本出产的材料，带回去就能用。'
}

function wareIcon(w: Ware): string {
  if (w.kind === 'potion') return itemIcon('potion')
  if (w.kind === 'scroll') return itemIcon('scroll')
  return materialIcon(w.id ?? '')
}
