// The screenshot scenes behind ?shot=day|night|craft|end. Each one builds a
// real moment of play with the simulation's own rules and staging helpers —
// a morning camp already built, a night with the pack pacing the firelight,
// the crafting panel open, and the run the valley won — then the renderer
// paints it exactly as it paints live play. Fixed seeds, fixed frames.
import { SCREEN_OVER, SCREEN_PLAY } from './render.js';

const IDLE = { mx: 0, my: 0, swingAt: null, eat: null };

function stepSeconds(sim, seconds) {
  const steps = Math.round(seconds * 60);
  for (let i = 0; i < steps; i += 1) sim.step(1 / 60, IDLE);
}

function buildCamp(sim) {
  const { x, y } = sim.state.player;
  sim.tryPlace('campfire', x + 74, y + 26, true);
  sim.tryPlace('wall', x - 96, y - 52, true);
  sim.tryPlace('wall', x - 96, y + 6, true);
  sim.tryPlace('torch', x + 128, y - 84, true);
}

function stockPack(sim) {
  sim.give('wood', 6);
  sim.give('stone', 4);
  sim.give('berry', 3);
  sim.give('fiber', 2);
}

/** Set the simulation to the named scene and return what the renderer needs over it. */
export function stageShot(name, sim) {
  const state = sim.state;
  if (name === 'night') {
    stockPack(sim);
    sim.give('stew', 1);
    buildCamp(sim);
    state.hasSpear = true;
    state.player.health = 74;
    state.player.hunger = 43;
    state.stats.gathered = 23;
    state.stats.built = 4;
    sim.setTime(104); // deep night
    sim.spawnWolfAt(state.player.x + 268, state.player.y - 96);
    sim.spawnWolfAt(state.player.x - 252, state.player.y + 132);
    sim.spawnWolfAt(state.player.x + 60, state.player.y + 262);
    stepSeconds(sim, 2.5); // the pack closes in and paces the light's edge
    state.message = 'The mirewolves pace the firelight. They will not cross it.';
    state.messageTimer = 99;
    return { screen: SCREEN_PLAY, craftPanelOpen: false, selection: null };
  }
  if (name === 'craft') {
    stockPack(sim);
    sim.give('wood', 5);
    sim.give('berry', 2);
    buildCamp(sim);
    state.stats.gathered = 17;
    state.stats.built = 4;
    sim.setTime(34);
    state.messageTimer = 0;
    return { screen: SCREEN_PLAY, craftPanelOpen: true, selection: null };
  }
  if (name === 'end') {
    stockPack(sim);
    buildCamp(sim);
    sim.setTime(118);
    state.day = 3;
    state.messageTimer = 0;
    state.stats.nights = 2;
    state.stats.kills = 3;
    state.stats.gathered = 41;
    state.stats.built = 5;
    state.player.health = 0;
    state.player.hunger = 12;
    state.player.dead = true;
    state.gameOver = true;
    return { screen: SCREEN_OVER, craftPanelOpen: false, selection: null };
  }
  // 'day', the cover: a first morning, camp already raised, pack half full.
  stockPack(sim);
  buildCamp(sim);
  state.hasSpear = false;
  state.player.hunger = 82;
  state.stats.gathered = 11;
  state.stats.built = 4;
  sim.setTime(26);
  stepSeconds(sim, 1.2);
  state.message = 'Camp raised by morning. Gather more before dusk — and eat.';
  state.messageTimer = 99;
  return { screen: SCREEN_PLAY, craftPanelOpen: false, selection: null };
}
