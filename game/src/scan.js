// The survey scan: one pulse out from the ship that answers with what is
// near. A scan reveals a planet's yield, finds anomalies, and — for the two
// that hold something — hands it over. What a scan finds changes the next
// move: a fuel cache means you can push further; a storm means you go around.

import { SHIP } from './config.js';

/** A scan that is not running. */
export function createScan() {
  return {
    active: false,
    t: 0, // seconds since the pulse left the ship
    x: 0,
    y: 0,
    radius: 0,
    cooldown: 0, // seconds until the next scan may fire
    lastFinds: [], // what the latest pulse revealed, for the log and the tags
  };
}

/**
 * Fire a scan from the ship. Needs fuel and a cooled-down scanner.
 * `onFound` is called with each thing the pulse reveals. Returns true when
 * the pulse actually fired.
 */
export function fireScan(scan, ship, world, resources, log, onFound) {
  if (scan.cooldown > 0 || resources.fuel < SHIP.scanCost) return false;
  resources.fuel -= SHIP.scanCost;
  scan.active = true;
  scan.t = 0;
  scan.x = ship.x;
  scan.y = ship.y;
  scan.radius = 0;
  scan.cooldown = SHIP.scanCooldown;
  scan.lastFinds = [];

  const found = [];
  for (const p of world.planets) {
    const d = Math.hypot(p.x - ship.x, p.y - ship.y) - p.radius;
    if (d <= SHIP.scanRange && !p.scanned) {
      p.scanned = true;
      found.push({ kind: 'planet', planet: p });
    }
  }
  for (const a of world.anomalies) {
    const d = Math.hypot(a.x - ship.x, a.y - ship.y);
    if (d <= SHIP.scanRange + a.radius && !a.found) {
      a.found = true;
      found.push({ kind: 'anomaly', anomaly: a });
      if (a.kind === 'cache' && !a.used) {
        a.used = true;
        resources.fuel = Math.min(resources.fuel + 25, SHIP.fuelMax);
      }
      if (a.kind === 'relic' && !a.used) {
        a.used = true;
        resources.data += 50;
      }
    }
  }
  // The derelict answers a scan with her own story.
  const wreck = world.derelict;
  const wreckDist = Math.hypot(wreck.x - ship.x, wreck.y - ship.y);
  if (wreckDist <= SHIP.scanRange + 120) {
    found.push({ kind: 'wreck', station: wreck });
  }

  scan.lastFinds = found;
  for (const f of found) onFound(f);
  return true;
}

/** Grow the pulse and cool the scanner down. */
export function updateScan(scan, dt) {
  if (scan.cooldown > 0) scan.cooldown -= dt;
  if (!scan.active) return;
  scan.t += dt;
  const duration = 0.9;
  const k = Math.min(1, scan.t / duration);
  scan.radius = SHIP.scanRange * (1 - Math.pow(1 - k, 2));
  if (scan.t >= duration + 0.5) scan.active = false;
}

/** 1 while the pulse is at its widest, fading to 0 as it dies. */
export function scanGlow(scan) {
  if (!scan.active) return 0;
  const k = Math.min(1, scan.t / 0.9);
  return k < 1 ? k : Math.max(0, 1 - (scan.t - 0.9) / 0.5);
}
