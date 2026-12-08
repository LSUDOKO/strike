// STRIKE SITE ART · pixel art, ordered dither.
//
// MEDIUM: cells are LAID, never smoothed. Every picture is drawn at its native grid (one logical
// pixel = one cell) and blown up by the page with `image-rendering: pixelated`. Tone is never an
// alpha blend: it is one of seven steps, white, a 1-in-2 checker of the light ink over white, the
// light ink, a checker of light and mid, the mid ink, a checker of mid and deep, the deep ink.
// EDGE: the staircase. Tone is decided per BLOCK (a few cells square), so cloud edges step in
// blocks while the checker inside them runs at single cells, the two scales the eye reads as
// "digital sky". ORDER: density field, then hue family per block, then tone quantised, then the
// checker. PALETTE: three ink families taken from the brief's reference (magenta to pink, sky
// blue, lavender) plus white, and four single-hue families for the stamps.
// LIGHT: the hero has none (flat sky, a white clearing for the headline). The globe is lit from
// the upper left; its night side drops a whole tone step.
import type { Ctx, Env } from "./core";
import { fractal } from "./core";
import type { Film } from "./film";

type Rgb = [number, number, number];
const hex = (h: string): Rgb => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
type Family = { light: Rgb; mid: Rgb; deep: Rgb };
const fam = (l: string, m: string, d: string): Family => ({ light: hex(l), mid: hex(m), deep: hex(d) });

export const SKY = {
  pink: fam("#fcd2f1", "#f58ad8", "#e544bd"),
  blue: fam("#c9e8fc", "#7cc6f4", "#2f9ff0"),
  lilac: fam("#e6ddfd", "#bba8f6", "#8f72ea"),
};
export const STAMP = {
  pink: fam("#ffd0ea", "#ff86c6", "#ff3fa4"),
  orange: fam("#ffe1b3", "#ffb84d", "#ff9500"),
  blue: fam("#c4e9ff", "#5cc0ff", "#0ea2ff"),
  green: fam("#c9f2dc", "#6fdaa2", "#2fc27a"),
};
const WHITE: Rgb = [255, 255, 255];

/** One cell of tone `step` (0..6) in family `f`: the checker runs on single cells. */
const tone = (f: Family, step: number, x: number, y: number): Rgb => {
  const odd = (x + y) & 1;
  switch (step) {
    case 0: return WHITE;
    case 1: return odd ? f.light : WHITE;
    case 2: return f.light;
    case 3: return odd ? f.mid : f.light;
    case 4: return f.mid;
    case 5: return odd ? f.deep : f.mid;
    default: return f.deep;
  }
};
const q = (v: number) => Math.max(0, Math.min(6, Math.floor(v * 7)));
const smooth = (a: number, b: number, v: number) => { const t = Math.max(0, Math.min(1, (v - a) / (b - a))); return t * t * (3 - 2 * t); };

/** Lay every cell from a per-cell painter; null leaves the cell clear (transparent). */
const lay = (ctx: Ctx, env: Env, paint: (x: number, y: number) => Rgb | null) => {
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  const W = Math.round(env.W * env.scale), H = Math.round(env.H * env.scale), k = env.scale;
  const img = ctx.createImageData(W, H);
  for (let py = 0; py < H; py++) for (let px = 0; px < W; px++) {
    const c = paint(Math.floor(px / k), Math.floor(py / k));
    if (!c) continue;
    const i = (py * W + px) * 4;
    img.data[i] = c[0]; img.data[i + 1] = c[1]; img.data[i + 2] = c[2]; img.data[i + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
};

// ---------------------------------------------------------------- the hero sky
// A field of cloud around a white clearing where the headline sits. Pink gathers in the top
// corners, blue through the middle band, lilac low, the way the reference gradient runs.
const B = 4; // block, in cells
export const drawHeroSky = (ctx: Ctx, _f: number, env: Env) => {
  const { W, H } = env;
  lay(ctx, env, (x, y) => {
    const bx = Math.floor(x / B), by = Math.floor(y / B);
    const u = (bx * B + B / 2) / W, v = (by * B + B / 2) / H;
    const n = fractal(41, bx, by, 0.055, 0.085, 4);
    const e = ((u - 0.5) / (W < H ? 0.43 : 0.34)) ** 2 + ((v - 0.46) / 0.4) ** 2 + (fractal(43, bx, by, 0.12, 0.12, 2) - 0.5) * 0.9;
    const open = smooth(0.62, 1.35, e);
    const d = open * (0.18 + 1.05 * n) - 0.08;
    const step = q(d);
    if (step === 0) return WHITE;
    const h = fractal(47, bx, by, 0.03, 0.05, 2);
    const corner = Math.abs(u - 0.5) * 2 * (1 - v);
    const t = 0.62 * v + 0.55 * h - 0.55 * corner;
    const f = t < 0.28 ? SKY.pink : t < 0.62 ? SKY.blue : SKY.lilac;
    return tone(f, step, x, y);
  });
};

// ---------------------------------------------------------------- the globe, turning
// Land is white and pale, sea the mid blue, the night side one step deeper. Longitude advances
// 360/24 degrees a frame, so 24 frames loop without a seam.
export const GLOBE_FRAMES = 24;
export const drawGlobe = (ctx: Ctx, frame: number, env: Env) => {
  const { W, H } = env, R = W / 2 - 2, cx = W / 2, cy = H / 2;
  const spin = (frame / GLOBE_FRAMES) * Math.PI * 2;
  lay(ctx, env, (x, y) => {
    // land is decided per 2-cell block so coasts step
    const gx = Math.floor(x / 2) * 2 + 1, gy = Math.floor(y / 2) * 2 + 1;
    const dx = (gx - cx) / R, dy = (gy - cy) / R, rr = dx * dx + dy * dy;
    const px = (x + 0.5 - cx) / R, py = (y + 0.5 - cy) / R;
    if (px * px + py * py > 1) return null;
    if (rr > 1) return SKY.blue.mid;
    const dz = Math.sqrt(1 - rr);
    const lat = Math.asin(-dy), lon = Math.atan2(dx, dz) + spin;
    // periodic in longitude: sample the noise on a circle so the seam closes
    const s = 1.9, cl = Math.cos(lat), X = cl * Math.cos(lon), Y = cl * Math.sin(lon), Z = Math.sin(lat);
    const land = 0.5 * fractal(53, X * s + 9, Y * s + 9, 1, 1, 4) + 0.5 * fractal(59, Y * s + 4 + Z * 0.8, Z * s * 1.4 + 4, 1, 1, 4);
    const light = Math.max(0, -0.55 * dx - 0.6 * dy + 0.58 * dz);
    const night = light < 0.22 ? 1 : 0;
    if (land > 0.52) return tone(SKY.blue, (land > 0.57 ? 0 : 1) + night * 2, x, y);
    return tone(SKY.blue, 3 + night * 2 + (land > 0.49 ? -1 : 0), x, y);
  });
};

// ---------------------------------------------------------------- the stamps
// Four small scenes, one ink each, one idea each. Every one is a picture of a threshold, the
// thing a Strike round is about.
type Scene = (x: number, y: number, S: number) => number;
const skyRamp = (y: number, S: number) => q(0.15 + (1 - y / S) * 0.55);
const SCENES: Record<string, Scene> = {
  // a level: the sun sitting exactly on the horizon line, its reflection broken in the water
  level: (x, y, S) => {
    const hz = Math.round(S * 0.58), sx = S * 0.5, sy = hz, r = S * 0.2;
    if (y === hz) return 6;
    const inSun = (x - sx) ** 2 + (y - sy) ** 2 < r * r;
    if (y < hz) return inSun ? 6 : skyRamp(y, S) - 1;
    const band = Math.floor((y - hz) / 3) % 2 === 0;
    if (Math.abs(x - sx) < r * (1 - (y - hz) / (S - hz)) * 1.1 && band) return 5;
    return q(0.3 + ((y - hz) / (S - hz)) * 0.45);
  },
  // a big move: one peak far taller than the ridge around it
  move: (x, y, S) => {
    const ridge = S * 0.72 - Math.sin(x * 0.21) * 3 - Math.sin(x * 0.07) * 4;
    const peak = S * 0.16 + Math.abs(x - S * 0.56) * 1.35;
    const top = Math.min(ridge, peak);
    if (y >= top) return y < top + 3 ? 6 : q(0.62 + (x > S * 0.56 ? 0.2 : 0) - (y - top) / S * 0.2);
    return skyRamp(y, S) - 2;
  },
  // a parlay: three islands in a line, each one further away
  parlay: (x, y, S) => {
    const isles = [[0.22, 0.7, 0.16], [0.52, 0.62, 0.12], [0.78, 0.56, 0.08]] as const;
    for (const [ix, iy, w] of isles) {
      const dx = (x - ix * S) / (w * S), dy = (y - iy * S) / (w * S * 0.55);
      if (dy < 0 && dx * dx + dy * dy < 1) return dy < -0.55 ? 6 : 5;
    }
    if (y > S * 0.56) return q(0.3 + (Math.floor(y / 2) % 2 ? 0.12 : 0));
    return skyRamp(y, S) - 1;
  },
  // the house: a pitched roof and a lit door on a low hill
  house: (x, y, S) => {
    const hill = S * 0.74 + ((x - S * 0.5) / S) ** 2 * S * 0.4;
    const L = S * 0.3, R = S * 0.7, eave = S * 0.5, ridge = S * 0.28, base = S * 0.75;
    const roof = ridge + (Math.abs(x - S * 0.5) / (R - L)) * 2 * (eave - ridge);
    if (x >= L - 4 && x <= R + 4 && y >= roof && y < eave) return 6;
    if (x >= L && x <= R && y >= eave && y < base) {
      if (x > S * 0.45 && x < S * 0.55 && y > S * 0.6) return 1;
      return 4;
    }
    if (y >= hill) return 5;
    return skyRamp(y, S) - 1;
  },
};
const STAMP_ORDER = [["level", STAMP.pink], ["move", STAMP.orange], ["parlay", STAMP.blue], ["house", STAMP.green]] as const;
export const drawStamp = (ctx: Ctx, frame: number, env: Env) => {
  const [name, f] = STAMP_ORDER[frame];
  lay(ctx, env, (x, y) => tone(f, Math.max(0, Math.min(6, SCENES[name](x, y, env.W))), x, y));
};

export const heroSky: Film = {
  meta: { title: "heroSky", W: 480, H: 270, fps: 30, bpm: 60, durationFrames: 1 },
  assets: { images: {} },
  shots: [{ id: "heroSky", start: 0, end: 1, draw: drawHeroSky }],
};
export const globe: Film = {
  meta: { title: "globe", W: 160, H: 160, fps: 12, bpm: 60, durationFrames: GLOBE_FRAMES, kind: "loop" },
  assets: { images: {} },
  shots: [{ id: "globe", start: 0, end: GLOBE_FRAMES, draw: drawGlobe }],
};
export const stamps: Film = {
  meta: { title: "stamps", W: 96, H: 96, fps: 4, bpm: 240, durationFrames: 4 },
  assets: { images: {} },
  shots: [{ id: "stamps", start: 0, end: 4, draw: drawStamp }],
};
export const heroSkyTall: Film = {
  meta: { title: "heroSkyTall", W: 200, H: 360, fps: 30, bpm: 60, durationFrames: 1 },
  assets: { images: {} },
  shots: [{ id: "heroSkyTall", start: 0, end: 1, draw: drawHeroSky }],
};
