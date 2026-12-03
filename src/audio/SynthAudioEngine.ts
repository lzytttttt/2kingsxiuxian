import type { SfxName } from '../engine/EventBus';

type Wave = OscillatorType;

/** 程序化国风五声音阶音效引擎（Web Audio API，零音频资源依赖） */
export class SynthAudioEngine {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  muted = false;
  volume = 0.6;

  init(): void {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') void this.ctx.resume();
      return;
    }
    try {
      const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      this.ctx = new Ctor();
      const master = this.ctx.createGain();
      master.gain.value = this.muted ? 0 : this.volume;
      master.connect(this.ctx.destination);
      this.master = master;

      const length = Math.floor(this.ctx.sampleRate * 1.2);
      const buffer = this.ctx.createBuffer(1, length, this.ctx.sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < length; i++) {
        data[i] = (Math.random() * 2 - 1) * (1 - i / length);
      }
      this.noiseBuffer = buffer;
    } catch {
      this.ctx = null;
    }
  }

  setMuted(muted: boolean): void {
    this.muted = muted;
    if (this.master) this.master.gain.value = muted ? 0 : this.volume;
  }

  setVolume(v: number): void {
    this.volume = Math.max(0, Math.min(1, v));
    if (this.master && !this.muted) this.master.gain.value = this.volume;
  }

  private tone(
    freq: number,
    dur: number,
    type: Wave,
    gain: number,
    slideTo?: number,
    delay = 0,
    detune = 0,
  ): void {
    const ctx = this.ctx;
    const master = this.master;
    if (!ctx || !master) return;
    const t0 = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t0);
    if (slideTo !== undefined) osc.frequency.exponentialRampToValueAtTime(Math.max(20, slideTo), t0 + dur);
    osc.detune.value = detune;
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, gain), t0 + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(g);
    g.connect(master);
    osc.start(t0);
    osc.stop(t0 + dur + 0.02);
  }

  private noise(dur: number, gain: number, filterFreq: number, delay = 0, type: BiquadFilterType = 'highpass'): void {
    const ctx = this.ctx;
    const master = this.master;
    if (!ctx || !master || !this.noiseBuffer) return;
    const t0 = ctx.currentTime + delay;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const filter = ctx.createBiquadFilter();
    filter.type = type;
    filter.frequency.value = filterFreq;
    const g = ctx.createGain();
    g.gain.setValueAtTime(gain, t0);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    src.connect(filter);
    filter.connect(g);
    g.connect(master);
    src.start(t0);
    src.stop(t0 + dur + 0.02);
  }

  play(name: SfxName, distance = 0): void {
    if (!this.ctx || this.muted) return;
    const atten = Math.max(0.18, 1 - distance / 620);
    switch (name) {
      case 'coin':
        this.tone(920, 0.08, 'sine', 0.12 * atten, 1480);
        this.tone(1380, 0.06, 'triangle', 0.05 * atten, 1680, 0.02);
        break;
      case 'coinDropped':
        this.tone(680, 0.07, 'sine', 0.1 * atten, 920);
        break;
      case 'build':
        this.tone(196, 0.14, 'triangle', 0.11 * atten, 262);
        this.noise(0.08, 0.04 * atten, 900, 0, 'bandpass');
        break;
      case 'buildDone':
        this.tone(523.25, 0.55, 'sine', 0.12 * atten, 523.25);
        this.tone(783.99, 0.5, 'sine', 0.06 * atten, 783.99, 0.03);
        this.tone(1046.5, 0.4, 'sine', 0.03 * atten, 1046.5, 0.06);
        break;
      case 'upgrade':
        [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => this.tone(f, 0.3, 'sine', 0.08, f, i * 0.07));
        break;
      case 'sword':
        this.noise(0.1, 0.05 * atten, 2600);
        this.tone(1200, 0.09, 'triangle', 0.03 * atten, 480);
        break;
      case 'hit':
        this.noise(0.09, 0.07 * atten, 380, 0, 'lowpass');
        this.tone(140, 0.09, 'square', 0.03 * atten, 80);
        break;
      case 'dusk':
        this.tone(110, 0.9, 'triangle', 0.1, 82);
        this.tone(164.81, 0.8, 'sine', 0.05, 123.47, 0.05);
        this.noise(0.5, 0.02, 300, 0, 'lowpass');
        break;
      case 'bloodMoon':
        this.tone(58, 1.4, 'sawtooth', 0.09, 43);
        this.tone(87.31, 1.2, 'triangle', 0.06, 65.41);
        this.noise(1.0, 0.04, 220, 0, 'lowpass');
        break;
      case 'dawn':
        [392, 523.25, 659.25].forEach((f, i) => this.tone(f, 0.8, 'sine', 0.05, f, i * 0.1));
        break;
      case 'hurt':
        this.noise(0.18, 0.08, 700, 0, 'bandpass');
        this.tone(220, 0.2, 'square', 0.05, 110);
        break;
      case 'crownLost':
        this.tone(523.25, 0.3, 'triangle', 0.1, 392);
        this.tone(392, 0.35, 'triangle', 0.09, 261.63, 0.1);
        this.tone(261.63, 0.5, 'sine', 0.08, 196, 0.2);
        break;
      case 'crownBack':
        [392, 523.25, 659.25, 783.99].forEach((f, i) => this.tone(f, 0.35, 'sine', 0.07, f, i * 0.06));
        break;
      case 'portalBreak':
        this.noise(0.7, 0.12, 500, 0, 'lowpass');
        this.tone(70, 0.9, 'sawtooth', 0.1, 38);
        this.tone(330, 0.5, 'triangle', 0.05, 110, 0.05);
        break;
      case 'talisman':
        [1046.5, 1318.5, 1567.98].forEach((f, i) => this.tone(f, 0.4, 'sine', 0.05, f, i * 0.05));
        this.noise(0.35, 0.04, 3000);
        break;
      case 'error':
        this.tone(170, 0.12, 'square', 0.04, 130);
        break;
      case 'victory':
        [523.25, 659.25, 783.99, 1046.5, 1318.51].forEach((f, i) =>
          this.tone(f, 0.9, 'sine', 0.09, f, i * 0.16),
        );
        break;
      case 'defeat':
        [392, 349.23, 293.66, 196].forEach((f, i) => this.tone(f, 1.1, 'triangle', 0.08, f, i * 0.22));
        break;
      case 'eat':
        this.tone(660, 0.12, 'sine', 0.07, 990);
        break;
      case 'harvest':
        this.tone(880, 0.12, 'sine', 0.05 * atten, 1174.66);
        break;
      case 'skid':
        this.noise(0.16, 0.06 * atten, 900, 0, 'bandpass');
        this.tone(180, 0.12, 'triangle', 0.03 * atten, 120);
        break;
      case 'graze':
        this.tone(392, 0.16, 'sine', 0.025 * atten, 440);
        break;
      case 'purseFull':
        this.tone(98, 0.18, 'square', 0.05 * atten, 82);
        this.tone(130.81, 0.22, 'triangle', 0.045 * atten, 98, 0.06);
        break;
      case 'thunder':
        this.noise(1.1, 0.11, 260, 0, 'lowpass');
        this.tone(46, 1.2, 'sawtooth', 0.08 * atten, 30);
        this.tone(92, 0.7, 'triangle', 0.04 * atten, 58, 0.04);
        break;
      case 'talismanWave':
        [1046.5, 1318.51, 1567.98, 2093].forEach((f, i) =>
          this.tone(f, 0.6, 'sine', 0.055 * atten, f, i * 0.03),
        );
        this.noise(0.4, 0.05 * atten, 2400);
        this.tone(130.81, 0.5, 'triangle', 0.07 * atten, 98);
        break;
      case 'forge':
        this.noise(0.07, 0.05 * atten, 1600, 0, 'bandpass');
        this.tone(220, 0.08, 'square', 0.025 * atten, 180);
        break;
      case 'rebalance':
        this.tone(523.25, 0.12, 'sine', 0.03 * atten, 659.25);
        break;
      case 'spawn':
        this.tone(110, 0.32, 'sawtooth', 0.05 * atten, 55);
        this.noise(0.28, 0.05 * atten, 420, 0, 'lowpass');
        break;
      case 'crossbow':
        this.noise(0.08, 0.06 * atten, 1800, 0, 'bandpass');
        this.tone(160, 0.12, 'square', 0.04 * atten, 90);
        break;
      case 'skill':
        [659.25, 880, 1174.66].forEach((f, i) =>
          this.tone(f, 0.22, 'sine', 0.045 * atten, f * 1.02, i * 0.035),
        );
        break;
      default:
        break;
    }
  }
}
