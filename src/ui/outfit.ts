import { shallowRef, watch, type ComputedRef } from 'vue'
import type { Look } from './controller'
import { actions, steps } from './motion'
import { atlasIcon } from './atlas'

// Crown coordinates on the 96px animation cells. Walking rows share their baseline.
const crowns = new Map<string, number[]>()
function register(frames: string[], points: number[][]) {
  frames.forEach((src, i) => crowns.set(src, points[i]))
}
register(actions.cast, [[58,6],[56,6],[51,6],[54,6]])
register(actions.attack, [[58,9],[53,6],[53,12],[62,21]])
register(actions.hurt, [[55,9],[40,8],[58,21],[53,6]])
register(actions.fall, [[59,16],[57,26],[62,46],[76,62]])
register(steps.down, [[50,4],[50,5],[50,4],[50,5]])
register(steps.up, [[46,6],[46,6],[46,6],[46,6]])
register(steps.left, [[45,7],[41,7],[45,7],[41,7]])
register(steps.right, [[55,7],[56,7],[55,7],[56,7]])

async function decode(src: string) {
  const img = new Image()
  img.src = src
  await img.decode()
  return img
}

// Paint only the blue cloth pixels. Keep skin, boots, red scarf and belt unchanged.
async function dress(armor: string, helmet: string) {
  const cells = new Map<string,string>()
  const mail = armor === 'chainmail'
  const dye = mail || armor === 'leather_armor'
  const cap = helmet === 'leather_cap' ? await decode(atlasIcon('hero-cap')!) : null
  if (!cap && !dye) return cells
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 96
  const ctx = canvas.getContext('2d', { willReadFrequently:true })!
  ctx.imageSmoothingEnabled = false
  await Promise.all([...crowns].map(async ([src, [x,y]]) => {
    const img = await decode(src)
    ctx.clearRect(0,0,96,96)
    ctx.drawImage(img,0,0)
    if (dye) {
      const pixels = ctx.getImageData(0,0,96,96)
      const p = pixels.data
      for (let i = 0; i < p.length; i += 4) {
        if (!p[i+3] || p[i+2] < p[i]+14 || p[i+1] < p[i]+3) continue
        const v = p[i+1]
        const shine = ((i/4 + Math.floor(i/384)) % 2) ? 1.55 : 1.15
        p[i] = v * (mail ? shine : 1.56)
        p[i+1] = v * (mail ? shine + .08 : .87)
        p[i+2] = v * (mail ? shine + .2 : .51)
      }
      ctx.putImageData(pixels,0,0)
    }
    if (cap) {
      ctx.save()
      ctx.translate(x, y-3)
      if (steps.left.includes(src)) ctx.scale(-1,1)
      // Follow the stitched brim, excluding the face underneath.
      ctx.beginPath()
      ctx.moveTo(-18,0)
      ctx.lineTo(18,0)
      ctx.lineTo(18,16)
      ctx.lineTo(6,12)
      ctx.lineTo(-18,22)
      ctx.closePath()
      ctx.clip()
      ctx.drawImage(cap,37,1,36,22,-18,0,36,22)
      ctx.restore()
    }
    cells.set(src,canvas.toDataURL())
  }))
  return cells
}

// Only retain one loadout. A late decode must not overwrite a subsequent equipment change.
export function useOutfit(look: ComputedRef<Look>) {
  const cells = shallowRef(new Map<string,string>())
  watch(() => look.value.armor + '/' + look.value.helmet, (_, __, cleanup) => {
    let current = true
    cleanup(() => { current = false })
    cells.value = new Map()
    dress(look.value.armor, look.value.helmet).then(next => {
      if (current) cells.value = next
    }).catch(() => { /* Original frames remain usable if decoding fails. */ })
  }, { immediate:true })
  return (src: string) => cells.value.get(src) ?? src
}
