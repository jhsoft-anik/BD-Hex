export interface ControlState {
  steer: number; // -1..1 (195..196)
  throttle: number; // -1..1
  sprintToggle: boolean;
  shiftHeld: boolean;
  jumpQueued: boolean;
  vehicleToggleQueued: boolean;
  hornQueued: boolean;
  camDragDX: number;
  camDragDY: number;
}

/**
 * Multi-touch controls (pointer events, one pointerId tracked per
 * control so steer + throttle + camera drag work simultaneously).
 * Buttons: left/right steer, gas/brake, horn, exit/enter, jump,
 * sprint toggle, camera reset. Keyboard arrows/WASD also drive.
 */
export class MobileControls {
  readonly state: ControlState = {
    steer: 0,
    throttle: 0,
    sprintToggle: false,
    shiftHeld: false,
    jumpQueued: false,
    vehicleToggleQueued: false,
    hornQueued: false,
    camDragDX: 0,
    camDragDY: 0,
  };
  onUnlock: (() => void) | null = null;
  onCameraReset: (() => void) | null = null;

  private readonly pointers = new Map<number, string>();
  private readonly keys = new Set<string>();
  private readonly root: HTMLElement;
  private lastDragX = 0;
  private lastDragY = 0;
  private dragPointer = -1;

  constructor(parent: HTMLElement) {
    this.root = document.createElement('div');
    this.root.className = 'touch-controls';
    parent.appendChild(this.root);
    this.build();
    this.bindKeyboard();
  }

  private button(label: string, className: string, key: string): HTMLButtonElement {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = `tc-btn ${className}`;
    b.textContent = label;
    b.dataset['control'] = key;
    this.root.appendChild(b);
    return b;
  }

  private build(): void {
    const left = this.button('◀', 'tc-left', 'left');
    const right = this.button('▶', 'tc-right', 'right');
    const brake = this.button('▼', 'tc-brake', 'brake');
    const gas = this.button('▲', 'tc-gas', 'gas');
    const horn = this.button('🔊', 'tc-horn', 'horn');
    const veh = this.button('🚶', 'tc-vehicle', 'vehicle');
    const jump = this.button('⤒', 'tc-jump', 'jump');
    const sprint = this.button('🏃', 'tc-sprint', 'sprint');
    const cam = this.button('🎥', 'tc-camera', 'camera');

    for (const b of [left, right, brake, gas, horn, veh, jump, sprint, cam]) {
      b.addEventListener('pointerdown', (ev) => this.press(ev, b));
      b.addEventListener('pointerup', (ev) => this.release(ev, b));
      b.addEventListener('pointercancel', (ev) => this.release(ev, b));
      b.addEventListener('lostpointercapture', (ev) => this.release(ev, b));
      b.addEventListener('contextmenu', (ev) => ev.preventDefault());
    }

    // Camera drag on the empty surface area.
    const surface = document.createElement('div');
    surface.className = 'tc-drag-surface';
    this.root.appendChild(surface);
    surface.addEventListener('pointerdown', (ev) => {
      this.onUnlock?.();
      this.dragPointer = ev.pointerId;
      this.lastDragX = ev.clientX;
      this.lastDragY = ev.clientY;
      surface.setPointerCapture(ev.pointerId);
      ev.preventDefault();
    });
    surface.addEventListener('pointermove', (ev) => {
      if (ev.pointerId !== this.dragPointer) return;
      this.state.camDragDX += ev.clientX - this.lastDragX;
      this.state.camDragDY += ev.clientY - this.lastDragY;
      this.lastDragX = ev.clientX;
      this.lastDragY = ev.clientY;
    });
    const endDrag = (ev: PointerEvent): void => {
      if (ev.pointerId === this.dragPointer) this.dragPointer = -1;
    };
    surface.addEventListener('pointerup', endDrag);
    surface.addEventListener('pointercancel', endDrag);
  }

  private press(ev: PointerEvent, b: HTMLButtonElement): void {
    this.onUnlock?.();
    ev.preventDefault();
    b.setPointerCapture(ev.pointerId);
    this.pointers.set(ev.pointerId, b.dataset['control'] ?? '');
    const key = b.dataset['control'] ?? '';
    if (key === 'jump') this.state.jumpQueued = true;
    if (key === 'vehicle') this.state.vehicleToggleQueued = true;
    if (key === 'horn') this.state.hornQueued = true;
    if (key === 'sprint') this.state.sprintToggle = !this.state.sprintToggle;
    if (key === 'camera') this.onCameraReset?.();
    b.classList.add('pressed');
    this.refresh();
  }

  private release(ev: PointerEvent, b: HTMLButtonElement): void {
    this.pointers.delete(ev.pointerId);
    b.classList.remove('pressed');
    this.refresh();
  }

  private refresh(): void {
    const held = new Set([...this.pointers.values(), ...this.keys]);
    this.state.steer = (held.has('left') ? 1 : 0) + (held.has('right') ? -1 : 0);
    this.state.throttle = (held.has('gas') ? 1 : 0) + (held.has('brake') ? -1 : 0);
    this.state.shiftHeld = held.has('sprintKey');
  }

  private bindKeyboard(): void {
    const map: Array<[string, string]> = [
      ['ArrowLeft', 'left'],
      ['KeyA', 'left'],
      ['ArrowRight', 'right'],
      ['KeyD', 'right'],
      ['ArrowUp', 'gas'],
      ['KeyW', 'gas'],
      ['ArrowDown', 'brake'],
      ['KeyS', 'brake'],
      ['ShiftLeft', 'sprintKey'],
      ['ShiftRight', 'sprintKey'],
    ];
    const byCode = new Map(map);
    window.addEventListener('keydown', (ev) => {
      const key = byCode.get(ev.code);
      if (key) {
        this.keys.add(key);
        this.refresh();
        ev.preventDefault();
      }
      if (ev.code === 'Space') {
        this.state.jumpQueued = true;
        ev.preventDefault();
      }
      if (ev.code === 'KeyF' || ev.code === 'KeyE') this.state.vehicleToggleQueued = true;
      if (ev.code === 'KeyH') this.state.hornQueued = true;
    });
    window.addEventListener('keyup', (ev) => {
      const key = byCode.get(ev.code);
      if (key) {
        this.keys.delete(key);
        this.refresh();
      }
    });
  }

  /** Consume one-shot queued actions each fixed step. */
  consumeJump(): boolean {
    const v = this.state.jumpQueued;
    this.state.jumpQueued = false;
    return v;
  }
  consumeVehicleToggle(): boolean {
    const v = this.state.vehicleToggleQueued;
    this.state.vehicleToggleQueued = false;
    return v;
  }
  consumeHorn(): boolean {
    const v = this.state.hornQueued;
    this.state.hornQueued = false;
    return v;
  }
  consumeDrag(): [number, number] {
    const d: [number, number] = [this.state.camDragDX, this.state.camDragDY];
    this.state.camDragDX = 0;
    this.state.camDragDY = 0;
    return d;
  }

  setVehicleButton(icon: string): void {
    const btn = this.root.querySelector('.tc-vehicle');
    if (btn) btn.textContent = icon;
  }

  setVisible(v: boolean): void {
    this.root.style.display = v ? '' : 'none';
  }
}
