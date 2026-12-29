// Run from the repository root. All motion frames share a 96px canvas and ground line.
import { execFileSync } from 'node:child_process'

function extract(sheet, name, crop, size, fit, gravity) {
  execFileSync('magick', [
    'design_experiments/character_style/' + sheet + '-v2.png', '-crop', crop, '+repage',
    '-channel', 'A', '-threshold', '50%', '+channel', '-bordercolor', 'none', '-background', 'none',
    '-border', '1', '-trim', '+repage', '-filter', 'Lanczos', '-resize', fit,
    '-channel', 'A', '-threshold', '48%', '+channel', '-gravity', gravity,
    '-extent', (size - 4) + 'x' + (size - 4), '-border', '2', '-strip', 'src/art/sprites/' + name + '.png',
  ])
}

function grid(sheet, names, xs, ys, size) {
  names.split(' ').forEach((name, i) => {
    const x = i % 4, y = Math.floor(i / 4)
    const crop = (xs[x+1]-xs[x]) + 'x' + (ys[y+1]-ys[y]) + '+' + xs[x] + '+' + ys[y]
    const motion = size === 96
    const fit = motion ? (sheet === 'combat' ? '26.7%' : '31%') : (size-4) + 'x' + (size-4)
    extract(sheet, name, crop, size, fit, motion ? 'south' : 'center')
  })
}
const cols = [0,314,627,940,1254]
grid('gear', 'cloth_robe leather_armor chainmail traveler_amulet cloth_pouch leather_pouch wooden_staff iron_sword mystic_staff mithril_sword rotroot_staff magma_greatsword', cols, [0,405,800,1254], 64)
grid('glyphs', 'mithril_ore bat_wing bone_shard salamander_scale magma_core gold blueprint pages fireball heavy_slash lightning armor_pierce thorn_bind magma_slash swift_step iron_wall', cols, [0,310,615,930,1254], 48)
const frames = names => names.flatMap(name => [0,1,2,3].map(i => name + '-' + i)).join(' ')
grid('walk', frames(['walk-down','walk-right','walk-up','walk-left']), cols, cols, 96)
grid('combat', frames(['attack','hurt','fall']), [0,362,724,1075,1448], [0,353,724,1086], 96)
