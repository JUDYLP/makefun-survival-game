// World generation: one seeded valley of grass, a pond, and everything the
// survivor can gather from — pine trees, boulders, bramble-berry bushes and
// reed tufts. Pure data, no drawing and no browser: the same seed grows the
// same valley every time.
import { RESOURCE, WORLD } from './config.js';

export const KIND_TREE = 'tree';
export const KIND_ROCK = 'rock';
export const KIND_BUSH = 'bush';
export const KIND_TUFT = 'tuft';

const COUNTS = { tree: 64, rock: 30, bush: 26, tuft: 44 };
const MIN_GAP = 58;

function farFrom(list, x, y, gap) {
  for (const item of list) {
    const dx = item.x - x;
    const dy = item.y - y;
    if (dx * dx + dy * dy < gap * gap) return false;
  }
  return true;
}

export function generateWorld(random) {
  // The pond sits off-centre so the spawn clearing stays dry and buildable.
  const pond = { x: WORLD.width * 0.68, y: WORLD.height * 0.3, radius: 235 };
  const spawn = { x: WORLD.width / 2, y: WORLD.height / 2 };
  const resources = [];

  function scatter(kind, count, health) {
    let placed = 0;
    let guard = 0;
    while (placed < count && guard < count * 60) {
      guard += 1;
      const x = random.range(70, WORLD.width - 70);
      const y = random.range(70, WORLD.height - 70);
      const dxp = x - pond.x;
      const dyp = y - pond.y;
      if (dxp * dxp + dyp * dyp < (pond.radius + 46) ** 2) continue;
      const dxs = x - spawn.x;
      const dys = y - spawn.y;
      if (dxs * dxs + dys * dys < 120 ** 2) continue;
      if (!farFrom(resources, x, y, MIN_GAP)) continue;
      resources.push({
        kind, x, y, health, maxHealth: health, alive: true,
        berries: kind === KIND_BUSH ? RESOURCE.bushBerries : 0,
        regrowTimer: 0, sway: random.range(0, Math.PI * 2),
      });
      placed += 1;
    }
  }

  scatter(KIND_TREE, COUNTS.tree, RESOURCE.treeHealth);
  scatter(KIND_ROCK, COUNTS.rock, RESOURCE.rockHealth);
  scatter(KIND_BUSH, COUNTS.bush, 1);
  scatter(KIND_TUFT, COUNTS.tuft, RESOURCE.tuftHealth);

  return { pond, spawn, resources };
}

/** True when a point is in the pond (nothing walks or is built there). */
export function inPond(world, x, y, pad = 0) {
  const dx = x - world.pond.x;
  const dy = y - world.pond.y;
  return dx * dx + dy * dy < (world.pond.radius + pad) ** 2;
}
