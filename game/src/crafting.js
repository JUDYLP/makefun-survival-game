// The recipe book: what gathered things become. Gathering leads to crafting
// and crafting answers a danger — a campfire keeps the cold and the wolves
// off, a spear turns a mauling into a fight, a stew turns two berries into
// a meal that also mends.

export const ITEM_WOOD = 'wood';
export const ITEM_STONE = 'stone';
export const ITEM_BERRY = 'berry';
export const ITEM_FIBER = 'fiber';
export const ITEM_STEW = 'stew';

export const ITEM_NAMES = {
  wood: 'Wood', stone: 'Stone', berry: 'Berries', fiber: 'Fiber', stew: 'Berry stew',
};

/** Placed in the world with the mouse once chosen from the build bar. */
export const RECIPE_CAMPFIRE = {
  id: 'campfire', key: '1', name: 'Campfire', placed: true,
  cost: { wood: 3, stone: 2 },
  blurb: 'Light, warmth, cooking. Wolves keep out of its ring.',
};
export const RECIPE_WALL = {
  id: 'wall', key: '2', name: 'Palisade wall', placed: true,
  cost: { wood: 4 },
  blurb: 'A wolf-proof fence piece. Build a ring before dark.',
};
export const RECIPE_TORCH = {
  id: 'torch', key: '3', name: 'Torch post', placed: true,
  cost: { wood: 2, fiber: 1 },
  blurb: 'A standing flame: a smaller safe ring of light.',
};
/** Made on the spot, no placement. */
export const RECIPE_SPEAR = {
  id: 'spear', key: '4', name: 'Flint spear', placed: false,
  cost: { wood: 3, stone: 2, fiber: 1 },
  blurb: 'Swings hit three times harder, a little further.',
};
export const RECIPE_STEW = {
  id: 'stew', key: '5', name: 'Cook berry stew', placed: false, needsFire: true,
  cost: { berry: 2 },
  blurb: 'At a campfire: a meal that fills you and mends you.',
};

export const RECIPES = [RECIPE_CAMPFIRE, RECIPE_WALL, RECIPE_TORCH, RECIPE_SPEAR, RECIPE_STEW];

export function recipeById(id) {
  for (const recipe of RECIPES) if (recipe.id === id) return recipe;
  return null;
}

/** True when the inventory holds every cost of the recipe. */
export function canAfford(inventory, recipe) {
  for (const item of Object.keys(recipe.cost)) {
    if ((inventory[item] ?? 0) < recipe.cost[item]) return false;
  }
  return true;
}

/** Take the recipe's cost out of the inventory (call canAfford first). */
export function payCost(inventory, recipe) {
  for (const item of Object.keys(recipe.cost)) inventory[item] -= recipe.cost[item];
}

/** "3 wood · 2 stone" for HUD lines. */
export function costText(recipe) {
  return Object.keys(recipe.cost)
    .map((item) => `${recipe.cost[item]} ${ITEM_NAMES[item].toLowerCase()}`)
    .join(' · ');
}
