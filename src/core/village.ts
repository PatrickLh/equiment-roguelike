import { BLUEPRINTS, CONSUMABLES, SKILLS } from './data'
import { craftXp, gainSmithXp, rollItem } from './craft'
import { MAX_ACTIVE_SKILLS, PAGES_PER_BLUEPRINT } from './formulas'
import { computeStats, contentUid, equippedItems, itemSkills, refreshRarity, sellPrice } from './items'
import { SLOT_TYPES } from './types'
import type { Ctx } from './ctx'
import type { BlueprintDef, GameState, Item, SkillInst, SlotType, SocketContent, VillageState } from './types'

export type DismantleChoice = { kind: 'skill' } | { kind: 'affix'; index: number }

export function canAfford(bag: Record<string, number>, cost: Record<string, number>): boolean {
  return Object.entries(cost).every(([id, n]) => (bag[id] ?? 0) >= n)
}

function pay(bag: Record<string, number>, cost: Record<string, number>): void {
  for (const [id, n] of Object.entries(cost)) bag[id] = (bag[id] ?? 0) - n
}

export function addMaterial(bag: Record<string, number>, id: string, qty: number): void {
  bag[id] = (bag[id] ?? 0) + qty
}

export function generalBlueprints(dungeonId: string): string[] {
  return Object.values(BLUEPRINTS)
    .filter((b) => b.dungeon === dungeonId && !b.boss && !b.starter)
    .map((b) => b.id)
}

export function availableActives(v: VillageState): SkillInst[] {
  const out: SkillInst[] = []
  for (const item of equippedItems(v)) {
    for (const s of itemSkills(item)) if (SKILLS[s.id]?.kind === 'active') out.push(s)
  }
  return out
}

// Enabled skills must still exist on the equipped gear, and one skill cannot be enabled twice.
export function syncEnabled(st: GameState, fill: boolean): void {
  const v = st.village
  const avail = availableActives(v)
  const seen = new Set<string>()
  v.enabled = v.enabled.filter((uid) => {
    const s = avail.find((a) => a.uid === uid)
    if (!s || seen.has(s.id)) return false
    seen.add(s.id)
    return true
  })
  if (!fill) return
  for (const s of avail) {
    if (v.enabled.length >= MAX_ACTIVE_SKILLS) break
    if (!seen.has(s.id)) {
      v.enabled.push(s.uid)
      seen.add(s.id)
    }
  }
}

export function locateItem(
  v: VillageState,
  uid: number,
): { item: Item; equipped: SlotType | null } | null {
  const slot = SLOT_TYPES.find((s) => v.equip[s]?.uid === uid)
  if (slot) return { item: v.equip[slot]!, equipped: slot }
  const item = v.warehouse.find((i) => i.uid === uid)
  return item ? { item, equipped: null } : null
}

export function craftItem(c: Ctx, bpId: string): Item | null {
  const v = c.st.village
  const bp: BlueprintDef | undefined = BLUEPRINTS[bpId]
  if (!bp || bp.starter || !v.blueprints.includes(bpId)) return null
  if (!canAfford(v.bag, bp.cost)) {
    c.note('材料不足。', 'bad')
    return null
  }
  pay(v.bag, bp.cost)
  const item = rollItem(c.st, bp)
  v.warehouse.push(item)
  const xp = craftXp(c.st, bp)
  if (!v.crafted.includes(bpId)) v.crafted.push(bpId)
  v.stats.crafts++
  c.emit({ t: 'craft', item })
  c.note(`打造出 ${bp.name}（${itemScoreName(item)}）。`, 'good')
  gainSmithXp(c, xp)
  return item
}

function itemScoreName(item: Item): string {
  return ['精良', '高级', '史诗', '神话', '世界', '唯一'][item.rarity] ?? ''
}

export function equipItem(c: Ctx, uid: number): boolean {
  const v = c.st.village
  const i = v.warehouse.findIndex((it) => it.uid === uid)
  if (i < 0) return false
  const [item] = v.warehouse.splice(i, 1)
  const old = v.equip[item.slot]
  if (old) v.warehouse.push(old)
  v.equip[item.slot] = item
  syncEnabled(c.st, true)
  c.emit({ t: 'equip', item })
  c.note(`已装备 · ${BLUEPRINTS[item.bp]?.name ?? item.bp}`, 'good')
  return true
}

export function unequipSlot(c: Ctx, slot: SlotType): boolean {
  const v = c.st.village
  const old = v.equip[slot]
  if (!old) return false
  delete v.equip[slot]
  v.warehouse.push(old)
  syncEnabled(c.st, true)
  return true
}

export function dismantleChoices(item: Item): DismantleChoice[] {
  const out: DismantleChoice[] = []
  if (item.skill) out.push({ kind: 'skill' })
  item.affixes.forEach((_, index) => out.push({ kind: 'affix', index }))
  return out
}

// Dismantling keeps exactly one rolled trait; socketed parts go back to the parts bin first.
export function setItemLock(c: Ctx, uid: number, locked: boolean): boolean {
  const found = locateItem(c.st.village, uid)
  if (!found) return false
  // Replace the item so shallow state subscribers see the lock change.
  const updated = { ...found.item, locked }
  if (found.equipped) c.st.village.equip[found.equipped] = updated
  else c.st.village.warehouse[c.st.village.warehouse.indexOf(found.item)] = updated
  return true
}

export function dismantleItem(c: Ctx, uid: number, choice: DismantleChoice): Item | null {
  const v = c.st.village
  const found = locateItem(v, uid)
  if (!found || found.item.locked) return null
  const { item, equipped } = found
  if (equipped) delete v.equip[equipped]
  else v.warehouse = v.warehouse.filter((i) => i.uid !== uid)
  for (const s of item.sockets) if (s) v.components.push(s)
  if (choice.kind === 'skill' && item.skill) v.components.push({ kind: 'skill', skill: item.skill })
  if (choice.kind === 'affix') {
    const affix = item.affixes[choice.index]
    if (affix) v.components.push({ kind: 'affix', affix })
  }
  if (equipped) syncEnabled(c.st, true)
  return item
}

function withSocket(item: Item, index: number, content: SocketContent | null): Item {
  const updated = { ...item, sockets: [...item.sockets] }
  updated.sockets[index] = content
  refreshRarity(updated)
  return updated
}

// Preview only worn equipment, without consuming a component or changing the deck.
export function previewSocket(st: GameState, slot: SlotType, index: number, comp: SocketContent) {
  const worn = st.village.equip[slot]
  if (!worn || worn.sockets[index] !== null) return null
  const item = withSocket(worn, index, comp)
  const village = { ...st.village, equip: { ...st.village.equip, [slot]: item } }
  syncEnabled({ ...st, village }, true)
  return { item, stats: computeStats(village, 1).stats, enabled: village.enabled }
}

function updateSocket(v: VillageState, item: Item, index: number, content: SocketContent | null): void {
  const updated = withSocket(item, index, content)
  if (v.equip[item.slot] === item) v.equip[item.slot] = updated
  else v.warehouse[v.warehouse.indexOf(item)] = updated
}

export function socketItem(c: Ctx, itemUid: number, socketIndex: number, compUid: number): boolean {
  const v = c.st.village
  const found = locateItem(v, itemUid)
  const ci = v.components.findIndex((s) => contentUid(s) === compUid)
  if (!found || ci < 0 || found.item.sockets[socketIndex] !== null) return false
  const [comp]: SocketContent[] = v.components.splice(ci, 1)
  updateSocket(v, found.item, socketIndex, comp)
  syncEnabled(c.st, true)
  return true
}

export function unsocketItem(c: Ctx, itemUid: number, socketIndex: number): boolean {
  const v = c.st.village
  const found = locateItem(v, itemUid)
  if (!found) return false
  const comp = found.item.sockets[socketIndex]
  if (!comp) return false
  updateSocket(v, found.item, socketIndex, null)
  v.components.push(comp)
  syncEnabled(c.st, true)
  return true
}

export function toggleSkill(c: Ctx, uid: number): void {
  const v = c.st.village
  const i = v.enabled.indexOf(uid)
  if (i >= 0) {
    v.enabled.splice(i, 1)
    return
  }
  const s = availableActives(v).find((a) => a.uid === uid)
  if (!s) return
  if (v.enabled.length >= MAX_ACTIVE_SKILLS) {
    c.note(`最多同时启用 ${MAX_ACTIVE_SKILLS} 个主动技能，先关掉一个。`, 'bad')
    return
  }
  if (v.enabled.some((e) => availableActives(v).find((a) => a.uid === e)?.id === s.id)) {
    c.note('同一个技能不能同时启用两份。', 'bad')
    return
  }
  v.enabled.push(uid)
}

export function buyItem(c: Ctx, kind: 'potion' | 'scroll'): boolean {
  const v = c.st.village
  const def = CONSUMABLES[kind]
  const have = kind === 'potion' ? v.potions : v.scrolls
  if (have >= def.max) {
    c.note(`${def.name}已经带满了。`, 'bad')
    return false
  }
  if (v.gold < def.price) {
    c.note('金币不够。', 'bad')
    return false
  }
  v.gold -= def.price
  if (kind === 'potion') v.potions++
  else v.scrolls++
  return true
}

export function sellItem(c: Ctx, uid: number): number {
  const v = c.st.village
  const i = v.warehouse.findIndex((it) => it.uid === uid)
  if (i < 0 || v.warehouse[i].locked) return 0
  const [item] = v.warehouse.splice(i, 1)
  const price = sellPrice(item)
  v.gold += price
  return price
}

// Duplicate blueprints become pages; pages can buy any general blueprint not yet owned.
export function learnBlueprint(c: Ctx, bpId: string): boolean {
  const v = c.st.village
  if (v.blueprints.includes(bpId)) {
    v.pages += 3
    c.note(`重复的${BLUEPRINTS[bpId]?.name ?? '图纸'}转成了 3 张残页。`)
    return false
  }
  v.blueprints.push(bpId)
  c.emit({ t: 'learn', blueprint: bpId })
  c.note(`学会了图纸：${BLUEPRINTS[bpId]?.name ?? bpId}。`, 'good')
  return true
}

export function exchangePages(c: Ctx, bpId: string): boolean {
  const v = c.st.village
  const bp = BLUEPRINTS[bpId]
  if (!bp || bp.boss || bp.starter || !bp.dungeon || !v.unlocked.includes(bp.dungeon)) return false
  if (v.blueprints.includes(bpId)) return false
  if (v.pages < PAGES_PER_BLUEPRINT) {
    c.note(`残页不够，需要 ${PAGES_PER_BLUEPRINT} 张。`, 'bad')
    return false
  }
  v.pages -= PAGES_PER_BLUEPRINT
  return learnBlueprint(c, bpId)
}

export function chooseFirstClear(c: Ctx, bpId: string): void {
  const p = c.st.pending
  if (!p || p.type !== 'firstClear' || !p.choices.includes(bpId)) return
  learnBlueprint(c, bpId)
  c.st.pending = null
}

export function salvageCapOf(st: GameState): number {
  const base = 1 + Math.floor((st.village.smithing.level - 1) / 3)
  return base + computeStats(st.village, 1).stats.salvage
}
