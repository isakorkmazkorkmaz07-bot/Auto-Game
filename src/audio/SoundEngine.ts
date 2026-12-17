export type SurfaceType = 'air' | 'metal' | 'glass' | 'tire';
export type WashTool = 'water' | 'foam' | 'turbo' | 'dryer' | 'wax';
export type WeatherState = 'clear' | 'rain' | 'storm';

export class SoundEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  public muted = false;
  private initialized = false;

  private sprayGain: GainNode | null = null;
  private sprayFilter: BiquadFilterNode | null = null;
  private motorOsc: OscillatorNode | null = null;
  private motorGain: GainNode | null = null;
  private foamGain: GainNode | null = null;
  private foamFilter: BiquadFilterNode | null = null;
  private dryerGain: GainNode | null = null;
  private dryerOsc: OscillatorNode | null = null;
  private waxGain: GainNode | null = null;
  private waxOsc: OscillatorNode | null = null;
  private rainGain: GainNode | null = null;

  private lastFoamPop = 0;

  public unlock(): void {
    if (this.initialized) {
      if (this.ctx && this.ctx.state === 'suspended') {
        void this.ctx.resume().catch(() => {});
      }
      return;
    }

    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;

    this.ctx = new AudioCtx();
    this.masterGain = this.ctx.createGain();
    this.masterGain.gain.value = this.muted ? 0 : 0.75;
    this.masterGain.connect(this.ctx.destination);

    // 2-second procedural pink/white noise buffer
    const sr = this.ctx.sampleRate;
    const len = sr * 2;
    const noiseBuf = this.ctx.createBuffer(1, len, sr);
    const data = noiseBuf.getChannelData(0);
    let b0 = 0;
    let b1 = 0;
    let b2 = 0;
    for (let i = 0; i < len; i++) {
      const white = Math.random() * 2 - 1;
      b0 = 0.99765 * b0 + white * 0.099046;
      b1 = 0.963 * b1 + white * 0.2965164;
      b2 = 0.57 * b2 + white * 1.0526913;
      data[i] = (b0 + b1 + b2 + white * 0.1848) * 0.18;
    }

    // High-pressure water jet hiss
    const spraySrc = this.ctx.createBufferSource();
    spraySrc.buffer = noiseBuf;
    spraySrc.loop = true;

    this.sprayFilter = this.ctx.createBiquadFilter();
    this.sprayFilter.type = 'bandpass';
    this.sprayFilter.frequency.value = 950;
    this.sprayFilter.Q.value = 1.2;

    this.sprayGain = this.ctx.createGain();
    this.sprayGain.gain.value = 0;

    spraySrc.connect(this.sprayFilter);
    this.sprayFilter.connect(this.sprayGain);
    this.sprayGain.connect(this.masterGain);
    spraySrc.start();

    // Pressure pump motor hum
    this.motorOsc = this.ctx.createOscillator();
    this.motorOsc.type = 'sawtooth';
    this.motorOsc.frequency.value = 64;
    const motorFilter = this.ctx.createBiquadFilter();
    motorFilter.type = 'lowpass';
    motorFilter.frequency.value = 190;
    this.motorGain = this.ctx.createGain();
    this.motorGain.gain.value = 0;
    this.motorOsc.connect(motorFilter);
    motorFilter.connect(this.motorGain);
    this.motorGain.connect(this.masterGain);
    this.motorOsc.start();

    // Foam applicator noise
    const foamSrc = this.ctx.createBufferSource();
    foamSrc.buffer = noiseBuf;
    foamSrc.loop = true;
    this.foamFilter = this.ctx.createBiquadFilter();
    this.foamFilter.type = 'lowpass';
    this.foamFilter.frequency.value = 650;
    this.foamGain = this.ctx.createGain();
    this.foamGain.gain.value = 0;
    foamSrc.connect(this.foamFilter);
    this.foamFilter.connect(this.foamGain);
    this.foamGain.connect(this.masterGain);
    foamSrc.start();

    // Air dryer turbine chain
    const dryerSrc = this.ctx.createBufferSource();
    dryerSrc.buffer = noiseBuf;
    dryerSrc.loop = true;
    const dryerFilter = this.ctx.createBiquadFilter();
    dryerFilter.type = 'bandpass';
    dryerFilter.frequency.value = 540;
    dryerFilter.Q.value = 0.7;
    this.dryerGain = this.ctx.createGain();
    this.dryerGain.gain.value = 0;
    dryerSrc.connect(dryerFilter);
    dryerFilter.connect(this.dryerGain);
    this.dryerGain.connect(this.masterGain);
    dryerSrc.start();

    this.dryerOsc = this.ctx.createOscillator();
    this.dryerOsc.type = 'triangle';
    this.dryerOsc.frequency.value = 260;
    const dOscGain = this.ctx.createGain();
    dOscGain.gain.value = 0.14;
    this.dryerOsc.connect(dOscGain);
    dOscGain.connect(this.dryerGain);
    this.dryerOsc.start();

    // Ambient weather rain noise
    const rainSrc = this.ctx.createBufferSource();
    rainSrc.buffer = noiseBuf;
    rainSrc.loop = true;
    const rainFilter = this.ctx.createBiquadFilter();
    rainFilter.type = 'bandpass';
    rainFilter.frequency.value = 1400;
    rainFilter.Q.value = 0.5;
    this.rainGain = this.ctx.createGain();
    this.rainGain.gain.value = 0;
    rainSrc.connect(rainFilter);
    rainFilter.connect(this.rainGain);
    this.rainGain.connect(this.masterGain);
    rainSrc.start();

    // Wax orbital buffer soft hum
    this.waxOsc = this.ctx.createOscillator();
    this.waxOsc.type = 'triangle';
    this.waxOsc.frequency.value = 138;
    const waxFilter = this.ctx.createBiquadFilter();
    waxFilter.type = 'lowpass';
    waxFilter.frequency.value = 420;
    this.waxGain = this.ctx.createGain();
    this.waxGain.gain.value = 0;
    this.waxOsc.connect(waxFilter);
    waxFilter.connect(this.waxGain);
    this.waxGain.connect(this.masterGain);
    this.waxOsc.start();

    this.initialized = true;
  }

  public setMuted(muted: boolean): void {
    this.muted = muted;
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(muted ? 0 : 0.75, this.ctx.currentTime, 0.04);
    }
  }

  public updateSpray(activeTool: WashTool | null, surfaceType: SurfaceType, nowSec: number): void {
    if (!this.initialized || !this.ctx) return;
    const t = this.ctx.currentTime;

    const isWater = activeTool === 'water' || activeTool === 'turbo';
    const isFoam = activeTool === 'foam';
    const isDryer = activeTool === 'dryer';
    const isWax = activeTool === 'wax';

    let freq = 860;
    let q = 0.9;
    if (surfaceType === 'metal') {
      freq = activeTool === 'turbo' ? 2350 : 1850;
      q = 1.9;
    } else if (surfaceType === 'glass') {
      freq = activeTool === 'turbo' ? 3500 : 3000;
      q = 2.6;
    } else if (surfaceType === 'tire') {
      freq = 1200;
      q = 1.3;
    }

    this.sprayFilter?.frequency.setTargetAtTime(freq, t, 0.04);
    this.sprayFilter?.Q.setTargetAtTime(q, t, 0.05);
    this.sprayGain?.gain.setTargetAtTime(isWater ? (activeTool === 'turbo' ? 0.42 : 0.3) : 0, t, 0.03);

    this.motorOsc?.frequency.setTargetAtTime(activeTool === 'turbo' ? 84 : 64, t, 0.08);
    this.motorGain?.gain.setTargetAtTime(isWater || isFoam ? 0.09 : 0, t, 0.06);

    this.foamGain?.gain.setTargetAtTime(isFoam ? 0.28 : 0, t, 0.04);
    if (isFoam && nowSec - this.lastFoamPop > 0.085) {
      this.lastFoamPop = nowSec;
      this.playFoamBubble();
    }

    this.dryerGain?.gain.setTargetAtTime(isDryer ? 0.3 : 0, t, 0.06);
    this.waxGain?.gain.setTargetAtTime(isWax ? 0.14 : 0, t, 0.05);
    this.waxOsc?.frequency.setTargetAtTime(surfaceType !== 'air' ? 168 : 138, t, 0.06);
    if (isWax && surfaceType !== 'air' && nowSec - this.lastFoamPop > 0.14) {
      this.lastFoamPop = nowSec;
      this.playWaxSparkle();
    }
  }

  private playFoamBubble(): void {
    if (!this.initialized || !this.ctx || !this.masterGain || this.muted) return;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'sine';
    const base = 320 + Math.random() * 440;
    osc.frequency.setValueAtTime(base, t);
    osc.frequency.exponentialRampToValueAtTime(base * 1.65, t + 0.045);
    g.gain.setValueAtTime(0.04, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.05);
    osc.connect(g);
    g.connect(this.masterGain);
    osc.start(t);
    osc.stop(t + 0.055);
  }

  public playFootstep(crouched: boolean): void {
    if (!this.initialized || !this.ctx || !this.masterGain || this.muted) return;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(crouched ? 95 : 120, t);
    osc.frequency.exponentialRampToValueAtTime(42, t + 0.07);
    g.gain.setValueAtTime(crouched ? 0.09 : 0.14, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.085);
    osc.connect(g);
    g.connect(this.masterGain);
    osc.start(t);
    osc.stop(t + 0.09);
  }

  public playCashChime(): void {
    if (!this.initialized || !this.ctx || !this.masterGain || this.muted) return;
    const t = this.ctx.currentTime;
    const notes = [1046.5, 1318.5, 1567.98, 2093.0];
    notes.forEach((freq, idx) => {
      if (!this.ctx || !this.masterGain) return;
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = 'sine';
      const start = t + idx * 0.065;
      osc.frequency.setValueAtTime(freq, start);
      g.gain.setValueAtTime(0.001, start);
      g.gain.linearRampToValueAtTime(0.16, start + 0.012);
      g.gain.exponentialRampToValueAtTime(0.001, start + 0.34);
      osc.connect(g);
      g.connect(this.masterGain);
      osc.start(start);
      osc.stop(start + 0.36);
    });
  }

  public setWeatherLevel(weather: WeatherState): void {
    if (!this.initialized || !this.ctx || !this.rainGain) return;
    const t = this.ctx.currentTime;
    const target = weather === 'storm' ? 0.16 : weather === 'rain' ? 0.09 : 0;
    this.rainGain.gain.setTargetAtTime(target, t, 0.8);
  }

  public playThunder(): void {
    if (!this.initialized || !this.ctx || !this.masterGain || this.muted) return;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(68, t);
    osc.frequency.exponentialRampToValueAtTime(28, t + 1.4);
    const filt = this.ctx.createBiquadFilter();
    filt.type = 'lowpass';
    filt.frequency.value = 110;
    g.gain.setValueAtTime(0.01, t);
    g.gain.linearRampToValueAtTime(0.28, t + 0.12);
    g.gain.exponentialRampToValueAtTime(0.001, t + 1.6);
    osc.connect(filt);
    filt.connect(g);
    g.connect(this.masterGain);
    osc.start(t);
    osc.stop(t + 1.65);
  }

  public playClumpPop(): void {
    if (!this.initialized || !this.ctx || !this.masterGain || this.muted) return;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(190, t);
    osc.frequency.exponentialRampToValueAtTime(480, t + 0.045);
    osc.frequency.exponentialRampToValueAtTime(110, t + 0.13);
    g.gain.setValueAtTime(0.22, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.14);
    osc.connect(g);
    g.connect(this.masterGain);
    osc.start(t);
    osc.stop(t + 0.15);
  }

  public playFoamBlast(): void {
    if (!this.initialized || !this.ctx || !this.masterGain || this.muted) return;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(140, t);
    osc.frequency.exponentialRampToValueAtTime(420, t + 0.18);
    osc.frequency.exponentialRampToValueAtTime(85, t + 0.45);
    g.gain.setValueAtTime(0.24, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.48);
    osc.connect(g);
    g.connect(this.masterGain);
    osc.start(t);
    osc.stop(t + 0.5);
  }

  public playCarHonk(doubleBeep = false): void {
    if (!this.initialized || !this.ctx || !this.masterGain || this.muted) return;
    const t = this.ctx.currentTime;
    const pulses = doubleBeep ? [0, 0.17] : [0];
    for (const offset of pulses) {
      const start = t + offset;
      for (const freq of [415, 523.25]) {
        const osc = this.ctx.createOscillator();
        const filt = this.ctx.createBiquadFilter();
        const g = this.ctx.createGain();
        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(freq, start);
        filt.type = 'lowpass';
        filt.frequency.value = 1150;
        g.gain.setValueAtTime(0.001, start);
        g.gain.linearRampToValueAtTime(0.09, start + 0.015);
        g.gain.exponentialRampToValueAtTime(0.001, start + 0.13);
        osc.connect(filt);
        filt.connect(g);
        g.connect(this.masterGain);
        osc.start(start);
        osc.stop(start + 0.14);
      }
    }
  }

  public playGantryStart(): void {
    if (!this.initialized || !this.ctx || !this.masterGain || this.muted) return;
    const t = this.ctx.currentTime;
    [330, 440, 660].forEach((freq, idx) => {
      if (!this.ctx || !this.masterGain) return;
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = 'triangle';
      const s = t + idx * 0.07;
      osc.frequency.setValueAtTime(freq, s);
      g.gain.setValueAtTime(0.11, s);
      g.gain.exponentialRampToValueAtTime(0.001, s + 0.22);
      osc.connect(g);
      g.connect(this.masterGain);
      osc.start(s);
      osc.stop(s + 0.24);
    });
  }

  public playWaxSparkle(): void {
    if (!this.initialized || !this.ctx || !this.masterGain || this.muted) return;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'sine';
    const f = 1400 + Math.random() * 900;
    osc.frequency.setValueAtTime(f, t);
    osc.frequency.exponentialRampToValueAtTime(f * 1.35, t + 0.06);
    g.gain.setValueAtTime(0.025, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.07);
    osc.connect(g);
    g.connect(this.masterGain);
    osc.start(t);
    osc.stop(t + 0.075);
  }

  public playComboChime(comboLevel: number): void {
    if (!this.initialized || !this.ctx || !this.masterGain || this.muted) return;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'sine';
    const freq = Math.min(1800, 580 + comboLevel * 95);
    osc.frequency.setValueAtTime(freq, t);
    osc.frequency.exponentialRampToValueAtTime(freq * 1.25, t + 0.08);
    g.gain.setValueAtTime(0.07, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.14);
    osc.connect(g);
    g.connect(this.masterGain);
    osc.start(t);
    osc.stop(t + 0.15);
  }

  public dispose(): void {
    if (this.ctx) {
      void this.ctx.close().catch(() => {});
      this.ctx = null;
    }
    this.initialized = false;
  }
}
