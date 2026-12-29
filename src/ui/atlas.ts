// Normalized transparent sprites. Keep non-sampled content on the existing pixel renderer.
const files = import.meta.glob<string>('../art/sprites/*.png', { eager: true, import: 'default' })

export function atlasIcon(id: string): string | undefined {
  return files[`../art/sprites/${id}.png`]
}

export function apprenticeIcon(armor: string, helmet: string): string | undefined {
  const coat = armor === 'chainmail' ? '-mail' : armor === 'leather_armor' ? '-leather' : ''
  return atlasIcon('hero' + coat + (helmet === 'leather_cap' ? '-cap' : ''))
}
