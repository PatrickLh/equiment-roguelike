export type SlotType = 'weapon' | 'helmet' | 'armor' | 'amulet' | 'pouch'
export const SLOT_TYPES: readonly SlotType[] = ['weapon', 'helmet', 'armor', 'amulet', 'pouch']
export const SLOT_NAMES: Record<SlotType, string> = {
  weapon: '武器',
  helmet: '头盔',
  armor: '护甲',
  amulet: '护符',
  pouch: '腰包',
}

export type Elem = 'physical' | 'fire' | 'lightning'

// ---------- content definitions ----------

export interface SkillEffect {
  target: 'one' | 'all'
  element: Elem
  mult: number
  ignoreDef?: boolean
  stun?: number
  burn?: number
}

export interface PassiveEffect {
  type: 'dodge' | 'damage_taken'
  value: number
  perLevel: number
}

export interface SkillDef {
  id: string
  name: string
  kind: 'active' | 'passive'
  desc?: string
  energy?: number
  effect?: SkillEffect
  passive?: PassiveEffect
}

export interface AffixDef {
  id: string
  name: string
  stat: 'atk' | 'def' | 'hp' | 'crit' | 'dodge' | 'fire'
  values: [number, number, number]
  desc: string
}

export interface MaterialDef {
  id: string
  name: string
  tier: number
  color: string
  shape: string
  boss?: boolean
}

export interface TraitDef {
  id?: string
  name: string
  desc: string
  value?: number
}

export interface BlueprintDef {
  id: string
  name: string
  slot: SlotType
  tier: number
  base: { atk?: number; def?: number; hp?: number }
  skills: string[]
  trait: TraitDef
  cost: Record<string, number>
  starter?: boolean
  boss?: boolean
  dungeon?: string
  art: string
}

export interface DropDef {
  id: string
  chance: number
  min?: number
  max?: number
}

export interface MonsterDef {
  id: string
  name: string
  kind: 'normal' | 'elite' | 'boss'
  tier: number
  hp: number
  atk: number
  def: number
  xp: number
  gold: [number, number]
  sight: number
  ranged?: number
  poison?: number
  burn?: number
  erratic?: boolean
  slow?: boolean
  summon?: { id: string; every: number; max: number }
  aoe?: { every: number; mult: number }
  drops: DropDef[]
  art: string
  palette: string
  desc: string
}

export interface SpawnDef {
  id: string
  weight: number
  minFloor?: number
}

export interface DungeonDef {
  id: string
  name: string
  tier: number
  floors: number
  desc: string
  recommended: { atk: number; def: number; hp: number }
  monsterCount: [number, number]
  monsters: SpawnDef[]
  elite: string
  eliteFloors: [number, number]
  boss: string
  bossMinions: string[]
  chests: [number, number]
  floorItems: { id: string; weight: number }[]
  firstChoice: string[]
  clearGold: number
  bossMusic?: string
  music?: string
  theme: string
}

export interface ConsumableDef {
  name: string
  desc: string
  price: number
  healPct?: number
  max: number
}

// ---------- instances ----------

export interface AffixInst {
  uid: number
  id: string
  strength: number
  value: number
}

export interface SkillInst {
  uid: number
  id: string
  level: number
}

export type SocketContent =
  | { kind: 'affix'; affix: AffixInst }
  | { kind: 'skill'; skill: SkillInst }

export interface Item {
  locked?: boolean
  uid: number
  bp: string
  slot: SlotType
  tier: number
  base: { atk: number; def: number; hp: number }
  offset: number
  affixes: AffixInst[]
  skill?: SkillInst
  sockets: (SocketContent | null)[]
  rarity: number
}

// ---------- battle ----------

// What an enemy will do on its next turn. Rolled at the start of the player's
// turn so the hand can be planned against it, 月圆之夜 style.
export interface Intent {
  kind: 'attack' | 'charge' | 'sweep' | 'summon' | 'idle'
  mult?: number
}

// One physical card. `id` is 'strike' / 'defend' or a skill id; `level` is the
// skill level the owning item was crafted with (1 for basics).
export interface BattleCard {
  uid: number
  id: string
  level: number
}

export interface BattleState {
  enemies: number[] // monster uids, front row order
  from: 'node' | 'boss'
  round: number
  energy: number
  maxEnergy: number
  block: number
  hand: BattleCard[]
  draw: BattleCard[]
  discard: BattleCard[]
}

// ---------- route (the node map of a run) ----------

export type NodeKind = 'combat' | 'elite' | 'chest' | 'event' | 'boss'

// The flavour of an event node, rolled when the route is generated but kept
// hidden until the node is entered.
export type EventKind = 'heal' | 'shop' | 'cache'

export interface RouteNode {
  id: number
  layer: number
  // Horizontal placement inside the layer: slot / slots gives the x position.
  slot: number
  slots: number
  kind: NodeKind
  event: EventKind | null
  // Monster ids that wait at this node; rolled from the dungeon's spawn table.
  enemies: string[]
  // The dungeon floor this node's monsters are scaled to.
  floor: number
  done: boolean
}

export interface RouteMap {
  nodes: RouteNode[]
  // Node ids per layer, layer 0 being the entry layer.
  layers: number[][]
  // Node id -> ids of the nodes reachable from it.
  edges: Record<number, number[]>
}

export type WareKind = 'potion' | 'scroll' | 'material'

// One offer of the travelling merchant event.
export interface Ware {
  kind: WareKind
  id: string | null // material id
  qty: number
  price: number
  sold: boolean
}

// The interactive state of an event node the player is standing on.
export interface EventState {
  nodeId: number
  kind: 'shop'
  wares: Ware[]
}

// ---------- map-free floor items ----------

export type FloorItemKind = 'material' | 'gold' | 'potion' | 'scroll' | 'blueprint' | 'pages'

// A reward that has no place on a map, only a meaning: chests, caches and
// monster drops are all FloorItems the run collects.
export interface FloorItem {
  kind: FloorItemKind
  id?: string
  qty: number
}

// ---------- actors ----------

export interface Player {
  hp: number
  level: number
  xp: number
  poison: number
  burn: number
}

export interface Monster {
  uid: number
  id: string
  hp: number
  maxHp: number
  atk: number
  def: number
  elite: boolean
  boss: boolean
  stun: number
  burn: number
  timer: number
  charge: boolean
  // Battle telegraph of this monster's next action; null outside battle.
  intent: Intent | null
}

// ---------- state ----------

export interface Loot {
  materials: Record<string, number>
  blueprints: string[]
  gold: number
  pages: number
}

export interface LootEntry {
  kind: 'material' | 'blueprint' | 'gold' | 'pages'
  id?: string
  qty: number
}

export type RunStatus = 'active' | 'dead' | 'escaped' | 'cleared'

export interface RunState {
  // Unspent expedition supplies already included in village inventory.
  foundPotions?: number
  foundScrolls?: number
  apprenticePelts?: number
  dungeon: string
  rng: number
  route: RouteMap
  // The node the hero stands on; -1 before the first step.
  cursor: number
  event: EventState | null
  player: Player
  // Only the participants of the current battle exist at a time.
  monsters: Monster[]
  loot: Loot
  bossDead: boolean
  // General blueprints of this dungeon not owned yet; chests and elites take from it.
  bpPool: string[]
  status: RunStatus
  battle: BattleState | null
  steps: number
  kills: number
}

export interface VillageState {
  guide?: string[]
  sweeps?: Record<string,{ day:number; used:number }>
  gold: number
  bag: Record<string, number>
  blueprints: string[]
  pages: number
  warehouse: Item[]
  components: SocketContent[]
  equip: Partial<Record<SlotType, Item>>
  enabled: number[]
  smithing: { level: number; xp: number }
  potions: number
  scrolls: number
  unlocked: string[]
  cleared: string[]
  bossKilled: string[]
  crafted: string[]
  apprenticeReward?: boolean
  stats: { crafts: number; runs: number; deaths: number; clears: number }
}

export interface Stats {
  maxHp: number
  atk: number
  def: number
  crit: number
  dodge: number
  fire: number
  salvage: number
  gold: number
  dmgTaken: number
}

export type Pending =
  | { type: 'salvage'; cap: number }
  | { type: 'firstClear'; choices: string[] }

export interface RunResult {
  apprenticePelts?: number
  dungeon: string
  outcome: Exclude<RunStatus, 'active'>
  steps: number
  total: number
  kills: number
  level: number
  gained: LootEntry[]
  lost: LootEntry[]
  bossKilled: boolean
  firstClear: boolean
}

export interface GameState {
  v: number
  nextUid: number
  rng: number
  village: VillageState
  run: RunState | null
  pending: Pending | null
  lastResult: RunResult | null
}

// ---------- events ----------

export type NoteKind = 'info' | 'good' | 'bad' | 'skill'

export type Ev =
  | { t: 'enemyAction'; uid: number; kind: Exclude<Intent['kind'], 'idle'> }
  | { t: 'msg'; text: string; kind?: NoteKind }
  | { t: 'hit'; amount: number; crit?: boolean; player: boolean; elem?: Elem; uid?: number }
  | { t: 'heal'; amount: number }
  | { t: 'miss' }
  | { t: 'die'; uid: number; boss: boolean }
  | { t: 'pickup'; kind: FloorItemKind; id?: string; qty: number }
  | { t: 'levelup'; level: number }
  | { t: 'node'; id: number; kind: NodeKind }
  | { t: 'shake'; power: number }
  | { t: 'flash'; color: number }
  | { t: 'chain'; uid: number }
  | { t: 'status'; text: string; color: number; uid?: number }
  | { t: 'playerDie' }
  | { t: 'escape' }
  | { t: 'clear' }
  | { t: 'craft'; item: Item }
  | { t: 'equip'; item: Item }
  | { t: 'smithLevel'; level: number }
  | { t: 'learn'; blueprint: string }
  | { t: 'card'; uid: number; id: string; target?: number; cost: number }
  | { t: 'block'; amount: number }
  | { t: 'battleStart'; boss: boolean; enemies: number[] }
  | { t: 'battleEnd'; won: boolean }
