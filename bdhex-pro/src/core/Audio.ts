/**
 * Synthesized Web Audio (no sample decode at boot): engine loop pitch
 * follows speed, horn, cash/pickup blips, crash noise, splash.
 * Context unlocks on first gesture.
 */
export class AudioFx {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private engOsc: OscillatorNode | null = null;
  private engOsc2: OscillatorNode | null = null;
  private engGain: GainNode | null = null;
  private noiseBuf: AudioBuffer | null = null;
  muted = false;

  unlock(): void {
    if (!this.ctx) {
      const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AC) return;
      this.ctx = new AC();
      this.master = this.ctx.createGain();
      this.master.gain.value = this.muted ? 0 : 0.8;
      this.master.connect(this.ctx.destination);
      const c = this.ctx;
      const filt = c.createBiquadFilter();
      filt.type = 'lowpass';
      filt.frequency.value = 420;
      this.engGain = c.createGain();
      this.engGain.gain.value = 0;
      this.engOsc = c.createOscillator();
      this.engOsc.type = 'sawtooth';
      this.engOsc.frequency.value = 54;
      this.engOsc2 = c.createOscillator();
      this.engOsc2.type = 'square';
      this.engOsc2.frequency.value = 27;
      this.engOsc.connect(filt);
      this.engOsc2.connect(filt);
      filt.connect(this.engGain);
      this.engGain.connect(this.master);
      this.engOsc.start();
      this.engOsc2.start();
      (this as { filt?: BiquadFilterNode }).filt = filt;
    }
    if (this.ctx.state === 'suspended') void this.ctx.resume();
  }

  setEngine(norm: number, running: boolean): void {
    if (!this.ctx || !this.engOsc || !this.engGain) return;
    const t = this.ctx.currentTime;
    const n = Math.min(1, Math.max(0, norm));
    this.engOsc.frequency.setTargetAtTime(52 + n * 155, t, 0.09);
    this.engOsc2?.frequency.setTargetAtTime(26 + n * 78, t, 0.09);
    const filt = (this as { filt?: BiquadFilterNode }).filt;
    filt?.frequency.setTargetAtTime(380 + n * 950, t, 0.1);
    this.engGain.gain.setTargetAtTime(running ? 0.032 + n * 0.05 : 0, t, 0.12);
  }

  private blip(f0: number, f1: number, dur: number, gain: number, type: OscillatorType = 'sine', delay = 0): void {
    if (!this.ctx || !this.master) return;
    const c = this.ctx;
    const t0 = c.currentTime + delay;
    const o = c.createOscillator();
    const g = c.createGain();
    o.type = type;
    o.frequency.setValueAtTime(f0, t0);
    o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t0 + dur);
    g.gain.setValueAtTime(gain, t0);
    g.gain.exponentialRampToValueAtTime(0.001, t0 + dur);
    o.connect(g);
    g.connect(this.master);
    o.start(t0);
    o.stop(t0 + dur + 0.02);
  }

  horn(): void {
    this.blip(400, 400, 0.3, 0.15, 'square');
    this.blip(503, 503, 0.3, 0.15, 'square');
  }

  cash(): void {
    this.blip(880, 880, 0.09, 0.13);
    this.blip(1318, 1318, 0.17, 0.13, 'sine', 0.09);
  }

  pickup(): void {
    this.blip(659, 988, 0.16, 0.12);
  }

  splash(): void {
    this.blip(330, 90, 0.24, 0.11);
  }

  crash(): void {
    if (!this.ctx || !this.master) return;
    const c = this.ctx;
    if (!this.noiseBuf) {
      const len = Math.floor(c.sampleRate * 0.28);
      this.noiseBuf = c.createBuffer(1, len, c.sampleRate);
      const d = this.noiseBuf.getChannelData(0);
      for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len);
    }
    const src = c.createBufferSource();
    src.buffer = this.noiseBuf;
    const f = c.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.value = 850;
    const g = c.createGain();
    g.gain.setValueAtTime(0.3, c.currentTime);
    g.gain.exponentialRampToValueAtTime(0.001, c.currentTime + 0.28);
    src.connect(f);
    f.connect(g);
    g.connect(this.master);
    src.start();
  }

  setMuted(m: boolean): void {
    this.muted = m;
    if (this.ctx && this.master) this.master.gain.setTargetAtTime(m ? 0 : 0.8, this.ctx.currentTime, 0.03);
  }
}
