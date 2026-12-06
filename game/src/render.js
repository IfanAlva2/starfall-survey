// Everything the eye sees, in one place: the starfield and the sun, the
// eight worlds and their rings and moons, the Vesper and her exhaust, the
// scan pulse, the HUD with its fuel gauge and discovery log, the minimap,
// and the four screens — title, paused, out of fuel, survey complete.
// The renderer only paints; it never changes the game.

import { COLORS, SHIP, VIEW_H, VIEW_W } from './config.js';
import { formatClock, recentLog } from './discovery-log.js';
import { scanGlow } from './scan.js';
import { allSurveyed, nextTarget, surveyedCount } from './world.js';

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
  drawAnomalies(ctx, world, camera, game.time);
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
  const grad = ctx.createLinearGradient(0, 0, 0, VIEW_H);
  grad.addColorStop(0, COLORS.spaceTop);
  grad.addColorStop(1, COLORS.spaceBottom);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  // Stars, two depths: far stars barely move against the camera.
  for (const s of world.stars) {
    const px = (s.x - camera.x * s.depth) * camera.zoom;
    const py = (s.y - camera.y * s.depth) * camera.zoom;
    const sx = ((px % (VIEW_W + 40)) + VIEW_W + 40) % (VIEW_W + 40) - 20;
    const sy = ((py % (VIEW_H + 40)) + VIEW_H + 40) % (VIEW_H + 40) - 20;
    const tw = 0.55 + 0.45 * Math.sin(world.time * 1.7 + s.twinkle);
    ctx.globalAlpha = tw * (0.35 + 0.65 * s.depth);
    ctx.fillStyle = '#e8f2ff';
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
  const glow = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, r * 3.2);
  glow.addColorStop(0, COLORS.starGlow);
  glow.addColorStop(0.35, 'rgba(255, 180, 80, 0.18)');
  glow.addColorStop(1, 'rgba(255, 180, 80, 0)');
  ctx.fillStyle = glow;
  ctx.beginPath();
  ctx.arc(p.x, p.y, r * 3.2, 0, Math.PI * 2);
  ctx.fill();
  const core = ctx.createRadialGradient(p.x - r * 0.2, p.y - r * 0.2, 0, p.x, p.y, r);
  core.addColorStop(0, '#fff8dc');
  core.addColorStop(0.6, '#ffd27a');
  core.addColorStop(1, '#e07f2e');
  ctx.fillStyle = core;
  ctx.beginPath();
  ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = COLORS.hudDim;
  ctx.font = HUD_SMALL;
  ctx.textAlign = 'center';
  ctx.fillText('HALCYON PRIME', p.x, p.y + r + 16);
}

function drawAnomalies(ctx, world, camera, time) {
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
      // Two lightning jags inside the cloud.
      ctx.strokeStyle = 'rgba(235, 215, 255, 0.75)';
      ctx.lineWidth = 1.5;
      for (const [jx, jy, jlen] of [
        [-0.25, -0.1, 0.5],
        [0.2, 0.15, 0.42],
      ]) {
        const x0 = p.x + jx * r;
        const y0 = p.y + jy * r;
        ctx.beginPath();
        ctx.moveTo(x0, y0);
        ctx.lineTo(x0 + jlen * r * 0.28, y0 + jlen * r * 0.3);
        ctx.lineTo(x0 - jlen * r * 0.1, y0 + jlen * r * 0.55);
        ctx.lineTo(x0 + jlen * r * 0.22, y0 + jlen * r * 0.85);
        ctx.stroke();
      }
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

// Surface detail, one look per world: each planet reads as a place, not a
// ball of colour. Everything here is fixed per planet — the seeded spots
// from world.js and fixed golden-angle placement — never Math.random and
// never the clock, so the frame is identical on every run. Drawn clipped
// to the disc, so no detail spills past the limb.
function drawPlanetSurface(ctx, p, s, r, camera) {
  ctx.save();
  ctx.beginPath();
  ctx.arc(s.x, s.y, r, 0, Math.PI * 2);
  ctx.clip();
  const spotAt = (i) => {
    const spot = p.spots[i % p.spots.length];
    return {
      x: s.x + Math.cos(spot.angle) * spot.dist * r,
      y: s.y + Math.sin(spot.angle) * spot.dist * r,
      r: spot.r * camera.zoom,
    };
  };
  const disc = (x, y, rx, ry, rot, fill) => {
    ctx.fillStyle = fill;
    ctx.beginPath();
    ctx.ellipse(x, y, rx, ry, rot, 0, Math.PI * 2);
    ctx.fill();
  };
  switch (p.surface) {
    case 'lava': {
      // Cinder: dark basalt, glowing lava cracks, a bright lava pool.
      ctx.fillStyle = p.dark;
      ctx.globalAlpha = 0.5;
      for (let i = 0; i < 3; i++) {
        const c = spotAt(i);
        ctx.beginPath();
        ctx.ellipse(c.x, c.y, r * 0.4, r * 0.24, i * 0.7, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;
      // Three jagged cracks: a wide orange glow pass, then a bright core.
      for (const a0 of [0.4, 2.5, 4.4]) {
        let px = s.x + Math.cos(a0) * r * 0.12;
        let py = s.y + Math.sin(a0) * r * 0.12;
        let a = a0 + 0.5;
        const pts = [[px, py]];
        for (let k = 0; k < 4; k++) {
          const step = r * 0.22;
          px += Math.cos(a) * step;
          py += Math.sin(a) * step;
          pts.push([px, py]);
          a += k % 2 === 0 ? 0.55 : -0.4;
        }
        for (const [width, color] of [
          [r * 0.055, 'rgba(255, 122, 46, 0.55)'],
          [r * 0.022, '#ffd27a'],
        ]) {
          ctx.strokeStyle = color;
          ctx.lineWidth = width;
          ctx.beginPath();
          pts.forEach(([x, y], i) => (i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y)));
          ctx.stroke();
        }
      }
      // One bright lava pool, low on the disc.
      disc(s.x + r * 0.18, s.y + r * 0.42, r * 0.26, r * 0.14, 0.2, 'rgba(255, 150, 60, 0.75)');
      break;
    }
    case 'ice': {
      // Frostfall: a polar cap, pale ice bands, thin cracks, dark sea below.
      disc(s.x, s.y - r * 0.74, r * 0.78, r * 0.32, 0, 'rgba(255, 255, 255, 0.85)');
      ctx.fillStyle = 'rgba(180, 220, 245, 0.35)';
      for (let i = 0; i < 2; i++) {
        ctx.beginPath();
        ctx.ellipse(s.x, s.y - r * 0.1 + i * r * 0.34, r * 0.92, r * 0.13, 0, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.5)';
      ctx.lineWidth = 1.5;
      for (const a0 of [0.9, 2.8, 5.1]) {
        ctx.beginPath();
        ctx.moveTo(s.x + Math.cos(a0) * r * 0.2, s.y + Math.sin(a0) * r * 0.2);
        ctx.lineTo(s.x + Math.cos(a0 + 0.5) * r * 0.8, s.y + Math.sin(a0 + 0.5) * r * 0.8);
        ctx.stroke();
      }
      disc(s.x - r * 0.3, s.y + r * 0.62, r * 0.34, r * 0.16, -0.3, 'rgba(93, 125, 148, 0.5)');
      break;
    }
    case 'jungle': {
      // Verdant: dark continents, lighter canopy, white cloud swirls.
      ctx.fillStyle = p.dark;
      ctx.globalAlpha = 0.55;
      for (let i = 0; i < 3; i++) {
        const c = spotAt(i);
        ctx.beginPath();
        ctx.ellipse(c.x, c.y, r * 0.36, r * 0.22, i * 0.8 - 0.4, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;
      disc(s.x - r * 0.42, s.y + r * 0.28, r * 0.24, r * 0.15, 0.4, 'rgba(143, 212, 95, 0.4)');
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.55)';
      ctx.lineWidth = r * 0.07;
      for (const [cx, cy, a0, a1] of [
        [-0.35, -0.3, 0.4, 2.2],
        [0.3, 0.05, 3.4, 5.2],
        [-0.05, 0.55, 1.2, 2.9],
      ]) {
        ctx.beginPath();
        ctx.arc(s.x + cx * r, s.y + cy * r, r * 0.3, a0, a1);
        ctx.stroke();
      }
      break;
    }
    case 'ocean': {
      // Brine: wave arcs, cloud wisps, a deep patch where something glints.
      ctx.strokeStyle = 'rgba(190, 240, 230, 0.4)';
      ctx.lineWidth = r * 0.045;
      for (let i = 0; i < 4; i++) {
        const y = s.y - r * 0.55 + i * r * 0.36;
        ctx.beginPath();
        ctx.ellipse(s.x, y, r * 0.7, r * 0.1, (i % 2 === 0 ? 1 : -1) * 0.12, 0, Math.PI * 2);
        ctx.stroke();
      }
      disc(s.x + r * 0.3, s.y - r * 0.35, r * 0.3, r * 0.12, 0.25, 'rgba(255, 255, 255, 0.22)');
      disc(s.x - r * 0.25, s.y + r * 0.4, r * 0.28, r * 0.13, -0.2, 'rgba(255, 255, 255, 0.18)');
      disc(s.x + r * 0.1, s.y + r * 0.55, r * 0.3, r * 0.15, 0, 'rgba(21, 94, 82, 0.5)');
      break;
    }
    case 'desert': {
      // Aurel: dune arcs, dark patches, one pale ridge.
      ctx.fillStyle = p.dark;
      ctx.globalAlpha = 0.45;
      for (let i = 0; i < 3; i++) {
        ctx.beginPath();
        ctx.ellipse(s.x, s.y - r * 0.45 + i * r * 0.42, r * 0.9, r * 0.12, 0, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;
      for (let i = 0; i < 2; i++) {
        const c = spotAt(i);
        ctx.beginPath();
        ctx.arc(c.x, c.y, c.r * 1.4, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.strokeStyle = 'rgba(255, 220, 150, 0.4)';
      ctx.lineWidth = r * 0.05;
      ctx.beginPath();
      ctx.ellipse(s.x, s.y + r * 0.18, r * 0.75, r * 0.1, 0.1, 0, Math.PI * 2);
      ctx.stroke();
      break;
    }
    case 'gas': {
      // Umbra: gas bands and one great storm oval, like a giant's eye.
      ctx.fillStyle = p.dark;
      ctx.globalAlpha = 0.5;
      for (let i = 0; i < 3; i++) {
        const y = s.y - r * 0.5 + i * r * 0.5;
        ctx.beginPath();
        ctx.ellipse(s.x, y, r * 0.92, r * 0.16, 0, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;
      disc(s.x, s.y - r * 0.32, r * 0.85, r * 0.11, 0, 'rgba(220, 200, 255, 0.35)');
      disc(s.x + r * 0.24, s.y + r * 0.18, r * 0.3, r * 0.17, -0.15, 'rgba(201, 138, 214, 0.8)');
      disc(s.x + r * 0.24, s.y + r * 0.18, r * 0.2, r * 0.1, -0.15, 'rgba(138, 90, 180, 0.7)');
      break;
    }
    case 'storm': {
      // Zephyr: concentric swirl arcs and a bright lightning jag.
      ctx.strokeStyle = p.dark;
      ctx.globalAlpha = 0.5;
      ctx.lineWidth = r * 0.07;
      for (const [ox, oy, a0, a1] of [
        [-0.15, -0.1, 0.3, 2.4],
        [0.1, 0.15, 3.5, 5.6],
        [0, 0, 1.8, 3.9],
      ]) {
        ctx.beginPath();
        ctx.arc(s.x + ox * r, s.y + oy * r, r * 0.32, a0, a1);
        ctx.stroke();
      }
      ctx.globalAlpha = 1;
      ctx.fillStyle = p.dark;
      for (let i = 0; i < 2; i++) {
        ctx.beginPath();
        ctx.ellipse(s.x, s.y - r * 0.5 + i * r * 0.55, r * 0.9, r * 0.13, 0, 0, Math.PI * 2);
        ctx.fill();
      }
      // One lightning jag, bright against the swirl.
      ctx.strokeStyle = 'rgba(255, 250, 210, 0.85)';
      ctx.lineWidth = r * 0.02;
      ctx.beginPath();
      ctx.moveTo(s.x - r * 0.1, s.y - r * 0.5);
      ctx.lineTo(s.x + r * 0.08, s.y - r * 0.2);
      ctx.lineTo(s.x - r * 0.05, s.y + r * 0.05);
      ctx.lineTo(s.x + r * 0.12, s.y + r * 0.35);
      ctx.stroke();
      break;
    }
    case 'cratered':
    default: {
      // Hollow: craters with lit rims, plus old dark maria.
      ctx.fillStyle = p.dark;
      ctx.globalAlpha = 0.45;
      for (let i = 0; i < 2; i++) {
        const c = spotAt(i);
        ctx.beginPath();
        ctx.ellipse(c.x, c.y, r * 0.42, r * 0.26, i * 0.9, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;
      for (const spot of p.spots) {
        const sx = s.x + Math.cos(spot.angle) * spot.dist * r;
        const sy = s.y + Math.sin(spot.angle) * spot.dist * r;
        const sr = spot.r * camera.zoom;
        ctx.fillStyle = p.dark;
        ctx.globalAlpha = 0.55;
        ctx.beginPath();
        ctx.arc(sx, sy, sr, 0, Math.PI * 2);
        ctx.fill();
        ctx.globalAlpha = 1;
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.35)';
        ctx.lineWidth = Math.max(1, sr * 0.25);
        ctx.beginPath();
        ctx.arc(sx, sy, sr, Math.PI * 0.9, Math.PI * 1.6);
        ctx.stroke();
      }
      ctx.globalAlpha = 1;
      break;
    }
  }
  ctx.restore();
}

function drawPlanets(ctx, world, camera, game) {
  for (const p of world.planets) {
    const s = toScreen(camera, p.x, p.y);
    const r = p.radius * camera.zoom;
    if (s.x < -r - 90 || s.x > VIEW_W + r + 90 || s.y < -r - 90 || s.y > VIEW_H + r + 90) continue;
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
    const grad = ctx.createRadialGradient(s.x - r * 0.35, s.y - r * 0.4, r * 0.1, s.x, s.y, r);
    grad.addColorStop(0, p.color);
    grad.addColorStop(1, p.dark);
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(s.x, s.y, r, 0, Math.PI * 2);
    ctx.fill();
    drawPlanetSurface(ctx, p, s, r, camera);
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
    ctx.fillStyle = COLORS.waypoint;
    ctx.font = HUD_SMALL;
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
  // The Vesper's silhouette: a dart hull, twin pods, gold trim.
  ctx.fillStyle = '#e8eef5';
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
  ctx.fill();
  // A dark rim, so the white hull holds its edge over the sun and pale worlds.
  ctx.strokeStyle = 'rgba(6, 12, 24, 0.8)';
  ctx.lineWidth = 1.5;
  ctx.stroke();
  ctx.fillStyle = '#ffd27a';
  ctx.beginPath();
  ctx.moveTo(0, -20 * z);
  ctx.lineTo(3.5 * z, 2 * z);
  ctx.lineTo(-3.5 * z, 2 * z);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#12303f';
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
  const y = VIEW_H - h - 12;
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
