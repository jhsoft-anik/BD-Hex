export type QualityTier = 'low' | 'medium' | 'high';

export interface QualitySettings {
  maxDpr: number;
  shadowMapSize: number;
  fxaa: boolean;
}

export const QUALITY_PRESETS: Record<QualityTier, QualitySettings> = {
  low: { maxDpr: 1.0, shadowMapSize: 1024, fxaa: false },
  medium: { maxDpr: 1.25, shadowMapSize: 1024, fxaa: true },
  high: { maxDpr: 1.5, shadowMapSize: 2048, fxaa: true },
};

const ORDER: QualityTier[] = ['low', 'medium', 'high'];

/**
 * Quality tiers change real renderer settings (DPR cap, shadow map
 * size, post FXAA) — never just labels. Auto-start tier is picked from
 * device hints; auto-downgrade uses frame-time windows with a cooldown
 * so it cannot oscillate every frame.
 */
export class QualityManager {
  tier: QualityTier;
  onChange: ((tier: QualityTier, settings: QualitySettings) => void) | null = null;
  private cooldownUntilMs = 0;

  constructor() {
    this.tier = QualityManager.autoTier();
  }

  get settings(): QualitySettings {
    return QUALITY_PRESETS[this.tier];
  }

  static autoTier(): QualityTier {
    const cores = navigator.hardwareConcurrency ?? 4;
    const mem = (navigator as Navigator & { deviceMemory?: number }).deviceMemory ?? 4;
    if (cores <= 4 || mem <= 3) return 'low';
    if (cores >= 6 && mem >= 6) return 'high';
    return 'medium';
  }

  setTier(tier: QualityTier): void {
    if (tier === this.tier) return;
    this.tier = tier;
    this.cooldownUntilMs = performance.now() + 8000;
    this.onChange?.(tier, this.settings);
  }

  cycle(): QualityTier {
    const next = ORDER[(ORDER.indexOf(this.tier) + 1) % ORDER.length];
    this.setTier(next);
    return next;
  }

  /** Downgrade one tier if the rolling frame time stays above budget. */
  evaluate(avgFrameMs: number): void {
    const now = performance.now();
    if (now < this.cooldownUntilMs) return;
    if (avgFrameMs > 36 && this.tier !== 'low') {
      const lower = ORDER[ORDER.indexOf(this.tier) - 1];
      this.setTier(lower);
    }
  }
}
