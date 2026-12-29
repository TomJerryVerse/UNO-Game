// Pure synthesized Web Audio API sound effects + optional upbeat marimba loop.
// Zero external MP3 dependencies. Respects Free4Talk MINIMIZED force-mute immediately!

class SoundEngine {
  private ctx: AudioContext | null = null;
  private muted = false;
  private musicMuted = true;
  private forceMuted = false; // Hard mute when Free4Talk DISPLAY_MODE === 'MINIMIZED'
  private musicTimer: number | null = null;
  private musicStep = 0;

  private ensureContext(): AudioContext | null {
    if (this.muted || this.forceMuted) return null;
    if (typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AC =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AC) return null;
      try {
        this.ctx = new AC();
      } catch {
        return null;
      }
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  public unlock(): void {
    this.ensureContext();
  }

  public setMuted(muted: boolean): void {
    this.muted = muted;
    if (muted) this.stopMusicLoop();
    else if (!this.musicMuted && !this.forceMuted) this.startMusicLoop();
  }

  public setMusicMuted(musicMuted: boolean): void {
    this.musicMuted = musicMuted;
    if (musicMuted) this.stopMusicLoop();
    else if (!this.muted && !this.forceMuted) this.startMusicLoop();
  }

  public setForceMuted(forceMuted: boolean): void {
    this.forceMuted = forceMuted;
    if (forceMuted) {
      this.stopMusicLoop();
      if (this.ctx && this.ctx.state === 'running') {
        this.ctx.suspend().catch(() => {});
      }
    } else if (!this.muted) {
      if (this.ctx && this.ctx.state === 'suspended') {
        this.ctx.resume().catch(() => {});
      }
      if (!this.musicMuted) this.startMusicLoop();
    }
  }

  public isEffectivelyMuted(): boolean {
    return this.muted || this.forceMuted;
  }

  private playTone(
    freq: number,
    duration: number,
    type: OscillatorType = 'triangle',
    gainLevel = 0.14,
    startOffset = 0,
    endFreq?: number
  ): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime + startOffset;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    if (endFreq !== undefined) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(40, endFreq), now + duration);
    }
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(gainLevel, now + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + duration + 0.02);
  }

  private playNoise(duration: number, filterFreq: number, gainLevel = 0.07): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const sampleCount = Math.max(1, Math.floor(ctx.sampleRate * duration));
    const buffer = ctx.createBuffer(1, sampleCount, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < sampleCount; i += 1) {
      data[i] = (Math.random() * 2 - 1) * (1 - i / sampleCount);
    }
    const source = ctx.createBufferSource();
    source.buffer = buffer;

    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(filterFreq, ctx.currentTime);
    filter.Q.setValueAtTime(1.4, ctx.currentTime);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(gainLevel, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + duration);

    source.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);
    source.start();
  }

  public playCardSnap(): void {
    const jitter = 0.94 + Math.random() * 0.12;
    this.playNoise(0.065, 1900 * jitter, 0.08);
    this.playTone(230 * jitter, 0.07, 'sine', 0.11, 0, 95 * jitter);
  }

  public playDraw(): void {
    const jitter = 0.95 + Math.random() * 0.1;
    this.playNoise(0.08, 1250 * jitter, 0.065);
    this.playTone(340 * jitter, 0.065, 'triangle', 0.06, 0.01, 460 * jitter);
  }

  public playSkip(): void {
    this.playTone(540, 0.08, 'square', 0.065, 0, 320);
    this.playTone(320, 0.12, 'sawtooth', 0.055, 0.07, 190);
  }

  public playReverse(): void {
    this.playTone(360, 0.12, 'triangle', 0.09, 0, 660);
    this.playTone(660, 0.14, 'triangle', 0.09, 0.09, 340);
  }

  public playDrawPenalty(count: number): void {
    for (let i = 0; i < Math.min(count, 4); i += 1) {
      this.playTone(210 + i * 55, 0.09, 'sawtooth', 0.06, i * 0.055, 120);
    }
  }

  public playWild(): void {
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((n, idx) => {
      this.playTone(n, 0.18, 'triangle', 0.09, idx * 0.048);
    });
  }

  public playUnoShout(): void {
    this.playTone(587.33, 0.12, 'triangle', 0.16, 0, 620);
    this.playTone(880, 0.28, 'triangle', 0.18, 0.09);
    this.playTone(1174.66, 0.26, 'sine', 0.12, 0.13);
  }

  public playCatch(): void {
    this.playTone(900, 0.09, 'sawtooth', 0.07, 0, 520);
    this.playTone(460, 0.18, 'square', 0.075, 0.08, 760);
  }

  public playFeverStart(): void {
    const notes = [523.25, 659.25, 783.99, 987.77, 1046.5];
    notes.forEach((n, i) => {
      this.playTone(n, 0.14, 'sine', 0.1, i * 0.055);
    });
  }

  public playWin(): void {
    const notes = [523.25, 659.25, 783.99, 1046.5, 783.99, 1046.5];
    const offsets = [0, 0.09, 0.18, 0.28, 0.42, 0.52];
    notes.forEach((n, i) => {
      this.playTone(n, i === notes.length - 1 ? 0.45 : 0.16, 'triangle', 0.14, offsets[i]);
    });
  }

  public playLose(): void {
    this.playTone(392, 0.18, 'triangle', 0.11, 0, 349);
    this.playTone(330, 0.22, 'triangle', 0.11, 0.16, 261.6);
    this.playTone(261.6, 0.34, 'sine', 0.1, 0.34, 196);
  }

  public playTick(): void {
    this.playTone(760, 0.04, 'sine', 0.045);
  }

  public startMusicLoop(): void {
    if (this.musicTimer !== null || this.muted || this.musicMuted || this.forceMuted) return;
    if (typeof window === 'undefined') return;
    const bass = [261.63, 0, 329.63, 0, 293.66, 0, 392.0, 0, 220.0, 0, 261.63, 0, 349.23, 0, 392.0, 0];
    const pluck = [523.25, 659.25, 0, 783.99, 659.25, 0, 587.33, 523.25, 440.0, 523.25, 0, 659.25, 587.33, 0, 493.88, 523.25];
    this.musicTimer = window.setInterval(() => {
      if (this.muted || this.musicMuted || this.forceMuted) return;
      const idx = this.musicStep % 16;
      if (bass[idx] > 0) {
        this.playTone(bass[idx] * 0.5, 0.18, 'sine', 0.04);
      }
      if (pluck[idx] > 0) {
        this.playTone(pluck[idx], 0.12, 'triangle', 0.025);
      }
      this.musicStep += 1;
    }, 240);
  }

  public stopMusicLoop(): void {
    if (this.musicTimer !== null) {
      window.clearInterval(this.musicTimer);
      this.musicTimer = null;
    }
  }
}

export const soundEngine = new SoundEngine();
