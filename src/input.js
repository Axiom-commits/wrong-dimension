// Keyboard, mouse and touch input. Touch: left half moves or steers (floating joystick), right half looks.
const clamp1 = (v) => (v < -1 ? -1 : v > 1 ? 1 : v);

export class Input {
  constructor() {
    this.keys = new Set();
    this.joy = { x: 0, y: 0 };
    this.move = { x: 0, y: 0 };
    this.sprintHeld = false;
    this.sprintTouch = false;
    this.gasTouch = false;
    this.brakeTouch = false;
    this.jumpQ = false;
    this.viewQ = false;
    this.menuQ = false;
    this.interactQ = false;
    this.look = { dx: 0, dy: 0 };
    this.moveId = null;
    this.origin = null;
    this.lookId = null;
    this.lookLast = { x: 0, y: 0 };
    this.base = document.getElementById('joy');
    this.knob = document.getElementById('joyKnob');

    addEventListener('keydown', (e) => {
      if (e.code === 'Space' || e.code.startsWith('Arrow')) e.preventDefault();
      this.keys.add(e.code);
      if (e.repeat) return;
      if (e.code === 'Space') this.jumpQ = true;
      if (e.code === 'KeyV') this.viewQ = true;
      if (e.code === 'Escape') this.menuQ = true;
      if (e.code === 'KeyF') this.interactQ = true;
    });
    addEventListener('keyup', (e) => this.keys.delete(e.code));
    addEventListener('blur', () => {
      this.keys.clear();
      this.sprintTouch = false;
      this.gasTouch = false;
      this.brakeTouch = false;
      this.endMove();
      this.lookId = null;
    });

    addEventListener('pointerdown', (e) => this.onDown(e));
    addEventListener('pointermove', (e) => this.onMove(e));
    const up = (e) => this.onUp(e);
    addEventListener('pointerup', up);
    addEventListener('pointercancel', up);

    this.bindButton('btnJump', () => { this.jumpQ = true; });
    this.bindHold('btnSprint', (on) => { this.sprintTouch = on; });
    this.bindButton('btnView', () => { this.viewQ = true; });
    this.bindButton('btnMenu', () => { this.menuQ = true; });
    this.bindButton('btnInteract', () => { this.interactQ = true; });
    this.bindButton('btnExit', () => { this.interactQ = true; });
    this.bindHold('btnGas', (on) => { this.gasTouch = on; });
    this.bindHold('btnBrake', (on) => { this.brakeTouch = on; });
  }

  bindButton(id, fn) {
    const el = document.getElementById(id);
    el.addEventListener('pointerdown', (e) => { e.preventDefault(); e.stopPropagation(); fn(); });
  }

  bindHold(id, fn) {
    const el = document.getElementById(id);
    el.addEventListener('pointerdown', (e) => { e.preventDefault(); e.stopPropagation(); fn(true); el.classList.add('active'); });
    const release = (e) => { e.stopPropagation(); fn(false); el.classList.remove('active'); };
    el.addEventListener('pointerup', release);
    el.addEventListener('pointercancel', release);
    el.addEventListener('pointerleave', release);
  }

  onDown(e) {
    if (e.target.closest && e.target.closest('[data-ui]')) return;
    if (this.lookId === null && (e.pointerType === 'mouse' ? e.button === 0 : true)) {
      if (e.pointerType === 'touch' && e.clientX < innerWidth * 0.5) {
        if (this.moveId === null) {
          this.moveId = e.pointerId;
          this.origin = { x: e.clientX, y: e.clientY };
          this.base.style.left = `${e.clientX - 70}px`;
          this.base.style.top = `${e.clientY - 70}px`;
          this.base.style.display = 'block';
          this.knob.style.transform = 'translate(0px, 0px)';
        }
        return;
      }
      this.lookId = e.pointerId;
      this.lookLast = { x: e.clientX, y: e.clientY };
    }
  }

  onMove(e) {
    if (e.pointerId === this.moveId) {
      const dx = e.clientX - this.origin.x, dy = e.clientY - this.origin.y;
      const R = 60;
      const L = Math.hypot(dx, dy);
      const k = L > R ? R / L : 1;
      this.joy.x = clamp1((dx * k) / R);
      this.joy.y = clamp1((dy * k) / R);
      this.knob.style.transform = `translate(${dx * k}px, ${dy * k}px)`;
    } else if (e.pointerId === this.lookId) {
      this.look.dx += e.clientX - this.lookLast.x;
      this.look.dy += e.clientY - this.lookLast.y;
      this.lookLast.x = e.clientX;
      this.lookLast.y = e.clientY;
    }
  }

  onUp(e) {
    if (e.pointerId === this.moveId) this.endMove();
    if (e.pointerId === this.lookId) this.lookId = null;
  }

  endMove() {
    this.moveId = null;
    this.joy.x = 0;
    this.joy.y = 0;
    this.base.style.display = 'none';
  }

  // Call once per frame before reading move/sprint/gas/brake.
  update() {
    const k = this.keys;
    const kx = (k.has('KeyD') ? 1 : 0) - (k.has('KeyA') ? 1 : 0);
    const ky = (k.has('KeyS') ? 1 : 0) - (k.has('KeyW') ? 1 : 0);
    let jx = this.joy.x, jy = this.joy.y;
    if (Math.hypot(jx, jy) < 0.12) { jx = 0; jy = 0; }
    this.move.x = clamp1(kx + jx);
    this.move.y = clamp1(ky + jy);
    this.sprintHeld = k.has('ShiftLeft') || k.has('ShiftRight') || this.sprintTouch;
  }

  gasHeld() { return this.keys.has('KeyW') || this.gasTouch ? 1 : 0; }
  brakeHeld() { return this.keys.has('KeyS') || this.brakeTouch ? 1 : 0; }

  // Look delta for this frame in pixels: drag plus arrow keys.
  consumeLook(dt) {
    const k = this.keys;
    const kx = (k.has('ArrowRight') ? 1 : 0) - (k.has('ArrowLeft') ? 1 : 0);
    const ky = (k.has('ArrowDown') ? 1 : 0) - (k.has('ArrowUp') ? 1 : 0);
    const out = { dx: this.look.dx + kx * dt * 500, dy: this.look.dy + ky * dt * 500 };
    this.look.dx = 0;
    this.look.dy = 0;
    return out;
  }

  consumeJump() { const v = this.jumpQ; this.jumpQ = false; return v; }
  consumeView() { const v = this.viewQ; this.viewQ = false; return v; }
  consumeMenu() { const v = this.menuQ; this.menuQ = false; return v; }
  consumeInteract() { const v = this.interactQ; this.interactQ = false; return v; }

  flushOneShots() {
    this.jumpQ = false;
    this.viewQ = false;
    this.menuQ = false;
    this.interactQ = false;
    this.look.dx = 0;
    this.look.dy = 0;
  }
}
