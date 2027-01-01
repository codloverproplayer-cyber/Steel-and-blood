/**
 * Lightweight Web Audio mixer for M1 Garand foley & crisp FPS cues
 * (sampled .30-06 crack, flight hiss, empty clip PING, en-bloc reload, hit/KO, footstep).
 */
export class ProceduralAudio {
  private ctx: AudioContext | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private shotBuffer: AudioBuffer | null = null;
  private tailBuffer: AudioBuffer | null = null;
  private pingBuffer: AudioBuffer | null = null;
  private reloadBuffer: AudioBuffer | null = null;
  private reloadSource: AudioBufferSourceNode | null = null;
  private samplesLoading = false;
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
    this.preloadSamples();
  }

  private preloadSamples(): void {
    if (this.samplesLoading || !this.ctx) return;
    this.samplesLoading = true;
    const ctx = this.ctx;
    const loadOne = async (url: string): Promise<AudioBuffer | null> => {
      try {
        const res = await fetch(url);
        if (!res.ok) return null;
        const ab = await res.arrayBuffer();
        return await ctx.decodeAudioData(ab);
      } catch {
        return null;
      }
    };
    void Promise.all([
      loadOne('/assets/audio/m1-shot.mp3'),
      loadOne('/assets/audio/m1-tail.mp3'),
      loadOne('/assets/audio/m1-ping.mp3'),
      loadOne('/assets/audio/m1-garand-reload.mp3'),
    ]).then(([shot, tail, ping, reload]) => {
      if (shot) this.shotBuffer = shot;
      if (tail) this.tailBuffer = tail;
      if (ping) this.pingBuffer = ping;
      if (reload) this.reloadBuffer = reload;
    });
  }

  setMuted(muted: boolean): void {
    this.muted = muted;
  }

  isMuted(): boolean {
    return this.muted;
  }

  private createNoiseBuffer(): void {
    if (!this.ctx) return;
    const len = Math.floor(this.ctx.sampleRate * 0.72);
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

  private playBuffer(buffer: AudioBuffer, gainValue: number, rate = 1.0): void {
    const ctx = this.ready();
    if (!ctx) return;
    const src = ctx.createBufferSource();
    src.buffer = buffer;
    src.playbackRate.value = rate;
    const g = ctx.createGain();
    g.gain.value = gainValue;
    src.connect(g).connect(ctx.destination);
    src.start(ctx.currentTime);
  }

  /**
   * Exact dry M1 Carbine shot (2.0 KB AudioBuffer, zero tail hiss) with slight pitch variation.
   * Falls back to procedural crack only before the tiny buffer finishes decoding.
   */
  playShot(): void {
    const ctx = this.ready();
    if (!ctx) return;
    if (this.shotBuffer) {
      const rate = 0.985 + Math.random() * 0.03;
      this.playBuffer(this.shotBuffer, 0.95, rate);
      return;
    }
    if (!this.noiseBuffer) return;
    const t = ctx.currentTime;
    const jitter = 0.97 + Math.random() * 0.06;

    const snap = ctx.createBufferSource();
    snap.buffer = this.noiseBuffer;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(380 * jitter, t);
    bp.Q.setValueAtTime(1.1, t);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.65, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.11);
    snap.connect(bp).connect(g).connect(ctx.destination);
    snap.start(t);
    snap.stop(t + 0.12);
  }

  /**
   * Exact outdoor bullet-flight / echo tail hiss (3.3 KB AudioBuffer).
   * Triggered ONLY after you stop shooting (or empty the magazine).
   */
  playBulletTailHiss(): void {
    const ctx = this.ready();
    if (!ctx) return;
    if (this.tailBuffer) {
      const rate = 0.98 + Math.random() * 0.04;
      this.playBuffer(this.tailBuffer, 0.85, rate);
      return;
    }
    if (!this.noiseBuffer) return;
    const t = ctx.currentTime;
    const air = ctx.createBufferSource();
    air.buffer = this.noiseBuffer;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(2200, t);
    bp.frequency.exponentialRampToValueAtTime(1250, t + 0.25);
    bp.Q.setValueAtTime(0.75, t);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.001, t);
    g.gain.linearRampToValueAtTime(0.14, t + 0.025);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.28);
    air.connect(bp).connect(g).connect(ctx.destination);
    air.start(t);
    air.stop(t + 0.3);
  }

  /**
   * Exact iconic empty-mag metallic "PING!" (12 KB AudioBuffer) played when the final round runs dry.
   */
  playEmptyPing(): void {
    const ctx = this.ready();
    if (!ctx) return;
    if (this.pingBuffer) {
      this.playBuffer(this.pingBuffer, 0.88, 1.0);
      return;
    }
    const t = ctx.currentTime;
    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(4153, t);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.16, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.65);
    osc.connect(g).connect(ctx.destination);
    osc.start(t);
    osc.stop(t + 0.68);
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

  hasGarandReloadSample(): boolean {
    return this.reloadBuffer !== null;
  }

  stopGarandReload(): void {
    if (this.reloadSource) {
      try {
        this.reloadSource.stop();
      } catch {
        // Already stopped
      }
      this.reloadSource = null;
    }
  }

  playGarandReload(delaySec = 0, offsetSec = 0): boolean {
    const ctx = this.ready();
    if (!ctx || !this.reloadBuffer) return false;
    this.stopGarandReload();
    const src = ctx.createBufferSource();
    src.buffer = this.reloadBuffer;
    const g = ctx.createGain();
    g.gain.value = 0.92;
    src.connect(g).connect(ctx.destination);
    src.onended = () => {
      if (this.reloadSource === src) this.reloadSource = null;
    };
    this.reloadSource = src;
    const safeDelay = Math.max(0, delaySec);
    const safeOffset = Math.max(0, Math.min(this.reloadBuffer.duration - 0.05, offsetSec));
    src.start(ctx.currentTime + safeDelay, safeOffset);
    return true;
  }

  playReloadStart(delaySec = 0, offsetSec = 0): void {
    if (this.playGarandReload(delaySec, offsetSec)) return;
    const ctx = this.ready();
    if (!ctx) return;
    const t = ctx.currentTime + Math.max(0, delaySec);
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
    if (this.reloadSource) return;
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
    if (this.reloadSource) return;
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
    if (this.reloadSource) return;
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
    if (this.reloadSource) return;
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
    this.stopGarandReload();
    if (this.ctx) {
      void this.ctx.close().catch(() => {});
      this.ctx = null;
    }
    this.noiseBuffer = null;
    this.shotBuffer = null;
    this.tailBuffer = null;
    this.pingBuffer = null;
    this.reloadBuffer = null;
    this.samplesLoading = false;
  }
}
