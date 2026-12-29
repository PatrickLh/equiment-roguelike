#!/bin/bash
# Run from repository root with ImageMagick 7. Atlas order is row major.
set -eu
out=src/art/sprites
mkdir -p "$out"
extract_grid() {
  local atlas=$1 cell=$2 columns=$3 index=0 name size gravity extent
  shift 3
  for name in "$@"; do
    gravity=center
    case "$name" in
      hero*) size=96; gravity=south ;;
      slime) size=80; gravity=south ;;
      wolf) size=112; gravity=south ;;
      goblin|spore|bat|skeleton|crab|salamander) size=96; gravity=south ;;
      goblin_chief|skeleton_captain) size=128; gravity=south ;;
      treant|magma_golem) size=160; gravity=south ;;
      old_club|leather_cap) size=64 ;;
      *) size=48 ;;
    esac
    if [ "$name" != skip ]; then
      extent=$((size-4))
      local crop="${cell}x${cell}+$((index%columns*cell))+$((index/columns*cell))"
      # Uneven gutters on the supplemental monster sheet, measured at 50% alpha.
      if [ "$atlas" = monsters ]; then
        local boxes=(410x405+0+0 390x405+410+0 454x405+800+0
                     410x405+0+405 390x405+410+405 454x405+800+405
                     382x444+0+810 428x444+382+810 444x444+810+810)
        crop=${boxes[index]}
      fi
      magick "design_experiments/character_style/$atlas-v1.png" \
        -crop "$crop" +repage \
        -channel A -threshold 50% +channel -background none -bordercolor none -border 1 -trim +repage \
        -filter Lanczos -resize "${extent}x${extent}" -channel A -threshold 48% +channel \
        -gravity "$gravity" -extent "${extent}x${extent}" -border 2 -strip "$out/$name.png"
    fi
    index=$((index+1))
  done
}
extract_grid wear 512 3 hero hero-leather hero-mail hero-cap hero-leather-cap hero-mail-cap
extract_grid actors 627 2 skip slime wolf treant
extract_grid items 418 3 old_club leather_cap potion wood wolf_pelt scroll iron_ore slime_gel rotroot_heart
extract_grid monsters 418 3 goblin spore goblin_chief bat skeleton crab salamander skeleton_captain magma_golem
