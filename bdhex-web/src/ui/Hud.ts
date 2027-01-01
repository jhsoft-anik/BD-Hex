import { BORDER_LONLAT, DISTRICTS, RIVERS } from '../world/districtData';
import { latToWorldZ, lonToWorldX, worldXToLon, worldZToLat } from '../world/geo';
import { type Locale, DEFAULT_LOCALE, t } from './i18n';
import './styles.css';

export interface HudState {
  speedKmh: number;
  district: string;
  mission: string;
  money: number;
  onFoot: boolean;
  qualityLabel: string;
  timeLabel: string;
  muted: boolean;
  avgFrameMs: number;
}

/**
 * Minimal single-language HUD (Bengali default, see i18n.ts): speed,
 * district, mission, money, quality/time/sound chips, and a canvas
 * minimap with the Bangladesh outline (border port), district pins,
 * mission target and player arrow.
 */
export class Hud {
  onDistrictJump: ((districtName: string) => void) | null = null;
  onQualityCycle: (() => void) | null = null;
  onTimeCycle: (() => void) | null = null;
  onSoundToggle: (() => void) | null = null;

  private readonly locale: Locale;
  private readonly speedEl: HTMLElement;
  private readonly districtEl: HTMLElement;
  private readonly missionEl: HTMLElement;
  private readonly moneyEl: HTMLElement;
  private readonly onFootEl: HTMLElement;
  private readonly qualityEl: HTMLButtonElement;
  private readonly timeEl: HTMLButtonElement;
  private readonly soundEl: HTMLButtonElement;
  private readonly fpsEl: HTMLElement;
  private readonly mapCtx: CanvasRenderingContext2D | null;
  private lastMission = '';
  private lastDistrict = '';
  private lastMoney = -1;
  private lastSpeed = -1;

  constructor(root: HTMLElement, locale: Locale = DEFAULT_LOCALE) {
    this.locale = locale;
    const card = document.createElement('div');
    card.className = 'hud-card';
    card.innerHTML = `
      <div class="hud-title">${t('title', locale)}</div>
      <div class="hud-speed" id="hud-speed">0 ${locale === 'bn' ? 'কিমি/ঘণ্টা' : 'km/h'}</div>
      <div class="hud-row">📍 <span id="hud-district">Dhaka</span></div>
      <div class="hud-row">💰 <span id="hud-money">৳0</span> <span id="hud-onfoot"></span></div>
      <div class="hud-mission" id="hud-mission">…</div>
      <div class="hud-jump">
        <select id="hud-jela-select" aria-label="${t('chooseDistrict', locale)}"></select>
        <button type="button" class="hud-chip" id="hud-jela-go">${t('districtJump', locale)}</button>
      </div>
      <div class="hud-buttons">
        <button type="button" class="hud-chip" id="hud-quality">${t('quality', locale)}: —</button>
        <button type="button" class="hud-chip" id="hud-time">${t('timeOfDay', locale)}: —</button>
        <button type="button" class="hud-chip" id="hud-sound">🔊</button>
        <span class="hud-row" id="hud-fps" style="align-self:center"></span>
      </div>
    `;
    root.appendChild(card);

    const minimapWrap = document.createElement('div');
    minimapWrap.className = 'minimap-wrap';
    minimapWrap.title = t('minimapTitle', locale);
    minimapWrap.innerHTML = `<canvas id="minimap" width="340" height="400" aria-label="${t('minimapTitle', locale)}"></canvas>`;
    minimapWrap.addEventListener('click', () => minimapWrap.classList.toggle('expanded'));
    root.appendChild(minimapWrap);

    const q = (id: string): HTMLElement => {
      const el = document.getElementById(id);
      if (!el) throw new Error(`HUD element missing: ${id}`);
      return el;
    };
    this.speedEl = q('hud-speed');
    this.districtEl = q('hud-district');
    this.moneyEl = q('hud-money');
    this.onFootEl = q('hud-onfoot');
    this.missionEl = q('hud-mission');
    this.fpsEl = q('hud-fps');
    this.qualityEl = q('hud-quality') as HTMLButtonElement;
    this.timeEl = q('hud-time') as HTMLButtonElement;
    this.soundEl = q('hud-sound') as HTMLButtonElement;
    this.mapCtx = (document.getElementById('minimap') as HTMLCanvasElement | null)?.getContext('2d') ?? null;

    const jelaSelect = document.getElementById('hud-jela-select') as HTMLSelectElement;
    for (const d of DISTRICTS) {
      const opt = document.createElement('option');
      opt.value = d.name;
      opt.textContent = d.name;
      jelaSelect.appendChild(opt);
    }
    const jelaGo = document.getElementById('hud-jela-go') as HTMLButtonElement;
    jelaGo.addEventListener('click', () => this.onDistrictJump?.(jelaSelect.value));

    this.qualityEl.addEventListener('click', () => this.onQualityCycle?.());
    this.timeEl.addEventListener('click', () => this.onTimeCycle?.());
    this.soundEl.addEventListener('click', () => this.onSoundToggle?.());
  }

  update(state: HudState, playerX: number, playerZ: number, targetX: number, targetZ: number, hasTarget: boolean): void {
    if (state.speedKmh !== this.lastSpeed) {
      this.lastSpeed = state.speedKmh;
      this.speedEl.textContent = `${state.speedKmh} ${this.locale === 'bn' ? 'কিমি/ঘণ্টা' : 'km/h'}`;
    }
    if (state.district !== this.lastDistrict) {
      this.lastDistrict = state.district;
      this.districtEl.textContent = state.district;
    }
    if (state.money !== this.lastMoney) {
      this.lastMoney = state.money;
      this.moneyEl.textContent = `৳${state.money}`;
    }
    if (state.mission !== this.lastMission) {
      this.lastMission = state.mission;
      this.missionEl.textContent = state.mission;
    }
    this.onFootEl.textContent = state.onFoot ? '🚶' : '🚗';
    this.qualityEl.textContent = `${t('quality', this.locale)}: ${state.qualityLabel}`;
    this.timeEl.textContent = `${t('timeOfDay', this.locale)}: ${state.timeLabel}`;
    this.soundEl.textContent = state.muted ? '🔇' : '🔊';
    const fps = Math.round(1000 / Math.max(1, state.avgFrameMs));
    this.fpsEl.textContent = `${fps} FPS`;

    if (this.mapCtx) this.drawMinimap(playerX, playerZ, targetX, targetZ, hasTarget);
  }

  private drawMinimap(px: number, pz: number, tx: number, tz: number, hasTarget: boolean): void {
    const ctx = this.mapCtx;
    if (!ctx) return;
    ctx.setTransform(2, 0, 0, 2, 0, 0); // 340x400 backing, draw in 170x200 space
    const W = 170;
    const H = 200;
    const minLon = 88.0;
    const maxLon = 92.7;
    const minLat = 20.5;
    const maxLat = 26.7;
    const mx = (lon: number): number => ((lon - minLon) / (maxLon - minLon)) * W;
    const my = (lat: number): number => H - ((lat - minLat) / (maxLat - minLat)) * H;

    ctx.fillStyle = '#274b63';
    ctx.fillRect(0, 0, W, H);

    // Landmass from the border polygon.
    ctx.fillStyle = '#5d8435';
    ctx.beginPath();
    BORDER_LONLAT.forEach(([lon, lat], i) => {
      const X = mx(lon);
      const Y = my(lat);
      if (i === 0) ctx.moveTo(X, Y);
      else ctx.lineTo(X, Y);
    });
    ctx.closePath();
    ctx.fill();

    // Rivers (legacy stroke #6EC3FF).
    ctx.strokeStyle = '#6ec3ff';
    ctx.lineWidth = 1.6;
    for (const river of RIVERS) {
      ctx.beginPath();
      river.points.forEach(([lat, lon], i) => {
        if (i === 0) ctx.moveTo(mx(lon), my(lat));
        else ctx.lineTo(mx(lon), my(lat));
      });
      ctx.stroke();
    }

    // District pins.
    ctx.fillStyle = 'rgba(255,255,255,0.65)';
    for (const d of DISTRICTS) {
      ctx.fillRect(mx(d.lon) - 1, my(d.lat) - 1, 2, 2);
    }

    const toMap = (wx: number, wz: number): [number, number] => [
      mx(worldXToLon(wx)),
      my(worldZToLat(wz)),
    ];

    if (hasTarget) {
      const [X, Y] = toMap(tx, tz);
      ctx.fillStyle = '#ff5252';
      ctx.beginPath();
      ctx.arc(X, Y, 4, 0, Math.PI * 2);
      ctx.fill();
    }

    const [X, Y] = toMap(px, pz);
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(X, Y, 4, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#ffc53d';
    ctx.lineWidth = 2;
    ctx.stroke();
  }
}

export { lonToWorldX, latToWorldZ };
