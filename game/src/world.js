// The Halcyon Deep as a living state: the fixed map from config.js plus the
// run-time facts — what has been scanned, what has been surveyed, which
// anomaly has been found — and the helpers that answer "what is near here?".

import { ANOMALIES, PLANETS, SHIP, STATIONS, WORLD_CENTER, WORLD_SIZE } from './config.js';

/** Build a fresh world. `random` seeds the starfield and the nebulae. */
export function createWorld(random) {
  const stars = [];
  for (let i = 0; i < 520; i++) {
    stars.push({
      x: random.range(0, WORLD_SIZE),
      y: random.range(0, WORLD_SIZE),
      r: random.range(0.5, 1.9),
      twinkle: random.range(0, Math.PI * 2),
      depth: random.range(0.35, 1), // far stars drift slower against the camera
    });
  }
  const nebulae = [];
  const nebulaColors = ['A', 'B', 'C'];
  for (let i = 0; i < 14; i++) {
    nebulae.push({
      x: random.range(400, WORLD_SIZE - 400),
      y: random.range(400, WORLD_SIZE - 400),
      r: random.range(320, 760),
      kind: nebulaColors[i % nebulaColors.length],
    });
  }

  const planets = PLANETS.map((p) => ({
    ...p,
    scanned: false,
    surveyed: false,
    // Surface freckles, fixed per planet so they do not shimmer frame to frame.
    spots: Array.from({ length: p.radius > 90 ? 16 : 9 }, (_, i) => ({
      angle: (i * 2.39996) % (Math.PI * 2),
      dist: 0.25 + ((i * 0.37) % 0.6),
      r: 2 + ((i * 1.7) % 5),
    })),
  }));
  const stations = STATIONS.map((s) => ({ ...s }));
  const anomalies = ANOMALIES.map((a) => ({ ...a, found: false, used: false }));

  return {
    size: WORLD_SIZE,
    center: WORLD_CENTER,
    stars,
    nebulae,
    planets,
    stations,
    anomalies,
    time: 0, // mission clock, seconds
    home: stations[0],
    derelict: stations[1],
  };
}

/** The planet closest to (x, y), with its distance, or null when far away. */
export function nearestPlanet(world, x, y, maxDist = Infinity) {
  let best = null;
  let bestDist = maxDist;
  for (const p of world.planets) {
    const d = Math.hypot(p.x - x, p.y - y) - p.radius;
    if (d < bestDist) {
      bestDist = d;
      best = p;
    }
  }
  return best ? { planet: best, dist: bestDist } : null;
}

/** The station closest to (x, y), with its distance. */
export function nearestStation(world, x, y, maxDist = Infinity) {
  let best = null;
  let bestDist = maxDist;
  for (const s of world.stations) {
    const d = Math.hypot(s.x - x, s.y - y);
    if (d < bestDist) {
      bestDist = d;
      best = s;
    }
  }
  return best ? { station: best, dist: bestDist } : null;
}

/** True while (x, y) sits inside the ion storm's drain radius. */
export function inStorm(world, x, y) {
  const storm = world.anomalies.find((a) => a.kind === 'storm');
  if (!storm) return false;
  return Math.hypot(storm.x - x, storm.y - y) < storm.radius;
}

/** How many planets have been surveyed. */
export function surveyedCount(world) {
  return world.planets.filter((p) => p.surveyed).length;
}

/** True once every planet is surveyed — the run's first half is done. */
export function allSurveyed(world) {
  return surveyedCount(world) === world.planets.length;
}

/** The next unsurveyed planet, for the objective line and the hint arrow. */
export function nextTarget(world) {
  return world.planets.find((p) => !p.surveyed) ?? null;
}

/** The ship's spawn point: just off Hearthgate's docking ring. */
export function spawnPoint(world) {
  return { x: world.home.x + 150, y: world.home.y + 60 };
}
