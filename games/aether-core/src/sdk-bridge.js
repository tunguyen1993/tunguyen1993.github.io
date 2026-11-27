/**
 * Aether Core: Orbital Survivor — Unified Platform & Monetization SDK Bridge
 * Supports CrazyGames SDK v3, Telegram Mini App + Adsgram, and Offline/itch.io Standalone Mode.
 * Enforces strict Retention Guard: NO ads before Wave 3 (wave >= 3).
 */

export const MIN_AD_WAVE = 3;
export const MIDGAME_COOLDOWN_MS = 180_000;
const STORAGE_PREFIX = 'aether_core_v1_';

function createMemoryStorage() {
  const map = new Map();
  return {
    getItem(k) { return map.has(k) ? map.get(k) : null; },
    setItem(k, v) { map.set(k, String(v)); },
    removeItem(k) { map.delete(k); },
  };
}

function getSafeLocalStorage() {
  try {
    if (typeof globalThis !== 'undefined' && globalThis.localStorage) {
      const testKey = `${STORAGE_PREFIX}probe`;
      globalThis.localStorage.setItem(testKey, '1');
      globalThis.localStorage.removeItem(testKey);
      return globalThis.localStorage;
    }
  } catch {
    // Private mode / restricted iframe fallback
  }
  return createMemoryStorage();
}

export class SDKBridge {
  constructor(options = {}) {
    this.config = {
      adsgramBlockId: options.adsgramBlockId
        || (typeof globalThis !== 'undefined' && globalThis.AETHER_SDK_CONFIG?.adsgramBlockId)
        || '',
      demoAdDelayMs: options.demoAdDelayMs ?? 650,
      onAdPause: options.onAdPause || (() => {}),
      onAdResume: options.onAdResume || (() => {}),
      onMuteChanged: options.onMuteChanged || (() => {}),
    };

    this.storage = options.storage || getSafeLocalStorage();
    this.platform = 'standalone';
    this.cgSdk = null;
    this.tgWebApp = null;
    this.adsgramController = null;
    this.initialized = false;
    this.gameplayActive = false;
    this.loadingActive = false;
    this.lastMidgameAt = 0;
    this.adInProgress = false;
    this.adLog = [];
  }

  /**
   * Detect active portal SDKs cleanly with zero errors when globals are absent.
   */
  async init() {
    if (this.initialized) return this.platform;
    const win = typeof globalThis !== 'undefined' ? globalThis : {};

    // 1. CrazyGames SDK v3
    if (win.CrazyGames && win.CrazyGames.SDK) {
      this.cgSdk = win.CrazyGames.SDK;
      this.platform = 'crazygames';
      try {
        if (typeof this.cgSdk.init === 'function') {
          await this.cgSdk.init();
        }
        const settings = this.cgSdk.game?.settings;
        if (settings && typeof settings.muteAudio === 'boolean') {
          this.config.onMuteChanged(settings.muteAudio);
        }
        if (typeof this.cgSdk.game?.addSettingsChangeListener === 'function') {
          this.cgSdk.game.addSettingsChangeListener((newSettings) => {
            if (newSettings && typeof newSettings.muteAudio === 'boolean') {
              this.config.onMuteChanged(newSettings.muteAudio);
            }
          });
        }
      } catch {
        // Fallback gracefully if SDK init is unavailable in preview frame
      }
    }

    // 2. Telegram Mini App + Adsgram
    if (win.Telegram && win.Telegram.WebApp && (win.Telegram.WebApp.initData || win.Telegram.WebApp.platform !== 'unknown')) {
      this.tgWebApp = win.Telegram.WebApp;
      if (this.platform === 'standalone') {
        this.platform = 'telegram';
      }
      try {
        this.tgWebApp.ready?.();
        this.tgWebApp.expand?.();
        this.tgWebApp.setHeaderColor?.('#050714');
        this.tgWebApp.setBackgroundColor?.('#050714');
      } catch {
        // Ignore older Telegram WebView limitations
      }
    }

    if (win.Adsgram && typeof win.Adsgram.init === 'function' && this.config.adsgramBlockId) {
      try {
        this.adsgramController = win.Adsgram.init({ blockId: String(this.config.adsgramBlockId) });
      } catch {
        this.adsgramController = null;
      }
    }

    this.initialized = true;
    return this.platform;
  }

  getPlatform() {
    return this.platform;
  }

  isDemoAdMode() {
    const hasCgAd = Boolean(this.cgSdk?.ad?.requestAd);
    const hasAdsgram = Boolean(this.adsgramController?.show);
    return !hasCgAd && !hasAdsgram;
  }

  /**
   * Retention Guard: strictly forbid ads before Wave 3.
   */
  canOfferRewardedAd(currentWave) {
    return Number.isFinite(currentWave) && currentWave >= MIN_AD_WAVE;
  }

  canShowMidgameAd(lastCompletedWave, nowMs = Date.now()) {
    if (!Number.isFinite(lastCompletedWave) || lastCompletedWave < MIN_AD_WAVE) return false;
    if (!this.cgSdk?.ad?.requestAd) return false;
    if (this.adInProgress) return false;
    return (nowMs - this.lastMidgameAt) >= MIDGAME_COOLDOWN_MS;
  }

  loadingStart() {
    if (this.loadingActive) return;
    this.loadingActive = true;
    try {
      this.cgSdk?.game?.loadingStart?.();
    } catch {
      // Safe no-op
    }
  }

  loadingStop() {
    if (!this.loadingActive) return;
    this.loadingActive = false;
    try {
      this.cgSdk?.game?.loadingStop?.();
    } catch {
      // Safe no-op
    }
  }

  gameplayStart() {
    if (this.gameplayActive) return;
    this.gameplayActive = true;
    try {
      this.cgSdk?.game?.gameplayStart?.();
    } catch {
      // Safe no-op
    }
  }

  gameplayStop() {
    if (!this.gameplayActive) return;
    this.gameplayActive = false;
    try {
      this.cgSdk?.game?.gameplayStop?.();
    } catch {
      // Safe no-op
    }
  }

  happytime() {
    try {
      this.cgSdk?.game?.happytime?.();
    } catch {
      // Safe no-op
    }
    this.haptic('success');
  }

  haptic(kind = 'light') {
    const hf = this.tgWebApp?.HapticFeedback;
    if (!hf) return;
    try {
      if (kind === 'success' || kind === 'warning' || kind === 'error') {
        hf.notificationOccurred?.(kind);
      } else {
        hf.impactOccurred?.(kind);
      }
    } catch {
      // Safe no-op
    }
  }

  /**
   * Request a Rewarded Video Ad with strict Wave >= 3 Retention Guard.
   */
  async requestRewardedAd(placement, currentWave) {
    if (!this.canOfferRewardedAd(currentWave)) {
      const blocked = {
        ok: false,
        rewarded: false,
        mode: this.platform,
        placement,
        reason: 'retention_guard_wave_lt_3',
      };
      this.adLog.push(blocked);
      return blocked;
    }

    if (this.adInProgress) {
      return { ok: false, rewarded: false, mode: this.platform, placement, reason: 'ad_already_running' };
    }

    this.adInProgress = true;
    const wasPlaying = this.gameplayActive;
    if (wasPlaying) this.gameplayStop();
    this.config.onAdPause();

    try {
      // Priority 1: CrazyGames SDK v3 Rewarded Ad
      if (this.cgSdk?.ad?.requestAd) {
        const result = await new Promise((resolve) => {
          try {
            this.cgSdk.ad.requestAd('rewarded', {
              adStarted: () => {
                this.config.onAdPause();
              },
              adFinished: () => {
                resolve({ ok: true, rewarded: true, mode: 'crazygames', placement });
              },
              adError: (err) => {
                resolve({
                  ok: false,
                  rewarded: false,
                  mode: 'crazygames',
                  placement,
                  reason: String(typeof err === 'string' ? err : (err?.code || err?.message || 'ad_error')),
                });
              },
            });
          } catch (err) {
            resolve({ ok: false, rewarded: false, mode: 'crazygames', placement, reason: String(err) });
          }
        });
        this.adLog.push(result);
        return result;
      }

      // Priority 2: Telegram Adsgram Rewarded Ad
      if (this.adsgramController?.show) {
        try {
          const res = await this.adsgramController.show();
          const granted = Boolean(res && res.done);
          const result = {
            ok: granted,
            rewarded: granted,
            mode: 'adsgram',
            placement,
            reason: granted ? 'completed' : 'skipped',
          };
          this.adLog.push(result);
          return result;
        } catch (err) {
          const result = {
            ok: false,
            rewarded: false,
            mode: 'adsgram',
            placement,
            reason: String(err?.description || err?.message || 'adsgram_error'),
          };
          this.adLog.push(result);
          return result;
        }
      }

      // Priority 3: Standalone / itch.io Demo Preview (transparent instant/short preview)
      if (this.config.demoAdDelayMs > 0) {
        await new Promise((r) => setTimeout(r, this.config.demoAdDelayMs));
      }
      const demoResult = {
        ok: true,
        rewarded: true,
        mode: 'standalone_demo',
        placement,
        reason: 'demo_preview_granted',
      };
      this.adLog.push(demoResult);
      return demoResult;
    } finally {
      this.adInProgress = false;
      this.config.onAdResume();
    }
  }

  /**
   * Request a Midgame Interstitial Ad on CrazyGames (strictly after Wave >= 3 & cooldown).
   */
  async requestMidgameAd(lastCompletedWave, nowMs = Date.now()) {
    if (!this.canShowMidgameAd(lastCompletedWave, nowMs)) {
      return {
        ok: false,
        shown: false,
        reason: lastCompletedWave < MIN_AD_WAVE ? 'retention_guard_wave_lt_3' : 'not_eligible',
      };
    }

    this.adInProgress = true;
    this.gameplayStop();
    this.config.onAdPause();

    try {
      const result = await new Promise((resolve) => {
        try {
          this.cgSdk.ad.requestAd('midgame', {
            adStarted: () => this.config.onAdPause(),
            adFinished: () => {
              this.lastMidgameAt = Date.now();
              resolve({ ok: true, shown: true, mode: 'crazygames' });
            },
            adError: (err) => {
              resolve({
                ok: false,
                shown: false,
                mode: 'crazygames',
                reason: String(typeof err === 'string' ? err : (err?.code || err?.message || 'ad_error')),
              });
            },
          });
        } catch (err) {
          resolve({ ok: false, shown: false, mode: 'crazygames', reason: String(err) });
        }
      });
      this.adLog.push(result);
      return result;
    } finally {
      this.adInProgress = false;
      this.config.onAdResume();
    }
  }

  /**
   * Cloud Save (CrazyGames SDK v3 data module) with transparent localStorage fallback.
   */
  saveJSON(key, value) {
    const fullKey = `${STORAGE_PREFIX}${key}`;
    const serialized = JSON.stringify(value);
    try {
      this.storage.setItem(fullKey, serialized);
    } catch {
      // Storage quota or private mode
    }
    try {
      if (this.cgSdk?.data?.setItem) {
        this.cgSdk.data.setItem(fullKey, serialized);
      }
    } catch {
      // Ignore cloud save errors when offline/unauthenticated
    }
    return true;
  }

  loadJSON(key, fallback = null) {
    const fullKey = `${STORAGE_PREFIX}${key}`;
    let raw = null;
    try {
      if (this.cgSdk?.data?.getItem) {
        raw = this.cgSdk.data.getItem(fullKey);
      }
    } catch {
      raw = null;
    }
    if (!raw) {
      try {
        raw = this.storage.getItem(fullKey);
      } catch {
        raw = null;
      }
    }
    if (!raw) return fallback;
    try {
      return JSON.parse(raw);
    } catch {
      return fallback;
    }
  }
}
