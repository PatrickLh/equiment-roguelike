// ImageMagick 7. Irregular gutters: crop by silhouette and separate the overlapping rows.
import { execFileSync } from 'node:child_process'
const cells = [
  ['cast-0',96,55,9,206,305], ['cast-1',96,369,9,207,304],
  ['cast-2',96,662,10,257,303], ['cast-3',96,998,7,221,306],
  ['slime',80,31,344,265,244], ['wolf',112,305,356,313,208],
  ['treant',160,630,330,308,273], ['goblin',96,979,367,260,222],
  ['spore',96,12,655,291,232], ['goblin_chief',128,312,649,320,245],
  ['bat',96,633,644,303,228], ['skeleton',96,992,629,242,273],
  ['crab',96,17,965,285,251], ['salamander',96,308,975,274,232],
  ['skeleton_captain',128,544,963,393,241], ['magma_golem',160,944,948,305,257],
]
for (const [id,size,x,y,w,h] of cells) {
  const cast = id.startsWith('cast-')
  const name = cast ? id : 'act-' + id
  const dim = size - 4
  const crop = w+'x'+h+'+'+x+'+'+y
  const args = ['design_experiments/character_style/battle-v3.png','-crop',crop,'+repage',
    '-background','none','-channel','A','-threshold','50%','+channel']
  // Only the captain's blade crosses the salamander's bounding rectangle.
  if (id === 'salamander' || id === 'skeleton_captain') {
    args.push('-channel','A','-fx',id === 'salamander'
      ? 'i>225 && j<70 ? 0 : a' : 'i<70 && j>80 ? 0 : a','+channel')
  }
  execFileSync('magick',[...args,'-filter','Lanczos','-resize',cast?'29%':dim+'x'+dim,
    '-channel','A','-threshold','48%','+channel','-gravity','south','-extent',dim+'x'+dim,
    '-bordercolor','none','-border','2','-strip','src/art/sprites/'+name+'.png'])
}
