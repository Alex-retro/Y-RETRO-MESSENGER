// Synthesized authentic retro Yahoo Messenger sound engine via Web Audio API

class YahooSoundEngine {
  private ctx: AudioContext | null = null;
  private enabled = true;
  private volume = 0.65;
  private ringInterval: number | null = null;
  private dialInterval: number | null = null;

  private ensureContext(): AudioContext | null {
    if (!this.enabled || typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return null;
      this.ctx = new AudioCtx();
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }
    return this.ctx;
  }

  public setEnabled(val: boolean): void {
    this.enabled = val;
    if (!val) {
      this.stopRingtone();
      this.stopDialTone();
    }
  }

  public isEnabled(): boolean {
    return this.enabled;
  }

  public setVolume(val: number): void {
    this.volume = Math.max(0, Math.min(1, val));
  }

  public getVolume(): number {
    return this.volume;
  }

  private playTone(
    freq: number,
    startOffset: number,
    duration: number,
    type: OscillatorType,
    gainPeak: number,
    freqEnd?: number,
  ): void {
    const ctx = this.ensureContext();
    if (!ctx) return;

    const now = ctx.currentTime + startOffset;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();

    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    if (freqEnd !== undefined) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, freqEnd), now + duration);
    }

    const peak = Math.max(0.001, gainPeak * this.volume);
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(peak, now + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

    osc.connect(gain);
    gain.connect(ctx.destination);

    osc.start(now);
    osc.stop(now + duration + 0.02);
  }

  /** Warm ascending retro welcome melody when opening/entering the app */
  public playAppStartup(): void {
    this.playTone(523.25, 0, 0.14, 'sine', 0.28); // C5
    this.playTone(659.25, 0.09, 0.14, 'sine', 0.3); // E5
    this.playTone(783.99, 0.18, 0.16, 'sine', 0.34); // G5
    this.playTone(1046.5, 0.27, 0.32, 'sine', 0.38); // C6
    this.playTone(2093.0, 0.27, 0.22, 'triangle', 0.08);
  }

  public async tryPlayAppStartup(): Promise<boolean> {
    const ctx = this.ensureContext();
    if (!ctx) return false;
    if (ctx.state === 'suspended') {
      try {
        await ctx.resume();
      } catch {
        return false;
      }
    }
    if (ctx.state !== 'running') return false;
    this.playAppStartup();
    return true;
  }

  /** Nostalgic descending retro chime when exiting/signing out of the app */
  public playAppExit(): void {
    this.stopRingtone();
    this.stopDialTone();
    this.playTone(1046.5, 0, 0.11, 'sine', 0.3); // C6
    this.playTone(783.99, 0.09, 0.12, 'sine', 0.28); // G5
    this.playTone(659.25, 0.18, 0.13, 'sine', 0.26); // E5
    this.playTone(523.25, 0.27, 0.26, 'sine', 0.3); // C5
    this.playTone(196.0, 0.3, 0.2, 'triangle', 0.14, 130);
  }

  /** Classic YIM Door Open chime when a buddy signs in */
  public playDoorOpen(): void {
    this.playTone(180, 0, 0.07, 'triangle', 0.25, 110);
    this.playTone(587.33, 0.04, 0.14, 'sine', 0.35);
    this.playTone(880, 0.13, 0.28, 'sine', 0.4);
    this.playTone(1760, 0.13, 0.2, 'triangle', 0.1);
  }

  /** Classic YIM Door Slam / Log Out chime when a buddy goes offline */
  public playDoorClose(): void {
    this.playTone(880, 0, 0.12, 'sine', 0.3);
    this.playTone(587.33, 0.1, 0.16, 'sine', 0.28);
    this.playTone(160, 0.2, 0.12, 'triangle', 0.32, 75);
  }

  /** Iconic cheerful 3-note Yahoo! IM pop chime */
  public playMessageReceived(): void {
    this.playTone(783.99, 0, 0.09, 'sine', 0.36); // G5
    this.playTone(987.77, 0.065, 0.09, 'sine', 0.38); // B5
    this.playTone(1174.66, 0.13, 0.2, 'sine', 0.42); // D6
    this.playTone(2349.32, 0.13, 0.14, 'triangle', 0.08);
  }

  /** Subtle crisp outgoing IM send pop */
  public playMessageSent(): void {
    this.playTone(523.25, 0, 0.045, 'sine', 0.2, 783.99);
  }

  /** Unmistakable jarring Yahoo! Messenger BUZZ! rattle */
  public playBuzz(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;

    const now = ctx.currentTime;
    const dur = 0.52;

    const oscA = ctx.createOscillator();
    const oscB = ctx.createOscillator();
    const lfo = ctx.createOscillator();
    const lfoGain = ctx.createGain();
    const masterGain = ctx.createGain();
    const filter = ctx.createBiquadFilter();

    oscA.type = 'sawtooth';
    oscA.frequency.setValueAtTime(145, now);

    oscB.type = 'square';
    oscB.frequency.setValueAtTime(153, now);

    lfo.type = 'sine';
    lfo.frequency.setValueAtTime(28, now);
    lfoGain.gain.setValueAtTime(0.28 * this.volume, now);

    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(620, now);
    filter.Q.setValueAtTime(1.4, now);

    masterGain.gain.setValueAtTime(0.45 * this.volume, now);
    masterGain.gain.setValueAtTime(0.45 * this.volume, now + dur - 0.08);
    masterGain.gain.exponentialRampToValueAtTime(0.001, now + dur);

    lfo.connect(lfoGain);
    lfoGain.connect(masterGain.gain);

    oscA.connect(filter);
    oscB.connect(filter);
    filter.connect(masterGain);
    masterGain.connect(ctx.destination);

    oscA.start(now);
    oscB.start(now);
    lfo.start(now);
    oscA.stop(now + dur + 0.02);
    oscB.stop(now + dur + 0.02);
    lfo.stop(now + dur + 0.02);
  }

  /** Classic YIM Voice/Video Call Ringtone loop */
  public startRingtone(): void {
    this.stopRingtone();
    const playBurst = () => {
      const notes = [659.25, 783.99, 987.77, 1318.51, 987.77, 1318.51];
      notes.forEach((freq, idx) => {
        this.playTone(freq, idx * 0.095, 0.09, 'sine', 0.34);
        this.playTone(freq * 1.5, idx * 0.095, 0.07, 'triangle', 0.12);
      });
    };
    playBurst();
    this.ringInterval = window.setInterval(playBurst, 1900);
  }

  public stopRingtone(): void {
    if (this.ringInterval !== null) {
      window.clearInterval(this.ringInterval);
      this.ringInterval = null;
    }
  }

  /** Outgoing call ringback tone */
  public startDialTone(): void {
    this.stopDialTone();
    const pulse = () => {
      this.playTone(440, 0, 0.65, 'sine', 0.16);
      this.playTone(480, 0, 0.65, 'sine', 0.14);
    };
    pulse();
    this.dialInterval = window.setInterval(pulse, 2200);
  }

  public stopDialTone(): void {
    if (this.dialInterval !== null) {
      window.clearInterval(this.dialInterval);
      this.dialInterval = null;
    }
  }

  public playCallConnect(): void {
    this.stopRingtone();
    this.stopDialTone();
    this.playTone(523.25, 0, 0.1, 'sine', 0.3);
    this.playTone(659.25, 0.08, 0.1, 'sine', 0.32);
    this.playTone(1046.5, 0.16, 0.24, 'sine', 0.36);
  }

  public playCallHangup(): void {
    this.stopRingtone();
    this.stopDialTone();
    this.playTone(659.25, 0, 0.1, 'sine', 0.28);
    this.playTone(440, 0.09, 0.2, 'sine', 0.25);
  }

  public playFileShare(): void {
    this.playTone(587.33, 0, 0.08, 'sine', 0.26);
    this.playTone(739.99, 0.07, 0.08, 'sine', 0.28);
    this.playTone(880, 0.14, 0.1, 'sine', 0.3);
    this.playTone(1174.66, 0.21, 0.22, 'sine', 0.32);
  }
}

export const yahooSounds = new YahooSoundEngine();
