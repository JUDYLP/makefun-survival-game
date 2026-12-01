// Drawing only: the simulation's state and the current screen in, pixels
// out. The camera follows the survivor; the night is a lighting pass that
// cuts firelight out of the dark; the HUD (health, hunger, the day dial,
// the inventory and the build bar) is painted in view space on top, in the
// same flat colours as the world.
import { DAY, FIRE, FONT, PALETTE, PLAYER, VIEW, WORLD } from './config.js';
import { tileHash } from './random.js';
import { darknessAt, phaseNameAt } from './simulation.js';
import { inPond, KIND_BUSH, KIND_ROCK, KIND_TREE, KIND_TUFT } from './world.js';
import { canAfford, costText, ITEM_NAMES, RECIPES } from './crafting.js';

export const SCREEN_TITLE = 'title';
export const SCREEN_PLAY = 'play';
export const SCREEN_PAUSED = 'paused';
export const SCREEN_OVER = 'over';

/** The camera's top-left corner in world coordinates for this state. */
export function cameraFor(state) {
  const x = Math.min(WORLD.width - VIEW.width, Math.max(0, state.player.x - VIEW.width / 2));
  const y = Math.min(WORLD.height - VIEW.height, Math.max(0, state.player.y - VIEW.height / 2));
  return { x, y };
}

export function createRenderer(canvas) {
  const context = canvas.getContext('2d');
  const lightCanvas = document.createElement('canvas');
  lightCanvas.width = VIEW.width;
  lightCanvas.height = VIEW.height;
  const lightContext = lightCanvas.getContext('2d');
  const view = { scale: 1, x: 0, y: 0 };

  function resize() {
    const ratio = window.devicePixelRatio || 1;
    canvas.width = Math.round(window.innerWidth * ratio);
    canvas.height = Math.round(window.innerHeight * ratio);
    view.scale = Math.min(canvas.width / VIEW.width, canvas.height / VIEW.height);
    view.x = (canvas.width - VIEW.width * view.scale) / 2;
    view.y = (canvas.height - VIEW.height * view.scale) / 2;
  }

  function text(value, x, y, size, color, align = 'left', weight = '') {
    context.font = `${weight} ${size}px ${FONT}`;
    context.fillStyle = color;
    context.textAlign = align;
    context.textBaseline = 'alphabetic';
    context.fillText(value, x, y);
  }

  function circle(x, y, r, color) {
    context.fillStyle = color;
    context.beginPath();
    context.arc(x, y, r, 0, Math.PI * 2);
    context.fill();
  }

  // ---- the world ----

  function drawGround(state, cam) {
    const tile = WORLD.tile;
    const x0 = Math.floor(cam.x / tile);
    const y0 = Math.floor(cam.y / tile);
    const x1 = Math.ceil((cam.x + VIEW.width) / tile);
    const y1 = Math.ceil((cam.y + VIEW.height) / tile);
    for (let ty = y0; ty <= y1; ty += 1) {
      for (let tx = x0; tx <= x1; tx += 1) {
        const h = tileHash(tx, ty);
        context.fillStyle = h < 0.42 ? PALETTE.grassA : h < 0.84 ? PALETTE.grassB : PALETTE.grassDry;
        context.fillRect(tx * tile - cam.x, ty * tile - cam.y, tile + 1, tile + 1);
        if (h > 0.93) { // a tuft of lighter blades, pure decoration
          context.fillStyle = PALETTE.tuft;
          const bx = tx * tile - cam.x + 12 + h * 30;
          const by = ty * tile - cam.y + 40;
          context.fillRect(bx, by - 10, 3, 10);
          context.fillRect(bx + 6, by - 13, 3, 13);
        }
      }
    }
    const pond = state.pond;
    circle(pond.x - cam.x, pond.y - cam.y, pond.radius + 10, PALETTE.pondEdge);
    circle(pond.x - cam.x, pond.y - cam.y, pond.radius, PALETTE.pond);
    // The spawn clearing: worn dirt where every run begins.
    circle(state.spawn.x - cam.x, state.spawn.y - cam.y, 92, PALETTE.dirt);
  }

  function drawDrop(item, cam) {
    const x = item.x - cam.x;
    const y = item.y - cam.y;
    if (item.item === 'wood') {
      context.fillStyle = PALETTE.wood;
      context.fillRect(x - 11, y - 4, 22, 8);
      context.fillStyle = PALETTE.trunk;
      context.fillRect(x - 11, y - 4, 4, 8);
    } else if (item.item === 'stone') {
      circle(x, y, 7, PALETTE.stone);
      circle(x - 2, y - 2, 3, PALETTE.rockDark);
    } else {
      context.strokeStyle = PALETTE.fiber;
      context.lineWidth = 2;
      context.beginPath();
      context.moveTo(x - 6, y + 5);
      context.quadraticCurveTo(x, y - 9, x + 6, y + 5);
      context.stroke();
    }
  }

  function drawFlame(x, y, tick, phase, scale) {
    const flicker = 1 + Math.sin(tick * 0.35 + phase) * 0.16;
    context.fillStyle = PALETTE.fireEdge;
    context.beginPath();
    context.ellipse(x, y, 9 * scale * flicker, 14 * scale * flicker, 0, 0, Math.PI * 2);
    context.fill();
    context.fillStyle = PALETTE.fireCore;
    context.beginPath();
    context.ellipse(x, y + 2 * scale, 5 * scale * flicker, 8 * scale * flicker, 0, 0, Math.PI * 2);
    context.fill();
  }

  function drawStructure(structure, cam, tick) {
    const x = structure.x - cam.x;
    const y = structure.y - cam.y;
    if (structure.kind === 'campfire') {
      circle(x, y + 4, 17, 'rgba(0,0,0,0.18)');
      for (let i = 0; i < 6; i += 1) {
        const a = (i / 6) * Math.PI * 2;
        circle(x + Math.cos(a) * 14, y + Math.sin(a) * 10, 4.5, PALETTE.rockDark);
      }
      context.fillStyle = PALETTE.trunk;
      context.fillRect(x - 10, y + 2, 20, 5);
      drawFlame(x, y - 2, tick, structure.flicker, 1);
    } else if (structure.kind === 'wall') {
      context.fillStyle = 'rgba(0,0,0,0.18)';
      context.fillRect(x - 20, y + 10, 40, 7);
      context.fillStyle = PALETTE.wood;
      for (let i = -1; i <= 1; i += 1) {
        context.beginPath();
        context.moveTo(x + i * 12 - 5, y + 14);
        context.lineTo(x + i * 12, y - 16);
        context.lineTo(x + i * 12 + 5, y + 14);
        context.fill();
      }
      context.fillStyle = PALETTE.trunk;
      context.fillRect(x - 19, y - 2, 38, 4);
    } else if (structure.kind === 'torch') {
      context.fillStyle = PALETTE.trunk;
      context.fillRect(x - 3, y - 4, 6, 20);
      drawFlame(x, y - 12, tick, structure.flicker, 0.8);
    }
  }

  function drawResource(resource, cam, tick) {
    const x = resource.x - cam.x;
    const y = resource.y - cam.y;
    if (x < -70 || y < -70 || x > VIEW.width + 70 || y > VIEW.height + 70) return;
    if (resource.kind === KIND_TREE) {
      circle(x, y + 14, 20, 'rgba(0,0,0,0.16)');
      context.fillStyle = PALETTE.trunk;
      context.fillRect(x - 4, y, 8, 18);
      const sway = Math.sin(tick * 0.02 + resource.sway) * 2;
      circle(x + sway, y - 16, 25, PALETTE.canopy);
      circle(x - 16 + sway, y - 4, 17, PALETTE.canopyLight);
      circle(x + 15 + sway, y - 6, 16, PALETTE.canopy);
      if (resource.health < resource.maxHealth) { // chopping shows
        context.fillStyle = '#e8dcc0';
        context.fillRect(x - 5, y + 6, 10, 3);
      }
    } else if (resource.kind === KIND_ROCK) {
      circle(x, y + 10, 20, 'rgba(0,0,0,0.16)');
      circle(x, y, 19, PALETTE.rock);
      circle(x - 8, y + 5, 12, PALETTE.rockDark);
      circle(x + 4, y - 6, 6, '#c3c9cf');
    } else if (resource.kind === KIND_BUSH) {
      circle(x, y + 8, 18, 'rgba(0,0,0,0.14)');
      circle(x, y, 17, PALETTE.bush);
      circle(x - 9, y + 4, 11, PALETTE.canopyLight);
      for (let i = 0; i < resource.berries; i += 1) {
        const a = i * 2.2 + resource.sway;
        circle(x + Math.cos(a) * 10, y + Math.sin(a) * 7, 3.4, PALETTE.berry);
      }
    } else if (resource.kind === KIND_TUFT) {
      context.strokeStyle = PALETTE.tuft;
      context.lineWidth = 3;
      for (let i = -2; i <= 2; i += 1) {
        context.beginPath();
        context.moveTo(x + i * 5, y + 8);
        context.quadraticCurveTo(x + i * 6, y - 6, x + i * 8, y - 13 - Math.abs(i));
        context.stroke();
      }
    }
  }

  function drawWolf(wolf, state, cam) {
    const x = wolf.x - cam.x;
    const y = wolf.y - cam.y;
    const dx = state.player.x - wolf.x;
    const facing = dx >= 0 ? 1 : -1;
    circle(x, y + 10, 17, 'rgba(0,0,0,0.2)');
    context.fillStyle = PALETTE.wolf;
    context.beginPath();
    context.ellipse(x, y, 21, 12, 0, 0, Math.PI * 2);
    context.fill();
    context.beginPath(); // head
    context.ellipse(x + facing * 20, y - 4, 10, 7, 0, 0, Math.PI * 2);
    context.fill();
    context.beginPath(); // ears
    context.moveTo(x + facing * 14, y - 9);
    context.lineTo(x + facing * 17, y - 16);
    context.lineTo(x + facing * 20, y - 9);
    context.fill();
    context.strokeStyle = PALETTE.wolf; // tail
    context.lineWidth = 4;
    context.beginPath();
    context.moveTo(x - facing * 20, y - 2);
    context.quadraticCurveTo(x - facing * 30, y - 8 + Math.sin(state.tick * 0.2 + wolf.prowl) * 3, x - facing * 34, y + 2);
    context.stroke();
    circle(x + facing * 23, y - 5, 2.2, PALETTE.wolfEye); // the eye catches the light
    if (wolf.health < 6) { // wounds show
      context.fillStyle = PALETTE.health;
      context.fillRect(x - 14, y - 20, 28, 4);
      context.fillStyle = '#e8e3d3';
      context.fillRect(x - 14, y - 20, (28 * wolf.health) / 6, 4);
    }
  }

  function drawPlayer(state, cam) {
    const player = state.player;
    const x = player.x - cam.x;
    const y = player.y - cam.y;
    circle(x, y + 12, 15, 'rgba(0,0,0,0.22)');
    circle(x, y, PLAYER.radius, PALETTE.player); // the mustard hood and cloak
    circle(x, y - 3, 9, PALETTE.playerTrim);
    circle(x + player.faceX * 5, y - 3 + player.faceY * 4, 4.5, '#f0d9b5'); // face
    if (state.hasSpear) {
      context.strokeStyle = PALETTE.wood;
      context.lineWidth = 3;
      context.beginPath();
      context.moveTo(x - player.faceX * 8, y - player.faceY * 8);
      context.lineTo(x + player.faceX * 24, y + player.faceY * 24);
      context.stroke();
      circle(x + player.faceX * 27, y + player.faceY * 27, 3.5, PALETTE.stone);
    }
    if (player.swingTimer > 0.14) { // the swing arc, mid-stroke
      context.strokeStyle = 'rgba(242,236,217,0.85)';
      context.lineWidth = 3;
      context.beginPath();
      context.arc(x, y, 30, Math.atan2(player.faceY, player.faceX) - 0.7, Math.atan2(player.faceY, player.faceX) + 0.7);
      context.stroke();
    }
    if (player.hurtTimer > 0) {
      context.fillStyle = 'rgba(217,79,61,0.16)';
      context.fillRect(0, 0, VIEW.width, VIEW.height);
    }
  }

  // ---- night ----

  function drawLighting(state, cam, darkness) {
    if (darkness <= 0.01) return;
    lightContext.setTransform(1, 0, 0, 1, 0, 0);
    lightContext.globalCompositeOperation = 'source-over';
    lightContext.clearRect(0, 0, VIEW.width, VIEW.height);
    lightContext.fillStyle = `rgba(8,13,34,${0.86 * darkness})`;
    lightContext.fillRect(0, 0, VIEW.width, VIEW.height);
    lightContext.globalCompositeOperation = 'destination-out';
    const cut = (wx, wy, radius, strength) => {
      const x = wx - cam.x;
      const y = wy - cam.y;
      if (x < -radius || y < -radius || x > VIEW.width + radius || y > VIEW.height + radius) return;
      const gradient = lightContext.createRadialGradient(x, y, radius * 0.15, x, y, radius);
      gradient.addColorStop(0, `rgba(0,0,0,${strength * darkness})`);
      gradient.addColorStop(1, 'rgba(0,0,0,0)');
      lightContext.fillStyle = gradient;
      lightContext.beginPath();
      lightContext.arc(x, y, radius, 0, Math.PI * 2);
      lightContext.fill();
    };
    for (const structure of state.structures) {
      const radius = structure.kind === 'campfire'
        ? (state.weather === 'rain' ? FIRE.campfireRainLight : FIRE.campfireLight)
        : structure.kind === 'torch' ? FIRE.torchLight : 0;
      if (radius > 0) cut(structure.x, structure.y, radius * (1 + Math.sin(state.tick * 0.3 + structure.flicker) * 0.04), 0.96);
    }
    cut(state.player.x, state.player.y, FIRE.carriedLight, 0.9);
    context.drawImage(lightCanvas, 0, 0);
  }

  function drawRain(state) {
    context.strokeStyle = 'rgba(190,215,235,0.4)';
    context.lineWidth = 1.5;
    context.beginPath();
    for (let i = 0; i < 110; i += 1) {
      const rx = ((i * 173.3 + state.tick * 6) % (VIEW.width + 60)) - 30;
      const ry = (i * 97.7 + state.tick * 26) % (VIEW.height + 40) - 20;
      context.moveTo(rx, ry);
      context.lineTo(rx - 4, ry + 13);
    }
    context.stroke();
  }

  // ---- HUD ----

  function bar(x, y, width, frac, color, label, value) {
    context.fillStyle = 'rgba(10,12,8,0.66)';
    context.fillRect(x - 6, y - 20, width + 12, 40);
    text(label, x, y - 6, 13, PALETTE.muted, 'left', 'bold');
    context.fillStyle = '#2c2c26';
    context.fillRect(x + 62, y - 17, width, 13);
    context.fillStyle = color;
    context.fillRect(x + 62, y - 17, Math.max(0, Math.min(1, frac)) * width, 13);
    text(value, x + 68 + width, y - 6, 13, PALETTE.text, 'left', 'bold');
  }

  function drawHud(state, score) {
    const player = state.player;
    bar(24, 38, 170, player.health / PLAYER.maxHealth, PALETTE.health, 'HEALTH', `${Math.ceil(player.health)}`);
    bar(24, 80, 170, player.hunger / PLAYER.maxHunger, PALETTE.hunger, 'HUNGER', `${Math.ceil(player.hunger)}`);
    if (state.hasSpear) text('Flint spear carried', 24, 108, 13, PALETTE.muted);

    // The day dial: a sun (or moon) crossing a small arc.
    const cx = VIEW.width / 2;
    context.fillStyle = 'rgba(10,12,8,0.66)';
    context.fillRect(cx - 128, 12, 256, 52);
    text(`Day ${state.day} — ${phaseNameAt(state.time)}${state.weather === 'rain' ? ' · Rain' : ''}`, cx, 36, 17, PALETTE.text, 'center', 'bold');
    const angle = Math.PI + (state.time / DAY.length) * Math.PI;
    const sunX = cx + Math.cos(angle) * 96;
    const sunY = 56 + Math.sin(angle) * 20;
    circle(sunX, sunY, 6, darknessAt(state.time) > 0.5 ? '#dfe6f2' : PALETTE.fireCore);

    text(`Nights survived ${state.stats.nights} · Score ${score}`, VIEW.width - 24, 36, 16, PALETTE.text, 'right', 'bold');
    text(`Wolves slain ${state.stats.kills} · Built ${state.stats.built} · Gathered ${state.stats.gathered}`, VIEW.width - 24, 58, 13, PALETTE.muted, 'right');
  }

  const ITEM_ORDER = ['wood', 'stone', 'berry', 'fiber', 'stew'];

  function drawItemGlyph(item, x, y) {
    if (item === 'wood') {
      context.fillStyle = PALETTE.wood;
      context.fillRect(x - 10, y - 4, 20, 8);
    } else if (item === 'stone') circle(x, y, 7, PALETTE.stone);
    else if (item === 'berry') { circle(x - 4, y, 5, PALETTE.berry); circle(x + 5, y + 2, 5, PALETTE.berry); }
    else if (item === 'fiber') {
      context.strokeStyle = PALETTE.fiber;
      context.lineWidth = 2;
      context.beginPath();
      context.moveTo(x - 6, y + 6);
      context.quadraticCurveTo(x, y - 9, x + 6, y + 6);
      context.stroke();
    } else { // stew pot
      context.fillStyle = '#4c4f55';
      context.fillRect(x - 9, y - 5, 18, 11);
      context.fillStyle = '#b3543e';
      context.fillRect(x - 9, y - 5, 18, 4);
    }
  }

  function drawInventory(state) {
    const width = ITEM_ORDER.length * 62;
    const x0 = (VIEW.width - width) / 2;
    const y = VIEW.height - 56;
    for (let i = 0; i < ITEM_ORDER.length; i += 1) {
      const item = ITEM_ORDER[i];
      const x = x0 + i * 62;
      context.fillStyle = 'rgba(10,12,8,0.72)';
      context.fillRect(x, y, 56, 48);
      context.strokeStyle = 'rgba(201,168,106,0.5)';
      context.strokeRect(x + 0.5, y + 0.5, 55, 47);
      drawItemGlyph(item, x + 28, y + 17);
      text(`${item === 'stew' ? 'Stew' : ITEM_NAMES[item]} ${state.inventory[item]}`, x + 28, y + 41, 12, PALETTE.text, 'center');
    }
  }

  function drawBuildBar(state, selection) {
    const width = RECIPES.length * 196;
    const x0 = (VIEW.width - width) / 2;
    const y = VIEW.height - 122;
    for (let i = 0; i < RECIPES.length; i += 1) {
      const recipe = RECIPES[i];
      const x = x0 + i * 196;
      const affordable = canAfford(state.inventory, recipe);
      const selected = selection === recipe.id;
      context.fillStyle = selected ? 'rgba(84,66,28,0.9)' : 'rgba(10,12,8,0.72)';
      context.fillRect(x, y, 188, 56);
      context.strokeStyle = selected ? PALETTE.fireCore : affordable ? 'rgba(201,168,106,0.6)' : 'rgba(120,120,110,0.4)';
      context.lineWidth = selected ? 2 : 1;
      context.strokeRect(x + 0.5, y + 0.5, 187, 55);
      text(`${recipe.key}  ${recipe.name}`, x + 10, y + 21, 14, affordable ? PALETTE.text : PALETTE.muted, 'left', 'bold');
      text(costText(recipe), x + 10, y + 42, 12.5, affordable ? PALETTE.muted : '#8a6d5a');
    }
  }

  function drawGhost(state, selection, mouseWorld, world) {
    if (selection === null || mouseWorld === null) return;
    const cam = cameraFor(state);
    const x = mouseWorld.x - cam.x;
    const y = mouseWorld.y - cam.y;
    const ok = !inPond(world, mouseWorld.x, mouseWorld.y, 6);
    context.globalAlpha = 0.65;
    drawStructure({ kind: selection, x: mouseWorld.x, y: mouseWorld.y, flicker: 0 }, cam, state.tick);
    context.globalAlpha = 1;
    context.strokeStyle = ok ? '#9fe870' : PALETTE.health;
    context.lineWidth = 2;
    context.beginPath();
    context.arc(x, y, 24, 0, Math.PI * 2);
    context.stroke();
    text(ok ? 'Click to build · right-click to cancel' : 'Nothing stands in the pond', x, y - 34, 14, ok ? '#9fe870' : PALETTE.health, 'center', 'bold');
  }

  function panel(width, lines, title, prompt) {
    const height = 120 + lines.length * 26 + 56;
    const x = (VIEW.width - width) / 2;
    const y = (VIEW.height - height) / 2;
    context.fillStyle = PALETTE.panel;
    context.fillRect(x, y, width, height);
    context.strokeStyle = PALETTE.panelEdge;
    context.lineWidth = 2;
    context.strokeRect(x + 1, y + 1, width - 2, height - 2);
    text(title, VIEW.width / 2, y + 66, 44, PALETTE.text, 'center', 'bold');
    for (let i = 0; i < lines.length; i += 1) {
      text(lines[i], VIEW.width / 2, y + 116 + i * 26, 17, PALETTE.muted, 'center');
    }
    if (prompt) text(prompt, VIEW.width / 2, y + height - 26, 19, PALETTE.fireCore, 'center', 'bold');
  }

  function drawCraftPanel(state) {
    const width = 660;
    const height = 118 + RECIPES.length * 52 + 30;
    const x = (VIEW.width - width) / 2;
    const y = (VIEW.height - height) / 2;
    context.fillStyle = PALETTE.panel;
    context.fillRect(x, y, width, height);
    context.strokeStyle = PALETTE.panelEdge;
    context.lineWidth = 2;
    context.strokeRect(x + 1, y + 1, width - 2, height - 2);
    text('Crafting & building', VIEW.width / 2, y + 48, 30, PALETTE.text, 'center', 'bold');
    text('Gather by swinging at trees, rocks, bushes and reeds. Spend to survive the night.', VIEW.width / 2, y + 76, 14.5, PALETTE.muted, 'center');
    for (let i = 0; i < RECIPES.length; i += 1) {
      const recipe = RECIPES[i];
      const ry = y + 104 + i * 52;
      const affordable = canAfford(state.inventory, recipe);
      text(`${recipe.key}  ${recipe.name}`, x + 30, ry, 17, affordable ? PALETTE.text : PALETTE.muted, 'left', 'bold');
      text(costText(recipe), x + width - 30, ry, 15, affordable ? PALETTE.fireCore : '#8a6d5a', 'right');
      text(recipe.blurb, x + 30, ry + 20, 13.5, PALETTE.muted);
    }
  }

  const TITLE_LINES = [
    'A valley, a pond, and the mirewolves that own the night.',
    'By day: gather wood, stone, berries and fiber.',
    'By dusk: build a campfire — its light is your only wall the wolves respect.',
    'Move WASD · Swing click or E · Eat berries Q · Stew R · Build 1–5 · Crafting C',
  ];

  /** Paint one frame. `ui` = {screen, best, score, selection, mouseWorld, craftPanelOpen, world}. */
  function draw(state, ui) {
    context.setTransform(1, 0, 0, 1, 0, 0);
    context.fillStyle = '#0c0f0a';
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.setTransform(view.scale, 0, 0, view.scale, view.x, view.y);
    const cam = cameraFor(state);
    const darkness = darknessAt(state.time);

    drawGround(state, cam);
    for (const item of state.drops) drawDrop(item, cam);
    for (const structure of state.structures) drawStructure(structure, cam, state.tick);
    const sorted = state.resourcesSorted;
    for (const resource of sorted) if (resource.alive) drawResource(resource, cam, state.tick);
    for (const wolf of state.wolves) drawWolf(wolf, state, cam);
    if (!state.player.dead) drawPlayer(state, cam);
    drawLighting(state, cam, darkness);
    if (state.weather === 'rain') drawRain(state);

    if (ui.screen === SCREEN_TITLE) {
      context.fillStyle = 'rgba(6,8,5,0.45)';
      context.fillRect(0, 0, VIEW.width, VIEW.height);
      panel(760, TITLE_LINES, 'EMBERWILD', 'Click or press Space to step into the valley');
      return;
    }
    drawHud(state, ui.score);
    drawBuildBar(state, ui.selection);
    drawInventory(state);
    drawGhost(state, ui.selection, ui.mouseWorld, ui.world);
    if (state.messageTimer > 0 && state.message) {
      context.fillStyle = 'rgba(10,12,8,0.66)';
      const w = Math.min(880, 30 + state.message.length * 8.4);
      context.fillRect((VIEW.width - w) / 2, VIEW.height - 168, w, 32);
      text(state.message, VIEW.width / 2, VIEW.height - 146, 15.5, PALETTE.text, 'center');
    }
    text('C crafting · P pause', VIEW.width - 24, VIEW.height - 16, 12.5, 'rgba(242,236,217,0.55)', 'right');
    if (ui.craftPanelOpen) drawCraftPanel(state);
    if (ui.screen === SCREEN_PAUSED) panel(520, ['The valley holds its breath.'], 'Paused', 'Press P to go on');
    else if (ui.screen === SCREEN_OVER) {
      panel(620, [
        `You survived ${state.stats.nights} night${state.stats.nights === 1 ? '' : 's'} and slew ${state.stats.kills} mirewolves.`,
        `Gathered ${state.stats.gathered} · Built ${state.stats.built} · Score ${ui.score} · Best ${ui.best}`,
        state.player.hunger <= 0 ? 'Hunger took you in the end.' : 'The pack, or the cold, took you in the end.',
      ], 'The wilds keep you', 'Press Space or click to try the valley again');
    }
  }

  resize();
  window.addEventListener('resize', resize);
  return { draw };
}
