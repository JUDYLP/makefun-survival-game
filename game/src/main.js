// Boot and the one loop: input is read every frame, the simulation advances
// in fixed 1/60 s steps, and the renderer paints what is there. The game
// moves between title, play, paused and game over. This file translates
// keyboard and mouse into the simulation's commands — movement, swings
// toward the cursor, eating, choosing and placing buildings — and turns
// the simulation's event flags into sounds and announcements.
//
// ?seed=N fixes the valley. ?shot=day|night|craft|end (with &seed=N) stages
// that scene instead of running the loop, paints it twice and sets
// window.__shotReady for a screenshot.
import { BEST_KEY, STEP } from './config.js';
import { createRandom } from './random.js';
import {
  createSimulation, EV_CHOP, EV_CRAFT, EV_DAWN, EV_EAT, EV_GATHER, EV_HURT,
  EV_NIGHTFALL, EV_OVER, EV_SWING, EV_WOLF_DIE,
} from './simulation.js';
import { createInput } from './input.js';
import { cameraFor, createRenderer, SCREEN_OVER, SCREEN_PAUSED, SCREEN_PLAY, SCREEN_TITLE } from './render.js';
import { recipeById } from './crafting.js';
import { createAudio } from './audio.js';
import { stageShot } from './shots.js';

/** The longest frame the loop catches up on; a longer stall is dropped, not replayed. */
const MAX_FRAME = 0.25;

const params = new URLSearchParams(window.location.search);
const shot = params.get('shot');
const seedParam = Number.parseInt(params.get('seed') ?? '', 10);
const baseSeed = Number.isInteger(seedParam) ? seedParam : Math.floor(Math.random() * 4294967296);

const canvas = document.getElementById('game');
const status = document.getElementById('status');
const renderer = createRenderer(canvas);
const audio = createAudio();

/** A fresh simulation with the renderer's world views attached to its state. */
function newSimulation(seed) {
  const sim = createSimulation(createRandom(seed));
  sim.state.pond = sim.world.pond;
  sim.state.spawn = sim.world.spawn;
  sim.state.resourcesSorted = [...sim.world.resources].sort((a, b) => a.y - b.y);
  return sim;
}

function readBest() {
  try {
    return Number.parseInt(window.localStorage.getItem(BEST_KEY) ?? '0', 10) || 0;
  } catch {
    return 0;
  }
}

function saveBest(value) {
  try {
    window.localStorage.setItem(BEST_KEY, String(value));
  } catch {
    // Storage can be off (private windows): the best score then lasts this visit only.
  }
}

function runShot(name) {
  const sim = newSimulation(baseSeed);
  const scene = stageShot(name, sim);
  let painted = 0;
  function paint() {
    renderer.draw(sim.state, {
      screen: scene.screen, best: sim.score(), score: sim.score(),
      selection: scene.selection, mouseWorld: null,
      craftPanelOpen: scene.craftPanelOpen, world: sim.world,
    });
    painted += 1;
    if (painted < 3) requestAnimationFrame(paint);
    else window.__shotReady = true;
  }
  requestAnimationFrame(paint);
}

function runGame() {
  const input = createInput(canvas);
  let sim = newSimulation(baseSeed);
  let runSeed = baseSeed;
  let screen = SCREEN_TITLE;
  let best = readBest();
  let selection = null; // a recipe id being placed, or null
  let craftPanelOpen = false;
  let accumulator = 0;
  let last = performance.now();

  function announce(message) {
    status.textContent = message;
  }

  function startRun() {
    runSeed += 1;
    sim = newSimulation(runSeed);
    selection = null;
    craftPanelOpen = false;
    screen = SCREEN_PLAY;
    announce('A new run. Gather by day; be inside firelight by night.');
  }

  function mouseWorld() {
    const cam = cameraFor(sim.state);
    return { x: input.mouse.x + cam.x, y: input.mouse.y + cam.y };
  }

  /** The point a swing should aim at: the cursor, or straight ahead for keys. */
  function swingTarget() {
    return mouseWorld();
  }

  function nearestResourcePoint() {
    const player = sim.state.player;
    let bestRes = null;
    let bestDist = 110;
    for (const resource of sim.world.resources) {
      if (!resource.alive) continue;
      const d = Math.hypot(resource.x - player.x, resource.y - player.y);
      if (d < bestDist) { bestDist = d; bestRes = resource; }
    }
    if (bestRes !== null) return { x: bestRes.x, y: bestRes.y };
    return { x: player.x + player.faceX * 40, y: player.y + player.faceY * 40 };
  }

  function chooseRecipe(code) {
    const digit = code.startsWith('Digit') ? code.slice(5) : null;
    if (digit === null) return;
    for (const recipeId of ['campfire', 'wall', 'torch', 'spear', 'stew']) {
      const recipe = recipeById(recipeId);
      if (recipe.key !== digit) continue;
      if (recipe.placed) {
        selection = selection === recipe.id ? null : recipe.id;
        if (selection) announce(`Placing ${recipe.name}. Click in the world to build.`);
      } else if (sim.craftInstant(recipe.id)) {
        audio.play('craft');
      } else {
        audio.play('blocked');
      }
    }
  }

  function handleKeys() {
    for (const code of input.takePressed()) {
      if (screen === SCREEN_TITLE && (code === 'Space' || code === 'Enter')) { audio.unlock(); startRun(); }
      else if (screen === SCREEN_OVER && (code === 'Space' || code === 'Enter')) { audio.unlock(); startRun(); }
      else if (code === 'KeyP' || (code === 'Escape' && selection === null && screen !== SCREEN_TITLE)) {
        if (screen === SCREEN_PLAY) { screen = SCREEN_PAUSED; announce('Paused.'); }
        else if (screen === SCREEN_PAUSED) { screen = SCREEN_PLAY; announce('Playing.'); }
      } else if (screen !== SCREEN_PLAY) continue;
      else if (code === 'Escape') selection = null;
      else if (code === 'KeyC' || code === 'Tab') craftPanelOpen = !craftPanelOpen;
      else if (code.startsWith('Digit')) chooseRecipe(code);
    }
  }

  function buildCommand() {
    const { mx, my } = input.moveVector();
    const cmd = { mx, my, swingAt: null, eat: null };
    const clicks = input.takeClicks();
    const rightClicks = input.takeRightClicks();
    if (rightClicks > 0) selection = null;
    if (clicks > 0) {
      audio.unlock();
      if (selection !== null) {
        const at = mouseWorld();
        if (sim.tryPlace(selection, at.x, at.y)) {
          audio.play('craft');
          selection = null;
        } else audio.play('blocked');
      } else {
        cmd.swingAt = swingTarget();
      }
    }
    // Keys pressed this frame ride along as one-shot commands.
    for (const code of pendingKeys) {
      if (code === 'KeyE') cmd.swingAt = nearestResourcePoint();
      else if (code === 'Space' || code === 'KeyJ') {
        const player = sim.state.player;
        cmd.swingAt = { x: player.x + player.faceX * 44, y: player.y + player.faceY * 44 };
      } else if (code === 'KeyQ') cmd.eat = 'berry';
      else if (code === 'KeyR') cmd.eat = 'stew';
    }
    pendingKeys = [];
    return cmd;
  }

  let pendingKeys = [];
  const rawTake = input.takePressed.bind(input);
  input.takePressed = () => {
    const taken = rawTake();
    pendingKeys = taken.filter((code) => ['KeyE', 'Space', 'KeyJ', 'KeyQ', 'KeyR'].includes(code));
    return taken;
  };

  function react(events) {
    if (events & EV_SWING) audio.play('swing');
    if (events & EV_CHOP) audio.play('chop');
    if (events & EV_GATHER) audio.play('gather');
    if (events & EV_EAT) audio.play('eat');
    if (events & EV_HURT) { audio.play('hurt'); announce('A mirewolf bites you!'); }
    if (events & EV_WOLF_DIE) audio.play('wolfDie');
    if (events & EV_NIGHTFALL) { audio.play('nightfall'); announce('Night falls. The mirewolves are hunting.'); }
    if (events & EV_DAWN) { audio.play('dawn'); announce(`Dawn. You survived ${sim.state.stats.nights} night(s).`); }
    if (events & EV_OVER) {
      screen = SCREEN_OVER;
      const score = sim.score();
      if (score > best) { best = score; saveBest(best); }
      announce(`Game over. Score ${score}. Best ${best}.`);
    }
  }

  function frame(now) {
    requestAnimationFrame(frame);
    accumulator += Math.min((now - last) / 1000, MAX_FRAME);
    last = now;
    handleKeys();
    if (screen === SCREEN_PLAY) {
      const cmd = buildCommand();
      while (accumulator >= STEP && screen === SCREEN_PLAY) {
        react(sim.step(STEP, cmd));
        accumulator -= STEP;
        cmd.swingAt = null; // a click is one swing, not one per caught-up step
        cmd.eat = null;
      }
    } else {
      accumulator = 0;
      input.takeClicks();
      input.takeRightClicks();
      if (screen === SCREEN_TITLE) {
        // The title idles over a living valley: time passes, nothing hunts.
        sim.step(STEP, { mx: 0, my: 0, swingAt: null, eat: null });
      }
    }
    renderer.draw(sim.state, {
      screen, best, score: sim.score(), selection,
      mouseWorld: screen === SCREEN_PLAY ? mouseWorld() : null,
      craftPanelOpen, world: sim.world,
    });
  }

  document.addEventListener('visibilitychange', () => {
    if (document.hidden && screen === SCREEN_PLAY) {
      screen = SCREEN_PAUSED;
      announce('Paused.');
    }
  });
  canvas.addEventListener('pointerdown', () => {
    audio.unlock();
    if (screen === SCREEN_TITLE || screen === SCREEN_OVER) startRun();
  });

  announce('Emberwild. Click or press Space to step into the valley.');
  requestAnimationFrame(frame);
}

if (shot) runShot(shot);
else runGame();
