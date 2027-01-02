export type Tier = 'low' | 'medium' | 'high';

export interface TierSettings {
  dpr: number;
  shadowSize: number; // 0 = shadows off
  grassClusters: number;
  trafficAgents: number; // max visible AI vehicles
  dust: boolean;
}

export const TIERS: Record<Tier, TierSettings> = {
  low: { dpr: 0.85, shadowSize: 0, grassClusters: 0, trafficAgents: 3, dust: false },
  medium: { dpr: 1.0, shadowSize: 1024, grassClusters: 150, trafficAgents: 5, dust: false },
  high: { dpr: 1.5, shadowSize: 1024, grassClusters: 320, trafficAgents: 7, dust: true },
};

const ORDER: Tier[] = ['low', 'medium', 'high'];

/**
 * Real quality tiers + auto-degrade: if average frame time stays
 * above 40 ms (~<25 FPS) for 2 s, step down one tier (max once per
 * 4 s). Touch devices start at Medium — High's DPR spike can stall
 * weak mobile GPUs before the monitor reacts.
 */
export class Quality {
  tier: Tier;
  onChange: ((tier: Tier, s: TierSettings) => void) | null = null;
  private belowSince = 0;
  private lastChangeAt = 0;

  constructor() {
    this.tier = Quality.autoTier();
  }

  get settings(): TierSettings {
    return TIERS[this.tier];
  }

  static autoTier(): Tier {
    const isTouch = navigator.maxTouchPoints > 0 || 'ontouchstart' in window;
    if (isTouch) return 'medium';
    return 'high';
  }

  setTier(tier: Tier): void {
    if (tier === this.tier) return;
    this.tier = tier;
    this.lastChangeAt = performance.now();
    this.belowSince = 0;
    this.onChange?.(tier, this.settings);
  }

  cycle(): Tier {
    const next = ORDER[(ORDER.indexOf(this.tier) + 1) % ORDER.length];
    this.setTier(next);
    return next;
  }

  evaluate(avgFrameMs: number): void {
    const now = performance.now();
    if (avgFrameMs <= 40) {
      this.belowSince = 0;
      return;
    }
    if (this.belowSince === 0) this.belowSince = now;
    if (now - this.belowSince >= 2000 && now - this.lastChangeAt >= 4000 && this.tier !== 'low') {
      this.setTier(ORDER[ORDER.indexOf(this.tier) - 1]);
    }
  }
}
