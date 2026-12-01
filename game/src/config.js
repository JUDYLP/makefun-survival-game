// Emberwild tuning: every number and colour the game runs on, in one place.
// The view is a fixed 1280x720 logical field; the world is bigger than the
// view and the camera follows the survivor through it.

export const VIEW = { width: 1280, height: 720 };

/** The simulation's fixed step, in seconds: 60 updates a second at any refresh rate. */
export const STEP = 1 / 60;

export const WORLD = { width: 2560, height: 1920, tile: 64 };

/** One full day, in seconds, split into daylight, dusk, night and dawn. */
export const DAY = { length: 170, duskStart: 78, nightStart: 96, dawnStart: 152 };

export const PLAYER = {
  radius: 15,
  speed: 178,
  maxHealth: 100,
  maxHunger: 100,
  hungerSeconds: 260, // a full belly lasts this long
  starveDamage: 2.2, // health per second at zero hunger
  coldDamage: 1.6, // health per second in night cold, away from firelight
  swingSeconds: 0.34,
  swingRange: 52,
  fistDamage: 1,
  spearDamage: 3,
  eatBerryHunger: 20,
  eatStewHunger: 58,
  eatStewHealth: 12,
};

export const WOLF = {
  radius: 16,
  health: 6,
  speed: 128,
  biteDamage: 9,
  biteSeconds: 0.95,
  biteRange: 34,
  senseRange: 460,
  fireFearRange: 185, // wolves will not cross this ring around a lit fire
  firstNight: 2,
  extraPerNight: 1,
  maxAlive: 7,
};

export const RESOURCE = {
  treeHealth: 3,
  rockHealth: 4,
  tuftHealth: 1,
  bushBerries: 3,
  bushRegrowSeconds: 45,
};

export const FIRE = {
  campfireLight: 190,
  campfireRainLight: 130,
  torchLight: 118,
  carriedLight: 74,
  wallHealth: 30,
};

export const WEATHER = { rainChance: 0.38 };

export const PALETTE = {
  grassA: '#4d7c3a',
  grassB: '#457136',
  grassDry: '#5d8140',
  pond: '#2e5f74',
  pondEdge: '#3d748c',
  dirt: '#6d5836',
  trunk: '#5b4028',
  canopy: '#2f6126',
  canopyLight: '#3a7530',
  rock: '#8d9299',
  rockDark: '#6d7278',
  berry: '#c9403d',
  bush: '#38662c',
  tuft: '#7fae4e',
  player: '#e8b34b',
  playerTrim: '#7a4a21',
  wolf: '#3c4148',
  wolfEye: '#e5534b',
  fireCore: '#ffd23e',
  fireEdge: '#e2701d',
  wood: '#9a6a38',
  stone: '#a7adb5',
  fiber: '#c9d66b',
  panel: 'rgba(16,20,14,0.82)',
  panelEdge: '#c9a86a',
  text: '#f2ecd9',
  muted: '#b9bfa8',
  health: '#d94f3d',
  hunger: '#e8a33d',
  night: '#0a1026',
};

export const FONT = 'system-ui, -apple-system, "Segoe UI", sans-serif';

/** Where the best run is kept between visits (this browser only). */
export const BEST_KEY = 'emberwild.best';
