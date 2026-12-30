/**
 * Synthesized Web Audio SFX (no asset decode stalls / autoplay issues):
 * engine loop whose pitch follows speed, horn, crash noise, cash and
 * pickup blips — same roles as the legacy synthesized .wav set, which
 * is also copied to public/assets/sounds/ for a later sample-based pass.
 * Context is created/resumed on first user gesture (unlock()).
 */
export class AudioManager {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private engineOsc: OscillatorNode | null = null;
  private engineOsc2: OscillatorNode | null = null;
  private engineGain: GainNode | null = null;
  private engineFilter: BiquadFilterNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private readonly samples = new Map<string, AudioBuffer>();
  private engineSource: AudioBufferSourceNode | null = null;
  private samplesRequested = false;
  muted = false;

  /** Fetch+decode real .wav samples (manifest sounds); failures keep synth fallback. */
  async loadSamples(urls: Record<string, string>): Promise<void> {
    if (!this.ctx || this.samplesRequested) return;
    this.samplesRequested = true;
    const entries = Object.entries(urls);
    await Promise.all(
      entries.map(async ([name, url]) => {
        try {
          const res = await fetch(url);
          if (!res.ok) return;
          const buf = await this.ctx!.decodeAudioData(await res.arrayBuffer());
          this.samples.set(name, buf);
        } catch {
          /* keep synthesized fallback for this sound */
        }
      }),
    );
    this.maybeStartEngineSample();
  }

  private maybeStartEngineSample(): void {
    if (!this.ctx || !this.master || this.engineSource) return;
    const buf = this.samples.get('engine');
    if (!buf) return;
    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    src.loop = true;
    const g = this.ctx.createGain();
    g.gain.value = 0;
    src.connect(g);
    g.connect(this.master);
    src.start();
    this.engineSource = src;
    this.engineSampleGain = g;
    if (this.engineGain) this.engineGain.gain.setTargetAtTime(0, this.ctx.currentTime, 0.05);
  }

  private engineSampleGain: GainNode | null = null;

  playSample(name: string, gain = 0.5, rate = 1): boolean {
    if (!this.ctx || !this.master) return false;
    const buf = this.samples.get(name);
    if (!buf) return false;
    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    src.playbackRate.value = rate;
    const g = this.ctx.createGain();
    g.gain.value = gain;
    src.connect(g);
    g.connect(this.master);
    src.start();
    return true;
  }

  unlock(): void {
    if (!this.ctx) {
      const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AC) return;
      this.ctx = new AC();
      this.master = this.ctx.createGain();
      this.master.gain.value = this.muted ? 0 : 0.85;
      this.master.connect(this.ctx.destination);
      this.startEngine();
    }
    if (this.ctx.state === 'suspended') void this.ctx.resume();
  }

  private startEngine(): void {
    if (!this.ctx || !this.master) return;
    const ctx = this.ctx;
    this.engineFilter = ctx.createBiquadFilter();
    this.engineFilter.type = 'lowpass';
    this.engineFilter.frequency.value = 420;
    this.engineGain = ctx.createGain();
    this.engineGain.gain.value = 0;
    this.engineOsc = ctx.createOscillator();
    this.engineOsc.type = 'sawtooth';
    this.engineOsc.frequency.value = 55;
    this.engineOsc2 = ctx.createOscillator();
    this.engineOsc2.type = 'square';
    this.engineOsc2.frequency.value = 28;
    this.engineOsc.connect(this.engineFilter);
    this.engineOsc2.connect(this.engineFilter);
    this.engineFilter.connect(this.engineGain);
    this.engineGain.connect(this.master);
    this.engineOsc.start();
    this.engineOsc2.start();
  }

  /** norm: 0..1 speed fraction; running=false (on foot) silences it. */
  setEngine(norm: number, running: boolean): void {
    if (!this.ctx) return;
    if (this.engineSource) {
      const n = Math.min(1, Math.max(0, norm));
      this.engineSource.playbackRate.setTargetAtTime(0.65 + n * 1.1, this.ctx.currentTime, 0.08);
      this.engineSampleGain?.gain.setTargetAtTime(running ? 0.1 + n * 0.16 : 0, this.ctx.currentTime, 0.12);
      return;
    }
    if (!this.engineOsc || !this.engineGain || !this.engineFilter) return;
    const t = this.ctx.currentTime;
    const n = Math.min(1, Math.max(0, norm));
    this.engineOsc.frequency.setTargetAtTime(52 + n * 150, t, 0.08);
    this.engineOsc2?.frequency.setTargetAtTime(26 + n * 76, t, 0.08);
    this.engineFilter.frequency.setTargetAtTime(380 + n * 900, t, 0.1);
    this.engineGain.gain.setTargetAtTime(running ? 0.035 + n * 0.05 : 0, t, 0.12);
  }

  private blip(freq: number, freqEnd: number, dur: number, gain: number, type: OscillatorType = 'sine', delay = 0): void {
    if (!this.ctx || !this.master) return;
    const ctx = this.ctx;
    const t0 = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t0);
    osc.frequency.exponentialRampToValueAtTime(Math.max(20, freqEnd), t0 + dur);
    g.gain.setValueAtTime(gain, t0);
    g.gain.exponentialRampToValueAtTime(0.001, t0 + dur);
    osc.connect(g);
    g.connect(this.master);
    osc.start(t0);
    osc.stop(t0 + dur + 0.02);
  }

  horn(): void {
    if (this.playSample('horn', 0.7)) return;
    this.blip(370, 370, 0.32, 0.16, 'square');
    this.blip(466, 466, 0.32, 0.16, 'square');
  }

  cash(): void {
    if (this.playSample('cash', 0.6)) return;
    this.blip(880, 880, 0.09, 0.14, 'sine');
    this.blip(1318, 1318, 0.16, 0.14, 'sine', 0.09);
  }

  splash(): void {
    if (this.playSample('splash', 0.7)) return;
    this.blip(300, 90, 0.22, 0.12, 'sine');
  }

  pickup(): void {
    if (this.playSample('pickup', 0.6)) return;
    this.blip(659, 988, 0.14, 0.13, 'sine');
  }

  crash(): void {
    if (this.playSample('crash', 0.8)) return;
    if (!this.ctx || !this.master) return;
    const ctx = this.ctx;
    if (!this.noiseBuffer) {
      const len = Math.floor(ctx.sampleRate * 0.3);
      this.noiseBuffer = ctx.createBuffer(1, len, ctx.sampleRate);
      const data = this.noiseBuffer.getChannelData(0);
      for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / len);
    }
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 900;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.28, ctx.currentTime);
    g.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.28);
    src.connect(filter);
    filter.connect(g);
    g.connect(this.master);
    src.start();
  }

  setMuted(muted: boolean): void {
    this.muted = muted;
    if (this.ctx && this.master) {
      this.master.gain.setTargetAtTime(muted ? 0 : 0.85, this.ctx.currentTime, 0.03);
    }
  }
}
