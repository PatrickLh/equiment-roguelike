// Pixel-art backdrops painted with the 2D canvas, so the title, the village and
// the result screens have a place without image assets. Each scene is a small
// low-resolution picture; CSS scales it up with pixelated rendering.
type Ctx = CanvasRenderingContext2D

export interface Scene {
  readonly w: number
  readonly h: number
  draw(ctx: Ctx, t: number): void
}

interface Spark {
  speed: number
  phase: number
  off: number
  wob: number
}

interface Window {
  x: number
  y: number
  w: number
  h: number
  phase: number
}

const hex = (c: string): [number, number, number] => {
  const n = parseInt(c.slice(1), 16)
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255]
}

function mix(a: string, b: string, k: number): string {
  const [r1, g1, b1] = hex(a)
  const [r2, g2, b2] = hex(b)
  const at = (from: number, to: number): number => Math.round(from + (to - from) * k)
  return `rgb(${at(r1, r2)},${at(g1, g2)},${at(b1, b2)})`
}

function layer(w: number, h: number, paint: (ctx: Ctx) => void): HTMLCanvasElement {
  const el = document.createElement('canvas')
  el.width = w
  el.height = h
  const ctx = el.getContext('2d')!
  ctx.imageSmoothingEnabled = false
  paint(ctx)
  return el
}

// Deterministic, so the scenery is the same on every visit.
function seeded(seed: number): () => number {
  let s = seed >>> 0
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0
    return s / 4294967296
  }
}

function disc(ctx: Ctx, cx: number, cy: number, r: number, color: string): void {
  ctx.fillStyle = color
  for (let dy = -r; dy <= r; dy++) {
    const dx = Math.floor(Math.sqrt(r * r - dy * dy))
    ctx.fillRect(cx - dx, cy + dy, dx * 2 + 1, 1)
  }
}

function triangle(ctx: Ctx, cx: number, top: number, w: number, h: number, color: string): void {
  ctx.fillStyle = color
  for (let i = 0; i < h; i++) {
    const half = Math.floor(((i + 1) / h) * (w / 2))
    ctx.fillRect(cx - half, top + i, half * 2 + 1, 1)
  }
}

function pine(ctx: Ctx, x: number, base: number, h: number, color: string): void {
  const w = Math.round(h * 0.62)
  triangle(ctx, x, base - h, Math.round(w * 0.6), Math.round(h * 0.45), color)
  triangle(ctx, x, base - Math.round(h * 0.72), Math.round(w * 0.8), Math.round(h * 0.42), color)
  triangle(ctx, x, base - Math.round(h * 0.42), w, Math.round(h * 0.36), color)
  ctx.fillStyle = color
  ctx.fillRect(x - 1, base - 3, 3, 3)
}

// A cottage seen from the front. Windows stay dark here and are lit every frame.
function house(ctx: Ctx, x: number, base: number, w: number, wallH: number, roofH: number, wall: string, roof: string, windows: Window[]): void {
  const top = base - wallH
  ctx.fillStyle = wall
  ctx.fillRect(x, top, w, wallH)
  ctx.fillStyle = mix(wall, '#000000', 0.28)
  ctx.fillRect(x, top + wallH - 2, w, 2)
  ctx.fillStyle = mix(wall, '#ffffff', 0.1)
  for (let bx = x; bx < x + w; bx += 6) ctx.fillRect(bx, top, 1, wallH)
  ctx.fillStyle = roof
  for (let i = 0; i < roofH; i++) {
    const half = Math.round(((i + 1) / roofH) * (w / 2 + 3))
    const left = x + Math.floor(w / 2) - half
    const y = top - roofH + i
    ctx.fillStyle = i % 3 === 2 ? mix(roof, '#120e22', 0.35) : roof
    ctx.fillRect(left, y, half * 2, 1)
    ctx.fillStyle = mix(roof, '#f9b66a', 0.38)
    ctx.fillRect(left, y, 2, 1)
  }
  ctx.fillStyle = '#1b1323'
  ctx.fillRect(x - 3, top, w + 6, 2)
  ctx.fillStyle = '#100b0d'
  ctx.fillRect(x + Math.floor(w / 2) - 2, base - 8, 5, 8)
  for (const win of windows) {
    ctx.fillStyle = '#150e15'
    ctx.fillRect(win.x - 1, win.y - 1, win.w + 2, win.h + 2)
  }
}

function sparks(count: number, rand: () => number): Spark[] {
  return Array.from({ length: count }, () => ({
    speed: 0.1 + rand() * 0.14,
    phase: rand(),
    off: (rand() - 0.5) * 1,
    wob: rand() * Math.PI * 2,
  }))
}

function drawSparks(ctx: Ctx, list: Spark[], x: number, y: number, rise: number, spread: number, t: number): void {
  for (const p of list) {
    const life = (t * p.speed + p.phase) % 1
    const px = x + p.off * spread + Math.sin(life * 9 + p.wob) * (1 + life * 3)
    const py = y - life * rise
    ctx.globalAlpha = Math.max(0, 1 - life * 1.15)
    ctx.fillStyle = life < 0.3 ? '#fff3c4' : life < 0.65 ? '#ffb347' : '#ff6a2a'
    ctx.fillRect(Math.round(px), Math.round(py), 1, 1)
  }
  ctx.globalAlpha = 1
}

function glow(ctx: Ctx, x: number, y: number, r: number, alpha: number): void {
  const g = ctx.createRadialGradient(x, y, 0, x, y, r)
  g.addColorStop(0, `rgba(255,150,60,${alpha})`)
  g.addColorStop(1, 'rgba(255,150,60,0)')
  ctx.fillStyle = g
  ctx.fillRect(x - r, y - r, r * 2, r * 2)
}

// The village at dusk: a starred sky, pinewoods, lit cottages and the smithy's fire.
export function villageScene(): Scene {
  const w = 384
  const h = 216
  const horizon = 136
  const rand = seeded(7)
  const windows: Window[] = [
    { x: 152, y: 156, w: 4, h: 5, phase: 0.2 },
    { x: 171, y: 156, w: 4, h: 5, phase: 1.7 },
    { x: 212, y: 154, w: 4, h: 4, phase: 0.9 },
    { x: 223, y: 154, w: 4, h: 4, phase: 2.6 },
    { x: 245, y: 154, w: 4, h: 5, phase: 3.4 },
  ]
  const stars = Array.from({ length: 80 }, () => ({
    x: Math.floor(rand() * w),
    y: Math.floor(rand() * 100),
    phase: rand() * Math.PI * 2,
    speed: 0.6 + rand() * 1.6,
    big: rand() < 0.16,
  }))
  const tufts = Array.from({ length: 90 }, () => ({
    x: Math.floor(rand() * w),
    y: horizon + 4 + Math.floor(rand() * (h - horizon - 6)),
  }))
  const forge = { x: 262, y: 168 }
  const fireSparks = sparks(26, rand)
  const clouds = [
    { y: 34, len: 34, speed: 1.1, off: 40 },
    { y: 62, len: 52, speed: 0.7, off: 210 },
    { y: 84, len: 26, speed: 1.5, off: 320 },
  ]
  const puffs = sparks(7, rand)

  const skyStops: [number, string][] = [
    [0, '#152333'],
    [58, '#355770'],
    [100, '#638999'],
    [126, '#bf9b80'],
    [horizon, '#dda667'],
  ]
  const sky = layer(w, h, (ctx) => {
    for (let y = 0; y < horizon; y++) {
      let i = 0
      while (i < skyStops.length - 2 && y > skyStops[i + 1][0]) i++
      const [y0, c0] = skyStops[i]
      const [y1, c1] = skyStops[i + 1]
      ctx.fillStyle = mix(c0, c1, (y - y0) / (y1 - y0))
      ctx.fillRect(0, y, w, 1)
    }
    // Broad twilight glow and a narrow moon halo sit behind the pixel silhouettes.
    const twilight = ctx.createRadialGradient(183, 121, 4, 183, 121, 118)
    twilight.addColorStop(0, '#ffb77fbd')
    twilight.addColorStop(.45, '#edab8644')
    twilight.addColorStop(1, '#ebafa000')
    ctx.fillStyle = twilight
    ctx.fillRect(0, 0, w, horizon)
    const haze = seeded(310)
    for (let i = 0; i < 42; i++) {
      const x = Math.floor(haze() * w)
      const y = 57 + Math.floor(haze() * 49)
      ctx.fillStyle = i % 3 ? '#fff1d20c' : '#fed1a514'
      ctx.fillRect(x, y, 6 + Math.floor(haze() * 44), 1)
      ctx.fillRect(x + 4, y - 1, 3 + Math.floor(haze() * 14), 1)
    }
    ctx.save()
    ctx.translate(-105, 0)
    const halo = ctx.createRadialGradient(304, 44, 6, 304, 44, 48)
    halo.addColorStop(0, 'rgba(255,239,197,0.44)')
    halo.addColorStop(1, 'rgba(239,231,207,0)')
    ctx.fillStyle = halo
    ctx.fillRect(256, -4, 96, 96)
    disc(ctx, 305, 45, 11, '#d6cbaa')
    disc(ctx, 303, 43, 11, '#efe7cf')
    ctx.fillStyle = '#ddd2b0'
    for (const [x, y] of [
      [300, 40],
      [306, 47],
      [307, 38],
      [298, 47],
    ]) {
      ctx.fillRect(x, y, 2, 2)
    }
    ctx.restore()
  })

  const fore = layer(w, h, (ctx) => {
    // Ridges
    const ridge = (at: (x: number) => number, color: string, edge: string): void => {
      for (let x = 0; x < w; x++) {
        const y = Math.round(at(x))
        ctx.fillStyle = color
        ctx.fillRect(x, y, 1, horizon - y)
        ctx.fillStyle = edge
        ctx.fillRect(x, y, 1, 1)
      }
    }
    ridge(x => 100 + 10 * Math.sin(x / 24) + 4 * Math.sin(x / 6) + 1.3 * Math.sin(x / 2.1), '#666877', '#9c8c8a')
    ridge(x => 105 + 7 * Math.sin(x / 17) + 5 * Math.sin(x / 7.5) + 2 * Math.sin(x / 2.9), '#50576a', '#756f79')
    ridge((x) => 112 + 9 * Math.sin(x / 41) + 6 * Math.sin(x / 15.3 + 1.2) + 2 * Math.sin(x / 5.3), '#36485b', '#56697a')
    ridge((x) => 126 + 5 * Math.sin(x / 27 + 2.1) + 3 * Math.sin(x / 9.7), '#263947', '#3d5362')
    // A keep overlooking the valley, with amber slit windows.
    for (const [x,y,width] of [[115,99,14],[124,87,12],[135,96,10],[106,105,9]]) {
      ctx.fillStyle = '#29323a'
      ctx.fillRect(x,y,width,136-y)
      ctx.fillStyle = '#57505a'
      ctx.fillRect(x,y,3,136-y)
      triangle(ctx,x+Math.floor(width/2),y-15,width+5,16,'#362933')
      ctx.fillStyle = '#ffb66c'
      for(let j=y+3;j<119;j+=7) ctx.fillRect(x+5,j,1,3)
    }
    ctx.fillStyle='#30213b'
    ctx.fillRect(130,63,1,12)
    ctx.fillStyle='#b84a45'
    ctx.fillRect(131,64,9,3)
    ctx.fillRect(137,66,6,2)
    // Ground
    for (let y = horizon; y < h; y++) {
      ctx.fillStyle = mix('#1c261d', '#111a14', (y - horizon) / (h - horizon))
      ctx.fillRect(0, y, w, 1)
    }
    // Path from the foreground to the cottages
    for (let y = h - 1; y >= 146; y--) {
      const k = (y - 146) / (h - 146)
      const half = Math.round(9 + k * 30)
      const mid = Math.round(196 + Math.sin(k * 2.2) * 10)
      ctx.fillStyle = '#2b2620'
      ctx.fillRect(mid - half, y, half * 2, 1)
      ctx.fillStyle = '#221e19'
      ctx.fillRect(mid - half, y, 2, 1)
      ctx.fillRect(mid + half - 2, y, 2, 1)
    }
    // Pinewoods on both sides
    for (let x = 2; x < 136; x += 9 + Math.floor(rand() * 5)) pine(ctx, x, 143 + Math.floor(rand() * 4), 20 + Math.floor(rand() * 18), '#0e1a15')
    for (let x = 258; x < w; x += 9 + Math.floor(rand() * 5)) pine(ctx, x, 143 + Math.floor(rand() * 4), 20 + Math.floor(rand() * 18), '#0e1a15')
    for (let x = -4; x < 112; x += 13 + Math.floor(rand() * 7)) pine(ctx, x, 158 + Math.floor(rand() * 10), 34 + Math.floor(rand() * 26), '#0a130f')
    for (let x = 290; x < w + 8; x += 13 + Math.floor(rand() * 7)) pine(ctx, x, 158 + Math.floor(rand() * 10), 34 + Math.floor(rand() * 26), '#0a130f')
    // Cottages and the smithy
    house(ctx, 144, 166, 36, 19, 13, '#3b2c2a', '#4c2530', windows.slice(0, 2))
    house(ctx, 205, 164, 29, 16, 11, '#40332d', '#35304f', windows.slice(2, 4))
    house(ctx, 239, 166, 34, 18, 12, '#35303a', '#5a2a22', windows.slice(4))
    ctx.fillStyle = '#2a2224'
    ctx.fillRect(166, 129, 5, 10)
    ctx.fillStyle = '#3a3033'
    ctx.fillRect(165, 128, 7, 2)
    // Forge and anvil in front of the smithy
    ctx.fillStyle = '#44404e'
    ctx.fillRect(forge.x - 6, forge.y - 5, 12, 6)
    ctx.fillStyle = '#5a5568'
    ctx.fillRect(forge.x - 7, forge.y - 6, 14, 2)
    ctx.fillStyle = '#2a2430'
    ctx.fillRect(forge.x - 4, forge.y - 3, 8, 3)
    ctx.fillStyle = '#1f1b26'
    ctx.fillRect(forge.x - 24, forge.y - 5, 9, 2)
    ctx.fillRect(forge.x - 22, forge.y - 3, 5, 3)
    ctx.fillStyle = '#343040'
    ctx.fillRect(forge.x - 24, forge.y - 6, 9, 1)
    // Stone paving, garden lanterns and timber posts.
    for(let i=0;i<140;i++) {
      const y=168+Math.floor(rand()*48)
      ctx.fillStyle=i%3 ? '#45342c' : '#171920'
      ctx.fillRect(205+Math.round((rand()-0.5)*(y-146)),y,2+Math.floor(rand()*5),1)
    }
    for(const x of [135,181,232,279]) {
      ctx.fillStyle='#1c1522'
      ctx.fillRect(x,158,2,21)
      ctx.fillRect(x-2,156,6,2)
      ctx.fillRect(x+2,158,4,7)
      ctx.fillStyle='#ffd16b'
      ctx.fillRect(x+3,159,2,4)
      glow(ctx,x+4,161,16,0.44)
    }
    // Frame the path with foreground pines; keep the centre clear for the traveler.
    const grove = seeded(44)
    for (const side of [0, 1]) {
      for (let n = 0; n < 15; n++) {
        const edge = Math.floor(grove() * 86)
        pine(ctx, side ? w - edge : edge, 178 + Math.floor(grove() * 19),
          Math.floor((108 - edge) * (.7 + grove() * .45)), '#091316')
      }
    }
    // Fence
    ctx.fillStyle = '#241c1c'
    for (let x = 44; x < 140; x += 9) ctx.fillRect(x, 174, 2, 8)
    for (let x = 240; x < 340; x += 9) ctx.fillRect(x, 174, 2, 8)
    ctx.fillRect(44, 177, 96, 1)
    ctx.fillRect(240, 177, 100, 1)
    ctx.fillStyle = '#27382a'
    for (const t of tufts) ctx.fillRect(t.x, t.y, 2, 1)
  })

  return {
    w,
    h,
    draw(ctx, t) {
      ctx.drawImage(sky, 0, 0)
      for (const s of stars) {
        ctx.globalAlpha = 0.45 + 0.55 * Math.abs(Math.sin(t * s.speed + s.phase))
        ctx.fillStyle = s.big ? '#fff6dc' : '#cdd6ff'
        ctx.fillRect(s.x, s.y, 1, 1)
        if (s.big) {
          ctx.globalAlpha *= 0.5
          ctx.fillRect(s.x - 1, s.y, 3, 1)
          ctx.fillRect(s.x, s.y - 1, 1, 3)
        }
      }
      ctx.globalAlpha = 1
      ctx.fillStyle = 'rgba(96,74,128,0.22)'
      for (const c of clouds) {
        const x = Math.round(((t * c.speed + c.off) % (w + 80)) - 60)
        ctx.fillRect(x, c.y, c.len, 1)
        ctx.fillRect(x + 8, c.y + 1, c.len * 0.6, 1)
      }
      ctx.drawImage(fore, 0, 0)
      for (const win of windows) {
        const flicker = 0.75 + 0.25 * Math.sin(t * 7 + win.phase) * Math.sin(t * 3.1 + win.phase * 2)
        ctx.fillStyle = mix('#b05a1e', '#ffd98a', flicker)
        ctx.fillRect(win.x, win.y, win.w, win.h)
        ctx.fillStyle = '#1a1012'
        ctx.fillRect(win.x + Math.floor(win.w / 2), win.y, 1, win.h)
        ctx.fillRect(win.x, win.y + Math.floor(win.h / 2), win.w, 1)
      }
      drawSparks(ctx, puffs, 168, 127, 30, 3, t * 0.16)
      const hot = 0.8 + 0.2 * Math.sin(t * 11) * Math.sin(t * 5.3)
      glow(ctx, forge.x, forge.y - 3, 40, 0.2 * hot)
      ctx.fillStyle = mix('#c9401a', '#ff8a3a', hot)
      ctx.fillRect(forge.x - 3, forge.y - 3, 6, 3)
      ctx.fillStyle = mix('#ff9a3c', '#ffe9a0', hot)
      ctx.fillRect(forge.x - 2, forge.y - 2, 4, 2)
      drawSparks(ctx, fireSparks, forge.x, forge.y - 4, 44, 7, t)
      // Mist lying over the ground
      ctx.fillStyle = 'rgba(190,180,210,0.045)'
      for (let i = 0; i < 3; i++) {
        const x = Math.round(((t * (3 + i) + i * 150) % (w + 120)) - 120)
        ctx.fillRect(x, horizon + 1 + i * 5, 110, 2)
      }
    },
  }
}

// The smithy up close: a roaring furnace, the anvil, tools on the wall.
export function forgeScene(): Scene {
  const w = 64
  const h = 44
  const fireSparks = sparks(14, seeded(3))
  const back = layer(w, h, (ctx) => {
    // Opaque everywhere: the glow is painted over this every frame, so no pixel may be left to accumulate.
    ctx.fillStyle = '#120e1a'
    ctx.fillRect(0, 0, w, h)
    for (let y = 3; y < 36; y += 4) {
      for (let x = -(((y - 3) / 4) % 2) * 5; x < w; x += 10) {
        ctx.fillStyle = (x + y) % 20 === 0 ? '#1f1830' : '#1b1528'
        ctx.fillRect(x, y, 9, 3)
      }
    }
    ctx.fillStyle = '#2a1c16'
    ctx.fillRect(0, 0, w, 3)
    ctx.fillStyle = '#3c2a20'
    ctx.fillRect(0, 0, w, 1)
    ctx.fillStyle = '#1f1a26'
    ctx.fillRect(0, 36, w, 8)
    ctx.fillStyle = '#2b2534'
    ctx.fillRect(0, 36, w, 1)
    ctx.fillStyle = '#16121c'
    for (const x of [0, 18, 37, 54]) ctx.fillRect(x, 38, 1, 6)
    ctx.fillRect(0, 41, w, 1)
    // Copper hood, iron bands and hanging smithing tools.
    for (let y=1;y<15;y++) {
      const half=4+Math.floor(y*0.55)
      ctx.fillStyle='#613035'
      ctx.fillRect(16-half,y,half*2,1)
      ctx.fillStyle='#a95836'
      ctx.fillRect(16-half,y,3,1)
    }
    ctx.fillStyle='#d78a47'
    ctx.fillRect(4,14,24,1)
    ctx.fillStyle='#6e4231'
    ctx.fillRect(33,6,29,2)
    for (const x of [35,55,60]) {
      ctx.fillStyle='#ae6637'
      ctx.fillRect(x,5,1,13)
      ctx.fillStyle='#8c8296'
      ctx.fillRect(x-2,15,5,3)
      ctx.fillStyle='#e9c999'
      ctx.fillRect(x-2,15,4,1)
    }
    // Furnace
    ctx.fillStyle = '#3c3548'
    ctx.fillRect(4, 15, 24, 21)
    for (let y = 15; y < 36; y += 5) {
      ctx.fillStyle = '#292334'
      ctx.fillRect(4, y, 24, 1)
      for (let x = 4 + ((y / 5) % 2) * 6; x < 28; x += 12) ctx.fillRect(x, y, 1, 5)
    }
    ctx.fillStyle = '#4d455c'
    ctx.fillRect(3, 13, 26, 2)
    ctx.fillStyle = '#120c14'
    ctx.fillRect(9, 21, 15, 15)
    // Tools on the wall
    ctx.fillStyle = '#6b4a2a'
    ctx.fillRect(54, 8, 2, 15)
    ctx.fillStyle = '#5a6478'
    ctx.fillRect(50, 8, 10, 5)
    ctx.fillStyle = '#7c879c'
    ctx.fillRect(50, 8, 10, 1)
    ctx.fillStyle = '#4a4456'
    ctx.fillRect(45, 9, 1, 12)
    ctx.fillRect(47, 9, 1, 12)
    ctx.fillRect(44, 8, 5, 1)
    // Anvil on a stump
    ctx.fillStyle = '#5c3a1e'
    ctx.fillRect(42, 33, 10, 3)
    ctx.fillStyle = '#7a5230'
    ctx.fillRect(42, 33, 10, 1)
    ctx.fillStyle = '#2a2430'
    ctx.fillRect(44, 31, 6, 2)
    ctx.fillRect(41, 35, 12, 1)
    ctx.fillStyle = '#68758a'
    ctx.fillRect(38, 27, 18, 4)
    ctx.fillStyle = '#9aa6b6'
    ctx.fillRect(38, 27, 18, 1)
    ctx.fillStyle='#d9d9e6'
    ctx.fillRect(35,27,11,1)
    ctx.fillStyle='#777487'
    ctx.fillRect(36,28,5,1)
    ctx.fillStyle='#ff7334'
    ctx.fillRect(40,26,14,1)
    ctx.fillStyle='#ffe382'
    ctx.fillRect(44,26,9,1)
    ctx.fillStyle = '#4d5568'
    ctx.fillRect(38, 30, 18, 1)
  })

  return {
    w,
    h,
    draw(ctx, t) {
      ctx.drawImage(back, 0, 0)
      const flicker = 0.82 + 0.18 * Math.sin(t * 9.3) * Math.sin(t * 4.1)
      // Flames fill the furnace opening from the bottom up
      const colors = ['#fff3c4', '#ffd166', '#ff9a3c', '#e54820']
      for (let y = 35; y >= 21; y--) {
        const k = (35 - y) / 14
        const wave = 0.8 + 0.2 * Math.sin(t * 8 + k * 9)
        const half = Math.max(0, Math.round((1 - k * 0.8) * 7.5 * wave * (k > 0.6 ? 0.7 + 0.3 * Math.sin(t * 12 + y) : 1)))
        const band = Math.min(3, Math.floor(k * 4.2))
        ctx.fillStyle = colors[Math.min(2, band)]
        ctx.fillRect(16 - half, y, half * 2, 1)
      }
      ctx.fillStyle = colors[3]
      for (let x = 10; x < 23; x += 3) {
        const tongue = 2 + Math.round(2 * Math.abs(Math.sin(t * 6 + x)))
        ctx.fillRect(x, 21 + (4 - tongue), 1, tongue)
      }
      glow(ctx, 16, 30, 30, 0.22 * flicker)
      drawSparks(ctx, fireSparks, 16, 21, 20, 9, t)
      ctx.fillStyle = `rgba(255,150,60,${0.05 * flicker})`
      ctx.fillRect(28, 10, 36, 34)
    },
  }
}

// A fixed horizon leaves the middle of the screen quiet for combat silhouettes.
// The central 100 columns remain visible even on a tall phone.
export function expeditionScene(mine: boolean): Scene {
  const w = 384, h = 216
  const random = seeded(mine ? 913 : 78)
  const roll = (limit: number) => Math.floor(random() * limit)
  const base = layer(w, h, ctx => {
    function box(x: number, y: number, width: number, height: number, color: string) {
      ctx.fillStyle = color
      ctx.fillRect(Math.round(x), Math.round(y), width, height)
    }
    for (let y = 0; y < h; y++) {
      const top = mine ? '#151226' : '#131e39'
      const light = mine ? '#ae503d' : '#79b9a0'
      box(0,y,w,1,mix(top, light, Math.min(1,y/139)))
    }
    if (!mine) {
      disc(ctx,211,55,24,'#a3d5c1')
      disc(ctx,211,55,21,'#e7ecc9')
      for (let i=0;i<17;i++) box(187+roll(37),39+roll(30),3+roll(9),1,'#c5dec5')
      for (let i=0;i<3;i++) {
        for (let x=-8;x<w+16;x+=5+roll(8)) {
          pine(ctx,x,143,24+roll(40)+i*8+Math.floor(Math.abs(x-192)/5),['#548b85','#34656a','#204553'][i])
        }
      }
      // Moss-covered arch and the steps beyond it.
      for (let x=-35;x<=35;x++) {
        const y = 115-Math.floor(Math.sqrt(35*35-x*x))
        box(192+x,y,1,8,'#25454b')
        box(192+x,y,1,2+roll(3),'#538363')
        if (roll(9)===0) box(192+x,y,1,8+roll(13),'#365f4c')
      }
      for (const x of [157,221]) for (let y=110;y<149;y+=7) {
        box(x-2,y,11,7,'#17313c'); box(x-1,y,9,6,'#385654'); box(x-1,y,2,6,'#4e7268')
      }
      for (let i=0;i<8;i++) box(180-i*2,123+i*3,24+i*4,1,'#86afa0')
      for (const side of [-1,1]) for (const offset of [148,83,181,120,60]) {
        const x=192+side*offset, size=offset>115?23:12
        const bark=offset>115?'#101d2d':'#193040'
        for (let y=0;y<155;y++) {
          const bend=side*(10*Math.sin(y/43)+Math.max(0,40-y)/2)
          const spread=Math.max(0,y-129)
          box(x+bend-spread,y,size+spread*2,1,bark)
          box(x+bend+(side<0?size-2+spread:-spread),y,2,1,'#274451')
          if (y<70) box(x+bend-side*(70-y),y,size,1,bark)
        }
      }
      for(let i=0;i<400;i++) {
        const x=roll(w), y=roll(27)+Math.floor(Math.abs(x-192)*0.25)
        disc(ctx,x,y,4+roll(13),['#112235','#142d38','#1a3940'][roll(3)])
        if (roll(4)===0) box(x,y,1,14+roll(40),'#18333c')
      }
      for(let i=0;i<75;i++) box(roll(w),92+roll(52),14+roll(75),1+roll(3),'#9adfcd18')
    } else {
      // Successively nearer roof silhouettes frame the molten opening.
      for(let i=0;i<3;i++) for(let x=0;x<w;x++) {
        const y=100-i*27+Math.abs(x-192)*0.27+8*Math.sin(x/13+i)+6*Math.cos(x/6)+roll(3)
        box(x,0,1,Math.floor(y),['#713746','#442a42','#231d32'][i])
      }
      for(let i=0;i<40;i++) {
        const x=roll(w), y=roll(48), len=10+roll(40)
        for(let j=0;j<len;j++) box(x+Math.floor(j/5),y+j,Math.ceil((len-j)/5),1,'#231d32')
      }
      for (const span of [36,78,144]) {
        const top=119-Math.floor(span*0.68)
        for(const side of [-1,1]) {
          const x=192+side*span
          box(x-5,top,11,152-top,'#211726'); box(x-3,top,3,152-top,'#583342')
          for(let i=0;i<25;i++) box(x-side*i-3,top+25-i,7,2,'#301e2a')
          for(const y of [top+10,132]) box(x-6,y,13,4,'#403248')
        }
        box(185-span,top,span*2+14,9,'#291a29'); box(185-span,top+7,span*2+14,2,'#794035')
      }
      for(const x of [55,124,173,248,303]) {
        for(let y=0;y<90;y+=5) {
          box(x,y,3,4,'#191324'); box(x+1,y+1,1,2,'#684555')
        }
        box(x-3,89,9,12,'#291523'); box(x-1,91,5,7,'#ff9b36')
        box(x,93,3,5,'#ffeb8f'); glow(ctx,x+1,95,24,0.42)
      }
      for(let i=0;i<245;i++) box(roll(w),137+roll(13),3+roll(15),1,['#f97836','#ffbc53','#c44324'][roll(3)])
    }
    for(let y=145;y<h;y++) {
      const shade=mix(mine?'#49303a':'#294244','#0e1121',(y-145)/71)
      box(0,y,w,1,shade)
      for(let i=0;i<14;i++) box(roll(w),y,3+roll(18),1,i%3?'#10122c40':'#fbda9b12')
    }
    if(mine) {
      for(let y=146;y<h;y++) {
        const width=6+Math.floor((y-146)*0.63)
        if ((y-146)%9<3) box(186-width,y,12+width*2,1,'#231925')
        for(const sign of [-1,1]) {
          box(190+sign*width,y,4,1,'#141423')
          box(191+sign*width,y,1,1,'#9a6360')
        }
      }
    }
    for(const side of [-1,1]) for(let i=0;i<72;i++) {
      const distance=42+roll(154), x=192+side*distance, y=153+roll(61)
      const radius=2+roll(3+Math.floor(distance/17))
      disc(ctx,x,y,radius,mine?'#21192e':'#102632')
      box(x-radius/2,y-radius,radius,2,mine?'#674153':'#36705a')
      if (!mine) {
        for(let j=0;j<6;j++) box(x+roll(10),y-radius-roll(6),1,6,'#1e493c')
        if(roll(5)===0) { box(x,y-radius-8,2,7,'#88bdac'); box(x-2,y-radius-9,6,3,'#5be1ce') }
      } else if(roll(5)===0) {
        const len=8+roll(15)
        for(let j=0;j<len;j++) {
          const dx=x+Math.floor(j/4)
          box(dx,y-j,Math.min(6,len-j),1,'#724aaa')
          box(dx,y-j,Math.min(2,len-j),1,'#91c5ef')
        }
      }
    }
  })
  const motes = Array.from({length:46},()=>({ x:roll(w), y:roll(130), speed:2+roll(6) }))
  return {w,h,draw(ctx,t) {
    ctx.drawImage(base,0,0)
    for (const p of motes) {
      const x = Math.round(p.x+Math.sin(t+p.y)*4)
      const y = Math.round(159-(p.y+t*p.speed*(mine?2:0.45))%130)
      if (Math.cos(t*2+p.x)<-0.3) continue
      ctx.fillStyle=mine?'#ff742c38':'#94ffbd33'
      ctx.fillRect(x-1,y-1,3,3)
      ctx.fillStyle=mine?'#ffcd64':'#caffab'
      ctx.fillRect(x,y,1,1)
    }
  }}
}
