// Keyboard, mouse and pointer lock. Edge-triggered presses are kept per frame.

export class Input {
  constructor(target) {
    this.target = target;
    this.keys = new Set();
    this.pressed = new Set();
    this.mouse = { dx: 0, dy: 0, buttons: [false, false, false], clicked: [false, false, false], wheel: 0 };
    this.locked = false;
    this.onLockChange = null;
    this.sensitivity = 0.0022;

    window.addEventListener('keydown', (e) => {
      if (['Space', 'Tab', 'KeyQ'].includes(e.code) && this.locked) e.preventDefault();
      if (!this.keys.has(e.code)) this.pressed.add(e.code);
      this.keys.add(e.code);
    });
    window.addEventListener('keyup', (e) => this.keys.delete(e.code));
    window.addEventListener('blur', () => {
      this.keys.clear();
      this.mouse.buttons = [false, false, false];
    });
    document.addEventListener('mousemove', (e) => {
      if (!this.locked) return;
      // ignore the occasional huge jump some browsers emit on lock
      if (Math.abs(e.movementX) > 400 || Math.abs(e.movementY) > 400) return;
      this.mouse.dx += e.movementX;
      this.mouse.dy += e.movementY;
    });
    document.addEventListener('mousedown', (e) => {
      if (!this.locked) return;
      this.mouse.buttons[e.button] = true;
      this.mouse.clicked[e.button] = true;
    });
    document.addEventListener('mouseup', (e) => {
      this.mouse.buttons[e.button] = false;
    });
    document.addEventListener('wheel', (e) => {
      if (this.locked) this.mouse.wheel += Math.sign(e.deltaY);
    }, { passive: true });
    document.addEventListener('contextmenu', (e) => {
      if (this.locked) e.preventDefault();
    });
    document.addEventListener('pointerlockchange', () => {
      this.locked = document.pointerLockElement === this.target;
      if (!this.locked) this.mouse.buttons = [false, false, false];
      if (this.onLockChange) this.onLockChange(this.locked);
    });
  }

  lock() {
    if (this.locked) return;
    try {
      const p = this.target.requestPointerLock({ unadjustedMovement: true });
      if (p && p.catch) {
        p.catch(() => {
          try {
            this.target.requestPointerLock();
          } catch {
            /* ignore */
          }
        });
      }
    } catch {
      try {
        this.target.requestPointerLock();
      } catch {
        /* ignore */
      }
    }
  }

  unlock() {
    if (document.pointerLockElement) document.exitPointerLock();
  }

  down(code) {
    return this.keys.has(code);
  }

  hit(code) {
    return this.pressed.has(code);
  }

  endFrame() {
    this.pressed.clear();
    this.mouse.dx = 0;
    this.mouse.dy = 0;
    this.mouse.clicked = [false, false, false];
    this.mouse.wheel = 0;
  }
}
