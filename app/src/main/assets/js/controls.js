export class FpsControls {
  constructor() {
    this.moveVec = { x: 0, y: 0 };
    this.lookDelta = { dx: 0, dy: 0 };
    this.firePressed = false;
    this.crouched = false;
    this.keys = new Set();
    this.stageScale = 1;

    this.onJump = () => {};
    this.onReload = () => {};
    this.onSwitchWeapon = () => {};
    this.onToggleCrouch = () => {};

    this.leftStickEl = document.getElementById('left-joystick');
    this.leftNubEl = document.getElementById('left-nub');
    this.lookPadEl = document.getElementById('look-pad');
    this.fireBtnEl = document.getElementById('btn-fire');
    this.jumpBtnEl = document.getElementById('btn-jump');
    this.crouchBtnEl = document.getElementById('btn-crouch');
    this.reloadBtnEl = document.getElementById('btn-reload');
    this.switchBtnEl = document.getElementById('btn-switch');

    this._leftTouchId = null;
    this._lookTouchId = null;
    this._lastLookPos = { x: 0, y: 0 };
    this._fireTouchId = null;
    this._lastFirePos = { x: 0, y: 0 };
    this._stickMaxR = 44;

    this._bindEvents();
  }

  setStageScale(scale) {
    this.stageScale = Math.max(0.25, scale);
  }

  _bindEvents() {
    // 1. Left Virtual Movement Stick
    const updateMoveStick = (clientX, clientY) => {
      const rect = this.leftStickEl.getBoundingClientRect();
      const cx = rect.left + rect.width / 2;
      const cy = rect.top + rect.height / 2;
      const dx = (clientX - cx) / this.stageScale;
      const dy = (clientY - cy) / this.stageScale;
      const dist = Math.hypot(dx, dy);
      const clamped = Math.min(dist, this._stickMaxR);
      const ang = Math.atan2(dy, dx);

      const tx = Math.cos(ang) * clamped;
      const ty = Math.sin(ang) * clamped;
      this.leftNubEl.style.transform = `translate(${tx}px, ${ty}px)`;

      const nx = tx / this._stickMaxR;
      const ny = ty / this._stickMaxR;
      this.moveVec.x = Math.abs(nx) < 0.12 ? 0 : nx;
      this.moveVec.y = Math.abs(ny) < 0.12 ? 0 : ny;
    };

    const resetMoveStick = () => {
      this._leftTouchId = null;
      this.leftNubEl.style.transform = 'translate(0px, 0px)';
      this.moveVec.x = 0;
      this.moveVec.y = 0;
    };

    this.leftStickEl.addEventListener('touchstart', (e) => {
      e.preventDefault();
      if (this._leftTouchId === null && e.changedTouches.length > 0) {
        this._leftTouchId = e.changedTouches[0].identifier;
        updateMoveStick(e.changedTouches[0].clientX, e.changedTouches[0].clientY);
      }
    }, { passive: false });

    this.leftStickEl.addEventListener('touchmove', (e) => {
      e.preventDefault();
      for (const t of e.changedTouches) {
        if (t.identifier === this._leftTouchId) updateMoveStick(t.clientX, t.clientY);
      }
    }, { passive: false });

    const endMove = (e) => {
      for (const t of e.changedTouches) {
        if (t.identifier === this._leftTouchId) resetMoveStick();
      }
    };
    this.leftStickEl.addEventListener('touchend', endMove);
    this.leftStickEl.addEventListener('touchcancel', endMove);

    let stickMouse = false;
    this.leftStickEl.addEventListener('mousedown', (e) => {
      stickMouse = true;
      updateMoveStick(e.clientX, e.clientY);
    });
    window.addEventListener('mousemove', (e) => {
      if (stickMouse) updateMoveStick(e.clientX, e.clientY);
    });
    window.addEventListener('mouseup', () => {
      if (stickMouse) {
        stickMouse = false;
        resetMoveStick();
      }
    });

    // 2. Right Touch-Drag Look Area (Independent finger OR alongside Fire)
    this.lookPadEl.addEventListener('touchstart', (e) => {
      e.preventDefault();
      if (this._lookTouchId === null && e.changedTouches.length > 0) {
        const t = e.changedTouches[0];
        this._lookTouchId = t.identifier;
        this._lastLookPos.x = t.clientX;
        this._lastLookPos.y = t.clientY;
      }
    }, { passive: false });

    this.lookPadEl.addEventListener('touchmove', (e) => {
      e.preventDefault();
      for (const t of e.changedTouches) {
        if (t.identifier === this._lookTouchId) {
          this.lookDelta.dx += (t.clientX - this._lastLookPos.x) / this.stageScale;
          this.lookDelta.dy += (t.clientY - this._lastLookPos.y) / this.stageScale;
          this._lastLookPos.x = t.clientX;
          this._lastLookPos.y = t.clientY;
        }
      }
    }, { passive: false });

    const endLook = (e) => {
      for (const t of e.changedTouches) {
        if (t.identifier === this._lookTouchId) this._lookTouchId = null;
      }
    };
    this.lookPadEl.addEventListener('touchend', endLook);
    this.lookPadEl.addEventListener('touchcancel', endLook);

    // 3. Fire Button WITH Simultaneous Camera Aim/Look Drag Support
    this.fireBtnEl.addEventListener('touchstart', (e) => {
      e.preventDefault();
      if (this._fireTouchId === null && e.changedTouches.length > 0) {
        const t = e.changedTouches[0];
        this._fireTouchId = t.identifier;
        this._lastFirePos.x = t.clientX;
        this._lastFirePos.y = t.clientY;
        this.firePressed = true;
        this.fireBtnEl.classList.add('active');
      }
    }, { passive: false });

    // Listen on window for touchmove so dragging even past the fire button edges keeps aiming smoothly!
    window.addEventListener('touchmove', (e) => {
      if (this._fireTouchId === null) return;
      for (const t of e.changedTouches) {
        if (t.identifier === this._fireTouchId) {
          this.lookDelta.dx += (t.clientX - this._lastFirePos.x) / this.stageScale;
          this.lookDelta.dy += (t.clientY - this._lastFirePos.y) / this.stageScale;
          this._lastFirePos.x = t.clientX;
          this._lastFirePos.y = t.clientY;
        }
      }
    }, { passive: true });

    const endFire = (e) => {
      for (const t of e.changedTouches) {
        if (t.identifier === this._fireTouchId) {
          this._fireTouchId = null;
          this.firePressed = false;
          this.fireBtnEl.classList.remove('active');
        }
      }
    };
    window.addEventListener('touchend', endFire);
    window.addEventListener('touchcancel', endFire);

    // Mouse look drag (works both on lookPad and while holding Fire button)
    let mouseDragLook = false;
    let lastMouse = { x: 0, y: 0 };
    this.lookPadEl.addEventListener('mousedown', (e) => {
      mouseDragLook = true;
      lastMouse.x = e.clientX;
      lastMouse.y = e.clientY;
    });
    this.fireBtnEl.addEventListener('mousedown', (e) => {
      e.stopPropagation();
      mouseDragLook = true;
      lastMouse.x = e.clientX;
      lastMouse.y = e.clientY;
      this.firePressed = true;
      this.fireBtnEl.classList.add('active');
    });
    window.addEventListener('mousemove', (e) => {
      if (document.pointerLockElement) {
        this.lookDelta.dx += e.movementX * 0.7;
        this.lookDelta.dy += e.movementY * 0.7;
      } else if (mouseDragLook) {
        this.lookDelta.dx += (e.clientX - lastMouse.x) / this.stageScale;
        this.lookDelta.dy += (e.clientY - lastMouse.y) / this.stageScale;
        lastMouse.x = e.clientX;
        lastMouse.y = e.clientY;
      }
    });
    window.addEventListener('mouseup', () => {
      mouseDragLook = false;
      if (this.firePressed && this._fireTouchId === null) {
        this.firePressed = false;
        this.fireBtnEl.classList.remove('active');
      }
    });

    // 4. Jump, Crouch, Reload, Swap
    const bindTap = (el, cb) => {
      el.addEventListener('touchstart', (e) => {
        e.preventDefault();
        cb();
      }, { passive: false });
      el.addEventListener('click', (e) => {
        if (e.detail !== 0) cb();
      });
    };

    bindTap(this.jumpBtnEl, () => this.onJump());
    bindTap(this.crouchBtnEl, () => {
      this.crouched = !this.crouched;
      this.crouchBtnEl.classList.toggle('active', this.crouched);
      this.onToggleCrouch(this.crouched);
    });
    bindTap(this.reloadBtnEl, () => this.onReload());
    bindTap(this.switchBtnEl, () => this.onSwitchWeapon());

    window.addEventListener('keydown', (e) => {
      if (document.activeElement && document.activeElement.tagName === 'INPUT') return;
      this.keys.add(e.code);
      if (e.code === 'Space') this.onJump();
      if (e.code === 'KeyC' || e.code === 'ControlLeft') {
        this.crouched = !this.crouched;
        this.crouchBtnEl.classList.toggle('active', this.crouched);
        this.onToggleCrouch(this.crouched);
      }
      if (e.code === 'KeyR') this.onReload();
      if (e.code === 'KeyQ' || e.code === 'Digit1' || e.code === 'Digit2' || e.code === 'Digit3') {
        this.onSwitchWeapon(e.code);
      }
    });
    window.addEventListener('keyup', (e) => this.keys.delete(e.code));
  }

  consumeLookDelta() {
    const out = { dx: this.lookDelta.dx, dy: this.lookDelta.dy };
    this.lookDelta.dx = 0;
    this.lookDelta.dy = 0;
    return out;
  }

  getMovementInput() {
    let x = this.moveVec.x;
    let y = this.moveVec.y;
    if (this.keys.has('KeyA') || this.keys.has('ArrowLeft')) x -= 1;
    if (this.keys.has('KeyD') || this.keys.has('ArrowRight')) x += 1;
    if (this.keys.has('KeyW') || this.keys.has('ArrowUp')) y -= 1;
    if (this.keys.has('KeyS') || this.keys.has('ArrowDown')) y += 1;
    const len = Math.hypot(x, y);
    if (len > 1) {
      x /= len;
      y /= len;
    }
    return { x, y };
  }
}
