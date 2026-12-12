import type { AudioEvent } from '../game/types';

/**
 * Zero-asset procedural Web Audio API synthesizer crafting crisp 90s anime
 * metallic katana parries, laser hums, electric water crackles, stagger breaks,
 * commuter train pass roars, and soft rainy ambience.
 */
export class SoundEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private rainGain: GainNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private muted = false;
  private unlocked = false;

  public isMuted(): boolean {
    return this.muted;
  }

  public unlock(): void {
    if (!this.unlocked) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return;

      try {
        this.ctx = new AudioCtx();
        this.masterGain = this.ctx.createGain();
        this.masterGain.gain.value = this.muted ? 0 : 0.68;
        this.masterGain.connect(this.ctx.destination);

        this.noiseBuffer = this.createNoiseBuffer(this.ctx);
        this.startRainBed(this.ctx);
        this.unlocked = true;
      } catch {
        // Gracefully degrade if audio is restricted
        return;
      }
    }

    if (this.ctx && this.ctx.state !== 'running') {
      void this.ctx.resume().catch(() => {
        // Ignore if browser defers resume until next user gesture
      });
    }
  }

  public suspend(): void {
    if (this.ctx && this.ctx.state === 'running') {
      void this.ctx.suspend().catch(() => {
        // Ignore suspend errors
      });
    }
  }

  public resume(): void {
    if (this.unlocked && this.ctx && this.ctx.state !== 'running') {
      void this.ctx.resume().catch(() => {
        // Ignore if browser defers resume until next user gesture
      });
    }
  }

  public toggleMute(): boolean {
    this.muted = !this.muted;
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(this.muted ? 0 : 0.68, this.ctx.currentTime, 0.03);
    }
    return this.muted;
  }

  public processEvents(events: AudioEvent[]): void {
    if (events.length === 0) return;
    if (!this.ctx || !this.masterGain || this.muted || this.ctx.state !== 'running') {
      events.length = 0;
      return;
    }

    for (const ev of events) {
      switch (ev.type) {
        case 'parry_success':
          this.playParrySuccess(ev.streak ?? 1, ev.intensity ?? 1);
          break;
        case 'parry_whiff':
          this.playParryWhiff();
          break;
        case 'slash':
          this.playSlash(ev.intensity ?? 1);
          break;
        case 'slash_hit':
          this.playSlashHit(ev.intensity ?? 1);
          break;
        case 'dash':
          this.playDash();
          break;
        case 'player_hit':
          this.playPlayerHit();
          break;
        case 'boss_fire':
          this.playBossFire(ev.intensity ?? 1);
          break;
        case 'boss_bolt_hit':
          this.playBoltHit(ev.intensity ?? 1);
          break;
        case 'laser_charge':
          this.playLaserCharge();
          break;
        case 'laser_fire':
          this.playLaserFire();
          break;
        case 'water_live':
          this.playWaterElectric();
          break;
        case 'stagger_break':
          this.playStaggerBreak();
          break;
        case 'phase_two':
          this.playPhaseTwo();
          break;
        case 'leap_slam':
          this.playLeapSlam(ev.intensity ?? 1);
          break;
        case 'train_warning':
          this.playTrainWarning();
          break;
        case 'train_pass':
          this.playTrainPass();
          break;
        case 'victory':
          this.playOutcomeChord(true);
          break;
        case 'defeat':
          this.playOutcomeChord(false);
          break;
      }
    }
    events.length = 0;
  }

  private createNoiseBuffer(ctx: AudioContext): AudioBuffer {
    const length = ctx.sampleRate * 2;
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    let last = 0;
    for (let i = 0; i < length; i++) {
      const white = Math.random() * 2 - 1;
      // Soft pink-ish tilt for rain and impacts
      last = (last + 0.08 * white) / 1.08;
      data[i] = last * 2.4 + white * 0.45;
    }
    return buffer;
  }

  private startRainBed(ctx: AudioContext): void {
    if (!this.noiseBuffer || !this.masterGain) return;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    src.loop = true;

    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = 1450;
    filter.Q.value = 0.55;

    this.rainGain = ctx.createGain();
    this.rainGain.gain.value = 0.065;

    src.connect(filter);
    filter.connect(this.rainGain);
    this.rainGain.connect(this.masterGain);
    src.start();
  }

  /** Signature 90s anime katana metallic parry clang + resonant harmonic chime */
  private playParrySuccess(streak: number, intensity: number): void {
    const ctx = this.ctx!;
    const out = this.masterGain!;
    const t = ctx.currentTime;
    const pitchBoost = Math.pow(1.045, Math.min(10, Math.max(0, streak - 1)));

    // Inharmonic steel bell partials
    const freqs = [1320, 2180, 3560];
    freqs.forEach((baseFreq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = idx === 0 ? 'triangle' : 'sine';
      osc.frequency.setValueAtTime(baseFreq * pitchBoost, t);
      osc.frequency.exponentialRampToValueAtTime(baseFreq * pitchBoost * 0.96, t + 0.34);

      const amp = (0.24 / (idx + 1)) * Math.min(1.3, intensity);
      gain.gain.setValueAtTime(0.001, t);
      gain.gain.linearRampToValueAtTime(amp, t + 0.004);
      gain.gain.exponentialRampToValueAtTime(0.0008, t + (0.38 - idx * 0.06));

      osc.connect(gain);
      gain.connect(out);
      osc.start(t);
      osc.stop(t + 0.4);
    });

    // Crisp sub impact punch
    const sub = ctx.createOscillator();
    const subGain = ctx.createGain();
    sub.type = 'sine';
    sub.frequency.setValueAtTime(190, t);
    sub.frequency.exponentialRampToValueAtTime(52, t + 0.14);
    subGain.gain.setValueAtTime(0.32, t);
    subGain.gain.exponentialRampToValueAtTime(0.001, t + 0.16);
    sub.connect(subGain);
    subGain.connect(out);
    sub.start(t);
    sub.stop(t + 0.18);

    // Metallic transient spark
    this.playNoiseBurst(0.08, 4200, 1.4, 0.22);
  }

  private playParryWhiff(): void {
    const ctx = this.ctx!;
    const out = this.masterGain!;
    const t = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(640, t);
    osc.frequency.exponentialRampToValueAtTime(320, t + 0.08);
    gain.gain.setValueAtTime(0.08, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.09);
    osc.connect(gain);
    gain.connect(out);
    osc.start(t);
    osc.stop(t + 0.1);
  }

  private playSlash(intensity: number): void {
    this.playNoiseBurst(0.11, 2100 * intensity, 1.2, 0.18);
  }

  private playSlashHit(intensity: number): void {
    const ctx = this.ctx!;
    const out = this.masterGain!;
    const t = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(280 * intensity, t);
    osc.frequency.exponentialRampToValueAtTime(68, t + 0.12);
    gain.gain.setValueAtTime(0.22, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.14);
    osc.connect(gain);
    gain.connect(out);
    osc.start(t);
    osc.stop(t + 0.15);
    this.playNoiseBurst(0.09, 3200, 1.1, 0.22);
  }

  private playDash(): void {
    this.playNoiseBurst(0.13, 980, 0.9, 0.16);
  }

  private playPlayerHit(): void {
    const ctx = this.ctx!;
    const out = this.masterGain!;
    const t = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(160, t);
    osc.frequency.exponentialRampToValueAtTime(38, t + 0.26);
    gain.gain.setValueAtTime(0.36, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.28);
    osc.connect(gain);
    gain.connect(out);
    osc.start(t);
    osc.stop(t + 0.3);
    this.playNoiseBurst(0.18, 720, 0.7, 0.28);
  }

  private playBossFire(intensity: number): void {
    const ctx = this.ctx!;
    const out = this.masterGain!;
    const t = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'square';
    osc.frequency.setValueAtTime(240, t);
    osc.frequency.exponentialRampToValueAtTime(84, t + 0.11);
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 950;
    gain.gain.setValueAtTime(0.12 * intensity, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.12);
    osc.connect(filter);
    filter.connect(gain);
    gain.connect(out);
    osc.start(t);
    osc.stop(t + 0.13);
  }

  private playBoltHit(intensity: number): void {
    const ctx = this.ctx!;
    const out = this.masterGain!;
    const t = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(520 * Math.min(1.4, intensity), t);
    osc.frequency.exponentialRampToValueAtTime(135, t + 0.1);
    gain.gain.setValueAtTime(0.18, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.12);
    osc.connect(gain);
    gain.connect(out);
    osc.start(t);
    osc.stop(t + 0.13);
  }

  private playLaserCharge(): void {
    const ctx = this.ctx!;
    const out = this.masterGain!;
    const t = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(180, t);
    osc.frequency.exponentialRampToValueAtTime(760, t + 0.72);
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = 900;
    gain.gain.setValueAtTime(0.01, t);
    gain.gain.linearRampToValueAtTime(0.14, t + 0.65);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.78);
    osc.connect(filter);
    filter.connect(gain);
    gain.connect(out);
    osc.start(t);
    osc.stop(t + 0.8);
  }

  private playLaserFire(): void {
    const ctx = this.ctx!;
    const out = this.masterGain!;
    const t = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(112, t);
    osc.frequency.linearRampToValueAtTime(92, t + 1.35);
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 620;
    gain.gain.setValueAtTime(0.22, t);
    gain.gain.linearRampToValueAtTime(0.16, t + 1.15);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 1.48);
    osc.connect(filter);
    filter.connect(gain);
    gain.connect(out);
    osc.start(t);
    osc.stop(t + 1.5);
  }

  private playWaterElectric(): void {
    // High-voltage crackle bursts
    this.playNoiseBurst(0.16, 4800, 2.4, 0.24);
    setTimeout(() => {
      if (this.ctx && !this.muted && this.ctx.state === 'running') {
        this.playNoiseBurst(0.14, 5600, 2.8, 0.18);
      }
    }, 110);
  }

  private playStaggerBreak(): void {
    const ctx = this.ctx!;
    const out = this.masterGain!;
    const t = ctx.currentTime;

    // Dramatic sub bass drop
    const bass = ctx.createOscillator();
    const bassGain = ctx.createGain();
    bass.type = 'sine';
    bass.frequency.setValueAtTime(140, t);
    bass.frequency.exponentialRampToValueAtTime(34, t + 0.55);
    bassGain.gain.setValueAtTime(0.45, t);
    bassGain.gain.exponentialRampToValueAtTime(0.001, t + 0.6);
    bass.connect(bassGain);
    bassGain.connect(out);
    bass.start(t);
    bass.stop(t + 0.62);

    // Metallic crystalline shatter chord
    for (const freq of [880, 1318, 1760]) {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, t);
      gain.gain.setValueAtTime(0.14, t);
      gain.gain.exponentialRampToValueAtTime(0.0008, t + 0.52);
      osc.connect(gain);
      gain.connect(out);
      osc.start(t);
      osc.stop(t + 0.55);
    }
    this.playNoiseBurst(0.24, 2400, 0.8, 0.28);
  }

  private playPhaseTwo(): void {
    const ctx = this.ctx!;
    const out = this.masterGain!;
    const t = ctx.currentTime;
    for (const freq of [110, 165]) {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(freq, t);
      osc.frequency.linearRampToValueAtTime(freq * 1.25, t + 0.85);
      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = 540;
      gain.gain.setValueAtTime(0.18, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 1.0);
      osc.connect(filter);
      filter.connect(gain);
      gain.connect(out);
      osc.start(t);
      osc.stop(t + 1.05);
    }
  }

  private playLeapSlam(intensity: number): void {
    const ctx = this.ctx!;
    const out = this.masterGain!;
    const t = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(125, t);
    osc.frequency.exponentialRampToValueAtTime(32, t + 0.35);
    gain.gain.setValueAtTime(0.4 * intensity, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.38);
    osc.connect(gain);
    gain.connect(out);
    osc.start(t);
    osc.stop(t + 0.4);
    this.playNoiseBurst(0.24, 620, 0.6, 0.28 * intensity);
  }

  /** Classic Japanese rail crossing warning twin chime (kan-kan!) */
  private playTrainWarning(): void {
    const ctx = this.ctx!;
    const out = this.masterGain!;
    const t = ctx.currentTime;
    for (let i = 0; i < 4; i++) {
      const start = t + i * 0.42;
      for (const freq of [740, 1046]) {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(freq, start);
        gain.gain.setValueAtTime(0.12, start);
        gain.gain.exponentialRampToValueAtTime(0.001, start + 0.28);
        osc.connect(gain);
        gain.connect(out);
        osc.start(start);
        osc.stop(start + 0.3);
      }
    }
  }

  private playTrainPass(): void {
    const ctx = this.ctx!;
    const out = this.masterGain!;
    if (!this.noiseBuffer) return;
    const t = ctx.currentTime;

    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    src.loop = true;

    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(240, t);
    filter.frequency.exponentialRampToValueAtTime(720, t + 0.45);
    filter.frequency.exponentialRampToValueAtTime(180, t + 1.35);
    filter.Q.value = 0.8;

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.01, t);
    gain.gain.linearRampToValueAtTime(0.36, t + 0.35);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 1.45);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(out);
    src.start(t);
    src.stop(t + 1.5);
  }

  private playOutcomeChord(victory: boolean): void {
    const ctx = this.ctx!;
    const out = this.masterGain!;
    const t = ctx.currentTime;
    const notes = victory ? [330, 440, 659, 880] : [220, 207, 165];
    notes.forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = victory ? 'triangle' : 'sawtooth';
      osc.frequency.setValueAtTime(freq, t + i * 0.08);
      gain.gain.setValueAtTime(0.12, t + i * 0.08);
      gain.gain.exponentialRampToValueAtTime(0.0008, t + i * 0.08 + 0.85);
      osc.connect(gain);
      gain.connect(out);
      osc.start(t + i * 0.08);
      osc.stop(t + i * 0.08 + 0.9);
    });
  }

  private playNoiseBurst(duration: number, freq: number, q: number, amplitude: number): void {
    const ctx = this.ctx!;
    const out = this.masterGain!;
    if (!this.noiseBuffer) return;
    const t = ctx.currentTime;

    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;

    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = freq;
    filter.Q.value = q;

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(amplitude, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + duration);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(out);
    src.start(t);
    src.stop(t + duration + 0.02);
  }
}
