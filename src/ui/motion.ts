import { atlasIcon } from './atlas'

export type Action = 'cast' | 'attack' | 'hurt' | 'fall'
export type Heading = 'left' | 'right' | 'up' | 'down'

export function heading(dx: number, dy: number): Heading {
  if (Math.abs(dx) > Math.abs(dy)) return dx < 0 ? 'left' : 'right'
  return dy < 0 ? 'up' : 'down'
}

export function sequence(name: Action | `walk-${Heading}`) {
  return Array.from({ length: 4 }, (_, i) => {
    const src = atlasIcon(name + '-' + i)
    if (!src) throw new Error('Missing sprite ' + name + '-' + i)
    return src
  })
}

export const actions = { cast: sequence('cast'), attack: sequence('attack'), hurt: sequence('hurt'), fall: sequence('fall') }
export const steps = {
  up: sequence('walk-up'), down: sequence('walk-down'),
  left: sequence('walk-left'), right: sequence('walk-right'),
}

// Palm anchors measured on the normalized 96px frames. Angles are relative to the diagonal icon.
const grips = {
  idle: [[70, 58, -19]],
  cast: [[58,40,-42], [42,14,-94], [72,30,-10], [73,60,7]],
  attack: [[31, 53, -73], [37, 9, -118], [84, 41, 34], [68, 59, 70]],
  hurt: [[69, 54, 4], [70, 45, 16], [66, 65, 53], [69, 58, 2]],
}
export function offensivePose(weapon: string | undefined, card: string): Action {
  return weapon?.includes('staff') || ['fireball', 'lightning', 'thorn_bind'].includes(card) ? 'cast' : 'attack'
}

export function gripStyle(action: Action | 'idle', frame: number, weapon: string) {
  if (action === 'fall') return { display: 'none' }
  const [x, y, angle] = grips[action][frame]
  const size = weapon.includes('staff') || weapon === 'magma_greatsword' ? 62 : weapon === 'old_club' ? 40 : 49
  return {
    left: (x - size * .22) / .96 + '%', top: (y - size * .80) / .96 + '%',
    width: size / .96 + '%', transformOrigin: '22% 80%', transform: 'rotate(' + angle + 'deg)',
  }
}

// Contact lands on the third player pose. A whole enemy round is emitted synchronously.
export const contact = { hero: 156, foe: 100, stagger: 86, chain: 85 }
