#!/bin/sh
# Downloads the open-licence (OFL) fonts the lettering is traced from. The finished SVGs hold outlines, so they need no fonts.
set -e
mkdir -p fonts && cd fonts
base=https://raw.githubusercontent.com/google/fonts/main/ofl
for f in anton/Anton-Regular.ttf bebasneue/BebasNeue-Regular.ttf alfaslabone/AlfaSlabOne-Regular.ttf bowlbyone/BowlbyOne-Regular.ttf bungee/Bungee-Regular.ttf staatliches/Staatliches-Regular.ttf sairastencilone/SairaStencilOne-Regular.ttf passionone/PassionOne-Black.ttf; do
  [ -f "$(basename "$f")" ] || curl -fsSL -o "$(basename "$f")" "$base/$f"
done
