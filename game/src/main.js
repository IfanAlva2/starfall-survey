// Boot and the one loop: input is read every frame, the world advances in
// fixed 1/60 s steps, and the renderer paints what is there. The game moves
// between five screens: title, play, paused, out of fuel, and survey
// complete. A run is won by surveying all eight worlds and docking home;
// it is lost by running the tank dry too far from help.
//
// ?seed=N fixes the sky. ?shot=title|start|cover|scan|win (with &seed=N)
// stages that scene instead of running the loop, paints it twice and sets
// window.__shotReady for a screenshot. window.__kestrel exposes the live
// state for play-testing: screen, fuel, holds, score, survey count, ship.

import { SHIP, VIEW_H, VIEW_W, WORLD_CENTER } from './config.js';
import { createRandom } from './random.js';
import { allSurveyed, createWorld, inStorm, nearestPlanet, nearestStation, nextTarget, spawnPoint, surveyedCount } from './world.js';
import { createShip, collideWorld, haltShip, updateShip } from './ship.js';
import { createScan, fireScan, updateScan } from './scan.js';
import { bankDiscovery, bankSurvey, createResources, finishScore, refuel } from './resources.js';
import { addLog, createLog } from './discovery-log.js';
import { createAudio, ensureAudio, playDiscovery, playDock, playLose, playScan, playWin, setThrustSound, toggleMute, updateAlarm } from './audio.js';
import { KEY_ACT, KEY_MUTE, KEY_PAUSE, KEY_SCAN, KEY_START, createInput, endFrame, keyPressed, thrustVector } from './input.js';
import { createRenderer } from './render.js';
import { stageShot } from './shots.js';

const STEP = 1 / 60;
const MAX_FRAME = 0.25;
const CAMERA_ZOOM = 0.62;

const params = new URLSearchParams(window.location.search);
const shot = params.get('shot');
const seedParam = Number.parseInt(params.get('seed') ?? '', 10);
const seed = Number.isInteger(seedParam) ? seedParam : 7;

const canvas = document.getElementById('game');
const status = document.getElementById('status');

const game = newGame(seed);
const renderer = createRenderer(canvas);
const input = createInput(canvas);

/** A fresh run: a new world, a ship at Hearthgate, a full tank. */
function newGame(seedValue) {
  const world = createWorld(createRandom(seedValue));
  const spawn = spawnPoint(world);
  return {
    screen: 'title',
    world,
    ship: createShip(spawn.x, spawn.y),
    scan: createScan(),
    resources: createResources(),
    log: createLog(),
    audio: createAudio(),
    camera: { x: WORLD_CENTER, y: WORLD_CENTER - 900, zoom: CAMERA_ZOOM },
    time: 0,
    survey: null, // { planet, progress } while a survey is running
    prompt: null,
    summary: null,
    muted: false,
    strandedTimer: 0,
    stormInside: false,
    docked: false, // true while sitting in Hearthgate's refuel ring
    titleAngle: 0,
  };
}

/** Start a run from the title or the end screens. */
function launch() {
  const fresh = newGame(seed);
  Object.assign(game, fresh);
  game.screen = 'play';
  addLog(game.log, 0, 'Launched from Hearthgate. The Reach is open.', 'system');
  setStatus('Launched. Survey the eight worlds and return to Hearthgate.');
}

function setStatus(text) {
  if (status) status.textContent = text;
}

/** World coordinates of a canvas click, through the camera. */
function screenToWorld(px, py) {
  const rect = canvas.getBoundingClientRect();
  const sx = ((px - rect.left) / rect.width) * VIEW_W;
  const sy = ((py - rect.top) / rect.height) * VIEW_H;
  return {
    x: (sx - VIEW_W / 2) / game.camera.zoom + game.camera.x,
    y: (sy - VIEW_H / 2) / game.camera.zoom + game.camera.y,
  };
}

function handleClick(click) {
  ensureAudio(game.audio);
  if (game.screen === 'title' || game.screen === 'over' || game.screen === 'won') {
    launch();
    return;
  }
  if (game.screen !== 'play') return;
  const world = screenToWorld(click.x, click.y);
  // Clicking a planet flies to a stand-off point off her surface and scans
  // on arrival; anywhere else just sets a course.
  const near = nearestPlanet(game.world, world.x, world.y, 90);
  if (near) {
    const p = near.planet;
    const dx = p.x - game.ship.x;
    const dy = p.y - game.ship.y;
    const d = Math.hypot(dx, dy) || 1;
    const standOff = p.radius + 180;
    game.ship.waypoint = {
      x: p.x - (dx / d) * standOff,
      y: p.y - (dy / d) * standOff,
      label: p.name.toUpperCase(),
    };
    game.ship.target = p.id;
  } else {
    game.ship.waypoint = { x: world.x, y: world.y, label: null };
    game.ship.target = null;
  }
}

/** What a scan just found, written to the log as it happens. */
function onScanFound(found) {
  if (found.kind === 'planet') {
    addLog(game.log, game.time, `Scan: ${found.planet.name} — ${found.planet.blurb}`, 'scan');
    bankDiscovery(game.resources, 25);
  } else if (found.kind === 'anomaly') {
    const a = found.anomaly;
    if (a.kind === 'cache') {
      addLog(game.log, game.time, 'Found a Fuel Cache: +25 fuel.', 'anomaly');
      bankDiscovery(game.resources, 40);
    } else if (a.kind === 'relic') {
      addLog(game.log, game.time, 'Found the Relic Beacon: +50 data.', 'anomaly');
      bankDiscovery(game.resources, 40);
    } else {
      addLog(game.log, game.time, 'Scan: Ion Storm — charged clouds. Keep clear.', 'warn');
    }
  } else if (found.kind === 'wreck') {
    addLog(game.log, game.time, 'Scan: SS Meridian — her holds are open.', 'scan');
    bankDiscovery(game.resources, 25);
  }
}

/** The E key: survey a nearby world, or dock home when the survey is done. */
function actKey() {
  const { world, ship, resources } = game;
  if (game.survey) {
    game.survey = null;
    return;
  }
  const nearPlanet = nearestPlanet(world, ship.x, ship.y, SHIP.surveyRange);
  if (nearPlanet && !nearPlanet.planet.surveyed) {
    game.survey = { planet: nearPlanet.planet, progress: 0 };
    return;
  }
  const nearHome = nearestStation(world, ship.x, ship.y, SHIP.dockRange);
  if (nearHome && nearHome.station.id === 'hearthgate' && allSurveyed(world)) {
    finishRun();
  }
}

/** The run ends at Hearthgate with every world surveyed. */
function finishRun() {
  const { resources } = game;
  haltShip(game.ship);
  game.summary = finishScore(resources, game.time);
  game.screen = 'won';
  playWin(game.audio);
  addLog(game.log, game.time, 'Docked at Hearthgate. Survey complete.', 'system');
  setStatus(`Survey complete. Final score ${game.summary.total}.`);
}

/** The run ends adrift, out of fuel and out of speed. */
function strandRun() {
  haltShip(game.ship);
  game.screen = 'over';
  playLose(game.audio);
  addLog(game.log, game.time, 'Out of fuel. The Kestrel drifts silent.', 'warn');
  setStatus('Out of fuel. Press Enter to fly again.');
}

/** One fixed step of the run. */
function step(dt) {
  const { world, ship, scan, resources, log } = game;
  game.time += dt;
  world.time = game.time;

  // Thrust, unless the tank is dry.
  const thrust = resources.fuel > 0 ? thrustVector(input) : null;
  const burn = updateShip(ship, thrust, dt);
  resources.fuel = Math.max(0, resources.fuel - burn);
  collideWorld(ship, world);
  setThrustSound(game.audio, ship.thrusting && resources.fuel > 0);

  // The ion storm drinks fuel while the ship is inside it.
  const storm = inStorm(world, ship.x, ship.y);
  if (storm && !game.stormInside) {
    addLog(log, game.time, 'Warning: inside the Ion Storm — fuel draining.', 'warn');
  }
  game.stormInside = storm;
  if (storm) resources.fuel = Math.max(0, resources.fuel - 1.0 * dt);

  // A survey runs while the ship holds position near its world.
  if (game.survey) {
    const p = game.survey.planet;
    const dist = Math.hypot(ship.x - p.x, ship.y - p.y) - p.radius;
    if (dist <= SHIP.surveyRange) {
      game.survey.progress += dt / SHIP.surveyTime;
      if (game.survey.progress >= 1) {
        p.surveyed = true;
        bankSurvey(resources, p);
        addLog(log, game.time, `Surveyed ${p.name}: +${p.ore} ore, +${p.data} data.`, 'survey');
        playDiscovery(game.audio);
        game.survey = null;
      }
    }
  }

  // Hearthgate refuels the ship on arrival; leaving and returning refuels again.
  const nearHome = nearestStation(world, ship.x, ship.y, SHIP.dockRange);
  if (nearHome && nearHome.station.id === 'hearthgate') {
    if (!game.docked) {
      game.docked = true;
      if (resources.fuel < SHIP.fuelMax) {
        refuel(resources);
        addLog(log, game.time, 'Docked at Hearthgate. Tank full.', 'system');
        playDock(game.audio);
      }
    }
  } else {
    game.docked = false;
  }

  // The autopilot scans a target planet on arrival.
  if (ship.target && !ship.waypoint) {
    const target = world.planets.find((p) => p.id === ship.target);
    if (target) {
      const dist = Math.hypot(ship.x - target.x, ship.y - target.y) - target.radius;
      if (dist <= SHIP.scanRange) {
        fireScan(scan, ship, world, resources, log, onScanFound);
        playScan(game.audio);
        ship.target = null;
      }
    } else {
      ship.target = null;
    }
  }

  updateScan(scan, dt);
  updateAlarm(game.audio, resources.fuel <= SHIP.fuelWarn && resources.fuel > 0, dt);

  // Out of fuel and out of speed, adrift: the run ends after a short grace.
  const speed = Math.hypot(ship.vx, ship.vy);
  if (resources.fuel <= 0 && speed < 30) {
    game.strandedTimer += dt;
    if (game.strandedTimer >= SHIP.strandedGrace) strandRun();
  } else {
    game.strandedTimer = 0;
  }

  updatePrompt();
  updateCamera(dt);
}

/** The one-line hint under the HUD, from what is nearest. */
function updatePrompt() {
  const { world, ship } = game;
  if (game.resources.fuel <= 0) {
    game.prompt = 'OUT OF FUEL — DRIFTING';
    return;
  }
  if (game.survey) {
    const p = game.survey.planet;
    const dist = Math.hypot(ship.x - p.x, ship.y - p.y) - p.radius;
    game.prompt =
      dist <= SHIP.surveyRange ? `SURVEYING ${p.name.toUpperCase()}…` : `SURVEY PAUSED — RETURN TO ${p.name.toUpperCase()}`;
    return;
  }
  const nearPlanet = nearestPlanet(world, ship.x, ship.y, SHIP.surveyRange);
  if (nearPlanet && !nearPlanet.planet.surveyed) {
    game.prompt = `[E] SURVEY ${nearPlanet.planet.name.toUpperCase()}`;
    return;
  }
  const nearHome = nearestStation(world, ship.x, ship.y, SHIP.dockRange);
  if (nearHome && nearHome.station.id === 'hearthgate' && allSurveyed(world)) {
    game.prompt = '[E] DOCK AT HEARTHGATE — FINISH THE SURVEY';
    return;
  }
  const target = nextTarget(world);
  if (target && !ship.waypoint) {
    game.prompt = `NEXT WORLD: ${target.name.toUpperCase()} — CLICK IT TO SET A COURSE`;
    return;
  }
  game.prompt = null;
}

/** The camera eases after the ship; on the title it drifts around the star. */
function updateCamera(dt) {
  const { camera, ship } = game;
  if (game.screen === 'title') {
    game.titleAngle += dt * 0.06;
    camera.x = WORLD_CENTER + Math.cos(game.titleAngle) * 900;
    camera.y = WORLD_CENTER + Math.sin(game.titleAngle) * 700;
    return;
  }
  const k = Math.min(1, dt * 3.2);
  camera.x += (ship.x - camera.x) * k;
  camera.y += (ship.y - camera.y) * k;
}

/** One animation frame: consume input, step the world, paint it. */
function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min(MAX_FRAME, (now - lastNow) / 1000 || 0);
  lastNow = now;

  if (keyPressed(input, KEY_MUTE)) {
    ensureAudio(game.audio);
    game.muted = toggleMute(game.audio);
  }
  if (game.screen === 'title' || game.screen === 'over' || game.screen === 'won') {
    if (keyPressed(input, KEY_START) || input.clicks.length > 0) {
      input.clicks.length = 0;
      ensureAudio(game.audio);
      launch();
    }
  } else if (game.screen === 'play') {
    for (const click of input.clicks) handleClick(click);
    input.clicks.length = 0;
    // Keys that act once per press are read here, once per frame — never
    // inside the fixed-step loop, where a slow frame would fire them twice
    // and toggle the survey straight back off again.
    if (keyPressed(input, KEY_SCAN)) {
      ensureAudio(game.audio);
      if (fireScan(game.scan, game.ship, game.world, game.resources, game.log, onScanFound)) {
        game.resources.scans += 1;
        playScan(game.audio);
      }
    }
    if (keyPressed(input, KEY_ACT)) actKey();
    if (keyPressed(input, KEY_PAUSE)) {
      game.screen = 'paused';
      setThrustSound(game.audio, false);
    } else {
      let left = dt;
      while (left > 0) {
        const stepDt = Math.min(STEP, left);
        step(stepDt);
        left -= stepDt;
        if (game.screen !== 'play') break;
      }
    }
  } else if (game.screen === 'paused') {
    if (keyPressed(input, KEY_PAUSE) || keyPressed(input, KEY_START)) game.screen = 'play';
  }
  renderer.draw(game);
  endFrame(input);
  exposeDebug();
}

let lastNow = 0;

/** The live state, for play-testing from the browser console. */
function exposeDebug() {
  window.__game = game;
  window.__kestrel = {
    screen: game.screen,
    time: Math.round(game.time * 10) / 10,
    fuel: Math.round(game.resources.fuel * 10) / 10,
    ore: game.resources.ore,
    data: game.resources.data,
    score: game.resources.score,
    surveyed: surveyedCount(game.world),
    ship: {
      x: Math.round(game.ship.x),
      y: Math.round(game.ship.y),
      speed: Math.round(Math.hypot(game.ship.vx, game.ship.vy)),
    },
    prompt: game.prompt,
  };
}

// ---- boot ----
if (shot) {
  // A staged scene for a screenshot: paint it twice and say it is ready.
  stageShot(game, shot);
  renderer.draw(game);
  renderer.draw(game);
  exposeDebug();
  window.__shotReady = true;
} else {
  addLog(game.log, 0, 'Starfall Survey — a survey run in the Vela Reach.', 'system');
  requestAnimationFrame((now) => {
    lastNow = now;
    requestAnimationFrame(frame);
  });
}
