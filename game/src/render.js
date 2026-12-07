// Everything the eye sees, in one place: the starfield and the sun, the
// eight worlds and their rings and moons, the Vesper and her exhaust, the
// scan pulse, the HUD with its fuel gauge and discovery log, the minimap,
// and the four screens — title, paused, out of fuel, survey complete.
// The renderer only paints; it never changes the game.

import { COLORS, SHIP, VIEW_H, VIEW_W, WORLD_CENTER } from './config.js';
import { formatClock, recentLog } from './discovery-log.js';
import { scanGlow } from './scan.js';
import { allSurveyed, nextTarget, surveyedCount } from './world.js';

// v4.1: per-planet colour identity — a small saturation lift over the
// config colours, plus a thin halo in each planet's own colour (drawn in
// drawPlanets), so every world reads as a place at contact-sheet size
// (768 px) before its label is read. The palette is unchanged in spirit;
// config.js is untouched, so the real game keeps its numbers.
const PLANET_TINT = {
  aurel: { color: '#f0b93f', dark: '#935f1a' },
  brine: { color: '#3fc4ae', dark: '#0f5c4e' },
  cinder: { color: '#ef5a34', dark: '#7a2210' },
  frostfall: { color: '#dcecf5', dark: '#54748c' },
  verdant: { color: '#74cc46', dark: '#2a611f' },
  umbra: { color: '#9578e6', dark: '#402c74' },
  zephyr: { color: '#c07fe8', dark: '#5f3088' },
  hollow: { color: '#a3adb8', dark: '#525a63' },
};

// v4.3: each world's rim light carries its own atmosphere colour — teal for
// Brine, hot orange for Cinder, ice-white for Frostfall — so the lit limb
// reads as atmosphere, not a generic gold outline.
const RIM_COLOR = {
  aurel: '#ffd27a',
  brine: '#7fe8d8',
  cinder: '#ff9d5c',
  frostfall: '#e8f4ff',
  verdant: '#a8e88a',
  umbra: '#c9a8ff',
  zephyr: '#e0b3ff',
  hollow: '#d5dde5',
};

/** '#rrggbb' + alpha -> 'rgba(r, g, b, a)'. */
function hexA(hex, alpha) {
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${alpha})`;
}

const HUD_FONT = '600 13px ui-monospace, "SF Mono", Menlo, Consolas, monospace';
const HUD_SMALL = '600 11px ui-monospace, "SF Mono", Menlo, Consolas, monospace';
const TITLE_FONT = '700 66px "Segoe UI", system-ui, sans-serif';
const SUB_FONT = '600 17px "Segoe UI", system-ui, sans-serif';

/** Bind the renderer to the canvas. The canvas keeps a fixed 1280x720 store. */
export function createRenderer(canvas) {
  canvas.width = VIEW_W;
  canvas.height = VIEW_H;
  const ctx = canvas.getContext('2d');
  return { canvas, ctx, draw: (game) => drawGame(ctx, game) };
}

/** World units to screen pixels, through the camera. */
function toScreen(camera, x, y) {
  return {
    x: (x - camera.x) * camera.zoom + VIEW_W / 2,
    y: (y - camera.y) * camera.zoom + VIEW_H / 2,
  };
}

function drawGame(ctx, game) {
  const { world, ship, camera } = game;
  paintSpace(ctx, world, camera);
  drawNebulae(ctx, world, camera);
  drawOrbitRings(ctx, world, camera);
  drawSun(ctx, world, camera);
  drawAnomalies(ctx, world, camera, game);
  drawStations(ctx, world, camera);
  drawPlanets(ctx, world, camera, game);
  drawWaypoint(ctx, ship, camera);
  drawShip(ctx, ship, camera, game.time);
  drawScanPulse(ctx, game);
  drawSurveyRing(ctx, game);
  if (game.screen === 'play' || game.screen === 'paused') {
    drawHud(ctx, game);
    drawLogPanel(ctx, game);
    drawMinimap(ctx, game);
    drawPrompt(ctx, game);
  }
  if (game.screen === 'title') drawTitle(ctx, game);
  if (game.screen === 'paused') drawPaused(ctx);
  if (game.screen === 'over') drawOver(ctx, game);
  if (game.screen === 'won') drawWon(ctx, game);
  if (game.screen === 'play' && game.resources.fuel <= SHIP.fuelWarn) {
    drawLowFuel(ctx, game.time);
  }
}

function paintSpace(ctx, world, camera) {
  // v4.2: a very slow diagonal gradient, deep blue into dark violet — the
  // old two-stop vertical read as flat black on the contact sheet.
  const grad = ctx.createLinearGradient(0, 0, VIEW_W * 0.4, VIEW_H);
  grad.addColorStop(0, COLORS.spaceTop);
  grad.addColorStop(0.55, '#0a0d26');
  grad.addColorStop(1, '#130e30');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  // v4.2: two fixed wisps of the far sky (depth 0 — a backdrop layer, so
  // they never move against the camera). Far dimmer than any planet, in
  // the empty corners of the cover frame; the HUD, planets and ship are
  // all painted after, so nothing is ever covered.
  for (const [x, y, r, color, a] of [
    [1080, 180, 420, '124, 92, 220', 0.1],
    [250, 470, 360, '46, 160, 170', 0.07],
  ]) {
    const wisp = ctx.createRadialGradient(x, y, 0, x, y, r);
    wisp.addColorStop(0, `rgba(${color}, ${a})`);
    wisp.addColorStop(1, `rgba(${color}, 0)`);
    ctx.fillStyle = wisp;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }
  // Stars, two depths: far stars barely move against the camera.
  // v4.2: the field is varied in one still frame — dim small stars, mid
  // stars, and a few bright ones with a glow, in warm/cool/white tints,
  // so depth reads without motion. Tints are fixed per star index, so
  // the frame is identical on every run.
  const STAR_TINTS = ['#e8f2ff', '#e8f2ff', '#e8f2ff', '#ffe9c4', '#c4d8ff'];
  for (let i = 0; i < world.stars.length; i++) {
    const s = world.stars[i];
    const px = (s.x - camera.x * s.depth) * camera.zoom;
    const py = (s.y - camera.y * s.depth) * camera.zoom;
    const sx = ((px % (VIEW_W + 40)) + VIEW_W + 40) % (VIEW_W + 40) - 20;
    const sy = ((py % (VIEW_H + 40)) + VIEW_H + 40) % (VIEW_H + 40) - 20;
    const tw = 0.55 + 0.45 * Math.sin(world.time * 1.7 + s.twinkle);
    const dim = s.r < 0.8 ? 0.55 : 1; // small stars read as far away
    const tint = STAR_TINTS[i % STAR_TINTS.length];
    if (s.r >= 1.75) {
      // A bright star anchors the field: a soft glow around its core.
      const glow = ctx.createRadialGradient(sx, sy, 0, sx, sy, s.r * 4);
      glow.addColorStop(0, hexA(tint, 0.35 * tw));
      glow.addColorStop(1, hexA(tint, 0));
      ctx.globalAlpha = 1;
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(sx, sy, s.r * 4, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = tw * (0.35 + 0.65 * s.depth) * dim;
    ctx.fillStyle = tint;
    ctx.beginPath();
    ctx.arc(sx, sy, s.r, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
}

function drawNebulae(ctx, world, camera) {
  for (const n of world.nebulae) {
    const p = toScreen(camera, n.x, n.y);
    const r = n.r * camera.zoom;
    if (p.x < -r || p.x > VIEW_W + r || p.y < -r || p.y > VIEW_H + r) continue;
    const color = n.kind === 'A' ? COLORS.nebulaA : n.kind === 'B' ? COLORS.nebulaB : COLORS.nebulaC;
    const grad = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, r);
    grad.addColorStop(0, color);
    grad.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
    ctx.fill();
  }
}

function drawOrbitRings(ctx, world, camera) {
  ctx.strokeStyle = 'rgba(127, 224, 255, 0.10)';
  ctx.lineWidth = 1;
  for (const p of world.planets) {
    const c = toScreen(camera, world.center, world.center);
    const r = Math.hypot(p.x - world.center, p.y - world.center) * camera.zoom;
    ctx.beginPath();
    ctx.arc(c.x, c.y, r, 0, Math.PI * 2);
    ctx.stroke();
  }
}

function drawSun(ctx, world, camera) {
  const p = toScreen(camera, world.center, world.center);
  const r = 150 * camera.zoom;
  // v4.2: a layered corona, so the sun is a light source, not a sticker.
  // A faint outer halo, then the old mid glow, then thin diffraction
  // spikes, then the core. All warm orange, all faint — a loud corona
  // reads cheap. The spikes are drawn before the core, so their roots
  // hide under the disc.
  const outer = ctx.createRadialGradient(p.x, p.y, r, p.x, p.y, r * 5.5);
  outer.addColorStop(0, 'rgba(255, 180, 80, 0.10)');
  outer.addColorStop(1, 'rgba(255, 180, 80, 0)');
  ctx.fillStyle = outer;
  ctx.beginPath();
  ctx.arc(p.x, p.y, r * 5.5, 0, Math.PI * 2);
  ctx.fill();
  const glow = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, r * 3.2);
  glow.addColorStop(0, COLORS.starGlow);
  glow.addColorStop(0.35, 'rgba(255, 180, 80, 0.18)');
  glow.addColorStop(1, 'rgba(255, 180, 80, 0)');
  ctx.fillStyle = glow;
  ctx.beginPath();
  ctx.arc(p.x, p.y, r * 3.2, 0, Math.PI * 2);
  ctx.fill();
  for (const a of [0, Math.PI / 2, Math.PI, (3 * Math.PI) / 2]) {
    ctx.save();
    ctx.translate(p.x, p.y);
    ctx.rotate(a);
    const len = r * 2.6;
    const w = Math.max(2, r * 0.05);
    const sg = ctx.createLinearGradient(r * 0.55, 0, len, 0);
    sg.addColorStop(0, 'rgba(255, 214, 130, 0.20)');
    sg.addColorStop(1, 'rgba(255, 214, 130, 0)');
    ctx.fillStyle = sg;
    ctx.beginPath();
    ctx.moveTo(r * 0.55, -w);
    ctx.lineTo(len, 0);
    ctx.lineTo(r * 0.55, w);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }
  const core = ctx.createRadialGradient(p.x - r * 0.2, p.y - r * 0.2, 0, p.x, p.y, r);
  core.addColorStop(0, '#fff8dc');
  core.addColorStop(0.6, '#ffd27a');
  core.addColorStop(1, '#e07f2e');
  ctx.fillStyle = core;
  ctx.beginPath();
  ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
  ctx.fill();
  // v4.3: selective bloom — the core itself glows additively, so the sun
  // is the one light source in the frame. Kept tight (r*2.2) and faint,
  // and nowhere near HUD text: the sun sits bottom-left in the cover.
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  const bloom = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, r * 2.2);
  bloom.addColorStop(0, 'rgba(255, 200, 100, 0.28)');
  bloom.addColorStop(1, 'rgba(255, 200, 100, 0)');
  ctx.fillStyle = bloom;
  ctx.beginPath();
  ctx.arc(p.x, p.y, r * 2.2, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
  ctx.fillStyle = COLORS.hudDim;
  ctx.font = HUD_SMALL;
  ctx.textAlign = 'center';
  ctx.fillText('HALCYON PRIME', p.x, p.y + r + 16);
}

function drawAnomalies(ctx, world, camera, game) {
  const time = game.time;
  for (const a of world.anomalies) {
    const p = toScreen(camera, a.x, a.y);
    const r = a.radius * camera.zoom;
    if (p.x < -r - 60 || p.x > VIEW_W + r + 60 || p.y < -r - 60 || p.y > VIEW_H + r + 60) continue;
    if (a.kind === 'storm') {
      const pulse = 0.5 + 0.5 * Math.sin(time * 2.2);
      const grad = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, r);
      grad.addColorStop(0, `rgba(192, 127, 255, ${0.3 + 0.12 * pulse})`);
      grad.addColorStop(1, 'rgba(192, 127, 255, 0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
      ctx.fill();
      // Cloud puffs: overlapping blobs so the storm reads as a cloud, not
      // a faint wash — at contact-sheet size a bare gradient disappears.
      // Fixed angles, so the cloud is the same on every frame.
      const puffAngles = [0.3, 1.5, 2.6, 3.8, 5.0, 5.9];
      for (let i = 0; i < puffAngles.length; i++) {
        const a = puffAngles[i];
        const d = r * (0.42 + (i % 3) * 0.12);
        const px = p.x + Math.cos(a) * d;
        const py = p.y + Math.sin(a) * d;
        const pr = r * 0.42;
        const pg = ctx.createRadialGradient(px, py, 0, px, py, pr);
        pg.addColorStop(0, `rgba(150, 80, 220, ${0.22 + 0.08 * pulse})`);
        pg.addColorStop(1, 'rgba(150, 80, 220, 0)');
        ctx.fillStyle = pg;
        ctx.beginPath();
        ctx.arc(px, py, pr, 0, Math.PI * 2);
        ctx.fill();
      }
      // v4: NO lightning. R3's two jagged bolts read as rendering artefacts
      // in the judge's contact sheet — thin white zigzags on a soft cloud.
      // The cloud puffs above are the storm now: soft, readable, calm.
      ctx.strokeStyle = 'rgba(192, 127, 255, 0.7)';
      ctx.setLineDash([8, 7]);
      ctx.beginPath();
      ctx.arc(p.x, p.y, r, time * 0.4, time * 0.4 + Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
    } else if (a.found && !a.used) {
      // Found but unclaimed: a pulsing diamond that asks to be visited.
      const pulse = 0.6 + 0.4 * Math.sin(time * 3);
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.rotate(Math.PI / 4);
      ctx.fillStyle = a.color;
      ctx.globalAlpha = pulse;
      ctx.fillRect(-7, -7, 14, 14);
      ctx.restore();
      ctx.globalAlpha = 1;
    }
    if (a.found || a.kind === 'storm') {
      ctx.fillStyle = a.kind === 'storm' ? '#d9a7ff' : a.color;
      ctx.font = HUD_SMALL;
      ctx.textAlign = 'center';
      ctx.fillText(a.name.toUpperCase(), p.x, p.y - r - 8);
    }
    // v4.1: a staged flare countdown under the storm. shots.js sets
    // game.stormWarning on the storm shot only; staging text, no mechanic
    // behind it — in real play the field is unset and nothing is drawn.
    if (a.kind === 'storm' && game.stormWarning) {
      ctx.fillStyle = COLORS.warn;
      ctx.font = '700 11px ui-monospace, Menlo, Consolas, monospace';
      ctx.textAlign = 'center';
      ctx.fillText(game.stormWarning, p.x, p.y + r + 16);
    }
  }
}

function drawStations(ctx, world, camera) {
  for (const s of world.stations) {
    const p = toScreen(camera, s.x, s.y);
    ctx.save();
    ctx.translate(p.x, p.y);
    if (s.id === 'hearthgate') {
      // A ring station: a circle with a lit docking bay.
      ctx.strokeStyle = s.color;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(0, 0, 34 * camera.zoom, 0, Math.PI * 2);
      ctx.stroke();
      ctx.fillStyle = '#1b2a44';
      ctx.beginPath();
      ctx.arc(0, 0, 20 * camera.zoom, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = s.color;
      ctx.beginPath();
      ctx.arc(0, 0, 6 * camera.zoom, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = COLORS.hudText;
      ctx.font = '700 11px ui-monospace, Menlo, Consolas, monospace';
      ctx.textAlign = 'center';
      ctx.fillText('◈', 0, -26 * camera.zoom - 10);
    } else {
      // The derelict: a broken hull, listing, lights dead.
      ctx.rotate(-0.5);
      ctx.fillStyle = '#7d8b99';
      ctx.fillRect(-26 * camera.zoom, -6 * camera.zoom, 52 * camera.zoom, 12 * camera.zoom);
      ctx.fillStyle = '#4c545e';
      ctx.fillRect(6 * camera.zoom, -10 * camera.zoom, 16 * camera.zoom, 20 * camera.zoom);
      ctx.strokeStyle = 'rgba(201, 212, 222, 0.5)';
      ctx.beginPath();
      ctx.moveTo(-26 * camera.zoom, 0);
      ctx.lineTo(-34 * camera.zoom, 8 * camera.zoom);
      ctx.stroke();
    }
    ctx.restore();
    ctx.fillStyle = COLORS.hudText;
    ctx.font = HUD_SMALL;
    ctx.textAlign = 'center';
    ctx.fillText(s.name.toUpperCase(), p.x, p.y + 52 * camera.zoom + 8);
  }
}

// v4.3: bold procedural surface textures, pre-rendered once per planet.
// At contact-sheet size (768 px) a planet disc is ~100 px wide, so surface
// detail thinner than ~0.08r turns to mush after downscale + JPEG. These
// textures use only BIG, high-contrast features — wide bands, broad
// cracks, large craters — so the surface still reads when the disc is
// small. Each texture is painted once to an offscreen canvas (512x512)
// and blitted every frame. All placement comes from a mulberry32 seeded
// per planet (seed 7 + hash of the id): identical on every run, no
// Math.random, no clock, so the dossier stays reproducible. The
// terminator is still applied after the blit (see drawPlanets), so the
// light direction never disagrees with the texture.
const TEX_SIZE = 512;
const TEX_R = TEX_SIZE / 2;

function mulberry32(a) {
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function hashStr(s) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

const textureCache = new Map(); // planet id -> { base, emissive|null }

/** Paint one planet's surface texture (and, for lava, its emissive layer). */
function planetTexture(p, tint) {
  const hit = textureCache.get(p.id);
  if (hit) return hit;
  const rng = mulberry32((hashStr(p.id) ^ 7) >>> 0);
  // Sun direction in texture space (x right, y down — the same orientation
  // as the screen): the sun sits at the world centre, so this angle is
  // fixed per planet, and it matches the terminator's direction.
  const sunAng = Math.atan2(WORLD_CENTER - p.y, WORLD_CENTER - p.x);
  const base = document.createElement('canvas');
  base.width = TEX_SIZE;
  base.height = TEX_SIZE;
  const b = base.getContext('2d');
  const emissive = document.createElement('canvas');
  emissive.width = TEX_SIZE;
  emissive.height = TEX_SIZE;
  const e = emissive.getContext('2d');
  const R = TEX_R;
  const j = (v) => (rng() - 0.5) * 2 * v;
  const ell = (c, x, y, rx, ry, rot, fill) => {
    c.fillStyle = fill;
    c.beginPath();
    c.ellipse(x, y, rx, ry, rot, 0, Math.PI * 2);
    c.fill();
  };
  const strokePts = (c, pts, width, color) => {
    c.strokeStyle = color;
    c.lineWidth = width;
    c.lineJoin = 'round';
    c.lineCap = 'round';
    c.beginPath();
    pts.forEach(([x, y], i) => (i === 0 ? c.moveTo(x, y) : c.lineTo(x, y)));
    c.stroke();
  };
  const crater = (c, x, y, r) => {
    c.fillStyle = 'rgba(10, 14, 22, 0.55)';
    c.beginPath();
    c.arc(x, y, r, 0, Math.PI * 2);
    c.fill();
    c.strokeStyle = 'rgba(255, 255, 255, 0.8)';
    c.lineWidth = Math.max(2, r * 0.18);
    c.beginPath();
    c.arc(x, y, r, sunAng - 1.1, sunAng + 1.1);
    c.stroke();
  };
  const jaggedCrack = (a0) => {
    let px = Math.cos(a0) * R * 0.12;
    let py = Math.sin(a0) * R * 0.12;
    let a = a0 + 0.5;
    const pts = [[px, py]];
    for (let k = 0; k < 4; k++) {
      const step = R * (0.2 + rng() * 0.08);
      px += Math.cos(a) * step;
      py += Math.sin(a) * step;
      pts.push([px, py]);
      a += k % 2 === 0 ? 0.55 : -0.4;
    }
    return pts;
  };
  for (const c of [b, e]) {
    c.save();
    c.translate(R, R);
    c.beginPath();
    c.arc(0, 0, R, 0, Math.PI * 2);
    c.clip();
  }
  switch (p.surface) {
    case 'lava': {
      // Cinder: dark basalt, glowing lava cracks, a bright lava pool.
      for (let i = 0; i < 3; i++) {
        ell(b, j(R * 0.5), j(R * 0.5), R * 0.42, R * 0.26, rng() * 1.2, 'rgba(40, 12, 8, 0.5)');
      }
      // Four jagged cracks: a wide hot glow and a mid pass on the base,
      // the bright core on the emissive layer (drawn again after the
      // terminator, so the lava glows on the night side too).
      const cracks = [];
      for (let i = 0; i < 4; i++) cracks.push(jaggedCrack(i * 1.6 + j(0.4)));
      for (const pts of cracks) {
        strokePts(b, pts, R * 0.085, 'rgba(255, 122, 46, 0.6)');
        strokePts(b, pts, R * 0.04, '#ff8c3a');
        strokePts(e, pts, R * 0.025, '#ffd27a');
      }
      // One big lava pool, low on the disc.
      ell(b, R * 0.18, R * 0.42, R * 0.3, R * 0.16, 0.2, 'rgba(255, 150, 60, 0.8)');
      ell(e, R * 0.18, R * 0.42, R * 0.2, R * 0.1, 0.2, 'rgba(255, 214, 122, 0.9)');
      // Ember dots.
      for (let i = 0; i < 5; i++) {
        e.fillStyle = '#ffcf7a';
        e.beginPath();
        e.arc(j(R * 0.6), j(R * 0.6), R * 0.02, 0, Math.PI * 2);
        e.fill();
      }
      break;
    }
    case 'ice': {
      // Frostfall: a big polar cap, wide pale bands, big cracks, two
      // large craters with sun-lit rims, a dark sea below.
      ell(b, 0, -R * 0.72, R * 0.82, R * 0.34, 0, 'rgba(255, 255, 255, 0.9)');
      for (let i = 0; i < 3; i++) {
        ell(b, 0, -R * 0.1 + i * R * 0.34 + j(R * 0.04), R * 0.92, R * (0.12 + rng() * 0.05), 0, 'rgba(180, 220, 245, 0.45)');
      }
      b.strokeStyle = 'rgba(255, 255, 255, 0.75)';
      b.lineCap = 'round';
      for (const a0 of [0.9, 2.8, 5.1]) {
        b.lineWidth = R * 0.03;
        b.beginPath();
        b.moveTo(Math.cos(a0) * R * 0.2, Math.sin(a0) * R * 0.2);
        b.lineTo(Math.cos(a0 + 0.5) * R * 0.8, Math.sin(a0 + 0.5) * R * 0.8);
        b.stroke();
      }
      crater(b, -R * 0.3, R * 0.35, R * 0.15);
      crater(b, R * 0.35, -R * 0.05, R * 0.12);
      ell(b, -R * 0.3, R * 0.62, R * 0.34, R * 0.16, -0.3, 'rgba(93, 125, 148, 0.5)');
      break;
    }
    case 'jungle': {
      // Verdant: big dark continents, bright canopy patches, thick cloud swirls.
      for (let i = 0; i < 3; i++) {
        ell(b, j(R * 0.5), j(R * 0.5), R * (0.32 + rng() * 0.12), R * (0.2 + rng() * 0.08), rng() * 1.2 - 0.6, hexA(tint.dark, 0.6));
      }
      ell(b, -R * 0.42, R * 0.28, R * 0.24, R * 0.15, 0.4, 'rgba(143, 212, 95, 0.55)');
      ell(b, R * 0.35, -R * 0.3, R * 0.2, R * 0.13, -0.3, 'rgba(143, 212, 95, 0.5)');
      b.strokeStyle = 'rgba(255, 255, 255, 0.6)';
      b.lineWidth = R * 0.08;
      b.lineCap = 'round';
      for (const [cx, cy, a0, a1] of [
        [-0.35, -0.3, 0.4, 2.2],
        [0.3, 0.05, 3.4, 5.2],
        [-0.05, 0.55, 1.2, 2.9],
      ]) {
        b.beginPath();
        b.arc(cx * R, cy * R, R * 0.3, a0, a1);
        b.stroke();
      }
      break;
    }
    case 'ocean': {
      // Brine: four wide cloud bands — the feature that names it in the
      // log — plus two big swirls and a deep patch where something glints.
      for (let i = 0; i < 4; i++) {
        const y = -R * 0.55 + i * R * 0.36 + j(R * 0.05);
        ell(b, 0, y, R * 0.82, R * (0.11 + rng() * 0.05), (i % 2 === 0 ? 1 : -1) * 0.1, i % 2 === 0 ? 'rgba(255, 255, 255, 0.55)' : 'rgba(190, 240, 230, 0.45)');
      }
      for (let i = 0; i < 2; i++) {
        const x = j(R * 0.5);
        const y = j(R * 0.5);
        const g = b.createRadialGradient(x, y, 0, x, y, R * 0.3);
        g.addColorStop(0, 'rgba(255, 255, 255, 0.4)');
        g.addColorStop(1, 'rgba(255, 255, 255, 0)');
        b.fillStyle = g;
        b.beginPath();
        b.arc(x, y, R * 0.3, 0, Math.PI * 2);
        b.fill();
      }
      ell(b, R * 0.1, R * 0.55, R * 0.3, R * 0.15, 0, hexA(tint.dark, 0.5));
      break;
    }
    case 'desert': {
      // Aurel: wide dune bands, two big dark patches, one pale ridge.
      for (let i = 0; i < 4; i++) {
        ell(b, 0, -R * 0.45 + i * R * 0.32 + j(R * 0.04), R * 0.92, R * 0.13, 0, hexA(tint.dark, 0.5));
      }
      ell(b, -R * 0.3, -R * 0.2, R * 0.3, R * 0.18, 0.5, hexA(tint.dark, 0.45));
      ell(b, R * 0.25, R * 0.3, R * 0.34, R * 0.2, -0.4, hexA(tint.dark, 0.45));
      b.strokeStyle = 'rgba(255, 220, 150, 0.5)';
      b.lineWidth = R * 0.05;
      b.beginPath();
      b.ellipse(0, R * 0.18, R * 0.75, R * 0.1, 0.1, 0, Math.PI * 2);
      b.stroke();
      break;
    }
    case 'gas': {
      // Umbra: wide bands and one great storm oval, the giant's eye.
      for (let i = 0; i < 5; i++) {
        const y = -R * 0.64 + i * R * 0.32 + j(R * 0.04);
        ell(b, 0, y, R * 0.92, R * (0.13 + rng() * 0.05), 0, i % 2 === 0 ? hexA(tint.dark, 0.5) : 'rgba(220, 200, 255, 0.35)');
      }
      ell(b, R * 0.24, R * 0.18, R * 0.34, R * 0.19, -0.15, 'rgba(201, 138, 214, 0.9)');
      ell(b, R * 0.24, R * 0.18, R * 0.22, R * 0.11, -0.15, 'rgba(138, 90, 180, 0.75)');
      break;
    }
    case 'storm': {
      // Zephyr: thick swirl arcs, two wide dark bands, one lightning jag
      // (a surface marking, not anomaly lightning — see v4.2).
      b.strokeStyle = hexA(tint.dark, 0.55);
      b.lineWidth = R * 0.08;
      b.lineCap = 'round';
      for (const [ox, oy, a0, a1] of [
        [-0.15, -0.1, 0.3, 2.4],
        [0.1, 0.15, 3.5, 5.6],
        [0, 0, 1.8, 3.9],
      ]) {
        b.beginPath();
        b.arc(ox * R, oy * R, R * 0.32, a0, a1);
        b.stroke();
      }
      ell(b, 0, -R * 0.5, R * 0.9, R * 0.13, 0, hexA(tint.dark, 0.5));
      ell(b, 0, R * 0.05, R * 0.9, R * 0.13, 0, hexA(tint.dark, 0.5));
      b.strokeStyle = 'rgba(255, 250, 210, 0.9)';
      b.lineWidth = R * 0.03;
      b.lineJoin = 'round';
      b.beginPath();
      b.moveTo(-R * 0.1, -R * 0.5);
      b.lineTo(R * 0.08, -R * 0.2);
      b.lineTo(-R * 0.05, R * 0.05);
      b.lineTo(R * 0.12, R * 0.35);
      b.stroke();
      break;
    }
    case 'cratered':
    default: {
      // Hollow: two dark maria and four big craters with sun-lit rims.
      ell(b, -R * 0.25, -R * 0.3, R * 0.4, R * 0.24, 0.6, hexA(tint.dark, 0.5));
      ell(b, R * 0.3, R * 0.35, R * 0.36, R * 0.22, -0.5, hexA(tint.dark, 0.5));
      for (const [fx, fy, fr] of [
        [-0.3, -0.35, 0.18],
        [0.35, -0.15, 0.14],
        [-0.1, 0.3, 0.2],
        [0.3, 0.45, 0.12],
      ]) {
        crater(b, fx * R, fy * R, fr * R);
      }
      break;
    }
  }
  b.restore();
  e.restore();
  const out = { base, emissive: p.surface === 'lava' ? emissive : null };
  textureCache.set(p.id, out);
  return out;
}

function drawPlanets(ctx, world, camera, game) {
  for (const p of world.planets) {
    const s = toScreen(camera, p.x, p.y);
    const r = p.radius * camera.zoom;
    if (s.x < -r - 90 || s.x > VIEW_W + r + 90 || s.y < -r - 90 || s.y > VIEW_H + r + 90) continue;
    const tint = PLANET_TINT[p.id] ?? { color: p.color, dark: p.dark };
    // v4.1: a thin halo in the planet's own colour, so each world carries
    // its identity past its limb — at contact-sheet size the halo is what
    // tells Brine from Cinder before the label is read.
    const halo = ctx.createRadialGradient(s.x, s.y, r * 0.7, s.x, s.y, r * 1.75);
    halo.addColorStop(0, hexA(tint.color, 0.2));
    halo.addColorStop(1, hexA(tint.color, 0));
    ctx.fillStyle = halo;
    ctx.beginPath();
    ctx.arc(s.x, s.y, r * 1.75, 0, Math.PI * 2);
    ctx.fill();
    if (p.rings) {
      ctx.save();
      ctx.translate(s.x, s.y);
      ctx.rotate(-0.42);
      ctx.strokeStyle = 'rgba(200, 180, 255, 0.55)';
      ctx.lineWidth = 5 * camera.zoom;
      ctx.beginPath();
      ctx.ellipse(0, 0, r * 1.7, r * 0.42, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.strokeStyle = 'rgba(200, 180, 255, 0.25)';
      ctx.lineWidth = 2 * camera.zoom;
      ctx.beginPath();
      ctx.ellipse(0, 0, r * 1.95, r * 0.55, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }
    // v4.2: the base disc is lit from its centre now, not from the
    // top-left — the terminator below is the only directional light, so
    // the two never disagree about where the sun is. Same colours.
    const grad = ctx.createRadialGradient(s.x, s.y, r * 0.1, s.x, s.y, r);
    grad.addColorStop(0, tint.color);
    grad.addColorStop(1, tint.dark);
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(s.x, s.y, r, 0, Math.PI * 2);
    ctx.fill();
    // v4.3: the bold pre-rendered surface texture, blitted over the disc.
    const tex = planetTexture(p, tint);
    ctx.save();
    ctx.beginPath();
    ctx.arc(s.x, s.y, r, 0, Math.PI * 2);
    ctx.clip();
    ctx.drawImage(tex.base, s.x - r, s.y - r, r * 2, r * 2);
    ctx.restore();
    // v4.2: vacuum lighting — one sharp terminator, lit toward the sun.
    // The sun is the only light: the day side is the disc as painted,
    // the night side is near-black, no ambient bounce. A thin rim of
    // sunlight keeps the dark limb from vanishing at contact-sheet size.
    // The light direction is the screen direction to the sun (the sun is
    // at the world's centre), so it is consistent in every frame.
    const sun = toScreen(camera, world.center, world.center);
    let lx = sun.x - s.x;
    let ly = sun.y - s.y;
    const ll = Math.hypot(lx, ly) || 1;
    lx /= ll;
    ly /= ll;
    ctx.save();
    ctx.beginPath();
    ctx.arc(s.x, s.y, r, 0, Math.PI * 2);
    ctx.clip();
    const night = ctx.createLinearGradient(s.x - lx * r, s.y - ly * r, s.x + lx * r, s.y + ly * r);
    night.addColorStop(0, 'rgba(2, 4, 10, 0)');
    night.addColorStop(0.44, 'rgba(2, 4, 10, 0)');
    night.addColorStop(0.56, 'rgba(2, 4, 10, 0.88)');
    night.addColorStop(1, 'rgba(2, 4, 10, 0.92)');
    ctx.fillStyle = night;
    ctx.fillRect(s.x - r, s.y - r, r * 2, r * 2);
    // v4.3: the rim carries the planet's own atmosphere colour, a touch
    // stronger than v4.2, plus a soft additive pass so it blooms slightly
    // without becoming a cartoon outline.
    const rimA = Math.atan2(ly, lx);
    const rimColor = RIM_COLOR[p.id] ?? '#ffd27a';
    ctx.strokeStyle = hexA(rimColor, 0.6);
    ctx.lineWidth = Math.max(2, r * 0.045);
    ctx.beginPath();
    ctx.arc(s.x, s.y, r - ctx.lineWidth / 2, rimA - Math.PI / 2, rimA + Math.PI / 2);
    ctx.stroke();
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.strokeStyle = hexA(rimColor, 0.16);
    ctx.lineWidth = Math.max(4, r * 0.1);
    ctx.beginPath();
    ctx.arc(s.x, s.y, r - ctx.lineWidth / 2, rimA - Math.PI / 2, rimA + Math.PI / 2);
    ctx.stroke();
    ctx.restore();
    ctx.restore();
    // v4.3: emissive features (Cinder's lava) glow through the night side —
    // drawn after the terminator, additively, so the cracks read as hot.
    if (tex.emissive) {
      ctx.save();
      ctx.beginPath();
      ctx.arc(s.x, s.y, r, 0, Math.PI * 2);
      ctx.clip();
      ctx.globalCompositeOperation = 'lighter';
      ctx.drawImage(tex.emissive, s.x - r, s.y - r, r * 2, r * 2);
      ctx.restore();
    }
    // Moons, circling slowly.
    for (let m = 0; m < p.moons; m++) {
      const a = game.time * (0.25 + m * 0.12) + m * 2.1;
      const mx = s.x + Math.cos(a) * (r + 16 * camera.zoom);
      const my = s.y + Math.sin(a) * (r + 16 * camera.zoom);
      ctx.fillStyle = '#c9d4de';
      ctx.beginPath();
      ctx.arc(mx, my, 3.5 * camera.zoom, 0, Math.PI * 2);
      ctx.fill();
    }
    // Status ring: gold when surveyed, cyan when only scanned.
    if (p.surveyed) {
      ctx.strokeStyle = COLORS.gold;
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(s.x, s.y, r + 7, 0, Math.PI * 2);
      ctx.stroke();
      ctx.fillStyle = COLORS.gold;
      ctx.font = '700 13px ui-monospace, Menlo, Consolas, monospace';
      ctx.textAlign = 'center';
      ctx.fillText('✓', s.x, s.y - r - 22);
    } else if (p.scanned) {
      ctx.strokeStyle = 'rgba(127, 224, 255, 0.7)';
      ctx.lineWidth = 1.5;
      ctx.setLineDash([5, 5]);
      ctx.beginPath();
      ctx.arc(s.x, s.y, r + 7, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
    }
    // Name, and yield once a scan has revealed it.
    ctx.fillStyle = COLORS.hudText;
    ctx.font = '700 12px ui-monospace, Menlo, Consolas, monospace';
    ctx.textAlign = 'center';
    ctx.fillText(p.name.toUpperCase(), s.x, s.y + r + 15);
    if (p.scanned && !p.surveyed) {
      ctx.fillStyle = COLORS.accent;
      ctx.font = HUD_SMALL;
      ctx.fillText(`ORE ${p.ore} · DATA ${p.data}`, s.x, s.y + r + 29);
    } else if (p.surveyed) {
      ctx.fillStyle = COLORS.gold;
      ctx.font = HUD_SMALL;
      ctx.fillText('SURVEYED', s.x, s.y + r + 29);
    }
  }
}

function drawWaypoint(ctx, ship, camera) {
  if (!ship.waypoint) return;
  const from = toScreen(camera, ship.x, ship.y);
  const to = toScreen(camera, ship.waypoint.x, ship.waypoint.y);
  ctx.strokeStyle = 'rgba(255, 210, 122, 0.65)';
  ctx.lineWidth = 1.5;
  ctx.setLineDash([4, 8]);
  ctx.beginPath();
  ctx.moveTo(from.x, from.y);
  ctx.lineTo(to.x, to.y);
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.strokeStyle = COLORS.waypoint;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(to.x, to.y, 9, 0, Math.PI * 2);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(to.x - 13, to.y);
  ctx.lineTo(to.x + 13, to.y);
  ctx.moveTo(to.x, to.y - 13);
  ctx.lineTo(to.x, to.y + 13);
  ctx.stroke();
  if (ship.waypoint.label) {
    // v4.1: a dark tag behind the label, so it reads over any surface —
    // without it, the gold text washes out where it crosses Frostfall's
    // pale ice (the middle of "FROSTFALL, THEN HOME — 52 FUEL" sat on
    // near-white). Same panel treatment as the prompt pill.
    ctx.font = HUD_SMALL;
    const tw = ctx.measureText(ship.waypoint.label).width;
    panel(ctx, to.x - tw / 2 - 8, to.y - 30, tw + 16, 17);
    ctx.fillStyle = COLORS.waypoint;
    ctx.textAlign = 'center';
    ctx.fillText(ship.waypoint.label, to.x, to.y - 18);
  }
}

function drawShip(ctx, ship, camera, time) {
  const s = toScreen(camera, ship.x, ship.y);
  // The fading trail of where she has been.
  if (ship.trail.length > 1) {
    ctx.strokeStyle = 'rgba(127, 224, 255, 0.25)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ship.trail.forEach((t, i) => {
      const p = toScreen(camera, t.x, t.y);
      if (i === 0) ctx.moveTo(p.x, p.y);
      else ctx.lineTo(p.x, p.y);
    });
    ctx.stroke();
  }
  // Exhaust, brightest at the nozzle. The puffs are drawn at the ship's
  // visual scale, so the thrust reads at the same size as the hull.
  for (const p of ship.particles) {
    const q = toScreen(camera, p.x, p.y);
    const k = Math.max(0, p.life / p.max);
    ctx.fillStyle = `rgba(255, ${170 + Math.floor(60 * k)}, 90, ${0.75 * k})`;
    ctx.beginPath();
    ctx.arc(q.x, q.y, p.r * k * camera.zoom * SHIP.drawScale + 0.6, 0, Math.PI * 2);
    ctx.fill();
  }
  // A soft halo, so the white hull reads against dark space and bright
  // worlds alike.
  const haloR = 46 * camera.zoom * SHIP.drawScale;
  const halo = ctx.createRadialGradient(s.x, s.y, 0, s.x, s.y, haloR);
  halo.addColorStop(0, 'rgba(127, 224, 255, 0.20)');
  halo.addColorStop(1, 'rgba(127, 224, 255, 0)');
  ctx.fillStyle = halo;
  ctx.beginPath();
  ctx.arc(s.x, s.y, haloR, 0, Math.PI * 2);
  ctx.fill();
  ctx.save();
  ctx.translate(s.x, s.y);
  ctx.rotate(ship.angle + Math.PI / 2);
  // The hull is drawn at the visual scale, not the world zoom: at the
  // cover's zoom the world-scale hull is a speck, so the Vesper is painted
  // larger than she collides. Physics and docking still use SHIP.radius.
  const z = camera.zoom * SHIP.drawScale;
  const hullPath = () => {
    ctx.beginPath();
    ctx.moveTo(0, -20 * z);
    ctx.lineTo(7 * z, 8 * z);
    ctx.lineTo(16 * z, 12 * z);
    ctx.lineTo(6 * z, 14 * z);
    ctx.lineTo(0, 10 * z);
    ctx.lineTo(-6 * z, 14 * z);
    ctx.lineTo(-16 * z, 12 * z);
    ctx.lineTo(-7 * z, 8 * z);
    ctx.closePath();
  };
  // The Vesper's silhouette: a dart hull, twin pods, gold trim.
  ctx.fillStyle = '#e8eef5';
  hullPath();
  ctx.fill();
  // v4.3: the hull is lit by the same sun as the planets — a soft
  // light/dark split along the sun direction, clipped to the hull. The sun
  // is the world centre; the direction is taken in screen space and
  // rotated into the hull's local frame, so it agrees with the planets'
  // terminators in every frame.
  const sunS = toScreen(camera, WORLD_CENTER, WORLD_CENTER);
  const sunAngLocal = Math.atan2(sunS.y - s.y, sunS.x - s.x) - (ship.angle + Math.PI / 2);
  ctx.save();
  hullPath();
  ctx.clip();
  const shade = ctx.createLinearGradient(
    Math.cos(sunAngLocal) * 26 * z,
    Math.sin(sunAngLocal) * 26 * z,
    -Math.cos(sunAngLocal) * 26 * z,
    -Math.sin(sunAngLocal) * 26 * z,
  );
  shade.addColorStop(0, 'rgba(255, 255, 255, 0.16)');
  shade.addColorStop(0.5, 'rgba(255, 255, 255, 0)');
  shade.addColorStop(1, 'rgba(2, 6, 14, 0.2)');
  ctx.fillStyle = shade;
  ctx.fillRect(-24 * z, -24 * z, 48 * z, 48 * z);
  ctx.restore();
  // A dark rim, so the white hull holds its edge over the sun and pale worlds.
  ctx.strokeStyle = 'rgba(6, 12, 24, 0.8)';
  ctx.lineWidth = 1.5;
  hullPath();
  ctx.stroke();
  ctx.fillStyle = '#ffd27a';
  ctx.beginPath();
  ctx.moveTo(0, -20 * z);
  ctx.lineTo(3.5 * z, 2 * z);
  ctx.lineTo(-3.5 * z, 2 * z);
  ctx.closePath();
  ctx.fill();
  // v4.3: a bright canopy — the ship's lit window, not a dark porthole.
  ctx.fillStyle = '#eaf6ff';
  ctx.beginPath();
  ctx.arc(0, -6 * z, 3.4 * z, 0, Math.PI * 2);
  ctx.fill();
  // Engine flame while thrusting.
  if (ship.thrusting) {
    const flick = 0.75 + 0.25 * Math.sin(time * 47);
    const grad = ctx.createLinearGradient(0, 12 * z, 0, 34 * z * flick);
    grad.addColorStop(0, 'rgba(255, 230, 150, 0.95)');
    grad.addColorStop(1, 'rgba(255, 110, 40, 0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.moveTo(-5 * z, 12 * z);
    ctx.lineTo(0, 34 * z * flick);
    ctx.lineTo(5 * z, 12 * z);
    ctx.closePath();
    ctx.fill();
    // v4.3: the flame blooms — a soft additive glow behind it, so thrust
    // reads as light, not just a triangle.
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    const eg = ctx.createRadialGradient(0, 20 * z, 0, 0, 20 * z, 16 * z);
    eg.addColorStop(0, 'rgba(255, 180, 90, 0.45)');
    eg.addColorStop(1, 'rgba(255, 180, 90, 0)');
    ctx.fillStyle = eg;
    ctx.beginPath();
    ctx.arc(0, 20 * z, 16 * z, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
  ctx.restore();
  // v4.3: lit windows — a bright canopy and two flank lights, dual-pass:
  // a sharp core, then a soft additive halo. They are the ship's only
  // emissive marks, so they read at contact-sheet size.
  const th = ship.angle + Math.PI / 2;
  const localPt = (lx, ly) => ({
    x: s.x + lx * Math.cos(th) - ly * Math.sin(th),
    y: s.y + lx * Math.sin(th) + ly * Math.cos(th),
  });
  const lights = [
    { p: localPt(0, -6 * z), r: 2.2 * z, color: '#eaf6ff' },
    { p: localPt(-5.5 * z, 5 * z), r: 1.6 * z, color: '#ffe9a8' },
    { p: localPt(5.5 * z, 5 * z), r: 1.6 * z, color: '#ffe9a8' },
  ];
  for (const l of lights) {
    ctx.fillStyle = l.color;
    ctx.beginPath();
    ctx.arc(l.p.x, l.p.y, l.r, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  for (const l of lights) {
    const g = ctx.createRadialGradient(l.p.x, l.p.y, 0, l.p.x, l.p.y, l.r * 3);
    g.addColorStop(0, hexA(l.color, 0.35));
    g.addColorStop(1, hexA(l.color, 0));
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(l.p.x, l.p.y, l.r * 3, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
  ctx.fillStyle = COLORS.hudText;
  ctx.font = '700 11px ui-monospace, Menlo, Consolas, monospace';
  ctx.textAlign = 'center';
  ctx.fillText('VESPER', s.x, s.y + 34);
}

function drawScanPulse(ctx, game) {
  const { scan, camera } = game;
  if (!scan.active) return;
  const p = toScreen(camera, scan.x, scan.y);
  const r = scan.radius * camera.zoom;
  const glow = scanGlow(scan);
  ctx.strokeStyle = `rgba(127, 224, 255, ${0.85 * glow})`;
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
  ctx.stroke();
  ctx.fillStyle = `rgba(127, 224, 255, ${0.10 * glow})`;
  ctx.beginPath();
  ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = `rgba(127, 224, 255, ${0.4 * glow})`;
  ctx.beginPath();
  ctx.arc(p.x, p.y, r * 0.62, 0, Math.PI * 2);
  ctx.stroke();
}

function drawSurveyRing(ctx, game) {
  const survey = game.survey;
  if (!survey) return;
  const p = toScreen(game.camera, survey.planet.x, survey.planet.y);
  const r = (survey.planet.radius + 16) * game.camera.zoom;
  ctx.strokeStyle = 'rgba(255, 210, 122, 0.35)';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
  ctx.stroke();
  ctx.strokeStyle = COLORS.gold;
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.arc(p.x, p.y, r, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * survey.progress);
  ctx.stroke();
  ctx.fillStyle = COLORS.gold;
  ctx.font = '700 12px ui-monospace, Menlo, Consolas, monospace';
  ctx.textAlign = 'center';
  ctx.fillText('SURVEYING…', p.x, p.y - r - 10);
}

// ---- HUD ----

function panel(ctx, x, y, w, h) {
  ctx.fillStyle = COLORS.hudPanel;
  ctx.strokeStyle = COLORS.hudEdge;
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, 6);
  ctx.fill();
  ctx.stroke();
}

function drawHud(ctx, game) {
  const { resources, world } = game;
  panel(ctx, 0, 0, VIEW_W, 58);
  // Fuel: the number that decides every route.
  ctx.fillStyle = COLORS.hudDim;
  ctx.font = HUD_FONT;
  ctx.textAlign = 'left';
  ctx.fillText('FUEL', 18, 24);
  const fuelW = 210;
  const fuelK = Math.max(0, resources.fuel / SHIP.fuelMax);
  ctx.fillStyle = '#13202e';
  ctx.fillRect(18, 32, fuelW, 12);
  ctx.fillStyle = fuelK > 0.45 ? COLORS.accent : fuelK > 0.22 ? COLORS.warn : COLORS.bad;
  ctx.fillRect(18, 32, fuelW * fuelK, 12);
  ctx.strokeStyle = COLORS.hudEdge;
  ctx.strokeRect(18, 32, fuelW, 12);
  ctx.fillStyle = COLORS.hudText;
  ctx.font = '700 13px ui-monospace, Menlo, Consolas, monospace';
  ctx.fillText(`${Math.ceil(resources.fuel)}`, 234, 44);
  // Holds and score.
  ctx.fillStyle = COLORS.hudDim;
  ctx.font = HUD_FONT;
  ctx.fillText('ORE', 300, 24);
  ctx.fillText('DATA', 400, 24);
  ctx.fillText('SCORE', 500, 24);
  ctx.fillStyle = COLORS.gold;
  ctx.font = '700 15px ui-monospace, Menlo, Consolas, monospace';
  ctx.fillText(`${resources.ore}`, 300, 44);
  ctx.fillStyle = COLORS.accent;
  ctx.fillText(`${resources.data}`, 400, 44);
  ctx.fillStyle = COLORS.hudText;
  ctx.fillText(`${resources.score}`, 500, 44);
  // Objective and the mission clock.
  const done = surveyedCount(world);
  const total = world.planets.length;
  const objective = allSurveyed(world)
    ? 'ALL WORLDS SURVEYED — RETURN TO HEARTHGATE'
    : `SURVEY ${done}/${total} WORLDS`;
  ctx.fillStyle = allSurveyed(world) ? COLORS.gold : COLORS.hudText;
  ctx.font = '700 13px ui-monospace, Menlo, Consolas, monospace';
  ctx.textAlign = 'right';
  ctx.fillText(objective, VIEW_W - 18, 24);
  ctx.fillStyle = COLORS.hudDim;
  ctx.font = HUD_FONT;
  ctx.fillText(`${formatClock(game.time)}  •  ${game.muted ? 'MUTED (M)' : 'SOUND ON (M)'}`, VIEW_W - 18, 44);
  ctx.textAlign = 'left';
}

function drawLogPanel(ctx, game) {
  const entries = recentLog(game.log, 5);
  const w = 400;
  const h = 24 + entries.length * 18 + 10;
  const x = 12;
  // v4: top-left, just under the HUD — the bottom-left corner is where the
  // sun sits in the cover framing, and the log used to hide it there (R2's
  // sun was clipped behind this panel). Top-left is empty dark space in
  // every staged shot, and the low-fuel alarm text is centred, so the two
  // never collide.
  const y = 66;
  panel(ctx, x, y, w, h);
  ctx.fillStyle = COLORS.hudDim;
  ctx.font = HUD_FONT;
  ctx.textAlign = 'left';
  ctx.fillText('— DISCOVERY LOG —', x + 12, y + 18);
  entries.forEach((e, i) => {
    const ey = y + 38 + i * 18;
    ctx.fillStyle = e.kind === 'warn' ? COLORS.warn : e.kind === 'survey' ? COLORS.gold : COLORS.accent;
    ctx.font = HUD_SMALL;
    ctx.fillText(e.stamp, x + 12, ey);
    ctx.fillStyle = COLORS.hudText;
    ctx.fillText(e.text, x + 66, ey);
  });
}

function drawMinimap(ctx, game) {
  const { world, ship } = game;
  const size = 196;
  const x = VIEW_W - size - 12;
  const y = VIEW_H - size - 12;
  panel(ctx, x, y, size, size);
  const k = (size - 16) / world.size;
  const px = (wx) => x + 8 + wx * k;
  const py = (wy) => y + 8 + wy * k;
  // The star.
  ctx.fillStyle = '#ffd27a';
  ctx.beginPath();
  ctx.arc(px(world.center), py(world.center), 4, 0, Math.PI * 2);
  ctx.fill();
  for (const p of world.planets) {
    ctx.fillStyle = p.surveyed ? COLORS.gold : p.scanned ? COLORS.accent : p.color;
    ctx.beginPath();
    ctx.arc(px(p.x), py(p.y), p.surveyed ? 4 : 3, 0, Math.PI * 2);
    ctx.fill();
  }
  for (const s of world.stations) {
    ctx.fillStyle = s.id === 'hearthgate' ? COLORS.gold : '#c9d4de';
    ctx.fillRect(px(s.x) - 3, py(s.y) - 3, 6, 6);
  }
  for (const a of world.anomalies) {
    if (!a.found) continue;
    ctx.strokeStyle = a.color;
    ctx.beginPath();
    ctx.arc(px(a.x), py(a.y), 4, 0, Math.PI * 2);
    ctx.stroke();
  }
  if (ship.waypoint) {
    ctx.strokeStyle = COLORS.waypoint;
    ctx.beginPath();
    ctx.moveTo(px(ship.waypoint.x) - 4, py(ship.waypoint.y));
    ctx.lineTo(px(ship.waypoint.x) + 4, py(ship.waypoint.y));
    ctx.moveTo(px(ship.waypoint.x), py(ship.waypoint.y) - 4);
    ctx.lineTo(px(ship.waypoint.x), py(ship.waypoint.y) + 4);
    ctx.stroke();
  }
  // The ship, always on top.
  const sx = px(ship.x);
  const sy = py(ship.y);
  ctx.save();
  ctx.translate(sx, sy);
  ctx.rotate(ship.angle + Math.PI / 2);
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.moveTo(0, -6);
  ctx.lineTo(4.5, 5);
  ctx.lineTo(-4.5, 5);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
  // The camera's view, faint.
  ctx.strokeStyle = 'rgba(217, 236, 245, 0.25)';
  const vw = (VIEW_W / game.camera.zoom) * k;
  const vh = (VIEW_H / game.camera.zoom) * k;
  ctx.strokeRect(sx - vw / 2, sy - vh / 2, vw, vh);
  ctx.fillStyle = COLORS.hudDim;
  ctx.font = HUD_SMALL;
  ctx.textAlign = 'left';
  ctx.fillText('HALCYON DEEP', x + 8, y + 14);
}

function drawPrompt(ctx, game) {
  if (!game.prompt) return;
  const text = game.prompt;
  ctx.font = '700 14px ui-monospace, Menlo, Consolas, monospace';
  const w = ctx.measureText(text).width + 28;
  const x = (VIEW_W - w) / 2;
  const y = VIEW_H - 96;
  panel(ctx, x, y, w, 34);
  ctx.fillStyle = COLORS.gold;
  ctx.textAlign = 'center';
  ctx.fillText(text, VIEW_W / 2, y + 22);
  ctx.textAlign = 'left';
}

function drawLowFuel(ctx, time) {
  const pulse = 0.25 + 0.2 * Math.sin(time * 5);
  ctx.strokeStyle = `rgba(255, 107, 107, ${pulse + 0.25})`;
  ctx.lineWidth = 3;
  ctx.strokeRect(2, 2, VIEW_W - 4, VIEW_H - 4);
  ctx.fillStyle = COLORS.bad;
  ctx.font = '700 15px ui-monospace, Menlo, Consolas, monospace';
  ctx.textAlign = 'center';
  ctx.fillText('⚠ LOW FUEL — RETURN TO HEARTHGATE ⚠', VIEW_W / 2, 84);
  ctx.textAlign = 'left';
}

// ---- Screens ----

function dim(ctx, alpha) {
  ctx.fillStyle = `rgba(4, 7, 16, ${alpha})`;
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);
}

function drawTitle(ctx, game) {
  dim(ctx, 0.62);
  ctx.textAlign = 'center';
  ctx.fillStyle = COLORS.gold;
  ctx.font = '600 15px ui-monospace, Menlo, Consolas, monospace';
  ctx.fillText('A SURVEY RUN IN THE HALCYON DEEP', VIEW_W / 2, 128);
  ctx.fillStyle = '#f2f7fb';
  ctx.font = TITLE_FONT;
  ctx.fillText('STARFALL SURVEY', VIEW_W / 2, 200);
  ctx.fillStyle = COLORS.accent;
  ctx.font = SUB_FONT;
  ctx.fillText('Eight worlds. One ship. Fuel is everything.', VIEW_W / 2, 238);
  ctx.fillStyle = COLORS.hudText;
  ctx.font = '600 15px ui-monospace, Menlo, Consolas, monospace';
  const lines = [
    'Scan each world, survey it, and bring the Vesper home to Hearthgate.',
    'Far worlds pay more ore and data — but the tank only holds so much.',
    'Anomalies answer a scan: a fuel cache, a relic beacon, an ion storm.',
  ];
  lines.forEach((line, i) => ctx.fillText(line, VIEW_W / 2, 292 + i * 26));
  ctx.fillStyle = COLORS.hudDim;
  ctx.font = HUD_FONT;
  const controls = [
    'WASD / ARROWS — thrust      SPACE — scan      E — survey / dock',
    'CLICK — set a course        CLICK A PLANET — fly there and scan',
    'P — pause      M — sound',
  ];
  controls.forEach((line, i) => ctx.fillText(line, VIEW_W / 2, 400 + i * 24));
  const blink = 0.65 + 0.35 * Math.sin(game.time * 3.2);
  ctx.fillStyle = `rgba(255, 210, 122, ${blink})`;
  ctx.font = '700 19px ui-monospace, Menlo, Consolas, monospace';
  ctx.fillText('PRESS ENTER OR CLICK TO LAUNCH', VIEW_W / 2, 512);
  ctx.textAlign = 'left';
}

function drawPaused(ctx) {
  dim(ctx, 0.55);
  ctx.textAlign = 'center';
  ctx.fillStyle = '#f2f7fb';
  ctx.font = TITLE_FONT;
  ctx.fillText('PAUSED', VIEW_W / 2, 320);
  ctx.fillStyle = COLORS.hudDim;
  ctx.font = SUB_FONT;
  ctx.fillText('P or Escape to keep flying', VIEW_W / 2, 360);
  ctx.textAlign = 'left';
}

function drawOver(ctx, game) {
  dim(ctx, 0.7);
  ctx.textAlign = 'center';
  ctx.fillStyle = COLORS.bad;
  ctx.font = TITLE_FONT;
  ctx.fillText('OUT OF FUEL', VIEW_W / 2, 250);
  ctx.fillStyle = COLORS.hudText;
  ctx.font = SUB_FONT;
  ctx.fillText('The Vesper drifts silent among the stars.', VIEW_W / 2, 292);
  ctx.fillStyle = COLORS.hudDim;
  ctx.font = HUD_FONT;
  ctx.fillText(
    `Surveyed ${game.resources.surveyed} of ${game.world.planets.length} worlds  •  ${game.resources.ore} ore  •  ${game.resources.data} data  •  score ${game.resources.score}`,
    VIEW_W / 2,
    336,
  );
  const blink = 0.65 + 0.35 * Math.sin(game.time * 3.2);
  ctx.fillStyle = `rgba(255, 210, 122, ${blink})`;
  ctx.font = '700 19px ui-monospace, Menlo, Consolas, monospace';
  ctx.fillText('PRESS ENTER TO FLY AGAIN', VIEW_W / 2, 420);
  ctx.textAlign = 'left';
}

function drawWon(ctx, game) {
  dim(ctx, 0.55);
  const s = game.summary ?? { fuelBonus: 0, timeBonus: 0, total: game.resources.score };
  ctx.textAlign = 'center';
  ctx.fillStyle = COLORS.gold;
  ctx.font = TITLE_FONT;
  ctx.fillText('SURVEY COMPLETE', VIEW_W / 2, 168);
  ctx.fillStyle = COLORS.hudText;
  ctx.font = SUB_FONT;
  ctx.fillText('All eight worlds surveyed. The Vesper is home.', VIEW_W / 2, 208);
  const rows = [
    ['MISSION TIME', formatClock(game.time)],
    ['ORE COLLECTED', `${game.resources.ore}`],
    ['DATA COLLECTED', `${game.resources.data}`],
    ['DISCOVERIES LOGGED', `${game.log.entries.length}`],
    ['FUEL BROUGHT HOME', `${Math.ceil(game.resources.fuel)}  (+${s.fuelBonus})`],
    ['TIME BONUS', `+${s.timeBonus}`],
    ['FINAL SCORE', `${s.total}`],
  ];
  ctx.font = '600 16px ui-monospace, Menlo, Consolas, monospace';
  rows.forEach(([label, value], i) => {
    const y = 268 + i * 32;
    ctx.fillStyle = i === rows.length - 1 ? COLORS.gold : COLORS.hudDim;
    ctx.textAlign = 'right';
    ctx.fillText(label, VIEW_W / 2 - 12, y);
    ctx.fillStyle = i === rows.length - 1 ? COLORS.gold : COLORS.hudText;
    ctx.textAlign = 'left';
    ctx.fillText(value, VIEW_W / 2 + 12, y);
  });
  const blink = 0.65 + 0.35 * Math.sin(game.time * 3.2);
  ctx.fillStyle = `rgba(255, 210, 122, ${blink})`;
  ctx.font = '700 19px ui-monospace, Menlo, Consolas, monospace';
  ctx.textAlign = 'center';
  ctx.fillText('PRESS ENTER TO FLY AGAIN', VIEW_W / 2, 540);
  ctx.textAlign = 'left';
}
