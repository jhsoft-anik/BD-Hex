import type { QualityTier } from '../core/QualityManager';
import type { TimeOfDay } from '../rendering/Atmosphere';
import { t } from './i18n';

export interface DebugCallbacks {
  onTimeOfDay: (t: TimeOfDay) => void;
  onQuality: (tier: QualityTier) => void;
  onFogDensity: (density: number) => void;
  onExposure: (value: number) => void;
  onMonsoon: (on: boolean) => void;
}

const TIME_LABELS: Record<TimeOfDay, string> = {
  morning: 'Morning',
  golden: 'Golden Hour',
  night: 'Night',
};

/**
 * Tiny collapsible dev panel: time of day (Morning / Golden Hour /
 * Night), quality tier (Low/Med/High), fog density + exposure sliders
 * and a live FPS counter. Collapsed by default on small screens.
 */
export class DebugPanel {
  onFps: ((fps: number) => void) | null = null;

  private readonly root: HTMLElement;
  private readonly body: HTMLElement;
  private readonly fpsEl: HTMLElement;
  private readonly fogSlider: HTMLInputElement;
  private readonly expSlider: HTMLInputElement;
  private readonly timeButtons = new Map<TimeOfDay, HTMLButtonElement>();
  private readonly qualityButtons = new Map<QualityTier, HTMLButtonElement>();
  private collapsed = false;

  constructor(parent: HTMLElement, private readonly cb: DebugCallbacks) {
    this.root = document.createElement('div');
    this.root.className = 'debug-panel';
    this.root.innerHTML = `
      <button type="button" class="debug-toggle" aria-label="Debug panel">⚙️</button>
      <div class="debug-body">
        <div class="debug-row"><span>${t('timeOfDay')}</span>
          <span class="debug-seg" id="dbg-time"></span>
        </div>
        <div class="debug-row"><span>${t('quality')}</span>
          <span class="debug-seg" id="dbg-quality"></span>
        </div>
        <label class="debug-slider"><input id="dbg-monsoon" type="checkbox" /> ${t('monsoon')}</label>
        <label class="debug-slider">${t('fog')}
          <input id="dbg-fog" type="range" min="0" max="0.004" step="0.0001" value="0.0013" />
          <span id="dbg-fog-val"></span>
        </label>
        <label class="debug-slider">${t('exposure')}
          <input id="dbg-exp" type="range" min="0.2" max="2" step="0.02" value="0.62" />
          <span id="dbg-exp-val"></span>
        </label>
        <div class="debug-row"><span>FPS</span><span id="dbg-fps">—</span></div>
      </div>
    `;
    parent.appendChild(this.root);
    this.body = this.root.querySelector('.debug-body') as HTMLElement;

    const seg = (id: string, items: Array<[string, string]>): HTMLButtonElement[] => {
      const wrap = this.root.querySelector(id) as HTMLElement;
      return items.map(([key, label]) => {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'debug-seg-btn';
        b.textContent = label;
        b.dataset['value'] = key;
        wrap.appendChild(b);
        return b;
      });
    };
    for (const [tod, btn] of seg('#dbg-time', [
      ['morning', TIME_LABELS.morning],
      ['golden', TIME_LABELS.golden],
      ['night', TIME_LABELS.night],
    ]).map((b, i) => [(['morning', 'golden', 'night'] as TimeOfDay[])[i], b] as const)) {
      this.timeButtons.set(tod, btn);
      btn.addEventListener('click', () => {
        this.setTimeOfDay(tod);
        this.cb.onTimeOfDay(tod);
      });
    }
    for (const [tier, btn] of seg('#dbg-quality', [
      ['low', 'Low'],
      ['medium', 'Med'],
      ['high', 'High'],
    ]).map((b, i) => [(['low', 'medium', 'high'] as QualityTier[])[i], b] as const)) {
      this.qualityButtons.set(tier, btn);
      btn.addEventListener('click', () => {
        this.setQuality(tier);
        this.cb.onQuality(tier);
      });
    }

    const monsoonBox = this.root.querySelector('#dbg-monsoon') as HTMLInputElement;
    monsoonBox.addEventListener('change', () => this.cb.onMonsoon(monsoonBox.checked));
    this.fogSlider = this.root.querySelector('#dbg-fog') as HTMLInputElement;
    this.expSlider = this.root.querySelector('#dbg-exp') as HTMLInputElement;
    this.fpsEl = this.root.querySelector('#dbg-fps') as HTMLElement;
    const fogVal = this.root.querySelector('#dbg-fog-val') as HTMLElement;
    const expVal = this.root.querySelector('#dbg-exp-val') as HTMLElement;
    const syncLabels = (): void => {
      fogVal.textContent = Number(this.fogSlider.value).toFixed(4);
      expVal.textContent = Number(this.expSlider.value).toFixed(2);
    };
    this.fogSlider.addEventListener('input', () => {
      syncLabels();
      this.cb.onFogDensity(Number(this.fogSlider.value));
    });
    this.expSlider.addEventListener('input', () => {
      syncLabels();
      this.cb.onExposure(Number(this.expSlider.value));
    });
    syncLabels();

    const toggle = this.root.querySelector('.debug-toggle') as HTMLButtonElement;
    toggle.addEventListener('click', () => this.setCollapsed(!this.collapsed));
    if (window.innerWidth < 560) this.setCollapsed(true);
  }

  setCollapsed(c: boolean): void {
    this.collapsed = c;
    this.body.style.display = c ? 'none' : '';
  }

  setTimeOfDay(tod: TimeOfDay): void {
    for (const [k, b] of this.timeButtons) b.classList.toggle('active', k === tod);
  }

  setQuality(tier: QualityTier): void {
    for (const [k, b] of this.qualityButtons) b.classList.toggle('active', k === tier);
  }

  setFogDensity(v: number): void {
    this.fogSlider.value = String(v);
    this.fogSlider.dispatchEvent(new Event('input'));
  }

  setExposure(v: number): void {
    this.expSlider.value = String(v);
    this.expSlider.dispatchEvent(new Event('input'));
  }

  setMonsoon(on: boolean): void {
    const box = this.root.querySelector('#dbg-monsoon') as HTMLInputElement | null;
    if (box) box.checked = on;
  }

  updateFps(avgFrameMs: number): void {
    const fps = Math.round(1000 / Math.max(1, avgFrameMs));
    this.fpsEl.textContent = String(fps);
    this.onFps?.(fps);
  }
}
