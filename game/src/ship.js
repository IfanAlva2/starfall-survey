// The Kestrel: where she is, where she is going, and how thrust and drift
// move her. The ship flies with inertia — thrust changes velocity, it does
// not set it — so a route is a decision about when to burn and when to coast.

import { SHIP } from './config.js';

/** A fresh ship at the spawn point, nose pointing away from the station. */
export function createShip(x, y) {
  return {
    x,
    y,
    vx: 0,
    vy: 0,
    angle: -Math.PI / 2, // facing "up" the screen
    thrusting: false,
    waypoint: null, // { x, y, label } set by a mouse click, cleared on arrival
    target: null, // a planet id the autopilot is flying to, or null
    particles: [], // engine exhaust, newest last
    trail: [], // a fading ribbon of where the ship has been
  };
}

/**
 * Advance the ship one step. `thrust` is a unit vector (or null) from the
 * keys; when a waypoint is set and no key is held, the autopilot thrusts
 * toward it instead. Returns how much fuel the step burned.
 */
export function updateShip(ship, thrust, dt) {
  let burn = 0;
  let dir = thrust;
  if (!dir && ship.waypoint) {
    const dx = ship.waypoint.x - ship.x;
    const dy = ship.waypoint.y - ship.y;
    const dist = Math.hypot(dx, dy);
    if (dist < 26) {
      ship.waypoint = null;
      ship.target = null;
    } else {
      // Slow down as the waypoint nears, so the ship settles instead of
      // orbiting it forever.
      const want = Math.min(SHIP.maxSpeed, 90 + dist * 0.55);
      const speed = Math.hypot(ship.vx, ship.vy);
      const along = speed > 0 ? (ship.vx * dx + ship.vy * dy) / (speed * dist) : 0;
      if (speed < want || along < 0.85) dir = { x: dx / dist, y: dy / dist };
    }
  }

  ship.thrusting = !!dir;
  if (dir) {
    ship.vx += dir.x * SHIP.accel * dt;
    ship.vy += dir.y * SHIP.accel * dt;
    burn = SHIP.fuelBurn * dt;
    // Turn the nose toward the thrust, at the ship's turning rate.
    const wantAngle = Math.atan2(dir.y, dir.x);
    let diff = wantAngle - ship.angle;
    while (diff > Math.PI) diff -= Math.PI * 2;
    while (diff < -Math.PI) diff += Math.PI * 2;
    const step = Math.max(-SHIP.turnRate * dt, Math.min(SHIP.turnRate * dt, diff));
    ship.angle += step;
    spawnExhaust(ship, dt);
  }

  // Drag is gentle: the ship keeps most of her speed, so drift is visible.
  const dragFactor = Math.max(0, 1 - SHIP.drag * dt);
  ship.vx *= dragFactor;
  ship.vy *= dragFactor;
  const speed = Math.hypot(ship.vx, ship.vy);
  if (speed > SHIP.maxSpeed) {
    ship.vx = (ship.vx / speed) * SHIP.maxSpeed;
    ship.vy = (ship.vy / speed) * SHIP.maxSpeed;
  }
  ship.x += ship.vx * dt;
  ship.y += ship.vy * dt;

  // The exhaust and the trail fade on their own clocks.
  for (const p of ship.particles) {
    p.life -= dt;
    p.x += p.vx * dt;
    p.y += p.vy * dt;
  }
  ship.particles = ship.particles.filter((p) => p.life > 0);
  ship.trail.push({ x: ship.x, y: ship.y });
  if (ship.trail.length > 42) ship.trail.shift();
  return burn;
}

/** A puff of exhaust behind the engines, in world space. */
function spawnExhaust(ship, dt) {
  const back = ship.angle + Math.PI;
  const spread = 0.5;
  for (let i = 0; i < 2; i++) {
    const a = back + (Math.random() - 0.5) * spread;
    const speed = 140 + Math.random() * 90;
    ship.particles.push({
      x: ship.x + Math.cos(back) * 18,
      y: ship.y + Math.sin(back) * 18,
      vx: Math.cos(a) * speed + ship.vx * 0.4,
      vy: Math.sin(a) * speed + ship.vy * 0.4,
      life: 0.45 + Math.random() * 0.25,
      max: 0.7,
      r: 2.2 + Math.random() * 2.4,
    });
  }
}

/** Stop the ship where she is (used when docking or when the run ends). */
export function haltShip(ship) {
  ship.vx = 0;
  ship.vy = 0;
  ship.thrusting = false;
  ship.waypoint = null;
  ship.target = null;
}

/**
 * Keep the ship out of solid things — planets, the star, the stations.
 * A ship that pushes into a body is set back on its surface and the part of
 * her velocity aimed into it is bounced back, softly.
 */
export function collideWorld(ship, world) {
  const solids = [];
  for (const p of world.planets) {
    solids.push({ x: p.x, y: p.y, r: p.radius + SHIP.radius });
  }
  solids.push({ x: world.center, y: world.center, r: 150 + SHIP.radius });
  for (const s of world.stations) {
    solids.push({ x: s.x, y: s.y, r: 44 + SHIP.radius });
  }
  for (const solid of solids) {
    const dx = ship.x - solid.x;
    const dy = ship.y - solid.y;
    const d = Math.hypot(dx, dy);
    if (d < solid.r && d > 0.001) {
      const nx = dx / d;
      const ny = dy / d;
      ship.x = solid.x + nx * solid.r;
      ship.y = solid.y + ny * solid.r;
      const into = ship.vx * nx + ship.vy * ny;
      if (into < 0) {
        ship.vx -= into * nx * 1.3;
        ship.vy -= into * ny * 1.3;
      }
    }
  }
}
