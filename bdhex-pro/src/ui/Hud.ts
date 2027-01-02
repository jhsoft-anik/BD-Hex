import { HORIZONTAL_ROADS, VERTICAL_ROADS } from '../world/City';
import type { Tier } from '../core/Quality';
import type { TimeOfDay } from '../rendering/SkyRig';

export interface HudState {
  speedKmh: number;
  zone: string;
  mission: string;
  money: number;
  onFoot: boolean;
  tier: Tier;
  timeOfDay: TimeOfDay;
  muted: boolean;
  avgFrameMs: number;
  calls: number;
  tris: number;
}

export function zoneName(x: number, z: number): string {
  if (x > 88) return 'নদীর তীর';
  if (x < -30 && z < -60) return 'মিরপুর';
  if (x > 30 && z < -60) return 'গুলশান';
  if (x < -30 && z > 60) return 'ধানমন্ডি';
  if (x > 30 && z > 60) return 'উত্তরা';
  return 'ঢাকা সিটি';
}

/**
 * Glassmorphic Bangla HUD: speed, zone, mission, fare, a tap-to-expand
 * local minimap, and a compact debug strip (FPS / draw calls / quality
 * / time of day / sound). All touch targets are safe-area aware.
 */
export class Hud {
  onQuality: ((tier: Tier) => void) | null = null;
  onTime: ((t: TimeOfDay) => void) | null = null;
  onSoundToggle: (() => void) | null = null;

  private readonly speedEl: HTMLElement;
  private readonly zoneEl: HTMLElement;
  private readonly missionEl: HTMLElement;
  private readonly moneyEl: HTMLElement;
  private readonly modeEl: HTMLElement;
  private readonly fpsEl: HTMLElement;
  private readonly callsEl: HTMLElement;
  private readonly tierBtns = new Map<Tier, HTMLButtonElement>();
  private readonly timeBtns = new Map<TimeOfDay, HTMLButtonElement>();
  private readonly soundBtn: HTMLButtonElement;
  private readonly mapCtx: CanvasRenderingContext2D | null;
  private lastSpeed = -1;
  private lastZone = '';
  private lastMission = '';
  private lastMoney = -1;
  private mapPulse = 0;

  constructor(root: HTMLElement) {
    const vignette = document.createElement('div');
    vignette.className = 'vignette';
    root.appendChild(vignette);

    const card = document.createElement('div');
    card.className = 'hud-card';
    card.innerHTML = `
      <div class="hud-title">BD Hex Pro</div>
      <div class="hud-speed" id="h-speed">0 কিমি/ঘণ্টা</div>
      <div class="hud-row">📍 <span id="h-zone">ঢাকা সিটি</span> <span id="h-mode"></span></div>
      <div class="hud-row">💰 <span id="h-money">৳0</span></div>
      <div class="hud-mission" id="h-mission">…</div>
    `;
    root.appendChild(card);

    const mapWrap = document.createElement('div');
    mapWrap.className = 'minimap-wrap';
    mapWrap.innerHTML = '<canvas id="minimap" width="440" height="440"></canvas>';
    mapWrap.addEventListener('click', () => mapWrap.classList.toggle('expanded'));
    root.appendChild(mapWrap);

    const panel = document.createElement('div');
    panel.className = 'debug-panel';
    panel.innerHTML = `
      <div class="dbg-row"><span id="h-fps">— FPS</span><span id="h-calls">— calls</span></div>
      <div class="dbg-row"><span>কোয়ালিটি</span>
        <span class="dbg-seg" id="h-tier">
          <button type="button" data-tier="low">Low</button><button type="button" data-tier="medium">Med</button><button type="button" data-tier="high">High</button>
        </span>
      </div>
      <div class="dbg-row"><span>সময়</span>
        <span class="dbg-seg" id="h-time">
          <button type="button" data-time="morning">সকাল</button><button type="button" data-time="golden">গোধূলি</button><button type="button" data-time="night">রাত</button>
        </span>
      </div>
      <div class="dbg-row"><button type="button" class="dbg-chip" id="h-sound">🔊 শব্দ</button></div>
    `;
    root.appendChild(panel);

    const q = (id: string): HTMLElement => {
      const el = document.getElementById(id);
      if (!el) throw new Error(`missing #${id}`);
      return el;
    };
    this.speedEl = q('h-speed');
    this.zoneEl = q('h-zone');
    this.moneyEl = q('h-money');
    this.modeEl = q('h-mode');
    this.missionEl = q('h-mission');
    this.fpsEl = q('h-fps');
    this.callsEl = q('h-calls');
    this.soundBtn = q('h-sound') as HTMLButtonElement;
    this.mapCtx = (document.getElementById('minimap') as HTMLCanvasElement | null)?.getContext('2d') ?? null;

    panel.querySelectorAll<HTMLButtonElement>('#h-tier button').forEach((b) => {
      const tier = b.dataset['tier'] as Tier;
      this.tierBtns.set(tier, b);
      b.addEventListener('click', () => this.onQuality?.(tier));
    });
    panel.querySelectorAll<HTMLButtonElement>('#h-time button').forEach((b) => {
      const tod = b.dataset['time'] as TimeOfDay;
      this.timeBtns.set(tod, b);
      b.addEventListener('click', () => this.onTime?.(tod));
    });
    this.soundBtn.addEventListener('click', () => this.onSoundToggle?.());
  }

  setTier(tier: Tier): void {
    for (const [k, b] of this.tierBtns) b.classList.toggle('active', k === tier);
  }

  setTime(t: TimeOfDay): void {
    for (const [k, b] of this.timeBtns) b.classList.toggle('active', k === t);
  }

  update(s: HudState, px: number, pz: number, yaw: number, tx: number, tz: number, hasTarget: boolean): void {
    if (s.speedKmh !== this.lastSpeed) {
      this.lastSpeed = s.speedKmh;
      this.speedEl.textContent = `${s.speedKmh} কিমি/ঘণ্টা`;
    }
    if (s.zone !== this.lastZone) {
      this.lastZone = s.zone;
      this.zoneEl.textContent = s.zone;
    }
    if (s.mission !== this.lastMission) {
      this.lastMission = s.mission;
      this.missionEl.textContent = s.mission;
    }
    if (s.money !== this.lastMoney) {
      this.lastMoney = s.money;
      this.moneyEl.textContent = `৳${s.money}`;
    }
    this.modeEl.textContent = s.onFoot ? '🚶 পায়ে হাঁটা' : '🚗';
    this.fpsEl.textContent = `${Math.round(1000 / Math.max(1, s.avgFrameMs))} FPS`;
    this.callsEl.textContent = `${s.calls} calls`;
    this.soundBtn.textContent = s.muted ? '🔇 বন্ধ' : '🔊 শব্দ';
    this.mapPulse += 0.06;
    if (this.mapCtx) this.drawMap(px, pz, yaw, tx, tz, hasTarget);
  }

  private drawMap(px: number, pz: number, yaw: number, tx: number, tz: number, hasTarget: boolean): void {
    const ctx = this.mapCtx;
    if (!ctx) return;
    ctx.setTransform(2, 0, 0, 2, 0, 0);
    const S = 220;
    const range = 330; // metres across
    const mx = (x: number): number => ((x + range / 2) / range) * S;
    const mz = (z: number): number => ((z + range / 2) / range) * S;
    ctx.fillStyle = '#2c4634';
    ctx.fillRect(0, 0, S, S);
    // River (east).
    ctx.fillStyle = '#2b5d6b';
    ctx.fillRect(mx(92), 0, mx(178) - mx(92), S);
    // Roads.
    ctx.strokeStyle = 'rgba(235,238,240,0.85)';
    ctx.lineWidth = 5;
    for (const x of VERTICAL_ROADS) {
      ctx.beginPath();
      ctx.moveTo(mx(x), 0);
      ctx.lineTo(mx(x), S);
      ctx.stroke();
    }
    for (const z of HORIZONTAL_ROADS) {
      ctx.beginPath();
      ctx.moveTo(0, mz(z));
      ctx.lineTo(S, mz(z));
      ctx.stroke();
    }
    if (hasTarget) {
      const r = 5 + Math.sin(this.mapPulse) * 1.6;
      ctx.fillStyle = '#ffb02e';
      ctx.beginPath();
      ctx.arc(mx(tx), mz(tz), r, 0, Math.PI * 2);
      ctx.fill();
    }
    // Player arrow (north up; rotate by yaw).
    const X = mx(px);
    const Y = mz(pz);
    ctx.save();
    ctx.translate(X, Y);
    ctx.rotate(-yaw);
    ctx.fillStyle = '#ffc53d';
    ctx.beginPath();
    ctx.moveTo(0, -7);
    ctx.lineTo(5, 6);
    ctx.lineTo(-5, 6);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
    ctx.fillStyle = 'rgba(255,255,255,0.9)';
    ctx.font = 'bold 11px sans-serif';
    ctx.fillText('উ', S - 16, 14);
  }
}
