import type { Rng } from './rng'
import type { Ev, GameState, NoteKind } from './types'

// Everything a rule function is allowed to touch: state, the active run's
// generator, and a channel for presentation events. No rendering, storage or
// clock access.
export interface Ctx {
  st: GameState
  rng: Rng
  emit(e: Ev): void
  note(text: string, kind?: NoteKind): void
}
