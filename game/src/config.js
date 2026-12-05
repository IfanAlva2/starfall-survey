// Starfall Survey — the fixed shape of the Halcyon Deep.
// Every number that tunes the game lives here: the view, the ship's handling,
// the eight worlds, the two stations and the three anomalies. Nothing in this
// file changes at run time; world.js adds the run-time state on top of it.

export const VIEW_W = 1280;
export const VIEW_H = 720;

// The system is a square of space; the star sits in its middle.
export const WORLD_SIZE = 6400;
export const WORLD_CENTER = WORLD_SIZE / 2;

// How the Vesper flies. Thrust burns fuel; drift is free but keeps going.
export const SHIP = {
  accel: 300, // world units per second squared while thrusting
  maxSpeed: 560, // world units per second
  drag: 0.22, // per second, gentle so drift is visible
  turnRate: 7.5, // radians per second toward the thrust direction
  radius: 16, // collision / docking radius
  drawScale: 2.6, // VISUAL ONLY: how large the ship is drawn, relative to the
  // world zoom. At the cover's zoom a world-scale hull is a speck, so the
  // Vesper is painted larger than she collides. Physics, collision,
  // docking, scan and survey ranges all still use the world-scale numbers.
  fuelMax: 100,
  fuelBurn: 2.4, // per second of thrust
  fuelWarn: 22, // below this the fuel gauge turns red and the alarm sounds
  scanCost: 2, // fuel per scan pulse
  scanRange: 430, // a scan reaches this far
  scanCooldown: 1.1, // seconds between scans
  surveyRange: 150, // must be this close to survey a planet
  surveyTime: 1.6, // seconds of holding position to finish a survey
  dockRange: 130, // must be this close to Hearthgate to dock
  strandedGrace: 6, // seconds adrift on empty fuel before the run ends
};

// The eight worlds of the Halcyon Deep. Positions are fixed so the map reads the
// same every run; ore and data are what a survey of each world is worth.
// Far worlds pay more — the map rewards going further.
// `surface` names how the world is painted: each world reads as a place,
// not a ball of colour (see drawPlanetSurface in render.js).
export const PLANETS = [
  {
    id: 'aurel', name: 'Aurel', kind: 'desert world',
    color: '#e8b34b', dark: '#8a5a1d', radius: 68,
    x: 2620, y: 2180, ore: 8, data: 6, surface: 'desert',
    blurb: 'Dune seas and buried riverbeds. A good first survey.',
    bands: true, moons: 0, rings: false,
  },
  {
    id: 'brine', name: 'Brine', kind: 'ocean world',
    color: '#3fb8a6', dark: '#155e52', radius: 84,
    x: 3840, y: 2380, ore: 7, data: 9, surface: 'ocean',
    blurb: 'One endless ocean. Something glints below the shallows.',
    bands: false, moons: 1, rings: false,
  },
  {
    id: 'cinder', name: 'Cinder', kind: 'volcanic world',
    color: '#e0583a', dark: '#6e1f10', radius: 64,
    x: 4320, y: 3120, ore: 14, data: 7, surface: 'lava',
    blurb: 'Fresh lava flows, rich in heavy metals. Hot work.',
    bands: false, moons: 0, rings: false,
  },
  {
    id: 'frostfall', name: 'Frostfall', kind: 'ice world',
    color: '#cfe6f2', dark: '#5d7d94', radius: 74,
    x: 2880, y: 3840, ore: 9, data: 11, surface: 'ice',
    blurb: 'Glaciers over a dark sea. Ice cores hold old weather.',
    bands: true, moons: 1, rings: false,
  },
  {
    id: 'verdant', name: 'Verdant', kind: 'jungle world',
    color: '#6fbf4a', dark: '#2c5e1e', radius: 80,
    x: 2080, y: 3300, ore: 10, data: 13, surface: 'jungle',
    blurb: 'Canopy from pole to pole. The biosphere talks back.',
    bands: false, moons: 2, rings: false,
  },
  {
    id: 'umbra', name: 'Umbra', kind: 'ringed giant',
    color: '#8a6fd6', dark: '#3d2a6e', radius: 128,
    x: 4340, y: 4240, ore: 16, data: 14, surface: 'gas',
    blurb: 'A gas giant wearing a ring of captured moons.',
    bands: true, moons: 0, rings: true,
  },
  {
    id: 'zephyr', name: 'Zephyr', kind: 'storm world',
    color: '#b678e0', dark: '#5a2d80', radius: 70,
    x: 1980, y: 4320, ore: 12, data: 16, surface: 'storm',
    blurb: 'Storms that never stop. The lightning writes patterns.',
    bands: true, moons: 0, rings: false,
  },
  {
    id: 'hollow', name: 'Hollow', kind: 'cratered world',
    color: '#9aa3ad', dark: '#4c545e', radius: 60,
    x: 3420, y: 4820, ore: 20, data: 18, surface: 'cratered',
    blurb: 'The farthest world. Old impacts, older metals.',
    bands: false, moons: 0, rings: false,
  },
];

// Where the run starts and ends, and the wreck worth a detour.
export const STATIONS = [
  {
    id: 'hearthgate', name: 'Hearthgate Station', kind: 'home station',
    color: '#ffd27a', x: 3200, y: 2620,
    blurb: 'Home. Dock here to refuel — and to finish the run.',
  },
  {
    id: 'meridian', name: 'SS Meridian', kind: 'derelict',
    color: '#c9d4de', x: 4720, y: 1780,
    blurb: 'A freighter, silent for decades. Her holds are open.',
  },
];

// Three things a scan can find that change the next move.
export const ANOMALIES = [
  {
    id: 'cache', name: 'Fuel Cache', kind: 'cache',
    color: '#ffd27a', x: 4660, y: 1960, radius: 90,
    blurb: 'A jettisoned fuel pod from the Meridian. Free fuel.',
  },
  {
    id: 'beacon', name: 'Relic Beacon', kind: 'relic',
    color: '#7fe0ff', x: 1500, y: 2600, radius: 90,
    blurb: 'An old beacon, still answering. Its data is priceless.',
  },
  {
    id: 'storm', name: 'Ion Storm', kind: 'storm',
    color: '#c07fff', x: 3620, y: 3820, radius: 270,
    blurb: 'Charged clouds that drink fuel. Fly around, not through.',
  },
];

// The fiction's palette: deep space, warm gold, survey cyan.
export const COLORS = {
  spaceTop: '#070a18',
  spaceBottom: '#0d1230',
  nebulaA: 'rgba(124, 92, 220, 0.20)',
  nebulaB: 'rgba(46, 160, 170, 0.16)',
  nebulaC: 'rgba(220, 120, 80, 0.10)',
  star: '#fff3c4',
  starGlow: 'rgba(255, 214, 120, 0.55)',
  hudPanel: 'rgba(8, 14, 30, 0.78)',
  hudEdge: 'rgba(127, 224, 255, 0.35)',
  hudText: '#d9ecf5',
  hudDim: '#8fa8ba',
  accent: '#7fe0ff',
  gold: '#ffd27a',
  good: '#7fe0a8',
  warn: '#ff9d5c',
  bad: '#ff6b6b',
  waypoint: '#ffd27a',
};
