/**
 * Cosmic Drop: Orbital Merge — Deterministic 2D Sub-Stepped Rigid-Body Circle Physics & Game Engine
 * 100% DOM-free so it runs identically in browser 60fps Canvas and headless Node.js test verification.
 */

import {
  CORNER_BEVEL,
  DANGER_GRACE_SECONDS,
  DANGER_LINE_Y,
  DROP_COOLDOWN_SECONDS,
  FLOOR_Y,
  INNER_LEFT,
  INNER_RIGHT,
  MAX_DROP_TIER,
  MAX_ORB_TIER,
  ORB_TIERS,
  SPAWN_Y,
  THEME_MAP,
  WORLD_HEIGHT,
  WORLD_WIDTH,
  createSeededRng,
  getDailyChallengeInfo,
  getOrbDef,
  isThemeUnlocked,
} from './orbs.js';

export const FIXED_DT = 1 / 60;
export const SUBSTEPS = 6;

const GRAVITY = 1080;
const RESTITUTION = 0.16;
const TANGENTIAL_FRICTION = 0.34;
const BAUMGARTE_SLOP = 0.08;
const BAUMGARTE_PERCENT = 0.8;
const LINEAR_DAMPING = 0.9982;
const ANGULAR_DAMPING = 0.99;
const MAX_SPEED = 1350;
const MAX_PARTICLES = 180;
const MAX_POPUPS = 24;
const COMBO_WINDOW_SEC = 1.45;
const INV_SQRT2 = Math.SQRT1_2;

function defaultProfile(dailyInfo) {
  return {
    bestScore: 0,
    highestTier: 2,
    discoveredTiers: [0, 1, 2],
    totalMerges: 0,
    totalRuns: 0,
    selectedTheme: 'deep_nebula',
    dailyBest: {
      dateKey: dailyInfo.dateKey,
      score: 0,
      highestTier: 0,
      completed: false,
    },
    settings: {
      muted: false,
      bgm: true,
      reduceMotion: false,
    },
  };
}

function clamp(v, lo, hi) {
  return v < lo ? lo : (v > hi ? hi : v);
}

export class CosmicMergeEngine {
  constructor(options = {}) {
    this.sdk = options.sdk || null;
    this.callbacks = options.callbacks || {};
    this.dailyInfo = getDailyChallengeInfo(options.nowDate || new Date());
    this.rng = createSeededRng(options.seed ?? ((Date.now() ^ 0x5f3759df) >>> 0));

    this.profile = defaultProfile(this.dailyInfo);

    // State: 'menu' | 'playing' | 'paused' | 'gameover'
    this.state = 'menu';
    this.time = 0;
    this.accumulator = 0;

    // Live run state
    this.orbs = [];
    this.nextOrbId = 1;
    this.score = 0;
    this.merges = 0;
    this.dropsCount = 0;
    this.runHighestTier = 0;
    this.currentTier = 0;
    this.nextTier = 1;
    this.aimX = WORLD_WIDTH * 0.5;
    this.dropCooldown = 0;
    this.hasDroppedOnce = false;

    // Combo state
    this.comboCount = 0;
    this.comboTimer = 0;
    this.maxCombo = 0;

    // Danger line state
    this.dangerTimer = 0;
    this.dangerActive = false;
    this.dangerOrbId = null;
    this.dangerPulseTick = 0;

    // Tactical tools (1 free charge each per run, refillable via rewarded ad once eligible)
    this.charges = { shake: 1, zap: 1, clear: 1 };
    this.adRefillsUsed = { shake: 0, zap: 0, clear: 0 };

    // Visual juice entities
    this.particles = [];
    this.shockwaves = [];
    this.popups = [];
    this.laserBeams = [];
    this.screenShake = 0;
    this.flashAlpha = 0;
    this.lastEventBanner = '';
    this.bannerTimer = 0;
    this.isNewBestThisRun = false;
    this.dailyJustCompleted = false;

    this._seedMenuShowcase();
  }

  _emit(name, ...args) {
    const fn = this.callbacks[name];
    if (typeof fn === 'function') fn(...args);
  }

  /**
   * Load persistent profile strictly using allowlisted fields (no mass-assignment).
   */
  loadProfile() {
    const base = defaultProfile(this.dailyInfo);
    const saved = this.sdk ? this.sdk.loadJSON('profile', null) : null;
    if (saved && typeof saved === 'object') {
      if (Number.isFinite(saved.bestScore) && saved.bestScore >= 0) {
        base.bestScore = Math.floor(saved.bestScore);
      }
      if (Number.isFinite(saved.highestTier)) {
        base.highestTier = clamp(Math.floor(saved.highestTier), 0, MAX_ORB_TIER);
      }
      if (Array.isArray(saved.discoveredTiers)) {
        const cleanSet = new Set([0, 1, 2]);
        for (const t of saved.discoveredTiers) {
          if (Number.isInteger(t) && t >= 0 && t <= MAX_ORB_TIER) cleanSet.add(t);
        }
        for (let i = 0; i <= base.highestTier; i++) cleanSet.add(i);
        base.discoveredTiers = Array.from(cleanSet).sort((a, b) => a - b);
      }
      if (Number.isFinite(saved.totalMerges) && saved.totalMerges >= 0) {
        base.totalMerges = Math.floor(saved.totalMerges);
      }
      if (Number.isFinite(saved.totalRuns) && saved.totalRuns >= 0) {
        base.totalRuns = Math.floor(saved.totalRuns);
      }
      if (typeof saved.selectedTheme === 'string' && THEME_MAP[saved.selectedTheme]) {
        if (isThemeUnlocked(saved.selectedTheme, base.highestTier)) {
          base.selectedTheme = saved.selectedTheme;
        }
      }
      if (saved.dailyBest && typeof saved.dailyBest === 'object' && saved.dailyBest.dateKey === this.dailyInfo.dateKey) {
        base.dailyBest = {
          dateKey: this.dailyInfo.dateKey,
          score: Number.isFinite(saved.dailyBest.score) ? Math.max(0, Math.floor(saved.dailyBest.score)) : 0,
          highestTier: Number.isFinite(saved.dailyBest.highestTier) ? clamp(Math.floor(saved.dailyBest.highestTier), 0, MAX_ORB_TIER) : 0,
          completed: Boolean(saved.dailyBest.completed),
        };
      }
      if (saved.settings && typeof saved.settings === 'object') {
        if (typeof saved.settings.muted === 'boolean') base.settings.muted = saved.settings.muted;
        if (typeof saved.settings.bgm === 'boolean') base.settings.bgm = saved.settings.bgm;
        if (typeof saved.settings.reduceMotion === 'boolean') base.settings.reduceMotion = saved.settings.reduceMotion;
      }
    }
    this.profile = base;
    this._emit('onProfileChange', this.profile);
    return this.profile;
  }

  saveProfile() {
    if (this.sdk) {
      this.sdk.saveJSON('profile', this.profile);
    }
    this._emit('onProfileChange', this.profile);
  }

  setTheme(themeId) {
    if (!THEME_MAP[themeId]) return false;
    if (!isThemeUnlocked(themeId, this.profile.highestTier)) return false;
    this.profile.selectedTheme = themeId;
    this.saveProfile();
    this._emit('onSound', 'ui');
    return true;
  }

  updateSettings(patch) {
    if (!patch || typeof patch !== 'object') return;
    if (typeof patch.muted === 'boolean') this.profile.settings.muted = patch.muted;
    if (typeof patch.bgm === 'boolean') this.profile.settings.bgm = patch.bgm;
    if (typeof patch.reduceMotion === 'boolean') this.profile.settings.reduceMotion = patch.reduceMotion;
    this.saveProfile();
  }

  _seedMenuShowcase() {
    this.orbs = [];
    const showcase = [
      { tier: 5, x: 146, y: 486 },
      { tier: 4, x: 242, y: 495 },
      { tier: 3, x: 86, y: 448 },
      { tier: 2, x: 196, y: 432 },
      { tier: 1, x: 288, y: 454 },
      { tier: 0, x: 146, y: 408 },
    ];
    for (const s of showcase) {
      const orb = this._makeOrb(s.tier, s.x, s.y);
      orb.age = 2;
      orb.hasTouched = true;
      this.orbs.push(orb);
    }
    this.currentTier = 0;
    this.nextTier = 2;
    this.aimX = WORLD_WIDTH * 0.5;
  }

  _rollNextDropTier() {
    // Early drops stay light so first 10 seconds feel breezy and chain-happy
    let maxDrop = 2;
    if (this.dropsCount >= 6) maxDrop = MAX_DROP_TIER;
    else if (this.dropsCount >= 2) maxDrop = 3;

    let totalWeight = 0;
    for (let t = 0; t <= maxDrop; t++) {
      totalWeight += ORB_TIERS[t].dropWeight;
    }
    let pick = this.rng() * totalWeight;
    for (let t = 0; t <= maxDrop; t++) {
      pick -= ORB_TIERS[t].dropWeight;
      if (pick <= 0) return t;
    }
    return 0;
  }

  _makeOrb(tier, x, y, vx = 0, vy = 0) {
    const def = getOrbDef(tier);
    const r = def.radius;
    const mass = Math.max(1, r * r * 0.01);
    const invMass = 1 / mass;
    const inertia = 0.5 * mass * r * r;
    const invInertia = 1 / inertia;
    return {
      id: this.nextOrbId++,
      tier: def.tier,
      x: clamp(x, INNER_LEFT + r, INNER_RIGHT - r),
      y: Math.min(y, FLOOR_Y - r),
      vx,
      vy,
      r,
      mass,
      invMass,
      inertia,
      invInertia,
      angle: 0,
      omega: 0,
      age: 0,
      hasTouched: false,
      merged: false,
      squash: 0,
      squashVel: 0,
      happyTimer: 0,
      blinkPhase: (this.nextOrbId * 1.73) % 4.5,
      inDanger: false,
    };
  }

  setState(nextState) {
    const prev = this.state;
    this.state = nextState;
    if (nextState === 'playing') {
      this.sdk?.gameplayStart?.();
    } else if (prev === 'playing') {
      this.sdk?.gameplayStop?.();
    }
    this._emit('onStateChange', nextState, prev);
  }

  startRun(options = {}) {
    if (options.seed !== undefined) {
      this.rng = createSeededRng(options.seed);
    } else if (options.dailyMode) {
      this.rng = createSeededRng(this.dailyInfo.seed);
    }

    this.orbs = [];
    this.particles = [];
    this.shockwaves = [];
    this.popups = [];
    this.laserBeams = [];
    this.score = 0;
    this.merges = 0;
    this.dropsCount = 0;
    this.runHighestTier = 0;
    this.comboCount = 0;
    this.comboTimer = 0;
    this.maxCombo = 0;
    this.dangerTimer = 0;
    this.dangerActive = false;
    this.dangerOrbId = null;
    this.dropCooldown = 0.12;
    this.hasDroppedOnce = false;
    this.screenShake = 0;
    this.flashAlpha = 0;
    this.isNewBestThisRun = false;
    this.dailyJustCompleted = false;
    this.charges = { shake: 1, zap: 1, clear: 1 };
    this.adRefillsUsed = { shake: 0, zap: 0, clear: 0 };

    this.currentTier = this._rollNextDropTier();
    this.nextTier = this._rollNextDropTier();
    this.aimX = WORLD_WIDTH * 0.5;

    this.profile.totalRuns += 1;
    this.saveProfile();
    this.setState('playing');
  }

  pause() {
    if (this.state === 'playing') {
      this.setState('paused');
    }
  }

  resume() {
    if (this.state === 'paused') {
      this.setState('playing');
    }
  }

  setAimX(worldX) {
    if (!Number.isFinite(worldX)) return;
    const r = getOrbDef(this.currentTier).radius;
    this.aimX = clamp(worldX, INNER_LEFT + r + 2, INNER_RIGHT - r - 2);
  }

  moveAimBy(deltaX) {
    this.setAimX(this.aimX + deltaX);
  }

  /**
   * Drop the currently queued orb from (aimX, SPAWN_Y).
   */
  dropCurrentOrb(overrideX = null) {
    if (this.state !== 'playing') return null;
    if (this.dropCooldown > 0) return null;
    if (overrideX !== null && Number.isFinite(overrideX)) {
      this.setAimX(overrideX);
    }

    const tier = this.currentTier;
    const def = getOrbDef(tier);
    const dropX = clamp(this.aimX, INNER_LEFT + def.radius + 2, INNER_RIGHT - def.radius - 2);
    // Tiny deterministic horizontal micro-jitter prevents infinite vertical hairline towers
    const microJitter = (this.rng() - 0.5) * 2.2;
    const orb = this._makeOrb(tier, dropX, SPAWN_Y, microJitter, 35);
    orb.squash = -0.14; // Vertical stretch as it falls
    this.orbs.push(orb);

    this.dropsCount += 1;
    this.hasDroppedOnce = true;
    this.dropCooldown = DROP_COOLDOWN_SECONDS;
    this.currentTier = this.nextTier;
    this.nextTier = this._rollNextDropTier();
    this.setAimX(this.aimX); // Re-clamp for new current orb radius

    this._recordTierSeen(tier, false);
    this._emit('onSound', 'drop', tier);
    this._emit('onHaptic', 'light');
    return orb;
  }

  /**
   * Predict vertical drop guide landing Y for clean visual aiming.
   */
  computeDropLandingY() {
    const r = getOrbDef(this.currentTier).radius;
    const x = clamp(this.aimX, INNER_LEFT + r + 2, INNER_RIGHT - r - 2);
    let hitY = FLOOR_Y - r;
    for (let i = 0; i < this.orbs.length; i++) {
      const o = this.orbs[i];
      const dx = x - o.x;
      const sumR = r + o.r;
      if (Math.abs(dx) < sumR) {
        const dy = Math.sqrt(Math.max(0, sumR * sumR - dx * dx));
        const candidate = o.y - dy;
        if (candidate < hitY && candidate > SPAWN_Y) {
          hitY = candidate;
        }
      }
    }
    return hitY;
  }

  /**
   * Power-up 1: GRAVITY SHAKE — upward + lateral swirl impulse to trigger combos!
   */
  useGravityShake(consumeCharge = true) {
    if (this.state !== 'playing') return { ok: false, reason: 'not_playing' };
    if (this.orbs.length === 0) return { ok: false, reason: 'empty_board' };
    if (consumeCharge) {
      if (this.charges.shake <= 0) return { ok: false, reason: 'no_charge' };
      this.charges.shake -= 1;
    }

    const cx = WORLD_WIDTH * 0.5;
    for (let i = 0; i < this.orbs.length; i++) {
      const o = this.orbs[i];
      const dir = o.x < cx ? 1 : -1;
      const lift = 280 + this.rng() * 190;
      const swirl = dir * (150 + this.rng() * 140) + (this.rng() - 0.5) * 90;
      o.vx = clamp(o.vx + swirl, -MAX_SPEED * 0.7, MAX_SPEED * 0.7);
      o.vy = clamp(o.vy - lift, -MAX_SPEED * 0.7, MAX_SPEED * 0.7);
      o.omega += (this.rng() - 0.5) * 8;
      o.squash = 0.25;
      // Grant brief grace against false danger trigger while orbs bounce from shake
      o.age = Math.min(o.age, 0.25);
    }

    this.dangerTimer = Math.max(0, this.dangerTimer - 1.2);
    this.screenShake = Math.max(this.screenShake, 11);
    this.shockwaves.push({
      x: cx,
      y: FLOOR_Y - 110,
      r: 24,
      maxR: 220,
      color: '#38e8ff',
      alpha: 0.9,
    });
    this._spawnPopup(cx, DANGER_LINE_Y + 70, 'GRAVITY SHAKE!', '#38e8ff', 1.15);
    this._emit('onSound', 'shake');
    this._emit('onHaptic', 'medium');
    return { ok: true, affected: this.orbs.length };
  }

  /**
   * Power-up 2: LASER ZAP — vaporize all tiny Tier 0..1 clutter orbs instantly!
   */
  useLaserZap(consumeCharge = true) {
    if (this.state !== 'playing') return { ok: false, reason: 'not_playing' };
    const targets = this.orbs.filter((o) => o.tier <= 1);
    if (targets.length === 0) {
      return { ok: false, reason: 'no_small_orbs' };
    }
    if (consumeCharge) {
      if (this.charges.zap <= 0) return { ok: false, reason: 'no_charge' };
      this.charges.zap -= 1;
    }

    let bonus = 0;
    const removedIds = new Set();
    for (const o of targets) {
      removedIds.add(o.id);
      bonus += getOrbDef(o.tier).score * 2;
      this.laserBeams.push({ x: o.x, yEnd: o.y, alpha: 1, color: '#38e8ff' });
      this._spawnParticles(o.x, o.y, getOrbDef(o.tier).midColor, 10);
      this.shockwaves.push({ x: o.x, y: o.y, r: o.r * 0.6, maxR: o.r * 2.4, color: '#38e8ff', alpha: 0.85 });
    }
    this.orbs = this.orbs.filter((o) => !removedIds.has(o.id));
    this._addScore(bonus);
    this.saveProfile();
    this.dangerTimer = Math.max(0, this.dangerTimer - 0.8);
    this.screenShake = Math.max(this.screenShake, 6);
    this._spawnPopup(WORLD_WIDTH * 0.5, DANGER_LINE_Y + 70, `LASER ZAP x${targets.length}! +${bonus}`, '#5ef2ff', 1.15);
    this._emit('onSound', 'zap');
    this._emit('onHaptic', 'medium');
    return { ok: true, removed: targets.length, bonus };
  }

  /**
   * Power-up 3 / Continue: EMERGENCY CLEAR — clears top 35% of container & revives if gameover!
   */
  useEmergencyClear(consumeCharge = true) {
    if (this.state !== 'playing' && this.state !== 'gameover') {
      return { ok: false, reason: 'invalid_state' };
    }
    if (this.orbs.length === 0) return { ok: false, reason: 'empty_board' };
    if (consumeCharge) {
      if (this.charges.clear <= 0) return { ok: false, reason: 'no_charge' };
      this.charges.clear -= 1;
    }

    // Clear all orbs in the upper 35% of playable container height (plus guarantee at least top 35% of orbs if compact)
    const clearCutoffY = DANGER_LINE_Y + (FLOOR_Y - DANGER_LINE_Y) * 0.35;
    let toRemove = this.orbs.filter((o) => (o.y - o.r * 0.4) <= clearCutoffY);
    if (toRemove.length === 0) {
      const sorted = [...this.orbs].sort((a, b) => (a.y - a.r) - (b.y - b.r));
      const count = Math.max(1, Math.ceil(sorted.length * 0.35));
      toRemove = sorted.slice(0, count);
    }

    const removedIds = new Set();
    for (const o of toRemove) {
      removedIds.add(o.id);
      this._spawnParticles(o.x, o.y, getOrbDef(o.tier).rimColor, 14);
      this.shockwaves.push({ x: o.x, y: o.y, r: o.r * 0.7, maxR: o.r * 2.5, color: '#fde047', alpha: 0.9 });
    }
    this.orbs = this.orbs.filter((o) => !removedIds.has(o.id));

    // Calm remaining orbs & reset danger completely
    for (const o of this.orbs) {
      o.vx *= 0.25;
      o.vy = Math.max(0, o.vy * 0.25);
      o.inDanger = false;
    }
    this.dangerTimer = 0;
    this.dangerActive = false;
    this.dangerOrbId = null;
    this.dropCooldown = 0.3;
    this.flashAlpha = 0.4;
    this.screenShake = Math.max(this.screenShake, 9);

    const revived = this.state === 'gameover';
    if (revived) {
      this.setState('playing');
    }
    this._spawnPopup(WORLD_WIDTH * 0.5, clearCutoffY, revived ? 'EMERGENCY CONTINUE!' : 'TOP 35% CLEARED!', '#fde047', 1.2);
    this._emit('onSound', 'clear');
    this._emit('onHaptic', 'success');
    return { ok: true, removed: toRemove.length, revived };
  }

  grantToolRefill(toolId) {
    if (!['shake', 'zap', 'clear'].includes(toolId)) return false;
    this.charges[toolId] += 1;
    this.adRefillsUsed[toolId] += 1;
    return true;
  }

  canOfferAds() {
    return this.sdk ? this.sdk.canOfferRewardedAd(this.score, this.merges) : (this.score >= 400 || this.merges >= 12);
  }

  step(dt) {
    if (!Number.isFinite(dt) || dt <= 0) return;
    const safeDt = Math.min(0.05, dt);
    this.accumulator += safeDt;
    while (this.accumulator >= FIXED_DT) {
      this._fixedUpdate(FIXED_DT);
      this.accumulator -= FIXED_DT;
    }
  }

  _fixedUpdate(dt) {
    this.time += dt;

    // Decay visual effects even in non-playing states
    if (this.screenShake > 0) this.screenShake = Math.max(0, this.screenShake - dt * 28);
    if (this.flashAlpha > 0) this.flashAlpha = Math.max(0, this.flashAlpha - dt * 1.8);
    if (this.bannerTimer > 0) this.bannerTimer = Math.max(0, this.bannerTimer - dt);

    this._updateEffects(dt);

    if (this.state !== 'playing') {
      // Gentle idle animation on menu showcase orbs
      if (this.state === 'menu') {
        for (const o of this.orbs) {
          o.age += dt;
        }
      }
      return;
    }

    if (this.dropCooldown > 0) this.dropCooldown = Math.max(0, this.dropCooldown - dt);
    if (this.comboTimer > 0) {
      this.comboTimer = Math.max(0, this.comboTimer - dt);
      if (this.comboTimer === 0) this.comboCount = 0;
    }

    const subDt = dt / SUBSTEPS;
    const mergeQueue = [];
    let maxImpactThisTick = 0;

    for (let s = 0; s < SUBSTEPS; s++) {
      // 1. Integrate gravity & velocities
      for (let i = 0; i < this.orbs.length; i++) {
        const o = this.orbs[i];
        if (o.merged) continue;
        o.vy += GRAVITY * subDt;
        o.vx *= LINEAR_DAMPING;
        o.vy *= LINEAR_DAMPING;
        o.omega *= ANGULAR_DAMPING;

        // Clamp velocities to prevent tunneling
        const speedSq = o.vx * o.vx + o.vy * o.vy;
        if (speedSq > MAX_SPEED * MAX_SPEED) {
          const scale = MAX_SPEED / Math.sqrt(speedSq);
          o.vx *= scale;
          o.vy *= scale;
        }

        o.x += o.vx * subDt;
        o.y += o.vy * subDt;
        o.angle += o.omega * subDt;
      }

      // 2. Resolve circle-circle collisions & detect same-tier merges
      const len = this.orbs.length;
      for (let i = 0; i < len; i++) {
        const a = this.orbs[i];
        if (a.merged) continue;
        for (let j = i + 1; j < len; j++) {
          const b = this.orbs[j];
          if (b.merged) continue;

          const dx = b.x - a.x;
          const dy = b.y - a.y;
          const minDist = a.r + b.r;
          const distSq = dx * dx + dy * dy;

          // Slightly generous touch radius for same-tier merges so touching orbs always merge smoothly
          const mergeThreshold = a.tier === b.tier ? minDist * 1.015 : minDist;
          if (distSq >= mergeThreshold * mergeThreshold) continue;

          if (a.tier === b.tier) {
            a.merged = true;
            b.merged = true;
            mergeQueue.push([a, b]);
            break;
          }

          let dist = Math.sqrt(distSq);
          let nx = 0;
          let ny = 1;
          if (dist > 1e-6) {
            nx = dx / dist;
            ny = dy / dist;
          } else {
            dist = 0.01;
          }

          const overlap = minDist - dist;
          if (overlap > 0) {
            a.hasTouched = true;
            b.hasTouched = true;

            // Positional Baumgarte correction
            const invMassSum = a.invMass + b.invMass;
            const corrMag = (Math.max(0, overlap - BAUMGARTE_SLOP) / invMassSum) * BAUMGARTE_PERCENT;
            a.x -= nx * corrMag * a.invMass;
            a.y -= ny * corrMag * a.invMass;
            b.x += nx * corrMag * b.invMass;
            b.y += ny * corrMag * b.invMass;

            // Relative velocity at contact point (including spin)
            const tx = -ny;
            const ty = nx;
            const rvx = b.vx - a.vx;
            const rvy = b.vy - a.vy;
            const velAlongNormal = rvx * nx + rvy * ny;

            if (velAlongNormal < 0) {
              const impact = -velAlongNormal;
              if (impact > maxImpactThisTick) maxImpactThisTick = impact;

              // Restitution drops to 0 for tiny resting velocities so stacks settle cleanly
              const e = impact > 75 ? RESTITUTION : 0;
              const jImp = (-(1 + e) * velAlongNormal) / invMassSum;
              const ix = jImp * nx;
              const iy = jImp * ny;

              a.vx -= ix * a.invMass;
              a.vy -= iy * a.invMass;
              b.vx += ix * b.invMass;
              b.vy += iy * b.invMass;

              // Tangential rolling friction + angular torque
              const vt = (rvx * tx + rvy * ty) + (a.omega * a.r + b.omega * b.r) * 0.25;
              const denomT = invMassSum + (a.r * a.r * a.invInertia + b.r * b.r * b.invInertia) * 0.25;
              const jtRaw = -vt / denomT;
              const maxJt = jImp * TANGENTIAL_FRICTION;
              const jt = clamp(jtRaw, -maxJt, maxJt);

              a.vx -= jt * tx * a.invMass;
              a.vy -= jt * ty * a.invMass;
              b.vx += jt * tx * b.invMass;
              b.vy += jt * ty * b.invMass;

              a.omega -= jt * a.r * a.invInertia * 0.35;
              b.omega -= jt * b.r * b.invInertia * 0.35;

              // Elastic squash impulse on noticeable impacts
              if (impact > 110) {
                const sq = Math.min(0.24, impact * 0.00042);
                a.squash = Math.max(a.squash, sq);
                b.squash = Math.max(b.squash, sq);
              }
            }
          }
        }
      }

      // 3. Container wall, floor & curved bottom-bevel collisions
      for (let i = 0; i < this.orbs.length; i++) {
        const o = this.orbs[i];
        if (o.merged) continue;
        const wallImpact = this._resolveContainerBounds(o);
        if (wallImpact > maxImpactThisTick) maxImpactThisTick = wallImpact;
      }
    }

    if (maxImpactThisTick > 145) {
      this._emit('onSound', 'bounce', Math.min(1, (maxImpactThisTick - 120) / 520));
    }

    // 4. Process queued merges
    if (mergeQueue.length > 0) {
      this._resolveMerges(mergeQueue);
    }

    // 5. Update per-orb animation timers, settling damping & danger check
    this._postTickOrbsAndDanger(dt);
  }

  _resolveContainerBounds(o) {
    let impact = 0;

    // Left wall
    if (o.x - o.r < INNER_LEFT) {
      o.x = INNER_LEFT + o.r;
      if (o.vx < 0) {
        impact = Math.max(impact, -o.vx);
        o.vx = -o.vx * (-o.vx > 60 ? RESTITUTION : 0);
        o.vy *= 0.96;
        o.omega += o.vy * 0.002;
      }
      o.hasTouched = true;
    }

    // Right wall
    if (o.x + o.r > INNER_RIGHT) {
      o.x = INNER_RIGHT - o.r;
      if (o.vx > 0) {
        impact = Math.max(impact, o.vx);
        o.vx = -o.vx * (o.vx > 60 ? RESTITUTION : 0);
        o.vy *= 0.96;
        o.omega -= o.vy * 0.002;
      }
      o.hasTouched = true;
    }

    // Floor
    if (o.y + o.r > FLOOR_Y) {
      o.y = FLOOR_Y - o.r;
      if (o.vy > 0) {
        impact = Math.max(impact, o.vy);
        if (o.vy > 110) o.squash = Math.max(o.squash, Math.min(0.26, o.vy * 0.00045));
        o.vy = -o.vy * (o.vy > 75 ? RESTITUTION : 0);
        o.vx *= 0.94;
        o.omega = (o.vx / Math.max(12, o.r)) * 0.85;
      }
      o.hasTouched = true;
    }

    // Bottom-left 45-degree corner bevel (normal points up-right: (+INV_SQRT2, -INV_SQRT2))
    const blDist = (o.x - (INNER_LEFT + CORNER_BEVEL)) * INV_SQRT2 + (o.y - FLOOR_Y) * (-INV_SQRT2);
    if (blDist < o.r) {
      const push = o.r - blDist;
      o.x += INV_SQRT2 * push;
      o.y -= INV_SQRT2 * push;
      const vn = o.vx * INV_SQRT2 - o.vy * INV_SQRT2;
      if (vn < 0) {
        impact = Math.max(impact, -vn);
        const e = -vn > 75 ? RESTITUTION : 0;
        o.vx -= (1 + e) * vn * INV_SQRT2;
        o.vy += (1 + e) * vn * INV_SQRT2;
      }
      o.hasTouched = true;
    }

    // Bottom-right 45-degree corner bevel (normal points up-left: (-INV_SQRT2, -INV_SQRT2))
    const brDist = (o.x - (INNER_RIGHT - CORNER_BEVEL)) * (-INV_SQRT2) + (o.y - FLOOR_Y) * (-INV_SQRT2);
    if (brDist < o.r) {
      const push = o.r - brDist;
      o.x -= INV_SQRT2 * push;
      o.y -= INV_SQRT2 * push;
      const vn = -o.vx * INV_SQRT2 - o.vy * INV_SQRT2;
      if (vn < 0) {
        impact = Math.max(impact, -vn);
        const e = -vn > 75 ? RESTITUTION : 0;
        o.vx += (1 + e) * vn * INV_SQRT2;
        o.vy += (1 + e) * vn * INV_SQRT2;
      }
      o.hasTouched = true;
    }

    // Safety ceiling clamp (never leave top of world on extreme shake)
    if (o.y - o.r < -40) {
      o.y = -40 + o.r;
      if (o.vy < 0) o.vy = 0;
    }

    return impact;
  }

  _resolveMerges(mergeQueue) {
    // Remove consumed orbs
    this.orbs = this.orbs.filter((o) => !o.merged);

    for (const [a, b] of mergeQueue) {
      const mx = (a.x + b.x) * 0.5;
      const my = (a.y + b.y) * 0.5;

      this.merges += 1;
      this.profile.totalMerges += 1;
      this.comboCount += 1;
      this.comboTimer = COMBO_WINDOW_SEC;
      if (this.comboCount > this.maxCombo) this.maxCombo = this.comboCount;

      const comboMult = Math.min(4, this.comboCount);

      if (a.tier >= MAX_ORB_TIER) {
        // Double Aether Supernova Ascension!
        const pts = 500 * comboMult;
        this._addScore(pts);
        this.screenShake = Math.max(this.screenShake, 14);
        this.flashAlpha = 0.55;
        this.shockwaves.push({ x: mx, y: my, r: 40, maxR: 280, color: '#fde047', alpha: 1 });
        this._spawnParticles(mx, my, '#fde047', 36);
        this._spawnParticles(mx, my, '#7af7ff', 24);
        this._spawnPopup(mx, my - 20, `SUPERNOVA ASCENSION! +${pts}`, '#fde047', 1.35);
        this._emit('onSound', 'discovery', MAX_ORB_TIER);
        this._emit('onHappytime');
        this._pushShockImpulse(mx, my, 240, 260);
        continue;
      }

      const nextTier = a.tier + 1;
      const def = getOrbDef(nextTier);
      const pts = def.score * comboMult;
      this._addScore(pts);

      const newOrb = this._makeOrb(
        nextTier,
        clamp(mx, INNER_LEFT + def.radius, INNER_RIGHT - def.radius),
        Math.min(my, FLOOR_Y - def.radius),
        clamp((a.vx + b.vx) * 0.35, -240, 240),
        Math.min(-105, (a.vy + b.vy) * 0.3 - 90),
      );
      newOrb.squash = 0.34;
      newOrb.happyTimer = 0.95;
      newOrb.hasTouched = true;
      newOrb.age = 0.35; // Brief bounce grace so fresh pop doesn't cause unfair instant gameover
      this.orbs.push(newOrb);

      // Gentle radial ripple on neighbors
      this._pushShockImpulse(newOrb.x, newOrb.y, def.radius * 2.1, 115 + nextTier * 14);

      const discoveryInfo = this._recordTierSeen(nextTier, true);

      // Visual juice
      this.shockwaves.push({
        x: newOrb.x,
        y: newOrb.y,
        r: def.radius * 0.6,
        maxR: def.radius * 2.6,
        color: def.rimColor,
        alpha: 0.95,
      });
      this._spawnParticles(newOrb.x, newOrb.y, def.midColor, 10 + nextTier * 2);
      if (nextTier >= 5 || comboMult >= 2) {
        this._spawnParticles(newOrb.x, newOrb.y, '#ffffff', 6 + comboMult * 2);
      }

      const label = comboMult >= 2 ? `+${pts} (${comboMult}x!)` : `+${pts}`;
      this._spawnPopup(newOrb.x, newOrb.y - def.radius * 0.7, label, comboMult >= 2 ? '#fde047' : def.rimColor, comboMult >= 2 ? 1.18 : 1.0);

      if (discoveryInfo.unlockedTheme) {
        this._spawnPopup(WORLD_WIDTH * 0.5, DANGER_LINE_Y + 42, `NEW: ${def.name.toUpperCase()}!`, '#fde047', 1.22);
        this._emit('onBanner', `DISCOVERED ${def.name.toUpperCase()} • THEME UNLOCKED: ${discoveryInfo.unlockedTheme}!`);
        this._emit('onSound', 'discovery', nextTier);
        if (nextTier >= 7) this._emit('onHappytime');
      } else if (discoveryInfo.newlyDiscovered) {
        this._spawnPopup(WORLD_WIDTH * 0.5, DANGER_LINE_Y + 42, `NEW: ${def.name.toUpperCase()}!`, '#fde047', 1.22);
        this._emit('onBanner', `DISCOVERED ${def.name.toUpperCase()}!`);
        this._emit('onSound', 'discovery', nextTier);
        if (nextTier >= 7) {
          this._emit('onHappytime');
        }
      } else if (nextTier >= 7) {
        this._emit('onHappytime');
        this._emit('onSound', 'merge', nextTier, comboMult);
      } else {
        this._emit('onSound', 'merge', nextTier, comboMult);
      }

      if (nextTier >= 6 || comboMult >= 3) {
        this.screenShake = Math.max(this.screenShake, 4 + nextTier * 0.8);
      }
      this._emit('onHaptic', nextTier >= 5 ? 'medium' : 'light');
    }

    this.saveProfile();
  }

  _pushShockImpulse(cx, cy, radius, strength) {
    const rSq = radius * radius;
    for (let i = 0; i < this.orbs.length; i++) {
      const o = this.orbs[i];
      const dx = o.x - cx;
      const dy = o.y - cy;
      const dSq = dx * dx + dy * dy;
      if (dSq > 1 && dSq < rSq) {
        const d = Math.sqrt(dSq);
        const factor = (1 - d / radius) * strength;
        o.vx = clamp(o.vx + (dx / d) * factor, -MAX_SPEED * 0.65, MAX_SPEED * 0.65);
        o.vy = clamp(o.vy + (dy / d) * factor * 0.75, -MAX_SPEED * 0.65, MAX_SPEED * 0.65);
      }
    }
  }

  _recordTierSeen(tier, fromMerge) {
    if (tier > this.runHighestTier) this.runHighestTier = tier;
    let newlyDiscovered = false;
    let unlockedTheme = null;
    if (!this.profile.discoveredTiers.includes(tier)) {
      this.profile.discoveredTiers.push(tier);
      this.profile.discoveredTiers.sort((a, b) => a - b);
      newlyDiscovered = fromMerge;
    }
    if (tier > this.profile.highestTier) {
      this.profile.highestTier = tier;
      if (tier === 6) unlockedTheme = 'SAKURA DAWN';
      if (tier === 8) unlockedTheme = 'CYBER PRISM';
      if (tier === 9) unlockedTheme = 'SOLAR CROWN';
    }
    if (tier > this.profile.dailyBest.highestTier) {
      this.profile.dailyBest.highestTier = tier;
    }
    this._checkDailyCompletion();
    return { newlyDiscovered, unlockedTheme };
  }

  _addScore(points) {
    if (points <= 0) return;
    this.score += Math.floor(points);
    if (this.score > this.profile.bestScore) {
      this.profile.bestScore = this.score;
      this.isNewBestThisRun = true;
    }
    if (this.score > this.profile.dailyBest.score) {
      this.profile.dailyBest.score = this.score;
    }
    this._checkDailyCompletion();
  }

  _checkDailyCompletion() {
    if (
      !this.profile.dailyBest.completed
      && (this.score >= this.dailyInfo.targetScore || this.runHighestTier >= this.dailyInfo.targetTier)
    ) {
      this.profile.dailyBest.completed = true;
      this.dailyJustCompleted = true;
      this._emit('onBanner', 'DAILY CHALLENGE COMPLETE!');
      this._emit('onHappytime');
    }
  }

  _postTickOrbsAndDanger(dt) {
    let anyDanger = false;
    let highestDangerOrb = null;
    let highestTopY = Infinity;

    for (let i = 0; i < this.orbs.length; i++) {
      const o = this.orbs[i];
      o.age += dt;
      if (o.happyTimer > 0) o.happyTimer = Math.max(0, o.happyTimer - dt);

      // Spring-damper squash recovery
      const springForce = -115 * o.squash - 14 * o.squashVel;
      o.squashVel += springForce * dt;
      o.squash += o.squashVel * dt;
      if (Math.abs(o.squash) < 0.002 && Math.abs(o.squashVel) < 0.02) {
        o.squash = 0;
        o.squashVel = 0;
      }

      // Gentle settling damping so packed stacks stay rock-solid without micro-jitter
      if (o.hasTouched && (o.vx * o.vx + o.vy * o.vy) < 16) {
        o.vx *= 0.88;
        o.vy *= 0.88;
        o.omega *= 0.85;
      }

      // Danger line check: only count orbs that have settled/touched OR existed > 0.75s
      const topY = o.y - o.r;
      const eligibleForDanger = (o.hasTouched && o.age > 0.45) || o.age > 0.85;
      if (eligibleForDanger && topY < DANGER_LINE_Y) {
        o.inDanger = true;
        anyDanger = true;
        if (topY < highestTopY) {
          highestTopY = topY;
          highestDangerOrb = o;
        }
      } else {
        o.inDanger = false;
      }
    }

    this.dangerActive = anyDanger;
    this.dangerOrbId = highestDangerOrb ? highestDangerOrb.id : null;

    if (anyDanger) {
      this.dangerTimer += dt;
      this.dangerPulseTick += dt;
      if (this.dangerPulseTick >= 0.55) {
        this.dangerPulseTick = 0;
        this._emit('onSound', 'danger');
      }
      if (this.dangerTimer >= DANGER_GRACE_SECONDS) {
        this.dangerTimer = DANGER_GRACE_SECONDS;
        this.saveProfile();
        this._emit('onSound', 'gameover');
        this._emit('onHaptic', 'error');
        this.setState('gameover');
      }
    } else {
      this.dangerTimer = Math.max(0, this.dangerTimer - dt * 2.4);
      this.dangerPulseTick = 0;
    }
  }

  _spawnParticles(x, y, color, count) {
    if (this.profile.settings.reduceMotion) count = Math.ceil(count * 0.35);
    for (let i = 0; i < count; i++) {
      if (this.particles.length >= MAX_PARTICLES) this.particles.shift();
      const angle = this.rng() * Math.PI * 2;
      const speed = 55 + this.rng() * 195;
      this.particles.push({
        x,
        y,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed - 35,
        size: 2.5 + this.rng() * 4.5,
        color,
        life: 0.42 + this.rng() * 0.38,
        maxLife: 0.8,
        star: this.rng() > 0.35,
        rot: this.rng() * Math.PI,
      });
    }
  }

  _spawnPopup(x, y, text, color = '#ffffff', scale = 1) {
    if (this.popups.length >= MAX_POPUPS) this.popups.shift();
    this.popups.push({
      x: clamp(x, INNER_LEFT + 54, INNER_RIGHT - 54),
      y: clamp(y, 64, FLOOR_Y - 36),
      text,
      color,
      scale,
      life: 1.05,
      maxLife: 1.05,
    });
  }

  _updateEffects(dt) {
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.life -= dt;
      if (p.life <= 0) {
        this.particles.splice(i, 1);
        continue;
      }
      p.vy += 260 * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.rot += 4 * dt;
    }

    for (let i = this.shockwaves.length - 1; i >= 0; i--) {
      const sw = this.shockwaves[i];
      sw.r += (sw.maxR - sw.r) * Math.min(1, dt * 10);
      sw.alpha -= dt * 2.2;
      if (sw.alpha <= 0.02) this.shockwaves.splice(i, 1);
    }

    for (let i = this.popups.length - 1; i >= 0; i--) {
      const pop = this.popups[i];
      pop.life -= dt;
      pop.y -= 36 * dt;
      if (pop.life <= 0) this.popups.splice(i, 1);
    }

    for (let i = this.laserBeams.length - 1; i >= 0; i--) {
      const beam = this.laserBeams[i];
      beam.alpha -= dt * 3.4;
      if (beam.alpha <= 0.02) this.laserBeams.splice(i, 1);
    }
  }

  /**
   * Diagnostic check used by simulation verifier to ensure numerical stability.
   */
  verifyPhysicsInvariants() {
    for (const o of this.orbs) {
      if (!Number.isFinite(o.x) || !Number.isFinite(o.y) || !Number.isFinite(o.vx) || !Number.isFinite(o.vy)) {
        return { ok: false, reason: `non_finite_orb_${o.id}` };
      }
      if (o.x - o.r < INNER_LEFT - 2.5 || o.x + o.r > INNER_RIGHT + 2.5 || o.y + o.r > FLOOR_Y + 2.5) {
        return { ok: false, reason: `out_of_bounds_orb_${o.id}` };
      }
    }
    return { ok: true, orbCount: this.orbs.length };
  }
}

export { WORLD_WIDTH, WORLD_HEIGHT, DANGER_LINE_Y, FLOOR_Y, INNER_LEFT, INNER_RIGHT };
