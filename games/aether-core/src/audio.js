/**
 * Aether Core: Orbital Survivor — WebAudio Procedural SFX & Synthwave Pulse Engine
 * Zero external audio files, soft non-harsh envelopes, auto-unlock on first gesture,
 * clean tab visibility & CrazyGames adStarted/adFinished mute handling.
 */

const PENTATONIC_HZ = [523.25, 587.33, 659.25, 783.99, 880.0, 1046.5, 1174.66, 1318.51, 1567.98];
const BASS_PATTERN_HZ = [65.41, 65.41, 77.78, 65.41, 98.0, 87.31, 77.78, 73.42];
const ARP_PATTERN_HZ = [261.63, 311.13, 392.0, 466.16, 392.0, 311.13, 349.23, 293.66];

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

  isEffectivelyMuted() {
    return this.muted || this.sdkMuted || this.adPaused || this.tabHidden;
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

        this.masterGain.gain.value = this.isEffectivelyMuted() ? 0 : 0.72;
        this.sfxGain.gain.value = 0.85;
        this.bgmGain.gain.value = this.bgmEnabled ? 0.2 : 0;

        this.sfxGain.connect(this.masterGain);
        this.bgmGain.connect(this.masterGain);
        this.masterGain.connect(this.ctx.destination);
      } catch {
        return false;
      }
    }

    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    this.unlocked = true;
    this._syncGains();
    return true;
  }

  _syncGains() {
    if (!this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;
    const targetMaster = this.isEffectivelyMuted() ? 0 : 0.72;
    this.masterGain.gain.setTargetAtTime(targetMaster, now, 0.025);
    this.bgmGain.gain.setTargetAtTime(this.bgmEnabled ? 0.2 : 0, now, 0.04);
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

  _tone({ type = 'sine', freqStart = 440, freqEnd = null, duration = 0.1, gain = 0.14, filterHz = 2800, delay = 0, bus = null }) {
    if (!this.ctx || !this.sfxGain) return;
    const t0 = this.ctx.currentTime + delay;
    const osc = this.ctx.createOscillator();
    const filter = this.ctx.createBiquadFilter();
    const env = this.ctx.createGain();

    osc.type = type;
    osc.frequency.setValueAtTime(Math.max(30, freqStart), t0);
    if (freqEnd !== null && freqEnd > 0) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(30, freqEnd), t0 + duration);
    }

    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(filterHz, t0);

    env.gain.setValueAtTime(0.0001, t0);
    env.gain.linearRampToValueAtTime(gain, t0 + Math.min(0.012, duration * 0.25));
    env.gain.exponentialRampToValueAtTime(0.0001, t0 + duration);

    osc.connect(filter);
    filter.connect(env);
    env.connect(bus || this.sfxGain);

    osc.start(t0);
    osc.stop(t0 + duration + 0.02);
  }

  playShoot(kind = 'pulse') {
    if (!this._canPlay(`shoot_${kind}`, kind === 'pulse' ? 60 : 95)) return;
    if (kind === 'pulse') {
      this._tone({ type: 'triangle', freqStart: 740, freqEnd: 290, duration: 0.065, gain: 0.085, filterHz: 2400 });
    } else if (kind === 'rail') {
      this._tone({ type: 'sawtooth', freqStart: 980, freqEnd: 160, duration: 0.15, gain: 0.11, filterHz: 3200 });
      this._tone({ type: 'sine', freqStart: 1320, freqEnd: 440, duration: 0.1, gain: 0.07, filterHz: 3800 });
    } else if (kind === 'arc') {
      this._tone({ type: 'square', freqStart: 1120, freqEnd: 620, duration: 0.07, gain: 0.06, filterHz: 2600 });
    } else if (kind === 'missile') {
      this._tone({ type: 'triangle', freqStart: 320, freqEnd: 680, duration: 0.11, gain: 0.08, filterHz: 1800 });
    } else if (kind === 'cryo') {
      this._tone({ type: 'sine', freqStart: 920, freqEnd: 380, duration: 0.22, gain: 0.1, filterHz: 2800 });
    } else if (kind === 'flak') {
      this._tone({ type: 'sawtooth', freqStart: 280, freqEnd: 95, duration: 0.09, gain: 0.11, filterHz: 1400 });
    } else if (kind === 'lance') {
      this._tone({ type: 'sawtooth', freqStart: 620, freqEnd: 180, duration: 0.22, gain: 0.12, filterHz: 2600 });
    } else {
      this._tone({ type: 'sine', freqStart: 580, freqEnd: 340, duration: 0.055, gain: 0.06, filterHz: 2000 });
    }
  }

  playHit(isCrit = false) {
    if (!this._canPlay(isCrit ? 'crit' : 'hit', isCrit ? 50 : 75)) return;
    if (isCrit) {
      this._tone({ type: 'triangle', freqStart: 1240, freqEnd: 780, duration: 0.08, gain: 0.11, filterHz: 3600 });
    } else {
      this._tone({ type: 'sine', freqStart: 320, freqEnd: 180, duration: 0.045, gain: 0.055, filterHz: 1400 });
    }
  }

  playEnemyPop(isElite = false) {
    if (!this._canPlay(isElite ? 'elite_pop' : 'pop', isElite ? 120 : 50)) return;
    if (isElite) {
      this._tone({ type: 'triangle', freqStart: 360, freqEnd: 880, duration: 0.18, gain: 0.15, filterHz: 2600 });
      this._tone({ type: 'sine', freqStart: 180, freqEnd: 60, duration: 0.24, gain: 0.17, filterHz: 900 });
    } else {
      this._tone({ type: 'triangle', freqStart: 420, freqEnd: 140, duration: 0.085, gain: 0.095, filterHz: 1800 });
    }
  }

  playShieldBreak() {
    if (!this._canPlay('shield', 120)) return;
    this._tone({ type: 'sawtooth', freqStart: 960, freqEnd: 240, duration: 0.16, gain: 0.12, filterHz: 3000 });
    this._tone({ type: 'sine', freqStart: 1480, freqEnd: 740, duration: 0.12, gain: 0.08, delay: 0.03, filterHz: 3500 });
  }

  playXpPickup(combo = 1) {
    if (!this._canPlay('xp', 42)) return;
    const idx = Math.min(PENTATONIC_HZ.length - 1, Math.max(0, Math.floor(combo / 2)));
    const hz = PENTATONIC_HZ[idx];
    this._tone({ type: 'sine', freqStart: hz, freqEnd: hz * 1.12, duration: 0.08, gain: 0.075, filterHz: 3800 });
  }

  playDash() {
    if (!this._canPlay('dash', 160)) return;
    this._tone({ type: 'triangle', freqStart: 240, freqEnd: 720, duration: 0.13, gain: 0.12, filterHz: 2400 });
  }

  playPlayerHit() {
    if (!this._canPlay('player_hit', 140)) return;
    this._tone({ type: 'sawtooth', freqStart: 170, freqEnd: 58, duration: 0.2, gain: 0.18, filterHz: 950 });
  }

  playLevelUp() {
    if (!this._canPlay('level_up', 220)) return;
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((hz, i) => {
      this._tone({ type: 'triangle', freqStart: hz, freqEnd: hz * 1.01, duration: 0.18, gain: 0.12, delay: i * 0.065, filterHz: 3400 });
    });
  }

  playChest() {
    if (!this._canPlay('chest', 220)) return;
    const notes = [587.33, 880, 1174.66];
    notes.forEach((hz, i) => {
      this._tone({ type: 'sine', freqStart: hz, freqEnd: hz * 1.04, duration: 0.16, gain: 0.13, delay: i * 0.07, filterHz: 3800 });
    });
  }

  playBossWarning() {
    if (!this._canPlay('boss_warn', 500)) return;
    [0, 0.28].forEach((d) => {
      this._tone({ type: 'sawtooth', freqStart: 145, freqEnd: 112, duration: 0.22, gain: 0.15, delay: d, filterHz: 700 });
      this._tone({ type: 'triangle', freqStart: 290, freqEnd: 224, duration: 0.22, gain: 0.09, delay: d, filterHz: 1200 });
    });
  }

  playBossDefeat() {
    if (!this._canPlay('boss_kill', 500)) return;
    this._tone({ type: 'sine', freqStart: 120, freqEnd: 42, duration: 0.45, gain: 0.2, filterHz: 600 });
    [392.0, 523.25, 659.25, 783.99, 1046.5].forEach((hz, i) => {
      this._tone({ type: 'triangle', freqStart: hz, freqEnd: hz * 1.02, duration: 0.28, gain: 0.12, delay: 0.06 + i * 0.07, filterHz: 3600 });
    });
  }

  playRevive() {
    if (!this._canPlay('revive', 400)) return;
    [330, 440, 659.25, 880, 1318.5].forEach((hz, i) => {
      this._tone({ type: 'sine', freqStart: hz, freqEnd: hz * 1.05, duration: 0.2, gain: 0.12, delay: i * 0.055, filterHz: 3800 });
    });
  }

  playUiClick() {
    if (!this._canPlay('ui', 40)) return;
    this._tone({ type: 'sine', freqStart: 680, freqEnd: 860, duration: 0.045, gain: 0.07, filterHz: 2600 });
  }

  startBgm() {
    if (this.bgmTimer || !this.bgmEnabled) return;
    this.bgmTimer = setInterval(() => {
      if (!this.ctx || !this.bgmEnabled || this.isEffectivelyMuted() || this.ctx.state !== 'running') return;
      const step = this.bgmStep++;
      const bassHz = BASS_PATTERN_HZ[step % BASS_PATTERN_HZ.length];
      this._tone({
        type: 'triangle',
        freqStart: bassHz,
        freqEnd: bassHz * 0.98,
        duration: 0.24,
        gain: 0.24,
        filterHz: 420,
        bus: this.bgmGain,
      });
      if (step % 2 === 0) {
        const arpHz = ARP_PATTERN_HZ[(step >> 1) % ARP_PATTERN_HZ.length];
        this._tone({
          type: 'sine',
          freqStart: arpHz,
          freqEnd: arpHz,
          duration: 0.18,
          gain: 0.1,
          filterHz: 1400,
          bus: this.bgmGain,
        });
      }
    }, 260);
  }

  stopBgm() {
    if (this.bgmTimer) {
      clearInterval(this.bgmTimer);
      this.bgmTimer = null;
    }
  }
}
