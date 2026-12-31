// Normalized transparent sprites. Keep non-sampled content on the existing pixel renderer.
const files = import.meta.glob<string>('../art/runtime/*.webp', { eager: true, import: 'default' })

export function atlasIcon(id: string): string | undefined {
  return files[`../art/runtime/${id}.webp`]
}

export function apprenticeIcon(armor: string, helmet: string): string | undefined {
  const coat = armor === 'chainmail' ? '-mail' : armor === 'leather_armor' ? '-leather' : ''
  return atlasIcon('hero' + coat + (helmet === 'leather_cap' ? '-cap' : ''))
}

const warmed = new Set<string>()
export function warmSprites(ids: string[]): void {
  for (const id of ids) {
    const url = atlasIcon(id)
    if (!url || warmed.has(url)) continue
    warmed.add(url)
    const image = new Image()
    image.fetchPriority = 'low'
    image.onerror = () => warmed.delete(url)
    image.src = url
  }
}
