/**
 * Single authoritative loop: fixed-step simulation (default 60 Hz)
 * decoupled from render rate, large frame gaps clamped (tab suspend,
 * thermal hiccups), rolling frame-time EMA for the quality/FPS HUD.
 */
export class Loop {
  private raf = 0;
  private lastMs = 0;
  private acc = 0;
  private fpsCbAtMs = 0;
  private watchdog: ReturnType<typeof setInterval> | null = null;
  avgFrameMs = 16.7;
  onFps: ((avgMs: number) => void) | null = null;

  constructor(
    private readonly fixedDt: number,
    private readonly step: (dt: number) => void,
    private readonly render: (alpha: number) => void,
  ) {}

  start(): void {
    this.lastMs = performance.now();
    const tick = (now: number): void => {
      this.raf = requestAnimationFrame(tick);
      let dt = (now - this.lastMs) / 1000;
      this.lastMs = now;
      if (dt > 0.1) dt = 0.1; // clamp after suspend/resume
      const dtMs = dt * 1000;
      this.avgFrameMs += (dtMs - this.avgFrameMs) * 0.05;
      if (now - this.fpsCbAtMs > 500) {
        this.fpsCbAtMs = now;
        this.onFps?.(this.avgFrameMs);
      }
      this.acc += dt;
      let steps = 0;
      while (this.acc >= this.fixedDt && steps < 5) {
        this.step(this.fixedDt);
        this.acc -= this.fixedDt;
        steps++;
      }
      if (steps >= 5) this.acc = 0; // drop backlog instead of spiral
      this.render(this.acc / this.fixedDt);
    };
    this.raf = requestAnimationFrame(tick);
    // Watchdog fallback: some Android WebViews / backgrounded tabs
    // stop delivering requestAnimationFrame entirely, which would
    // freeze simulation + camera. If no tick lands for 300 ms, drive
    // ticks manually from an interval (dt is clamped, so a resumed
    // rAF chain cannot spiral).
    this.watchdog = setInterval(() => {
      if (performance.now() - this.lastMs > 300) tick(performance.now());
    }, 100);
  }

  stop(): void {
    cancelAnimationFrame(this.raf);
    this.raf = 0;
    if (this.watchdog) {
      clearInterval(this.watchdog);
      this.watchdog = null;
    }
  }
}
