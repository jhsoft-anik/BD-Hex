/**
 * Fixed-step simulation (60 Hz) with clamped dt and a watchdog: some
 * Android WebViews stop delivering requestAnimationFrame, which would
 * freeze sim+camera. If no tick lands for 300 ms, drive ticks from an
 * interval until rAF resumes (dt clamp prevents spiral).
 */
export class Loop {
  private raf = 0;
  private timer: ReturnType<typeof setInterval> | null = null;
  private lastMs = 0;
  private acc = 0;
  private fpsAt = 0;
  avgFrameMs = 16.7;
  onFps: ((avgMs: number) => void) | null = null;

  constructor(
    private readonly fixedDt: number,
    private readonly step: (dt: number) => void,
    private readonly render: () => void,
  ) {}

  start(): void {
    this.lastMs = performance.now();
    const tick = (now: number): void => {
      this.raf = requestAnimationFrame(tick);
      let dt = (now - this.lastMs) / 1000;
      this.lastMs = now;
      if (dt > 0.1) dt = 0.1;
      this.avgFrameMs += (dt * 1000 - this.avgFrameMs) * 0.06;
      if (now - this.fpsAt > 500) {
        this.fpsAt = now;
        this.onFps?.(this.avgFrameMs);
      }
      this.acc += dt;
      let n = 0;
      while (this.acc >= this.fixedDt && n < 5) {
        this.step(this.fixedDt);
        this.acc -= this.fixedDt;
        n++;
      }
      if (n >= 5) this.acc = 0;
      this.render();
    };
    this.raf = requestAnimationFrame(tick);
    this.timer = setInterval(() => {
      if (performance.now() - this.lastMs > 300) tick(performance.now());
    }, 100);
  }

  stop(): void {
    cancelAnimationFrame(this.raf);
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
  }
}
