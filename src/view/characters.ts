import type { Palette, SpriteMap } from './sprites'

// Each line is the left half of a 28px sprite, aligned on its centre seam.
// Secondary light is dimmer on the right. Single-sided props are stamped last.
const colors: Palette = {
  k:'#130f20', a:'#292339', b:'#493956', c:'#76658a', d:'#a79cb9', e:'#dfdaed',
  t:'#54273a', u:'#883e30', v:'#bd6532', x:'#e89a4e', y:'#ffdb8a',
  g:'#154348', h:'#207361', i:'#49aa65', j:'#90dc61', l:'#d7ff98',
  r:'#ae243a', f:'#f44a28', o:'#ff902e', z:'#fff05a', w:'#fff9e0',
  m:'#76fff1', n:'#2e99bb', p:'#963eca', q:'#f694ff', s:'#ffc194',
}
type Stamp = [number, number, string]
function sprite(name: string, half: string, stamps: Stamp[] = [], tint: Palette = {}): SpriteMap {
  const rows = half.trim().split('\n')
  const grid = Array.from({ length: 28 }, () => Array<string>(28).fill('.'))
  const shade: Palette = { e:'d', d:'c', j:'i', l:'j', x:'v', y:'x', i:'h', v:'u' }
  rows.forEach((row,i) => {
    const y = 27 - rows.length + i
    if (row.length > 14 || y < 1) throw Error(name + ': oversized row ' + row)
    for (const [n,k] of [...row].entries()) {
      const x = 14-row.length+n
      grid[y][x] = k
      grid[y][27-x] = shade[k] ?? k
    }
  })
  for (const [x,y,pattern] of stamps) pattern.split('/').forEach((row,j) => {
    for (const [i,k] of [...row].entries()) if (k !== '.') grid[y+j][x+i] = k
  })
  grid.forEach((row,y) => row.forEach((k,x) => {
    if (k === '.' || k === 'k') return
    for (const [dx,dy] of [[0,1],[0,-1],[1,0],[-1,0]])
      if (grid[y+dy]?.[x+dx] === '.') grid[y+dy][x+dx] = 'k'
  }))
  return { name: 'actor:' + name, palette: { ...colors, ...tint }, rows: grid.map(r => r.join('')) }
}

const hair = `
v
xyvv
xyxxvv
yxvvvxv
xvvuuxvu
vuvuxvuu
uuvusvuu
`
const cap = `
xvvu
xvuvvuu
vvuvvvuu
vuuvvuuu
xxyxxxxx
uttttttt
`
const body = `
uvsswks
uusskks
tuvssss
tuvsss
trrrt
rffyrr
atrrrrtt
cdbkBBkBC
bckkBBkBC
kskkAkBC
ttkkxutty
aakBBBB
taBBC
utkk.
xuutk.
tttt..
`
export function adventurer(armor: string, helmet: string): SpriteMap {
  const mail = armor === 'chainmail'
  const suit = mail ? ['#374158','#738aa0','#c7def0'] : armor === 'leather_armor'
    ? ['#5b2c27','#a3522e','#ec9451'] : ['#25415c','#317994','#7ad6db']
  const extras: Stamp[] = [[3,15,'...rfrr/.rffrt/rrrtt/rtt/t'],[16,18,'ky/kx/kt']]
  if (mail) extras.push([9,19,'C.C.C.C/.C.C.C'])
  return sprite('hero:' + armor + ':' + helmet, (helmet === 'leather_cap' ? cap : hair) + body.trim(), extras,
    { A:suit[0], B:suit[1], C:suit[2] })
}

const goblin = `
jjjii
jiiiihh
giihjji
j....hijiiih
ijj..ijhgghi
hijjihgkkkgh
ghhiiikzykki
ghhihkkfkh
ghgiihhhi
ghiwgkkk
ghhghgg
vvvutt
ihhkuuxu
jjigktuvv
ihgkktttx
ghgkgvvuu
gg.kggg
hgg..
ijhg..
`
const bones = `
eedd
eeeddd
eeddddc
edddddd
dckkkkd
dckfrkd
dckkkck
cddcck
dckdd
dcdc
aa
cbkeecb
ddkkkecdd
ck.eck
dk.kdd
ck.bbbx
dk.kcc
ca.kdc
dc..
dc..
edc..
`
export const actors: Record<string, SpriteMap> = {
  goblin: sprite('goblin',goblin,[[4,18,'ab/cc/dc/ab']]),
  goblin_chief: sprite('goblin_chief',goblin,[
    [7,3,'y.....y.....y/xy...yzy...yx/.xyyyxoxyyyx/.uuuxzgzxuuu/.xyyyyyyyyyx'],
    [3,16,'..yyyy/.xvuvvx/xuvyvvu/.ttutt'],[19,16,'yyyy/uvvvx/uvyvvx/.tttt'],
    [2,11,'..d/.ede/edce/.bc/..u/..u/..u/..x/..u/..u/..u/..u/..u'],
  ],{ i:'#80a139',h:'#54712f',j:'#c8d748' }),
  skeleton: sprite('skeleton',bones,[
    [7,5,'...vvxxx/..xvvuvvvv/.xvvuuvvvvv/xxvvvyyvvvvvx/uuuuuywouuuuu'],
    [1,10,'..cdeedc/.dcbu..bc/cb..u/b...u/....u/....u/....u/....u/....u/....u/....u/....u/....u'],
  ]),
  skeleton_captain: sprite('skeleton_captain',bones,[
    [8,1,'..rrfff/.rrfrrrt/rt..rrrt/.....rt/..dddeeed/.dcccecccca/ccbbbecbbbba/yyyxxyxxyyyy'],
    [6,14,'.yxxx....xxxxy/ydccbx..xbccddy/cbbbac..cabbbcc/.ttbdddeddcbtt/..rcbdcdcdbar/..raccdcdbatr/..t.abbbba.t'],
    [2,8,'.e/.ed/.ed/.ed/.ed/.ed/.ed/.ed/.ed/.ed/xyyyx/..u/..u/..y'],
  ]),
  slime: sprite('slime',`
jjj
ljjjj
ljjjiii
ljjiiiiii
jjiiihhhhh
jiiikkkhhhi
jiihkwkkhhhi
iihhkkkkhhhi
ihhhhhhhgggii
ihhhhggghhhij
ghhhhhhhijjjj
ggghhhhiiihh
ggggggggg
`,[[6,17,'wwj/ww'],[11,22,'g..g/.gg']]),
  wolf: sprite('wolf',`
c.........
dc.........
edc........
dvbcd.......
cvvbcdccccc
cbbbccddccc
acbcddddccb
bcddcbbbaa
cddckyykac
ddccakkacc
eddbccbaa
dcbedddkk
cb.edddcc
cc..dcwkk
c...cdck
ccdcbcccd
dccbbccc
ccbaaabb
baaabb
bcca..
cbb...
dcba...
edcba...
`),
  spore: sprite('spore',`
qqpp
qqqppp
wqqppppr
qqppprrrr
qppprrrqqq
ppprrrrwwwq
pqwwprrrwqrr
pwwwprrrrrrrp
pppprrrtttttt
ttttuuuvuvuvu
tttxxyyyy
vyyyys
xykkys
xykkys
vxyyyx
uvvxxx
h..vxyys
ijh.vxyxx
ghhhvuuvv
`),
  bat: sprite('bat',`
a............
ba...........
cba...c......
ccba..dc.....
cpbbaa.dba...
bcppbba.cbabc
abppppbaabbcc
abpppppbaakkb
abppppppakfrk
abppbbppbakkk
abpb..bppacww
ab....bpbaaa
a.....baab
a..b
b.
`),
  crab: sprite('crab',`
u..x.........
vx.uv.........
xxvvx.........
vvvvu..dddcc
uvvut.dccbbcc
ttt..ccccbbbab
vu.dcccbaaaabb
t.vvuuuuuuuuu
vvuukkktvvvu
xv.uvkzyktuu
vu.tukkktttt
u.vu.uuuyyyv
u.vu.vtttutt
u.t..uuvv
t..u...
`),
  salamander: sprite('salamander',`
o.....
ro...fo
uoo.ofro
uvvvvuu
xxvvvvuu
xvvtttuvv
vvtkkktuu
vukzyktuu
tutkktuuv
uvvvuutt
uvwxxttt
uttuuuu
uvuuoo
uuvutyy
vvuutxy
voouutxo
uuttutt
vvu..ut
vvu...
`,[[18,18,'.......f/......of/.....ofo/....vuo/...vuu/.vvu/vuu/ut']]),
  treant: sprite('treant',`
u....v......
v....x......
vx..vu...hij
uxvvvu..hijji
.uvuuv.hhhiih
u..utuxvuvhhig
vu.utvvvvuuvut
uvvvuuuxvuvuvu
tttuvvuvuuuut
uvvttutttuu
uvtuukkkktu
tutvukqppkt
uuuvtkkkttu
uvuuxvututt
vuuvutuvwktk
vutuutuukkkk
vu.ututvuuut
ut..vvuutpp
vu..uvtupqq
vu...tuupqw
tvu..vvutup
tu...vuutt
u...uvuuv
...uvvut
..xvtut..
.xvt.vx...
`),
  magma_golem: sprite('magma_golem',`
bbcc
dcbbba
cbaaaa
bkkkaa
cbkzofk
ddc...akkktk
cbbbcc..brrt
cbaabbcbakofbb
baafrabbbkaaac
bafbbkaabffakk
abbbakbbfoofba
aakkkaafaozzof
bbbaa.kfozwzo
dcbbakabfozof
cbbaakabaffab
bafbakakbbbaa
afbbak.aakfr
bbbaa..bbbaa
aaka..cbbba
aa..cbbaa
bafba
cbbbaa.
dcbbbaa.
bbbaaak.
`),
}
