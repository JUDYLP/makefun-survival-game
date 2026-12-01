// Keyboard and mouse input. Held keys give a movement vector; one-shot
// presses are queued as key codes and taken once by the loop, so a press
// between two frames is never lost and never counted twice. The mouse is
// tracked in view coordinates and converted to world coordinates by the
// caller, which owns the camera.

const MOVE_KEYS = {
  ArrowLeft: [-1, 0], KeyA: [-1, 0],
  ArrowRight: [1, 0], KeyD: [1, 0],
  ArrowUp: [0, -1], KeyW: [0, -1],
  ArrowDown: [0, 1], KeyS: [0, 1],
};

export function createInput(canvas) {
  const held = new Set();
  const pressed = [];
  const mouse = { x: 0, y: 0, down: false };
  let clicks = 0;
  let rightClicks = 0;

  window.addEventListener('keydown', (event) => {
    if (MOVE_KEYS[event.code]) held.add(event.code);
    else if (!event.repeat) pressed.push(event.code);
    if (['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Space', 'Tab'].includes(event.code)) {
      event.preventDefault();
    }
  });
  window.addEventListener('keyup', (event) => held.delete(event.code));
  window.addEventListener('blur', () => held.clear());

  function toView(event) {
    const rect = canvas.getBoundingClientRect();
    mouse.x = ((event.clientX - rect.left) / rect.width) * 1280;
    mouse.y = ((event.clientY - rect.top) / rect.height) * 720;
  }
  canvas.addEventListener('pointermove', toView);
  canvas.addEventListener('pointerdown', (event) => {
    toView(event);
    mouse.down = true;
    if (event.button === 2) rightClicks += 1;
    else clicks += 1;
  });
  window.addEventListener('pointerup', () => { mouse.down = false; });
  canvas.addEventListener('contextmenu', (event) => event.preventDefault());

  return {
    mouse,
    /** Held movement as {mx, my}, each in -1..1 (not normalised). */
    moveVector() {
      let mx = 0;
      let my = 0;
      for (const code of held) {
        mx += MOVE_KEYS[code][0];
        my += MOVE_KEYS[code][1];
      }
      return { mx: Math.max(-1, Math.min(1, mx)), my: Math.max(-1, Math.min(1, my)) };
    },
    /** One-shot key codes since the last call, in press order. */
    takePressed() {
      const taken = pressed.slice();
      pressed.length = 0;
      return taken;
    },
    /** Left clicks since the last call. */
    takeClicks() {
      const taken = clicks;
      clicks = 0;
      return taken;
    },
    /** Right clicks since the last call. */
    takeRightClicks() {
      const taken = rightClicks;
      rightClicks = 0;
      return taken;
    },
  };
}
