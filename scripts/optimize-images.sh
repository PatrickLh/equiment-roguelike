#!/bin/sh
# Regenerate runtime assets from the original PNGs with libwebp.
set -eu
cd "$(dirname "$0")/../src/art"
cwebp -quiet -m 6 -q 85 world.png -o world.webp
cwebp -quiet -m 6 -q 87 apprentice.png -o apprentice.webp
mkdir -p runtime
for src in sprites/*.png; do
  file=${src##*/}
  cwebp -quiet -lossless -exact -m 6 "$src" -o "runtime/${file%.png}.webp"
done
