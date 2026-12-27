import { inject, provide, reactive } from 'vue'
import type { InjectionKey } from 'vue'
import type { Controller } from './controller'
import type { SlotType } from '../core/types'

const KEY: InjectionKey<Controller> = Symbol('game')

export function provideController(c: Controller): void {
  provide(KEY, c)
}

export function useController(): Controller {
  const c = inject(KEY)
  if (!c) throw new Error('useController() must be called inside the game tree')
  return c
}

// The root app builds its own controller, but an outer harness (the smoke
// page) may provide one to drive the real UI with a scripted session.
export function peekController(): Controller | null {
  return inject(KEY, null)
}

// What the village screens are looking at. Purely presentational, so it never reaches the save.
export const view = reactive({
  gearUid: null as number | null,
  storeUid: null as number | null,
  storeSlot: 'all' as SlotType | 'all',
})
