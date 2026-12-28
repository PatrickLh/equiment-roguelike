<script setup lang="ts">
import { onBeforeUnmount, ref } from 'vue'
import { useController } from '../ui/use'

// Rules publish synchronously, before Vue removes spent cards and defeated foes.
// Capture their positions here so the final blow survives a change of screen.
const layer = ref<HTMLElement | null>(null)
const c = useController()
const motion = matchMedia('(prefers-reduced-motion: reduce)')
const palette: Record<string, string> = {
  strike: '#ffe09c', heavy_slash: '#ffb840', fireball: '#ff6926', magma_slash: '#ff4528',
  armor_pierce: '#83eeff', lightning: '#71bcff', thorn_bind: '#9deb68', defend: '#75cbff',
}

function effect(x: number, y: number, w: number, h: number, color: string, frames: Keyframe[],
  duration: number, delay = 0, image?: string): void {
  const el = document.createElement('i')
  Object.assign(el.style, {
    position: 'absolute', left: Math.round(x - w / 2) + 'px', top: Math.round(y - h / 2) + 'px',
    width: w + 'px', height: h + 'px', background: image ? 'url(' + image + ') center/contain no-repeat' : color,
    imageRendering: 'pixelated',
  })
  layer.value!.append(el)
  const anim = el.animate(frames, { duration, delay, easing: 'steps(' + Math.ceil(duration / 25) + ')', fill: 'both' })
  anim.onfinish = anim.oncancel = () => el.remove()
}

function burst(x: number, y: number, color: string, count: number, radius: number): void {
  for (let i = 0; i < count; i++) {
    const angle = i * 2.4
    const reach = radius * (0.55 + (i % 5) / 10)
    const size = 3 + i % 3
    effect(x, y, size, size, i % 3 ? color : '#fff6c7', [
      { transform: 'scale(1.3)' },
      { transform: 'translate(' + Math.round(Math.cos(angle) * reach) + 'px,' + Math.round(Math.sin(angle) * reach + 9) + 'px) scale(0)', opacity: 0 },
    ], 240 + i % 5 * 35)
  }
}

function hit(id: string, rect: DOMRect, crit: boolean): void {
  const x = rect.x + rect.width / 2, y = rect.y + rect.height / 2
  const size = Math.min(104, Math.max(44, rect.width))
  const color = palette[id] ?? '#ffb478'
  burst(x, y, color, crit ? 18 : 9, size * (crit ? 1 : 0.7))
  if (id === 'lightning') {
    for (let i = 0; i < 6; i++) {
      const dx = i % 2 ? -6 : 6
      effect(x + dx / 2, y - 7 - i * 14, 5, 18, color, [
        { transform: 'rotate(' + dx * 4 + 'deg)', filter: 'brightness(2)' },
        { transform: 'rotate(' + dx * 4 + 'deg)', opacity: 0 },
      ], 225, (5-i)*9)
    }
  } else if (id === 'thorn_bind' || id === 'defend') {
    for (let i = 0; i < 12; i++) {
      const a = i * Math.PI / 6
      effect(x + Math.cos(a)*size/2, y + Math.sin(a)*size/2, 6, size/4, color, [
        { transform: 'translateY(12px) scale(0)' },
        { transform: 'rotate(' + a + 'rad)', offset: 0.35 },
        { transform: 'rotate(' + a + 'rad)', opacity: 0 },
      ], 440, i*7)
    }
  } else if (id === 'fireball' || id === 'burn') {
    for (let i = -3; i <= 3; i++) {
      effect(x+i*size/9, y+size/5, size/8, size/3, i%2 ? '#ffcb45' : '#ff5623', [
        { transform: 'scaleY(0)' }, { transform: 'scaleY(1.3)', offset: 0.35 },
        { transform: 'translateY(-' + Math.round(size * (0.6 + i%2*0.18)) + 'px) scale(0.3)', opacity: 0 },
      ], 320 + Math.abs(i)*30)
    }
  } else {
    const angle = id === 'armor_pierce' ? -12 : id === 'magma_slash' ? 32 : -46
    const rotate = 'rotate(' + angle + 'deg) '
    effect(x, y, size*1.5, id === 'heavy_slash' ? 11 : 6, color, [
      { transform: rotate + 'translateX(-35%) scaleX(.2)' },
      { transform: rotate + 'scaleX(1)', filter: 'brightness(1.7)', offset: 0.35 },
      { transform: rotate + 'translateX(32%) scaleY(0)', opacity: 0 },
    ], 225)
  }
}

function dissolve(img: HTMLImageElement, boss: boolean): void {
  const r = img.getBoundingClientRect()
  // Use the defeated sprite's actual palette, including its transparent pixels.
  const tile = document.createElement('canvas')
  tile.width = tile.height = 14
  const ctx = tile.getContext('2d')!
  ctx.imageSmoothingEnabled = false
  if (!img.naturalWidth) return
  ctx.drawImage(img, 0, 0, 14, 14)
  const pixels = ctx.getImageData(0, 0, 14, 14).data
  const size = Math.ceil(r.width / 14)
  for (let i = 0; i < 196; i++) {
    const p = i*4
    if (!pixels[p+3]) continue
    const x = i%14, y = Math.floor(i/14)
    effect(r.x+(x+.5)*r.width/14, r.y+(y+.5)*r.height/14, size, size,
      'rgb(' + pixels[p] + ',' + pixels[p+1] + ',' + pixels[p+2] + ')', [
        { filter: 'brightness(2)' },
        { transform: 'translate(' + (x-7)*3 + 'px,' + (-15-i%9*4) + 'px) scale(0)', opacity: 0 },
      ], boss ? 565 : 365, y*7)
  }
}

const off = c.onEvents(events => {
  if (!layer.value || motion.matches) return
  const arena = document.querySelector('.battle')
  if (!arena) return
  const card = events.find(e => e.t === 'card')
  if (card) {
    const img = arena.querySelector<HTMLImageElement>('[data-card="' + card.uid + '"] .art')
    if (img) {
      const r = img.getBoundingClientRect()
      effect(r.x+r.width/2, r.y+r.height/2, 42, 42, '', [
        { transform: 'translateY(0)' }, { transform: 'translateY(-56px) scale(1.25)', offset: .55 },
        { transform: 'translateY(-84px) scale(.5)', opacity: 0 },
      ], 280, 0, img.src)
    }
  }
  for (const e of events) {
    if (e.t === 'hit' || e.t === 'die') {
      const target = e.t === 'hit' && e.player ? '.portrait' : '[data-foe="' + e.uid + '"] .sprite'
      const img = arena.querySelector<HTMLImageElement>(target + ' img.big')
      if (!img) continue
      if (e.t === 'die') dissolve(img, e.boss)
      else hit(card?.id ?? (e.elem === 'fire' ? 'burn' : 'strike'), img.getBoundingClientRect(), !!e.crit)
    } else if (e.t === 'block') {
      const player = arena.querySelector('.portrait')
      if (player) hit('defend', player.getBoundingClientRect(), false)
    }
  }
})
onBeforeUnmount(off)
</script>

<template>
  <div ref="layer" class="battle-fx" aria-hidden="true" />
</template>

<style scoped>
.battle-fx { position: fixed; inset: 0; z-index: 12; overflow: hidden; pointer-events: none; }
</style>
