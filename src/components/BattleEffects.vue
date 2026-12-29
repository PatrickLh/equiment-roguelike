<script setup lang="ts">
import { onBeforeUnmount, ref } from 'vue'
import { contact, offensivePose } from '../ui/motion'
import type { Ev } from '../core/types'
import { useController } from '../ui/use'

// Rules publish synchronously, before Vue removes spent cards and defeated foes.
// Capture their positions here so the final blow survives a change of screen.
const layer = ref<HTMLElement | null>(null)
const c = useController()
const motion = matchMedia('(prefers-reduced-motion: reduce)')
const palette: Record<string, string> = {
  burn: '#ff671e', cast: '#9acfff', strike: '#ffe09c', heavy_slash: '#ffb840', fireball: '#ff6926', magma_slash: '#ff4528',
  armor_pierce: '#83eeff', lightning: '#71bcff', thorn_bind: '#9deb68', defend: '#75cbff',
}

function effect(x: number, y: number, w: number, h: number, color: string, frames: Keyframe[],
  duration: number, delay = 0, image?: string): HTMLElement {
  const el = document.createElement('i')
  Object.assign(el.style, {
    position: 'absolute', left: Math.round(x - w / 2) + 'px', top: Math.round(y - h / 2) + 'px',
    width: w + 'px', height: h + 'px', background: image ? 'url(' + image + ') center/contain no-repeat' : color,
    imageRendering: 'pixelated',
  })
  layer.value!.append(el)
  el.style.visibility = 'hidden'
  const anim = el.animate(frames.map(f => ({ ...f, visibility: 'visible' })), { duration, delay, easing: 'steps(' + Math.ceil(duration / 25) + ')', fill: 'forwards' })
  anim.onfinish = anim.oncancel = () => el.remove()
  return el
}

function burst(x: number, y: number, color: string, count: number, radius: number, delay: number): void {
  for (let i = 0; i < count; i++) {
    const angle = i * 2.4
    const reach = radius * (0.55 + (i % 5) / 10)
    const size = 3 + i % 3
    effect(x, y, size, size, i % 3 ? color : '#fff6c7', [
      { transform: 'scale(1.3)' },
      { transform: 'translate(' + Math.round(Math.cos(angle) * reach) + 'px,' + Math.round(Math.sin(angle) * reach + 9) + 'px) scale(0)', opacity: 0 },
    ], 240 + i % 5 * 35, delay)
  }
}

// The hit layer outlives the enemy DOM when a killing blow ends combat.
function finishNumber(rect: DOMRect, amount: number, crit: boolean, delay: number) {
  const text = effect(rect.left + rect.width / 2, rect.top, 92, 32, 'transparent', [
    { transform:'scale(.65)' }, { transform:'translateY(-8px) scale(1.18)', offset:.18 },
    { transform:'translateY(-15px)', opacity:1, offset:.64 }, { transform:'translateY(-28px)', opacity:0 },
  ], 590, delay)
  text.textContent = (crit ? '暴击 ' : '') + '−' + amount
  Object.assign(text.style, { color:crit ? '#ffe38d' : '#fff5dd', font:'bold 1.42rem var(--display)',
    textAlign:'center', textShadow:'0 2px 3px black, 0 0 5px #5d190b' })
}

function shockwave(x: number, y: number, size: number, color: string, delay: number) {
  const rim = effect(x, y, size, size * .38, 'transparent', [
    { transform:'scale(.15)', opacity:1 }, { transform:'scale(1)', opacity:.8, offset:.42 },
    { transform:'scale(1.35)', opacity:0 },
  ], 330, delay)
  Object.assign(rim.style, { border:'2px solid ' + color, borderRadius:'50%', boxShadow:'0 0 8px ' + color })
}

function arcBetween(from: DOMRect, to: DOMRect, delay: number) {
  const x = from.left + from.width / 2, y = from.top + from.height / 2
  const dx = to.left + to.width / 2 - x, dy = to.top + to.height / 2 - y
  const bolt = effect(x + dx / 2, y + dy / 2, Math.hypot(dx, dy), 22, '#bbfaff', [
    { opacity:1 }, { opacity:.35, offset:.4 }, { opacity:1, offset:.55 }, { opacity:0 },
  ], 215, delay)
  bolt.dataset.chain = 'true'
  bolt.style.rotate = Math.atan2(dy, dx) + 'rad'
  bolt.style.clipPath = 'polygon(0 50%,26% 8%,45% 58%,62% 0,79% 68%,100% 50%,79% 92%,61% 30%,45% 85%,26% 32%)'
}

function hit(id: string, rect: DOMRect, crit: boolean, delay: number): void {
  const x = rect.x + rect.width / 2, y = rect.y + rect.height / 2
  const size = Math.min(104, Math.max(44, rect.width))
  const color = palette[id] ?? '#ffb478'
  if (crit || ['heavy_slash','magma_slash','fireball'].includes(id))
    shockwave(x, rect.bottom - 3, size * 1.45, color, delay + 36)
  if (id === 'armor_pierce' || id === 'magma_slash') {
    for (const side of [-1, 1]) {
      const shard = effect(x, y, size * .24, size * .45, color, [
        { transform:'scale(.25)' },
        { transform:`translate(${side * size * .32}px,-12px) rotate(${side * 25}deg)`, offset:.38 },
        { transform:`translate(${side * size * .64}px,15px) rotate(${side * 75}deg)`, opacity:0 },
      ], 365, delay + 55)
      shard.style.clipPath = 'polygon(50% 0,100% 38%,35% 100%,0 22%)'
    }
  }
  burst(x, y, color, crit ? 18 : 9, size * (crit ? 1 : 0.7), delay)
  glow(x, y, size * (crit ? 2.4 : 1.7), color, delay)
  if (crit || id === 'magma_slash' || id === 'heavy_slash') {
    const arc = effect(x, y, size*1.65, size*1.25, color, [
      { transform:'rotate(-68deg) scale(.35)', opacity:0 },
      { transform:'rotate(-14deg) scale(1)', opacity:1, offset:.38 },
      { transform:'rotate(42deg) scale(1.18)', opacity:0 },
    ], 275, delay)
    arc.style.clipPath = 'polygon(0 8%,18% 41%,39% 60%,62% 67%,82% 60%,100% 44%,86% 70%,64% 82%,37% 79%,16% 56%)'
  }
  if (id === 'cast') {
    for (const rotation of [0,45]) {
      const rune = effect(x,y,size*.75,size*.75,'transparent',[
        { transform:'scale(.2) rotate(' + rotation + 'deg)' },
        { transform:'scale(1.25) rotate(' + (rotation+60) + 'deg)', opacity:0 },
      ],340,delay)
      rune.style.border = '2px solid #c2f7ff'
      rune.style.boxShadow = '0 0 9px #82abff, inset 0 0 8px #99baff'
    }
  } else if (id === 'lightning') {
    for (let i = 0; i < 6; i++) {
      const dx = i % 2 ? -6 : 6
      effect(x + dx / 2, y - 7 - i * 14, 5, 18, color, [
        { transform: 'rotate(' + dx * 4 + 'deg)', filter: 'brightness(2)' },
        { transform: 'rotate(' + dx * 4 + 'deg)', opacity: 0 },
      ], 225, delay + (5-i)*9)
    }
  } else if (id === 'thorn_bind' || id === 'defend') {
    for (let i = 0; i < 12; i++) {
      const a = i * Math.PI / 6
      effect(x + Math.cos(a)*size/2, y + Math.sin(a)*size/2, 6, size/4, color, [
        { transform: 'translateY(12px) scale(0)' },
        { transform: 'rotate(' + a + 'rad)', offset: 0.35 },
        { transform: 'rotate(' + a + 'rad)', opacity: 0 },
      ], 440, delay + i*7)
    }
  } else if (id === 'fireball' || id === 'burn') {
    for (let i = -3; i <= 3; i++) {
      effect(x+i*size/9, y+size/5, size/8, size/3, i%2 ? '#ffcb45' : '#ff5623', [
        { transform: 'scaleY(0)' }, { transform: 'scaleY(1.3)', offset: 0.35 },
        { transform: 'translateY(-' + Math.round(size * (0.6 + i%2*0.18)) + 'px) scale(0.3)', opacity: 0 },
      ], 320 + Math.abs(i)*30, delay)
    }
  } else {
    const angle = id === 'armor_pierce' ? -12 : id === 'magma_slash' ? 32 : -46
    const rotate = 'rotate(' + angle + 'deg) '
    effect(x, y, size*1.5, id === 'heavy_slash' ? 11 : 6, color, [
      { transform: rotate + 'translateX(-35%) scaleX(.2)' },
      { transform: rotate + 'scaleX(1)', filter: 'brightness(1.7)', offset: 0.35 },
      { transform: rotate + 'translateX(32%) scaleY(0)', opacity: 0 },
    ], 225, delay)
  }
}

function dissolve(img: HTMLImageElement, boss: boolean, delay: number): void {
  if (!img.naturalWidth) return
  const r = img.getBoundingClientRect()
  // Hold the original silhouette until contact, even if Vue already removed the foe.
  const duration = boss ? 615 : 410
  const host = effect(r.x+r.width/2,r.y+r.height/2,r.width,r.height,'',[
    {opacity:1}, {opacity:1,offset:delay/(duration+delay)}, {opacity:0},
  ],duration+delay)
  const grid = 36
  const tile = document.createElement('canvas')
  tile.width = tile.height = grid
  const ctx = tile.getContext('2d')!
  ctx.imageSmoothingEnabled = false
  ctx.drawImage(img,0,0,grid,grid)
  const pixels = ctx.getImageData(0,0,grid,grid).data
  tile.width = tile.height = grid*2
  Object.assign(tile.style,{ position:'absolute', inset:'-50%', width:'200%', height:'200%', maxWidth:'none' })
  host.append(tile)
  const start = performance.now() + delay
  function draw(now: number) {
    if (!host.isConnected) return
    const t = (now-start)/duration
    ctx.clearRect(0,0,grid*2,grid*2)
    if (t <= 0) ctx.drawImage(img,grid/2,grid/2,grid,grid)
    else for (let i=0; i<grid*grid; i++) {
      const p = i*4
      if (!pixels[p+3]) continue
      const x = i%grid, y = Math.floor(i/grid)
      const f = Math.max(0,t - y/grid*.24)
      ctx.fillStyle = 'rgb(' + pixels[p] + ',' + pixels[p+1] + ',' + pixels[p+2] + ')'
      ctx.fillRect(Math.round(grid/2+x+(x-grid/2)*f*.65+Math.sin(i)*5*f),
        Math.round(grid/2+y-(10+i%18)*f),1,1)
    }
    if (t < 1) requestAnimationFrame(draw)
  }
  draw(performance.now())
}

function glow(x: number, y: number, diameter: number, color: string, delay: number) {
  const light = effect(x, y, diameter, diameter, '', [
    { opacity:0, transform:'scale(.25)' },
    { opacity:.9, transform:'scale(.9)', offset:.25 },
    { opacity:0, transform:'scale(1.25)' },
  ], 300, delay)
  light.style.background = 'radial-gradient(circle,#fff8ce 0%, ' + color + 'aa 19%, transparent 68%)'
  light.style.mixBlendMode = 'screen'
}

function projectile(from: DOMRect, to: DOMRect, color: string, delay: number, enemy = false) {
  const x = from.left + from.width * (enemy ? .25 : .78)
  const y = from.top + from.height * .32
  const dx = to.left + to.width/2 - x, dy = to.top + to.height/2 - y
  const angle = Math.atan2(dy, dx)
  const length = Math.min(48, Math.hypot(dx, dy) * .3)
  const trail = effect(x,y,length,9,'',[
    { transform:'rotate(' + angle + 'rad) scale(.25)', opacity:0 },
    { opacity:1, offset:.18 },
    { transform:'translate(' + dx + 'px,' + dy + 'px) rotate(' + angle + 'rad)', opacity:1 },
  ], 112, delay)
  trail.style.background = 'linear-gradient(90deg,transparent,' + color + ',#fffde8)'
  trail.style.borderRadius = '90% 35% 35% 90%'
  trail.style.boxShadow = '6px 0 12px ' + color
}

function perform(foe: HTMLElement, kind: Extract<Ev,{t:'enemyAction'}>['kind'], delay: number, hero?: DOMRect) {
  const body = foe.querySelector<HTMLElement>('.sprite')!
  const pose = body.querySelector<HTMLElement>('.windup')
  const base = body.querySelector<HTMLElement>('.big')!
  const rect = base.getBoundingClientRect()
  const species = foe.dataset.species
  const ranged = species === 'goblin' || species === 'spore' || species === 'salamander'
  const leap = species === 'wolf' || species === 'slime' || species === 'bat'
  const channel = kind === 'charge' || kind === 'summon'
  const stride = channel || ranged ? -4 : kind === 'sweep' ? -27 : leap ? -32 : -17
  const timing = { duration: 350, delay, easing:'steps(12)' }
  body.animate([
    { transform:'translate(0,0)' },
    { transform:'translate(6%,2%)', offset:.15 },
    { transform:'translate(' + stride + '%,' + (leap ? -13 : -2) + '%)', offset:.32 },
    { transform:'translate(0,0)' },
  ], timing)
  if (pose) {
    for (const [node,on] of [[base,0],[pose,1]] as const) {
      node.animate([{opacity:on},{opacity:on,offset:.72},{opacity:1-on}], timing)
    }
  }
  if (channel) glow(rect.left+rect.width/2, rect.bottom-rect.height*.3, rect.width*1.8,
    kind === 'charge' ? '#ff713e' : '#ca97ff',delay)
  else if (ranged && hero) projectile(rect,hero,species === 'spore' ? '#ca87fc' : '#ffb96c',delay,true)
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
  const player = arena.querySelector('.portrait .big')?.getBoundingClientRect()
  const casting = card && offensivePose(c.v.equip.weapon?.bp,card.id) === 'cast'
  const fallen = new Set(events.filter(e => e.t === 'die').map(e => e.uid))
  let firstBolt: DOMRect | undefined
  if (casting && player && card) {
    glow(player.left + player.width * .76, player.top + player.height * .32, 64, palette[card.id] ?? palette.cast, 0)
  }
  let count = 0
  let delay = card && card.id !== 'defend' ? contact.hero : 0
  for (const e of events) {
    if (e.t === 'enemyAction') {
      const foe = arena.querySelector<HTMLElement>('[data-foe="' + e.uid + '"]')
      const start = count++ * contact.stagger
      if (foe) perform(foe,e.kind,start,player)
      delay = start + contact.foe
    }
    if (e.t === 'hit' || e.t === 'die') {
      const target = e.t === 'hit' && e.player ? '.portrait' : '[data-foe="' + e.uid + '"] .sprite'
      const img = arena.querySelector<HTMLImageElement>(target + ' img.big')
      if (!img) continue
      if (e.t === 'die') dissolve(img, e.boss, delay)
      else {
        const rect = img.getBoundingClientRect()
        const id = casting && card.id === 'strike' ? 'cast' : card?.id ?? (e.elem === 'fire' ? 'burn' : 'strike')
        if (id === 'lightning' && firstBolt) {
          arcBetween(firstBolt, rect, delay)
          delay += contact.chain
        } else {
          if (id === 'lightning') firstBolt = rect
          if (casting && player && !e.player) projectile(player,rect,palette[id] ?? '#ffce86',contact.hero-112)
        }
        if (!e.player && e.uid !== undefined && fallen.has(e.uid)) finishNumber(rect, e.amount, !!e.crit, delay)
        hit(id,rect,!!e.crit,delay)
      }
    } else if (e.t === 'block') {
      if (player) hit('defend', player, false, delay)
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
