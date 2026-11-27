/**
 * Cosmic Drop: Orbital Merge — Pure WebAudio Procedural Sound Engine
 * Soft glass drop thump, bubbly ascending marimba/bell pentatonic merges,
 * cosmic discovery fanfare, cozy toggleable synth loop, and strict sdkMuted priority.
 */

const PENTATONIC_SCALE_HZ = [
  261.63, // C4
  293.66, // D4
  329.63, // E4
  392.00, // G4
  440.00, // A4
  523.25, // C5
  587.33, // D5
  659.25, // E5
  783.99, // G5
  880.00, // A5
  1046.50, // C6
  1174.66, // D6
  1318.51, // E6
  1567.98, // G6
];

const COZY_PAD_BASS = [130.81, 146.83, 164.81, 146.83, 110.0, 130.81, 146.83, 98.0];
const COZY_BELL_ARP = [523.25, 659.25, 783.99, 659.25, 587.33, 783.99, 880.0, 659.25];

export class SoundEngine {
  constructor() {
    this.ctx = null;
    this.masterGain = null;
    this.sfxGain = null;
    this.bgmGain = null;
    this.muted = false;
    this.sdkMuted = false;
    this.bgmEnabled = true;
    this.adPaused = false;
    this.tabHidden = false;
    this.unlocked = false;
    this.bgmTimer = null;
    this.bgmStep = 0;
    this.lastPlayedAt = Object.create(null);
  }

  /**
   * sdkMuted ALWAYS takes strict priority over the in-game mute toggle.
   */
  isEffectivelyMuted() {
    return this.sdkMuted || this.muted || this.adPaused || this.tabHidden;
  }

  unlock() {
    if (typeof globalThis === 'undefined') return false;
    const AudioCtx = globalThis.AudioContext || globalThis.webkitAudioContext;
    if (!AudioCtx) return false;

    if (!this.ctx) {
      try {
        this.ctx = new AudioCtx();
        this.masterGain = this.ctx.createGain();
        this.sfxGain = this.ctx.createGain();
        this.bgmGain = this.ctx.createGain();

        this.masterGain.gain.value = this.isEffectivelyMuted() ? 0 : 0.78;
        this.sfxGain.gain.value = 0.9;
        this.bgmGain.gain.value = this.bgmEnabled ? 0.16 : 0;

        this.sfxGain.connect(this.masterGain);
        this.bgmGain.connect(this.masterGain);
        this.masterGain.connect(this.ctx.destination);
      } catch {
        return false;
      }
    }

    if (this.ctx.state === 'suspended' && !this.adPaused && !this.tabHidden) {
      this.ctx.resume().catch(() => {});
    }
    this.unlocked = true;
    this._syncGains();
    return true;
  }

  _syncGains() {
    if (!this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;
    const targetMaster = this.isEffectivelyMuted() ? 0 : 0.78;
    this.masterGain.gain.setTargetAtTime(targetMaster, now, 0.025);
    this.bgmGain.gain.setTargetAtTime(this.bgmEnabled ? 0.16 : 0, now, 0.05);
  }

  setMuted(muted) {
    this.muted = Boolean(muted);
    this._syncGains();
  }

  setSdkMuted(muted) {
    this.sdkMuted = Boolean(muted);
    this._syncGains();
  }

  setBgmEnabled(enabled) {
    this.bgmEnabled = Boolean(enabled);
    this._syncGains();
    if (this.bgmEnabled && this.unlocked && !this.bgmTimer) {
      this.startBgm();
    } else if (!this.bgmEnabled) {
      this.stopBgm();
    }
  }

  setAdPaused(paused) {
    this.adPaused = Boolean(paused);
    this._syncGains();
    if (this.ctx) {
      if (this.adPaused && this.ctx.state === 'running') {
        this.ctx.suspend().catch(() => {});
      } else if (!this.adPaused && !this.tabHidden && this.ctx.state === 'suspended') {
        this.ctx.resume().catch(() => {});
      }
    }
  }

  setTabHidden(hidden) {
    this.tabHidden = Boolean(hidden);
    this._syncGains();
    if (this.ctx) {
      if (this.tabHidden && this.ctx.state === 'running') {
        this.ctx.suspend().catch(() => {});
      } else if (!this.tabHidden && !this.adPaused && this.ctx.state === 'suspended') {
        this.ctx.resume().catch(() => {});
      }
    }
  }

  _canPlay(key, minIntervalMs) {
    if (!this.ctx || this.isEffectivelyMuted() || this.ctx.state !== 'running') return false;
    const nowMs = Date.now();
    const prev = this.lastPlayedAt[key] || 0;
    if (nowMs - prev < minIntervalMs) return false;
    this.lastPlayedAt[key] = nowMs;
    return true;
  }

  _tone({
    type = 'sine',
    freqStart = 440,
    freqEnd = null,
    duration = 0.14,
    gain = 0.14,
    filterHz = 3200,
    delay = 0,
    bus = null,
  }) {
    if (!this.ctx || !this.sfxGain) return;
    const t0 = this.ctx.currentTime + delay;
    const osc = this.ctx.createOscillator();
    const filter = this.ctx.createBiquadFilter();
    const env = this.ctx.createGain();

    osc.type = type;
    osc.frequency.setValueAtTime(Math.max(40, freqStart), t0);
    if (freqEnd !== null && freqEnd > 0) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(40, freqEnd), t0 + duration);
    }

    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(filterHz, t0);

    env.gain.setValueAtTime(0.0001, t0);
    env.gain.linearRampToValueAtTime(gain, t0 + Math.min(0.01, duration * 0.2));
    env.gain.exponentialRampToValueAtTime(0.0001, t0 + duration);

    osc.connect(filter);
    filter.connect(env);
    env.connect(bus || this.sfxGain);

    osc.start(t0);
    osc.stop(t0 + duration + 0.025);
  }

  playDrop(tier = 0) {
    if (!this._canPlay('drop', 65)) return;
    const base = Math.max(180, 390 - tier * 36);
    this._tone({ type: 'sine', freqStart: base * 1.15, freqEnd: base * 0.62, duration: 0.085, gain: 0.13, filterHz: 1800 });
    this._tone({ type: 'triangle', freqStart: base * 2.0, freqEnd: base * 1.4, duration: 0.05, gain: 0.055, filterHz: 2600 });
  }

  playBounce(intensity = 0.4) {
    if (!this._canPlay('bounce', 55)) return;
    const vol = Math.min(0.075, Math.max(0.018, intensity * 0.065));
    const hz = 290 + Math.min(260, intensity * 210);
    this._tone({ type: 'sine', freqStart: hz, freqEnd: hz * 0.72, duration: 0.048, gain: vol, filterHz: 1600 });
  }

  /**
   * Bubbly ascending marimba/bell pentatonic chord rising with tier & combo chain.
   */
  playMerge(tier = 1, combo = 1) {
    if (!this._canPlay('merge', 42)) return;
    const idx = Math.min(PENTATONIC_SCALE_HZ.length - 3, Math.max(0, tier + Math.min(3, combo - 1)));
    const root = PENTATONIC_SCALE_HZ[idx];
    const third = PENTATONIC_SCALE_HZ[Math.min(PENTATONIC_SCALE_HZ.length - 1, idx + 1)];
    const fifth = PENTATONIC_SCALE_HZ[Math.min(PENTATONIC_SCALE_HZ.length - 1, idx + 2)];

    // Soft bubble pop body
    this._tone({ type: 'sine', freqStart: root * 0.5, freqEnd: root * 0.92, duration: 0.11, gain: 0.15, filterHz: 1500 });
    // Warm marimba chime
    this._tone({ type: 'triangle', freqStart: root, freqEnd: root * 1.01, duration: 0.22, gain: 0.14, delay: 0.01, filterHz: 3400 });
    // Sparkling upper bell harmony
    this._tone({ type: 'sine', freqStart: fifth, freqEnd: fifth * 1.015, duration: 0.24, gain: 0.095, delay: 0.045, filterHz: 4600 });
    if (combo >= 2 || tier >= 5) {
      this._tone({ type: 'sine', freqStart: third * 2, freqEnd: fifth * 2, duration: 0.2, gain: 0.065, delay: 0.08, filterHz: 5200 });
    }
  }

  playDiscovery(tier = 5) {
    if (!this._canPlay('discovery', 300)) return;
    const startIdx = Math.min(6, Math.max(2, tier - 2));
    const notes = [
      PENTATONIC_SCALE_HZ[startIdx],
      PENTATONIC_SCALE_HZ[startIdx + 2],
      PENTATONIC_SCALE_HZ[startIdx + 3],
      PENTATONIC_SCALE_HZ[Math.min(PENTATONIC_SCALE_HZ.length - 1, startIdx + 5)],
    ];
    notes.forEach((hz, i) => {
      this._tone({ type: 'triangle', freqStart: hz, freqEnd: hz * 1.02, duration: 0.28, gain: 0.12, delay: i * 0.065, filterHz: 4600 });
      this._tone({ type: 'sine', freqStart: hz * 2, freqEnd: hz * 2.01, duration: 0.22, gain: 0.05, delay: i * 0.065 + 0.02, filterHz: 5600 });
    });
  }

  playShake() {
    if (!this._canPlay('shake', 250)) return;
    this._tone({ type: 'triangle', freqStart: 150, freqEnd: 460, duration: 0.26, gain: 0.16, filterHz: 1800 });
    this._tone({ type: 'sine', freqStart: 540, freqEnd: 880, duration: 0.2, gain: 0.1, delay: 0.08, filterHz: 3200 });
  }

  playLaserZap() {
    if (!this._canPlay('zap', 250)) return;
    this._tone({ type: 'sawtooth', freqStart: 1280, freqEnd: 320, duration: 0.18, gain: 0.1, filterHz: 3600 });
    [523.25, 783.99, 1046.5].forEach((hz, i) => {
      this._tone({ type: 'sine', freqStart: hz, freqEnd: hz * 1.15, duration: 0.14, gain: 0.085, delay: 0.05 + i * 0.045, filterHz: 4200 });
    });
  }

  playClear() {
    if (!this._canPlay('clear', 300)) return;
    [329.63, 440.0, 587.33, 783.99, 1046.5].forEach((hz, i) => {
      this._tone({ type: 'sine', freqStart: hz, freqEnd: hz * 1.03, duration: 0.25, gain: 0.11, delay: i * 0.05, filterHz: 4400 });
    });
  }

  playDangerPulse() {
    if (!this._canPlay('danger', 520)) return;
    this._tone({ type: 'sine', freqStart: 392, freqEnd: 330, duration: 0.14, gain: 0.075, filterHz: 1400 });
  }

  playGameOver() {
    if (!this._canPlay('gameover', 400)) return;
    [523.25, 440.0, 392.0, 329.63].forEach((hz, i) => {
      this._tone({ type: 'triangle', freqStart: hz, freqEnd: hz * 0.96, duration: 0.28, gain: 0.11, delay: i * 0.09, filterHz: 2000 });
    });
  }

  playUiClick() {
    if (!this._canPlay('ui', 40)) return;
    this._tone({ type: 'sine', freqStart: 660, freqEnd: 880, duration: 0.045, gain: 0.075, filterHz: 2800 });
  }

  startBgm() {
    if (this.bgmTimer || !this.bgmEnabled) return;
    this.bgmTimer = setInterval(() => {
      if (!this.ctx || !this.bgmEnabled || this.isEffectivelyMuted() || this.ctx.state !== 'running') return;
      const step = this.bgmStep++;
      const bassHz = COZY_PAD_BASS[step % COZY_PAD_BASS.length];
      this._tone({
        type: 'sine',
        freqStart: bassHz,
        freqEnd: bassHz * 0.995,
        duration: 0.42,
        gain: 0.24,
        filterHz: 520,
        bus: this.bgmGain,
      });
      if (step % 2 === 0) {
        const bellHz = COZY_BELL_ARP[(step >> 1) % COZY_BELL_ARP.length];
        this._tone({
          type: 'triangle',
          freqStart: bellHz,
          freqEnd: bellHz,
          duration: 0.3,
          gain: 0.1,
          filterHz: 1800,
          bus: this.bgmGain,
        });
      }
    }, 460);
  }

  stopBgm() {
    if (this.bgmTimer) {
      clearInterval(this.bgmTimer);
      this.bgmTimer = null;
    }
  }
}
