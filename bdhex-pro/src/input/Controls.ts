export interface ControlState {
  steer: number;
  throttle: number;
  sprintToggle: boolean;
  shiftHeld: boolean;
  jumpQueued: boolean;
  vehicleToggleQueued: boolean;
  hornQueued: boolean;
  dragDX: number;
  dragDY: number;
}

/**
 * Multi-touch controls: per-pointerId tracking so steer + throttle +
 * camera drag work simultaneously; keyboard arrows/WASD mirror the
 * buttons (E = enter/exit, Space = jump, Shift = sprint, H = horn).
 */
export class Controls {
  readonly state: ControlState = {
    steer: 0,
    throttle: 0,
    sprintToggle: false,
    shiftHeld: false,
    jumpQueued: false,
    vehicleToggleQueued: false,
    hornQueued: false,
    dragDX: 0,
    dragDY: 0,
  };
  onUnlock: (() => void) | null = null;
  onCameraReset: (() => void) | null = null;

  private readonly pointers = new Map<number, string>();
  private readonly keys = new Set<string>();
  private readonly root: HTMLElement;
  private dragId = -1;
  private lastX = 0;
  private lastY = 0;

  constructor(parent: HTMLElement) {
    this.root = document.createElement('div');
    this.root.className = 'touch-controls';
    parent.appendChild(this.root);

    const drag = document.createElement('div');
    drag.className = 'tc-drag';
    this.root.appendChild(drag);
    drag.addEventListener('pointerdown', (ev) => {
      this.onUnlock?.();
      this.dragId = ev.pointerId;
      this.lastX = ev.clientX;
      this.lastY = ev.clientY;
      drag.setPointerCapture(ev.pointerId);
      ev.preventDefault();
    });
    drag.addEventListener('pointermove', (ev) => {
      if (ev.pointerId !== this.dragId) return;
      this.state.dragDX += ev.clientX - this.lastX;
      this.state.dragDY += ev.clientY - this.lastY;
      this.lastX = ev.clientX;
      this.lastY = ev.clientY;
    });
    const end = (ev: PointerEvent): void => {
      if (ev.pointerId === this.dragId) this.dragId = -1;
    };
    drag.addEventListener('pointerup', end);
    drag.addEventListener('pointercancel', end);

    const mk = (label: string, cls: string, key: string): HTMLButtonElement => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = `tc-btn ${cls}`;
      b.textContent = label;
      b.dataset['control'] = key;
      b.addEventListener('pointerdown', (ev) => this.press(ev, b));
      b.addEventListener('pointerup', (ev) => this.release(ev, b));
      b.addEventListener('pointercancel', (ev) => this.release(ev, b));
      b.addEventListener('contextmenu', (ev) => ev.preventDefault());
      this.root.appendChild(b);
      return b;
    };
    mk('◀', 'tc-left', 'left');
    mk('▶', 'tc-right', 'right');
    mk('▲', 'tc-gas', 'gas');
    mk('▼', 'tc-brake', 'brake');
    mk('🔊', 'tc-horn', 'horn');
    mk('🚶', 'tc-vehicle', 'vehicle');
    mk('⤒', 'tc-jump', 'jump');
    mk('🏃', 'tc-sprint', 'sprint');
    mk('🎥', 'tc-camera', 'camera');

    const keyMap = new Map<string, string>([
      ['ArrowLeft', 'left'], ['KeyA', 'left'],
      ['ArrowRight', 'right'], ['KeyD', 'right'],
      ['ArrowUp', 'gas'], ['KeyW', 'gas'],
      ['ArrowDown', 'brake'], ['KeyS', 'brake'],
      ['ShiftLeft', 'sprintKey'], ['ShiftRight', 'sprintKey'],
    ]);
    window.addEventListener('keydown', (ev) => {
      const k = keyMap.get(ev.code);
      if (k) {
        this.keys.add(k);
        this.refresh();
        ev.preventDefault();
      }
      if (ev.code === 'Space') { this.state.jumpQueued = true; ev.preventDefault(); }
      if (ev.code === 'KeyE') this.state.vehicleToggleQueued = true;
      if (ev.code === 'KeyH') this.state.hornQueued = true;
    });
    window.addEventListener('keyup', (ev) => {
      const k = keyMap.get(ev.code);
      if (k) {
        this.keys.delete(k);
        this.refresh();
      }
    });
  }

  private press(ev: PointerEvent, b: HTMLButtonElement): void {
    this.onUnlock?.();
    ev.preventDefault();
    b.setPointerCapture(ev.pointerId);
    const key = b.dataset['control'] ?? '';
    this.pointers.set(ev.pointerId, key);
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

  setVehicleIcon(icon: string): void {
    const b = this.root.querySelector('.tc-vehicle');
    if (b) b.textContent = icon;
  }

  setVisible(v: boolean): void {
    this.root.style.display = v ? '' : 'none';
  }

  consumeJump(): boolean { const v = this.state.jumpQueued; this.state.jumpQueued = false; return v; }
  consumeVehicleToggle(): boolean { const v = this.state.vehicleToggleQueued; this.state.vehicleToggleQueued = false; return v; }
  consumeHorn(): boolean { const v = this.state.hornQueued; this.state.hornQueued = false; return v; }
  consumeDrag(): [number, number] {
    const d: [number, number] = [this.state.dragDX, this.state.dragDY];
    this.state.dragDX = 0;
    this.state.dragDY = 0;
    return d;
  }
}
