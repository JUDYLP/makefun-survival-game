// The rules of Emberwild, with no drawing and no browser in it: the day and
// night cycle, hunger and cold, gathering, crafting, building, and the
// mirewolves that come at dark. step() advances one fixed step under a
// command ({mx, my, swingAt, eat}) and returns what happened as bit flags,
// so the caller can play sounds and announcements without the rules
// knowing about screens.
import { DAY, FIRE, PLAYER, WEATHER, WOLF, WORLD } from './config.js';
import { generateWorld, inPond, KIND_BUSH, KIND_ROCK, KIND_TREE, KIND_TUFT } from './world.js';
import { canAfford, payCost, recipeById } from './crafting.js';

export const EV_SWING = 1;
export const EV_CHOP = 2;
export const EV_GATHER = 4;
export const EV_HURT = 8;
export const EV_EAT = 16;
export const EV_CRAFT = 32;
export const EV_WOLF_DIE = 64;
export const EV_OVER = 128;
export const EV_DAWN = 256;
export const EV_NIGHTFALL = 512;
export const EV_BLOCKED = 1024;

/** How dark the world is at a time of day: 0 in full light, 1 at deep night. */
export function darknessAt(time) {
  if (time < DAY.duskStart) return 0;
  if (time < DAY.nightStart) return (time - DAY.duskStart) / (DAY.nightStart - DAY.duskStart);
  if (time < DAY.dawnStart) return 1;
  return 1 - (time - DAY.dawnStart) / (DAY.length - DAY.dawnStart);
}

export function phaseNameAt(time) {
  if (time < DAY.duskStart) return 'Day';
  if (time < DAY.nightStart) return 'Dusk';
  if (time < DAY.dawnStart) return 'Night';
  return 'Dawn';
}

function distance(ax, ay, bx, by) {
  const dx = ax - bx;
  const dy = ay - by;
  return Math.sqrt(dx * dx + dy * dy);
}

export function createSimulation(random) {
  const world = generateWorld(random);
  const player = {
    x: world.spawn.x, y: world.spawn.y,
    faceX: 0, faceY: 1,
    health: PLAYER.maxHealth, hunger: PLAYER.maxHunger,
    swingTimer: 0, hurtTimer: 0, dead: false,
  };
  const state = {
    tick: 0,
    time: 14, // mid-morning of the first day
    day: 1,
    weather: 'clear',
    player,
    inventory: { wood: 0, stone: 0, berry: 0, fiber: 0, stew: 0 },
    hasSpear: false,
    structures: [],
    wolves: [],
    drops: [],
    stats: { gathered: 0, built: 0, kills: 0, nights: 0 },
    message: 'Gather wood and stone before dark. The mirewolves hunt at night.',
    messageTimer: 7,
    gameOver: false,
    nightSpawned: false,
  };

  /** Light radius of a structure right now (rain shrinks a campfire's ring). */
  function lightRadiusOf(structure) {
    if (structure.kind === 'campfire') {
      return state.weather === 'rain' ? FIRE.campfireRainLight : FIRE.campfireLight;
    }
    if (structure.kind === 'torch') return FIRE.torchLight;
    return 0;
  }

  /** The lit structure whose ring covers (x, y), or null. */
  function fireCovering(x, y) {
    for (const structure of state.structures) {
      const radius = lightRadiusOf(structure);
      if (radius > 0 && distance(x, y, structure.x, structure.y) < radius) return structure;
    }
    return null;
  }

  function say(text, seconds = 3.4) {
    state.message = text;
    state.messageTimer = seconds;
  }

  function drop(item, x, y) {
    state.drops.push({ item, x: x + random.range(-16, 16), y: y + random.range(-10, 14) });
  }

  function fellResource(resource) {
    resource.alive = false;
    if (resource.kind === KIND_TREE) { drop('wood', resource.x, resource.y); drop('wood', resource.x, resource.y); drop('wood', resource.x, resource.y); }
    else if (resource.kind === KIND_ROCK) { drop('stone', resource.x, resource.y); drop('stone', resource.x, resource.y); drop('stone', resource.x, resource.y); }
    else if (resource.kind === KIND_TUFT) drop('fiber', resource.x, resource.y);
  }

  function swing(swingAt) {
    let events = EV_SWING;
    player.swingTimer = PLAYER.swingSeconds;
    const dx = swingAt.x - player.x;
    const dy = swingAt.y - player.y;
    const len = Math.sqrt(dx * dx + dy * dy) || 1;
    player.faceX = dx / len;
    player.faceY = dy / len;
    const damage = state.hasSpear ? PLAYER.spearDamage : PLAYER.fistDamage;
    const reach = PLAYER.swingRange + (state.hasSpear ? 10 : 0);

    // Wolves first: the thing trying to eat you outranks the tree.
    for (const wolf of state.wolves) {
      if (distance(player.x, player.y, wolf.x, wolf.y) < reach + WOLF.radius) {
        wolf.health -= damage;
        wolf.aggro = true;
        wolf.x += player.faceX * 22;
        wolf.y += player.faceY * 22;
        events |= EV_CHOP;
        if (wolf.health <= 0) {
          wolf.dead = true;
          state.stats.kills += 1;
          events |= EV_WOLF_DIE;
          say('Mirewolf down. The pack remembers, though.');
        }
        return events;
      }
    }
    // Then the nearest gatherable in reach.
    let best = null;
    let bestDist = Infinity;
    for (const resource of world.resources) {
      if (!resource.alive) continue;
      const d = distance(player.x, player.y, resource.x, resource.y);
      if (d < reach + 20 && d < bestDist) { best = resource; bestDist = d; }
    }
    if (best !== null) {
      events |= EV_CHOP;
      if (best.kind === KIND_BUSH) {
        if (best.berries > 0) {
          best.berries -= 1;
          state.inventory.berry += 1;
          state.stats.gathered += 1;
          events |= EV_GATHER;
          say('Picked a handful of bramble-berries. (Q eats one)');
        } else say('That bush is picked bare. It will fruit again in a while.');
      } else {
        best.health -= damage;
        if (best.health <= 0) {
          fellResource(best);
          events |= EV_GATHER;
        }
      }
    }
    return events;
  }

  function eat(kind) {
    if (kind === 'berry' && state.inventory.berry > 0) {
      state.inventory.berry -= 1;
      player.hunger = Math.min(PLAYER.maxHunger, player.hunger + PLAYER.eatBerryHunger);
      return EV_EAT;
    }
    if (kind === 'stew' && state.inventory.stew > 0) {
      state.inventory.stew -= 1;
      player.hunger = Math.min(PLAYER.maxHunger, player.hunger + PLAYER.eatStewHunger);
      player.health = Math.min(PLAYER.maxHealth, player.health + PLAYER.eatStewHealth);
      say('Warm stew. That will keep the night off a little longer.');
      return EV_EAT;
    }
    if (kind === 'berry') say('No berries. Bramble bushes carry the red ones.');
    return 0;
  }

  function spawnNightWolves() {
    const count = Math.min(WOLF.firstNight + (state.day - 1) * WOLF.extraPerNight, WOLF.maxAlive);
    for (let i = 0; i < count; i += 1) {
      const angle = random.range(0, Math.PI * 2);
      const dist = random.range(540, 720);
      const x = Math.min(WORLD.width - 40, Math.max(40, player.x + Math.cos(angle) * dist));
      const y = Math.min(WORLD.height - 40, Math.max(40, player.y + Math.sin(angle) * dist));
      if (inPond(world, x, y)) continue;
      state.wolves.push({ x, y, health: WOLF.health, biteTimer: 0, aggro: false, dead: false, prowl: random.range(0, Math.PI * 2) });
    }
    say(`Night ${state.day}. ${count} mirewolves are on your scent — stay in the firelight.`, 5);
  }

  function stepWolves(dt) {
    let events = 0;
    const cover = fireCovering(player.x, player.y);
    for (const wolf of state.wolves) {
      wolf.prowl += dt * 1.7;
      const d = distance(wolf.x, wolf.y, player.x, player.y);
      const hungry = wolf.aggro || d < WOLF.senseRange;
      let tx = player.x;
      let ty = player.y;
      if (!hungry) { tx = wolf.x + Math.cos(wolf.prowl) * 30; ty = wolf.y + Math.sin(wolf.prowl) * 30; }
      // A wolf will not cross into a fire ring the player is sheltering in:
      // it paces the edge of the light instead, waiting for hunger or dawn.
      if (cover !== null) {
        const ring = lightRadiusOf(cover) + 26;
        const dc = distance(tx, ty, cover.x, cover.y);
        if (dc < ring) {
          const s = ring / (dc || 1);
          tx = cover.x + (tx - cover.x) * s;
          ty = cover.y + (ty - cover.y) * s;
        }
      }
      const dx = tx - wolf.x;
      const dy = ty - wolf.y;
      const len = Math.sqrt(dx * dx + dy * dy);
      if (len > 4) {
        const speed = hungry ? WOLF.speed : WOLF.speed * 0.4;
        wolf.x += (dx / len) * speed * dt;
        wolf.y += (dy / len) * speed * dt;
      }
      // Walls stop wolves cold.
      for (const structure of state.structures) {
        if (structure.kind !== 'wall') continue;
        const wd = distance(wolf.x, wolf.y, structure.x, structure.y);
        if (wd < 34 && wd > 0) {
          wolf.x = structure.x + ((wolf.x - structure.x) / wd) * 34;
          wolf.y = structure.y + ((wolf.y - structure.y) / wd) * 34;
        }
      }
      if (wolf.biteTimer > 0) wolf.biteTimer -= dt;
      if (!player.dead && d < WOLF.biteRange && wolf.biteTimer <= 0 && cover === null) {
        wolf.biteTimer = WOLF.biteSeconds;
        player.health -= WOLF.biteDamage;
        player.hurtTimer = 0.35;
        events |= EV_HURT;
        say('The mirewolf tears at you! Fight (click) or reach firelight!');
      }
    }
    state.wolves = state.wolves.filter((wolf) => !wolf.dead);
    return events;
  }

  /** One fixed step under `cmd` = {mx, my, swingAt|null, eat|null}. */
  function step(dt, cmd) {
    let events = 0;
    state.tick += 1;
    if (state.messageTimer > 0) state.messageTimer -= dt;
    if (player.swingTimer > 0) player.swingTimer -= dt;
    if (player.hurtTimer > 0) player.hurtTimer -= dt;
    if (state.gameOver) return events;

    // The clock.
    const before = state.time;
    state.time += dt;
    if (before < DAY.nightStart && state.time >= DAY.nightStart && !state.nightSpawned) {
      state.nightSpawned = true;
      spawnNightWolves();
      events |= EV_NIGHTFALL;
    }
    if (state.time >= DAY.length) {
      state.time -= DAY.length;
      state.day += 1;
      state.stats.nights += 1;
      state.nightSpawned = false;
      state.weather = random.chance(WEATHER.rainChance) ? 'rain' : 'clear';
      events |= EV_DAWN;
      say(state.weather === 'rain'
        ? `You survived night ${state.stats.nights}. Rain today — fires burn small.`
        : `You survived night ${state.stats.nights}. A new day: gather, build, be ready.`, 5);
    }

    // Movement, with the pond and the world edge saying no.
    const moveLen = Math.sqrt(cmd.mx * cmd.mx + cmd.my * cmd.my);
    if (moveLen > 0) {
      const nx = player.x + (cmd.mx / (moveLen || 1)) * PLAYER.speed * dt;
      const ny = player.y + (cmd.my / (moveLen || 1)) * PLAYER.speed * dt;
      if (!inPond(world, nx, player.y, -6)) player.x = Math.min(WORLD.width - 24, Math.max(24, nx));
      if (!inPond(world, player.x, ny, -6)) player.y = Math.min(WORLD.height - 24, Math.max(24, ny));
      player.faceX = cmd.mx / (moveLen || 1);
      player.faceY = cmd.my / (moveLen || 1);
    }
    // Trees and boulders are solid.
    for (const resource of world.resources) {
      if (!resource.alive || (resource.kind !== KIND_TREE && resource.kind !== KIND_ROCK)) continue;
      const d = distance(player.x, player.y, resource.x, resource.y);
      const min = PLAYER.radius + 15;
      if (d < min && d > 0) {
        player.x = resource.x + ((player.x - resource.x) / d) * min;
        player.y = resource.y + ((player.y - resource.y) / d) * min;
      }
    }

    if (cmd.swingAt && player.swingTimer <= 0) events |= swing(cmd.swingAt);
    if (cmd.eat) events |= eat(cmd.eat);

    // Pick up whatever your boots brush past.
    for (const item of state.drops) {
      if (!item.taken && distance(player.x, player.y, item.x, item.y) < 26) {
        item.taken = true;
        state.inventory[item.item] += 1;
        state.stats.gathered += 1;
        events |= EV_GATHER;
      }
    }
    state.drops = state.drops.filter((item) => !item.taken);

    // Berry bushes fruit again with time.
    for (const resource of world.resources) {
      if (resource.kind !== KIND_BUSH || !resource.alive) continue;
      if (resource.berries < 3) {
        resource.regrowTimer += dt;
        if (resource.regrowTimer > 45) { resource.regrowTimer = 0; resource.berries += 1; }
      }
    }

    events |= stepWolves(dt);

    // Hunger, cold, and a full belly's slow mending.
    player.hunger = Math.max(0, player.hunger - (dt * PLAYER.maxHunger) / PLAYER.hungerSeconds);
    const darkness = darknessAt(state.time);
    if (darkness > 0.6 && fireCovering(player.x, player.y) === null) {
      player.health -= PLAYER.coldDamage * dt;
      if (state.tick % 600 === 0) say('The cold is eating you. Get inside a ring of firelight.');
    }
    if (player.hunger <= 0) player.health -= PLAYER.starveDamage * dt;
    else if (player.hunger > 55 && player.health > 0) {
      player.health = Math.min(PLAYER.maxHealth, player.health + 1.1 * dt);
    }

    if (player.health <= 0 && !player.dead) {
      player.health = 0;
      player.dead = true;
      state.gameOver = true;
      events |= EV_OVER;
    }
    return events;
  }

  /** Place a campfire, wall or torch at (x, y). Pays the recipe unless free. */
  function tryPlace(id, x, y, free = false) {
    const recipe = recipeById(id);
    if (recipe === null || !recipe.placed) return false;
    if (!free && !canAfford(state.inventory, recipe)) { say(`Not enough for a ${recipe.name.toLowerCase()}.`); return false; }
    if (inPond(world, x, y, 6)) { say('Nothing stands in the pond.'); return false; }
    for (const structure of state.structures) {
      if (distance(x, y, structure.x, structure.y) < 36) { say('Too close to what is already built.'); return false; }
    }
    if (!free) payCost(state.inventory, recipe);
    state.structures.push({ kind: id, x, y, health: FIRE.wallHealth, flicker: random.range(0, Math.PI * 2) });
    state.stats.built += 1;
    say(`${recipe.name} built.`);
    return true;
  }

  /** Craft a spear or cook a stew where you stand. */
  function craftInstant(id) {
    const recipe = recipeById(id);
    if (recipe === null || recipe.placed) return false;
    if (id === 'spear' && state.hasSpear) { say('You already carry a flint spear.'); return false; }
    if (!canAfford(state.inventory, recipe)) { say(`Not enough for ${recipe.name.toLowerCase()}.`); return false; }
    if (recipe.needsFire) {
      let nearFire = false;
      for (const structure of state.structures) {
        if (structure.kind === 'campfire' && distance(player.x, player.y, structure.x, structure.y) < 130) nearFire = true;
      }
      if (!nearFire) { say('Stew needs a campfire. Build one and stand close.'); return false; }
    }
    payCost(state.inventory, recipe);
    if (id === 'spear') { state.hasSpear = true; say('Flint spear in hand. Wolves beware.'); }
    if (id === 'stew') { state.inventory.stew += 1; say('A pot of berry stew, ready in your pack. (R eats it)'); }
    return true;
  }

  /** The run's score: nights weigh most, then kills, building and gathering. */
  function score() {
    return state.stats.nights * 100 + state.stats.kills * 15 + state.stats.built * 10 + state.stats.gathered * 2;
  }

  return {
    state, world, step, tryPlace, craftInstant, score,
    fireCovering, lightRadiusOf,
    // Staging helpers, used by the screenshot scenes (and fair game in play):
    setTime(t) { state.time = t; if (t >= DAY.nightStart) state.nightSpawned = true; },
    give(item, n) { state.inventory[item] = (state.inventory[item] ?? 0) + n; },
    spawnWolfAt(x, y) {
      state.wolves.push({ x, y, health: WOLF.health, biteTimer: 0, aggro: true, dead: false, prowl: 0 });
    },
  };
}
