export type QualityTier = 'low' | 'medium' | 'high';

export interface QualitySettings {
  maxDpr: number;
  shadowMapSize: number;
  fxaa: boolean;
  bloom: boolean;
}

export const QUALITY_PRESETS: Record<QualityTier, QualitySettings> = {
  low: { maxDpr: 0.8, shadowMapSize: 1024, fxaa: false, bloom: false },
  // Post chain (FXAA+bloom) is High-only per Phase 4: Medium renders
  // direct for maximum mobile FPS, High pays for measured polish.
  medium: { maxDpr: 1.0, shadowMapSize: 1024, fxaa: false, bloom: false },
  high: { maxDpr: 1.5, shadowMapSize: 2048, fxaa: true, bloom: true },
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
  private belowSinceMs: number | null = null;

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
    // Touch devices (phones/tablets in WebView) start at Medium: the
    // High preset's DPR 1.5 + bloom can timeout the GPU process on
    // the first frame before auto-downgrade reacts. Users can raise it.
    const isTouch = navigator.maxTouchPoints > 0 || 'ontouchstart' in window;
    if (isTouch) return 'medium';
    if (cores >= 8 && mem >= 8) return 'high';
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

  /**
   * Auto-quality monitor: steps DPR/shadow tier down only when average
   * FPS stays below 25 (frame > 40 ms) continuously for 3 seconds.
   * Cooldown after any change prevents oscillation.
   */
  evaluate(avgFrameMs: number): void {
    const now = performance.now();
    const below = avgFrameMs > 40;
    if (!below) {
      this.belowSinceMs = null;
      return;
    }
    if (this.belowSinceMs === null) this.belowSinceMs = now;
    if (now < this.cooldownUntilMs) return;
    if (now - this.belowSinceMs >= 3000 && this.tier !== 'low') {
      const lower = ORDER[ORDER.indexOf(this.tier) - 1];
      this.belowSinceMs = null;
      this.setTier(lower);
    }
  }
}
