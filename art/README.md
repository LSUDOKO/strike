# Site art

`strikeArt.ts` draws every picture on the site: the hero skies, the globe and the four stamps.
It is an anidoodle module (pixel-art medium: cells laid on a grid, tone as a 1-in-2 checker,
no smoothing) and renders the same pixels every time.

To rebuild:

```bash
node ~/.claude/skills/anidoodle/engine/tools/scaffold.mjs ~/art/strike
cp art/strikeArt.ts ~/art/strike/src/canvas-core/
cd ~/art/strike && npm install --omit=optional
for f in heroSky heroSkyTall globe stamps; do
  echo "export { $f } from \"./strikeArt\";" > src/canvas-core/$f.ts
  printf 'import { %s } from "../canvas-core/%s";\nimport { mountFilm } from "./page";\nmountFilm(%s);\n' $f $f $f > src/hosts/page-$f.ts
done
node tools/still.mjs heroSky --out out/hero-sky.png
node tools/still.mjs heroSkyTall --out out/hero-sky-tall.png
node tools/still.mjs stamps --frames 0,1,2,3 --out out/stamps/
node tools/still.mjs globe --frames 0-23:1 --out out/globe/
magick out/globe/globe-{0..23}.png +append globe-strip.png
```

Stamp frames are, in order, level, move, parlay and house.
