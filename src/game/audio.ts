/**
 * Zero-dependency Web Audio synthesizer for snappy temporary FPS foley
 * (M1 Carbine crack, bolt cycle, reload clicks, pickup, hit tick, KO thud, footstep).
 */
export class ProceduralAudio {
  private ctx: AudioContext | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private muted = false;

  unlock(): void {
    if (this.muted) return;
    if (!this.ctx) {
      const AC =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AC) return;
      this.ctx = new AC();
      this.createNoiseBuffer();
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume().catch(() => {});
    }
  }

  setMuted(muted: boolean): void {
    this.muted = muted;
  }

  isMuted(): boolean {
    return this.muted;
  }

  private createNoiseBuffer(): void {
    if (!this.ctx) return;
    const len = Math.floor(this.ctx.sampleRate * 0.45);
    const buffer = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < len; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    this.noiseBuffer = buffer;
  }

  private ready(): AudioContext | null {
    if (this.muted || !this.ctx || this.ctx.state !== 'running') return null;
    return this.ctx;
  }

  playShot(): void {
    const ctx = this.ready();
    if (!ctx || !this.noiseBuffer) return;
    const t = ctx.currentTime;
    const pitchJitter = 0.94 + Math.random() * 0.12;

    // 1. Crisp supersonic crack (high-passed noise burst)
    const crack = ctx.createBufferSource();
    crack.buffer = this.noiseBuffer;
    const hp = ctx.createBiquadFilter();
    hp.type = 'bandpass';
    hp.frequency.setValueAtTime(1650 * pitchJitter, t);
    hp.Q.setValueAtTime(0.9, t);
    const cGain = ctx.createGain();
    cGain.gain.setValueAtTime(0.42, t);
    cGain.gain.exponentialRampToValueAtTime(0.001, t + 0.11);
    crack.connect(hp).connect(cGain).connect(ctx.destination);
    crack.start(t);
    crack.stop(t + 0.12);

    // 2. Compact punchy low thump (carbine body)
    const osc = ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(185 * pitchJitter, t);
    osc.frequency.exponentialRampToValueAtTime(54, t + 0.09);
    const oGain = ctx.createGain();
    oGain.gain.setValueAtTime(0.32, t);
    oGain.gain.exponentialRampToValueAtTime(0.001, t + 0.1);
    osc.connect(oGain).connect(ctx.destination);
    osc.start(t);
    osc.stop(t + 0.11);

    // 3. Subtle steel bolt snap
    const bolt = ctx.createOscillator();
    bolt.type = 'square';
    bolt.frequency.setValueAtTime(760 * pitchJitter, t + 0.035);
    bolt.frequency.exponentialRampToValueAtTime(320, t + 0.065);
    const bGain = ctx.createGain();
    bGain.gain.setValueAtTime(0.04, t + 0.035);
    bGain.gain.exponentialRampToValueAtTime(0.001, t + 0.07);
    bolt.connect(bGain).connect(ctx.destination);
    bolt.start(t + 0.035);
    bolt.stop(t + 0.075);
  }

  playEmptyClick(): void {
    const ctx = this.ready();
    if (!ctx) return;
    const t = ctx.currentTime;
    const osc = ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(980, t);
    osc.frequency.exponentialRampToValueAtTime(420, t + 0.03);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.09, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.035);
    osc.connect(g).connect(ctx.destination);
    osc.start(t);
    osc.stop(t + 0.04);
  }

  playHit(headshot: boolean, ko: boolean): void {
    const ctx = this.ready();
    if (!ctx) return;
    const t = ctx.currentTime;

    const osc = ctx.createOscillator();
    osc.type = headshot ? 'sine' : 'triangle';
    osc.frequency.setValueAtTime(headshot ? 1420 : 620, t);
    osc.frequency.exponentialRampToValueAtTime(headshot ? 880 : 280, t + (headshot ? 0.1 : 0.055));
    const g = ctx.createGain();
    g.gain.setValueAtTime(headshot ? 0.18 : 0.12, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + (headshot ? 0.12 : 0.06));
    osc.connect(g).connect(ctx.destination);
    osc.start(t);
    osc.stop(t + 0.13);

    if (ko) {
      const thud = ctx.createOscillator();
      thud.type = 'sine';
      thud.frequency.setValueAtTime(140, t + 0.04);
      thud.frequency.exponentialRampToValueAtTime(42, t + 0.22);
      const tg = ctx.createGain();
      tg.gain.setValueAtTime(0.24, t + 0.04);
      tg.gain.exponentialRampToValueAtTime(0.001, t + 0.24);
      thud.connect(tg).connect(ctx.destination);
      thud.start(t + 0.04);
      thud.stop(t + 0.25);
    }
  }

  playPickup(): void {
    const ctx = this.ready();
    if (!ctx) return;
    const t = ctx.currentTime;
    const notes = [440, 620];
    notes.forEach((freq, i) => {
      const osc = ctx.createOscillator();
      osc.type = 'triangle';
      const st = t + i * 0.055;
      osc.frequency.setValueAtTime(freq, st);
      osc.frequency.exponentialRampToValueAtTime(freq * 1.12, st + 0.06);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.08, st);
      g.gain.exponentialRampToValueAtTime(0.001, st + 0.09);
      osc.connect(g).connect(ctx.destination);
      osc.start(st);
      osc.stop(st + 0.1);
    });
  }

  playReloadStart(): void {
    const ctx = this.ready();
    if (!ctx) return;
    const t = ctx.currentTime;
    const osc = ctx.createOscillator();
    osc.type = 'square';
    osc.frequency.setValueAtTime(520, t);
    osc.frequency.exponentialRampToValueAtTime(210, t + 0.08);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.055, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.09);
    osc.connect(g).connect(ctx.destination);
    osc.start(t);
    osc.stop(t + 0.1);
  }

  playMagOut(): void {
    const ctx = this.ready();
    if (!ctx) return;
    const t = ctx.currentTime;
    const osc = ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(340, t);
    osc.frequency.exponentialRampToValueAtTime(160, t + 0.09);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.075, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.1);
    osc.connect(g).connect(ctx.destination);
    osc.start(t);
    osc.stop(t + 0.11);
  }

  playMagIn(): void {
    const ctx = this.ready();
    if (!ctx) return;
    const t = ctx.currentTime;
    const osc = ctx.createOscillator();
    osc.type = 'square';
    osc.frequency.setValueAtTime(280, t);
    osc.frequency.exponentialRampToValueAtTime(520, t + 0.045);
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(1400, t);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.07, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.065);
    osc.connect(lp).connect(g).connect(ctx.destination);
    osc.start(t);
    osc.stop(t + 0.075);
  }

  playBoltRack(): void {
    const ctx = this.ready();
    if (!ctx) return;
    const t = ctx.currentTime;
    const stages: Array<[number, number, number]> = [
      [0, 620, 420],
      [0.095, 760, 310],
    ];
    for (const [offset, f0, f1] of stages) {
      const osc = ctx.createOscillator();
      osc.type = 'sawtooth';
      const st = t + offset;
      osc.frequency.setValueAtTime(f0, st);
      osc.frequency.exponentialRampToValueAtTime(f1, st + 0.05);
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.setValueAtTime(2100, st);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.06, st);
      g.gain.exponentialRampToValueAtTime(0.001, st + 0.06);
      osc.connect(lp).connect(g).connect(ctx.destination);
      osc.start(st);
      osc.stop(st + 0.07);
    }
  }

  playReloadComplete(): void {
    const ctx = this.ready();
    if (!ctx) return;
    const t = ctx.currentTime;
    const osc = ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(520, t);
    osc.frequency.exponentialRampToValueAtTime(680, t + 0.05);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.045, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.07);
    osc.connect(g).connect(ctx.destination);
    osc.start(t);
    osc.stop(t + 0.08);
  }

  playFootstep(): void {
    const ctx = this.ready();
    if (!ctx || !this.noiseBuffer) return;
    const t = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(260 + Math.random() * 140, t);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.045, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.055);
    src.connect(lp).connect(g).connect(ctx.destination);
    src.start(t);
    src.stop(t + 0.06);
  }

  dispose(): void {
    if (this.ctx) {
      void this.ctx.close().catch(() => {});
      this.ctx = null;
    }
    this.noiseBuffer = null;
  }
}
