// Screenshot staging: ?shot=title|start|cover|scan|win (with &seed=N) puts a
// live game into the scene a screenshot wants, using the game's own state —
// the ship, the planets, the log, the HUD — and then the frame is painted
// twice and window.__shotReady is set for the screenshot tool. Nothing here
// invents pixels: every staged scene is a real state of the real game.

import { SHIP } from './config.js';
import { addLog } from './discovery-log.js';
import { bankSurvey, finishScore } from './resources.js';
import { surveyedCount } from './world.js';

/** Put `game` into the named scene. Returns false for an unknown scene. */
export function stageShot(game, shot) {
  const { world, ship, resources, log } = game;
  const byId = (id) => world.planets.find((p) => p.id === id);
  const brine = byId('brine');
  const cinder = byId('cinder');
  const aurel = byId('aurel');
  const frostfall = byId('frostfall');
  const verdant = byId('verdant');

  if (shot === 'title') {
    game.screen = 'title';
    game.time = 12;
    return true;
  }

  if (shot === 'start') {
    // Just launched: one world surveyed, Hearthgate behind, Brine ahead.
    game.screen = 'play';
    game.time = 74;
    ship.x = world.home.x + 260;
    ship.y = world.home.y - 120;
    ship.vx = 60;
    ship.vy = -40;
    ship.angle = -0.9;
    ship.waypoint = { x: brine.x, y: brine.y, label: 'BRINE' };
    ship.target = 'brine';
    aurel.surveyed = true;
    aurel.scanned = true;
    bankSurvey(resources, aurel);
    resources.fuel = 88;
    addLog(log, 12, 'Launched from Hearthgate. The Reach is open.', 'system');
    addLog(log, 41, 'Scan: Aurel — dune seas, ore veins below.', 'scan');
    addLog(log, 68, 'Surveyed Aurel: +8 ore, +6 data.', 'survey');
    game.prompt = 'CLICK A PLANET TO SET A COURSE';
    return true;
  }

  if (shot === 'cover') {
    // Mid-run, at its most complete: five worlds surveyed, a scan pulse
    // leaving the ship beside Brine, a course set for Cinder, the log full.
    game.screen = 'play';
    game.time = 277;
    for (const p of [aurel, brine, frostfall, verdant]) {
      p.scanned = true;
      if (!p.surveyed) {
        p.surveyed = true;
        bankSurvey(resources, p);
      }
    }
    cinder.scanned = true;
    resources.fuel = 62;
    ship.x = brine.x - 260;
    ship.y = brine.y + 190;
    ship.vx = 120;
    ship.vy = -70;
    ship.angle = -0.6;
    ship.thrusting = true;
    ship.waypoint = { x: cinder.x, y: cinder.y, label: 'CINDER' };
    ship.target = 'cinder';
    // Pull the camera back so Brine, Cinder, Aurel and Hearthgate all read
    // in one frame, with the ship and her scan pulse in the middle — and
    // keep Cinder clear of the minimap and the sun clear of the log panel.
    game.camera.x = 3600;
    game.camera.y = 2700;
    game.camera.zoom = 0.45;
    game.scan.active = true;
    game.scan.t = 0.45;
    game.scan.x = ship.x;
    game.scan.y = ship.y;
    game.scan.radius = SHIP.scanRange * 0.55;
    addLog(log, 12, 'Launched from Hearthgate. The Reach is open.', 'system');
    addLog(log, 96, 'Surveyed Brine: +7 ore, +9 data.', 'survey');
    addLog(log, 158, 'Scan: Frostfall — ice cores hold old weather.', 'scan');
    addLog(log, 211, 'Surveyed Verdant: +10 ore, +13 data.', 'survey');
    addLog(log, 268, 'Scan: Cinder — rich ore veins, lava flows.', 'scan');
    game.prompt = '[E] SURVEY CINDER — HOLD POSITION';
    return true;
  }

  if (shot === 'scan') {
    // The pulse at its widest around Cinder, the yield tag lit up.
    game.screen = 'play';
    game.time = 190;
    for (const p of [aurel, brine]) {
      p.scanned = true;
      if (!p.surveyed) {
        p.surveyed = true;
        bankSurvey(resources, p);
      }
    }
    cinder.scanned = true;
    resources.fuel = 74;
    ship.x = cinder.x - 330;
    ship.y = cinder.y + 120;
    ship.vx = 80;
    ship.vy = -30;
    ship.angle = -0.35;
    // Center the camera on the ship so the pulse and Cinder are both in frame.
    game.camera.x = ship.x;
    game.camera.y = ship.y;
    game.scan.active = true;
    game.scan.t = 0.85;
    game.scan.x = ship.x;
    game.scan.y = ship.y;
    game.scan.radius = SHIP.scanRange * 0.98;
    addLog(log, 12, 'Launched from Hearthgate. The Reach is open.', 'system');
    addLog(log, 88, 'Surveyed Aurel: +8 ore, +6 data.', 'survey');
    addLog(log, 141, 'Surveyed Brine: +7 ore, +9 data.', 'survey');
    addLog(log, 186, 'Scan: Cinder — rich ore veins, lava flows.', 'scan');
    game.prompt = 'SCAN ANSWERED — CINDER YIELDS ORE 14 · DATA 7';
    return true;
  }

  if (shot === 'win') {
    // The run done: every world surveyed, home again, the summary up.
    // The clock is set where the "press enter" blink is at full brightness.
    game.screen = 'won';
    game.time = 503.15;
    for (const p of world.planets) {
      p.scanned = true;
      if (!p.surveyed) {
        p.surveyed = true;
        bankSurvey(resources, p);
      }
    }
    resources.fuel = 41;
    resources.score += 100;
    ship.x = world.home.x + 150;
    ship.y = world.home.y + 60;
    ship.vx = 0;
    ship.vy = 0;
    // Frame the summary clear of the station and the ship: the camera sits
    // high, so only Aurel and Brine show dimmed at the frame's edges.
    game.camera.x = 3200;
    game.camera.y = 1900;
    addLog(log, 12, 'Launched from Hearthgate. The Reach is open.', 'system');
    addLog(log, 96, 'Surveyed Brine: +7 ore, +9 data.', 'survey');
    addLog(log, 240, 'Found the Relic Beacon: +50 data.', 'anomaly');
    addLog(log, 402, 'Surveyed Hollow: +20 ore, +18 data.', 'survey');
    addLog(log, 498, 'Docked at Hearthgate. Survey complete.', 'system');
    game.summary = finishScore(resources, game.time);
    return true;
  }

  return false;
}

/** How many worlds the staged run has surveyed — a sanity check for shots. */
export function stagedSurveys(game) {
  return surveyedCount(game.world);
}
