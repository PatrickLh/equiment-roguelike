// Run through measure.mjs with the "audit" query. Inspect painted text, not only page scrollWidth.
function inspect() {
  const labels = el => el.tagName.toLowerCase() + '.' + [...el.classList].slice(0,2).join('.')
  const scroll = [], bad = new Set(), boxes = []
  const origin = document.querySelector('.screen:not(.battling) .origin')
  if (origin) {
    const dock = document.querySelector('.dock').getBoundingClientRect()
    const status = document.querySelector('.status').getBoundingClientRect()
    for (const marker of [origin, ...document.querySelectorAll('.node.reach')]) {
      const r = marker.getBoundingClientRect()
      if (r.bottom > dock.top || r.top < status.bottom && r.left < status.right)
        bad.add('route marker overlaps HUD')
    }
  }
  const walker = document.createTreeWalker(document.querySelector('dialog[open],.craft .reveal') ?? document.querySelector('main'), NodeFilter.SHOW_TEXT)
  while (walker.nextNode()) {
    const node = walker.currentNode, el = node.parentElement
    const label = node.data.trim().slice(0,9)
    if (!label || !el.checkVisibility({visibilityProperty:true}) || el.closest('svg,.host,.pops')) continue
    const range = document.createRange()
    range.selectNodeContents(node)
    for (const r of range.getClientRects()) {
      let l = r.left, t = r.top, b = r.bottom, x = r.right
      for(let a=el; a && a !== document.body; a=a.parentElement) {
        const css = getComputedStyle(a), bounds = a.getBoundingClientRect()
        if (css.overflowX !== 'visible') { l=Math.max(l,bounds.left); x=Math.min(x,bounds.right) }
        if (css.overflowY !== 'visible') { t=Math.max(t,bounds.top); b=Math.min(b,bounds.bottom) }
      }
      if (x-l < 2 || b-t < 2) continue
      if (l < -2 || t < -2 || x > innerWidth+2 || b > innerHeight+2) bad.add('outside '+label)
      for (const k of boxes) if (k.node !== node && Math.min(x,k.x)-Math.max(l,k.l)>3 && Math.min(b,k.b)-Math.max(t,k.t)>4)
        bad.add(k.label+' × '+label)
      boxes.push({x,l,t,b,label,node})
    }
  }
  for (const el of document.querySelectorAll(document.querySelector('dialog[open],.craft .reveal') ? ':is(dialog[open],.craft .reveal),:is(dialog[open],.craft .reveal) *' : 'main *')) {
    if (!el.clientWidth || !el.checkVisibility({visibilityProperty:true}) || el.closest('svg,.host')) continue
    const dx=el.scrollWidth-el.clientWidth,dy=el.scrollHeight-el.clientHeight
    const css=getComputedStyle(el)
    if (dx>3 && css.overflowX!=='visible') bad.add(labels(el)+' x+'+dx)
    if (dy>4 && css.overflowY==='auto') scroll.push(labels(el)+'+'+dy)
  }
  return {bad:[...bad],scroll}
}

export async function audit(send, sleep) {
  const evaluate = async expression => {
    const r=await send('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true})
    if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception.description)
    return r.result.value
  }
  await send('DOM.enable')
  await send('CSS.enable')
  let errors=0
  for(const page of ['forge&square','forge&reveal','forecast','bosscheck','title','route','route&mine','forecast&mine','mix','bosscheck&result','apprentice&result']) {
    // Start each fixture at a consistent size before cycling through the viewports.
    await send('Emulation.setDeviceMetricsOverride',{width:1280,height:720,deviceScaleFactor:1,mobile:false})
    await send('Emulation.setTouchEmulationEnabled',{enabled:false})
    await send('Page.navigate',{url:'http://localhost:5199/smoke.html?preview&'+page})
    for(let n=0; n<375; n++) {
      if(await evaluate("!!document.querySelector('#smoke-result')")) break
      await sleep(80)
    }
    if(!await evaluate("document.querySelector('#smoke-result')?.textContent.startsWith('SMOKE-OK')")) throw Error(page + " " + await evaluate("document.querySelector('#smoke-result')?.textContent ?? 'timeout'"))
    await evaluate("document.fonts.ready.then(()=>true)")
    for(const view of page==='forge&square'?['square','profile','smith','ledger','exchange','gear','store','shop','depart','monsters','materials','plans','locked']:page==='mix'?['sound','guide','keys','rules']:[page]) {
      const secondary = {
        profile: '.profile', ledger: '.ledger-link', exchange: '.list nav button:last-child',
        monsters: '.dungeon .pages button:nth-child(2)', materials: '.dungeon .pages button:nth-child(3)',
        plans: '.dungeon .pages button:nth-child(4)', locked: '.routes button:last-child',
      }
      if(page==='mix') {
        const index = ['guide','keys','rules','sound'].indexOf(view)
        await evaluate("document.querySelectorAll('.system nav button')["+index+"].click()")
        await sleep(200)
      } else await evaluate("document.querySelector('dialog[open]')?.close()")
      if(secondary[view]) {
        await evaluate("document.querySelector('"+secondary[view]+"').click()")
        await sleep(260)
      } else if(view!=='square' && page==='forge&square') {
        await evaluate("document.querySelector('.brand')?.click()")
        await evaluate("document.querySelector('.places ."+view+"').click()")
        await sleep(300)
      }
      for(const [width,height] of [[1280,720],[1440,900],[1366,768],[1024,640],[768,1024],[844,390],[390,844],[360,740],[320,568]]) {
        await send('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:1,mobile:width<900})
        await send('Emulation.setTouchEmulationEnabled',{enabled:width<900})
        if (view.startsWith('route')) {
          await evaluate("document.querySelector('.host').scrollTop = document.querySelector('.host').scrollHeight")
        }
        await sleep(65)
        if (width === 1280 || width === 390) {
          // Check actual glyph usage on Chinese text nodes, including inherited menu styles.
          await evaluate(`document.fonts.ready.then(() => {
            const scope = document.querySelector('dialog[open],.craft .reveal') ?? document.querySelector('main')
            for (const el of scope.querySelectorAll('*')) {
              const chinese = [...el.childNodes].some(n => n.nodeType === 3 && /[一-龥]/.test(n.data))
              el.toggleAttribute('data-audit-han', chinese && el.checkVisibility({visibilityProperty:true}))
            }
          })`)
          const {root} = await send('DOM.getDocument',{depth:0})
          const {nodeIds} = await send('DOM.querySelectorAll',{nodeId:root.nodeId,selector:'[data-audit-han]'})
          for (const nodeId of nodeIds) {
            const {fonts} = await send('CSS.getPlatformFontsForNode',{nodeId})
            if (!fonts.some(f => f.familyName === 'Ember Kai' && f.glyphCount)) {
              console.log(view, 'unexpected Chinese font', fonts.map(f=>f.familyName))
              errors++
            }
          }
          console.log(view, width, 'Chinese labels checked:', nodeIds.length)
          await evaluate("document.querySelectorAll('[data-audit-han]').forEach(el=>el.removeAttribute('data-audit-han'))")
        }
        const {bad,scroll}=await evaluate('('+inspect.toString()+')()')
        if(bad.length || scroll.length) console.log(view,width,bad.join(', '),scroll.join(' '))
        if(bad.length) errors++
      }
    }
  }
  console.log('Font or layout failures:',errors)
  return errors
}
