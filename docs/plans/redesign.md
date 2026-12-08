# Redesign: dithered sky

The interface moved from a grey dashboard to an editorial look: white pages, a tight grotesk for
headings, an italic serif (Instrument Serif) for the few display lines, and pixel art drawn in an
ordered dither with three inks taken from a magenta, sky blue and lavender gradient.

## What changed

| Area | Change |
|---|---|
| Theme | `app/globals.css` tokens: white paper, near-black ink, blues raised to 4.5:1 for text |
| Type | Archivo for text and headings, Instrument Serif italic for display (`.serif`) |
| Logo | A falcon in its stoop (`components/logo.tsx`), a hatched version in the footer, `app/icon.svg` |
| Header | Floating pill nav with the mark; wallet button as the black pill |
| Home | Hero with the dithered sky and scroll parallax, the live trade board straight under it, a blue band with the turning globe ("Settled by the clock"), four stamps for levels, big moves, parlays and the vault, an FAQ, and the footer |
| Other pages | Large page titles with their introduction beside them (`components/page-head.tsx`) |
| Motion | `motion` (Framer Motion) through `LazyMotion` and `MotionConfig reducedMotion="user"`; reveals on scroll, hero parallax, word-by-word headline, spring stamps |
| Share card | `app/opengraph-image.tsx` uses the sky |

## Assets

All art is drawn in code with anidoodle (pixel-art medium) from `art/strikeArt.ts`; see `art/README.md`.
Every image is stored at its native grid and scaled by the browser with `image-rendering: pixelated`.

| File | Size | What |
|---|---|---|
| `public/art/hero-sky.png` | 480x270 | Landscape hero |
| `public/art/hero-sky-tall.png` | 200x360 | Portrait hero, phones |
| `public/art/globe-strip.png` | 24 frames of 160x160 | Turning globe, played with CSS `steps()` |
| `public/art/stamp-*.png` | 96x96 | Level, move, parlay, house |
| `public/art/og-sky.png` | 1200x630 | Share card background |
