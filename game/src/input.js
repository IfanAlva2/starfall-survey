// Keyboard and mouse, read as state, not events: the loop asks what is
// held this frame, and clicks arrive as a small queue the loop consumes.
// Arrow keys and WASD both thrust; Space scans; E surveys and docks;
// a click sets a waypoint; P or Escape pauses; M mutes; Enter starts.

export const KEY_UP = ['KeyW', 'ArrowUp'];
export const KEY_DOWN = ['KeyS', 'ArrowDown'];
export const KEY_LEFT = ['KeyA', 'ArrowLeft'];
export const KEY_RIGHT = ['KeyD', 'ArrowRight'];
export const KEY_SCAN = ['Space'];
export const KEY_ACT = ['KeyE'];
export const KEY_PAUSE = ['KeyP', 'Escape'];
export const KEY_MUTE = ['KeyM'];
export const KEY_START = ['Enter'];

/** Attach listeners to the window and the canvas. Call once. */
export function createInput(canvas) {
  const input = {
    keys: new Set(),
    pressed: new Set(), // keys struck since the last frame; the loop clears it
    mouse: { x: 0, y: 0, inside: false },
    clicks: [], // { x, y } in canvas pixels, oldest first
    canvas,
  };
  window.addEventListener('keydown', (event) => {
    if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(event.code)) {
      event.preventDefault();
    }
    if (!event.repeat) input.pressed.add(event.code);
    input.keys.add(event.code);
  });
  window.addEventListener('keyup', (event) => {
    input.keys.delete(event.code);
  });
  window.addEventListener('blur', () => {
    input.keys.clear();
  });
  canvas.addEventListener('pointermove', (event) => {
    const rect = canvas.getBoundingClientRect();
    input.mouse.x = event.clientX - rect.left;
    input.mouse.y = event.clientY - rect.top;
    input.mouse.inside = true;
  });
  canvas.addEventListener('pointerleave', () => {
    input.mouse.inside = false;
  });
  canvas.addEventListener('pointerdown', (event) => {
    const rect = canvas.getBoundingClientRect();
    input.clicks.push({ x: event.clientX - rect.left, y: event.clientY - rect.top });
  });
  return input;
}

/** True while any of the codes is held down. */
export function keyDown(input, codes) {
  return codes.some((c) => input.keys.has(c));
}

/** True when one of the codes was struck since the last frame. */
export function keyPressed(input, codes) {
  return codes.some((c) => input.pressed.has(c));
}

/** The thrust direction from the keys, or null when none are held. */
export function thrustVector(input) {
  let x = 0;
  let y = 0;
  if (keyDown(input, KEY_LEFT)) x -= 1;
  if (keyDown(input, KEY_RIGHT)) x += 1;
  if (keyDown(input, KEY_UP)) y -= 1;
  if (keyDown(input, KEY_DOWN)) y += 1;
  if (x === 0 && y === 0) return null;
  const len = Math.hypot(x, y);
  return { x: x / len, y: y / len };
}

/** Drop the frame's struck keys and consumed clicks. Call at the frame's end. */
export function endFrame(input) {
  input.pressed.clear();
}
