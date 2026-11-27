/**
 * Aether Core: Orbital Survivor — Core Fixed-Timestep Simulation Engine
 * 100% DOM-independent so it runs identically in browsers (60fps Canvas) and Node.js tests.
 */

import {
  WAVE_DURATION,
  detonateBomber,
  spawnBoss,
  spawnEnemy,
  updateBoss,
  updateEnemies,
  updateEnemyProjectiles,
  updateWaveDirector,
} from './ai.js';
import { ARENA_RADIUS, BOSS_BLUEPRINTS, ObjectPool, clamp, distSq } from './entities.js';
import {
  META_UPGRADES,
  UPGRADE_MAP,
  draftUpgradeChoices,
  getDailyMissions,
  getMetaUpgradeCost,
  getTodayUtcKey,
} from './upgrades.js';
import { updateGravityAndHazards, updateProjectiles, updateWeapons } from './weapons.js';

const MAX_DT = 0.05;
const COMBO_WINDOW = 3.4;
const ALLOWED_SETTING_KEYS = new Set(['muted', 'bgm', 'screenShake', 'autoDash']);

function defaultProfile() {
  return {
    shards: 0,
    bestScore: 0,
    bestWave: 1,
    totalKills: 0,
    runsPlayed: 0,
    metaRanks: {
      meta_damage: 0, meta_hull: 0, meta_speed: 0,
      meta_magnet: 0, meta_crit: 0, meta_greed: 0,
    },
    daily: {
      date: getTodayUtcKey(),
      progress: {
        kills: 0, maxWave: 0, maxCombo: 0, crits: 0,
        shards: 0, bossKills: 0, surviveSec: 0, elites: 0,
      },
      claimed: {},
    },
    settings: { muted: false, bgm: true, screenShake: true, autoDash: false },
  };
}

function sanitizeProfile(raw) {
  const base = defaultProfile();
  if (!raw || typeof raw !== 'object') return base;
  base.shards = Math.max(0, Math.floor(Number(raw.shards) || 0));
  base.bestScore = Math.max(0, Math.floor(Number(raw.bestScore) || 0));
  base.bestWave = Math.max(1, Math.floor(Number(raw.bestWave) || 1));
  base.totalKills = Math.max(0, Math.floor(Number(raw.totalKills) || 0));
  base.runsPlayed = Math.max(0, Math.floor(Number(raw.runsPlayed) || 0));

  if (raw.metaRanks && typeof raw.metaRanks === 'object') {
    for (const def of META_UPGRADES) {
      base.metaRanks[def.id] = clamp(Math.floor(Number(raw.metaRanks[def.id]) || 0), 0, def.maxRank);
    }
  }

  const today = getTodayUtcKey();
  if (raw.daily && raw.daily.date === today && typeof raw.daily.progress === 'object') {
    for (const k of Object.keys(base.daily.progress)) {
      base.daily.progress[k] = Math.max(0, Math.floor(Number(raw.daily.progress[k]) || 0));
    }
    if (raw.daily.claimed && typeof raw.daily.claimed === 'object') {
      for (const [k, v] of Object.entries(raw.daily.claimed)) {
        if (v === true) base.daily.claimed[k] = true;
      }
    }
  }

  if (raw.settings && typeof raw.settings === 'object') {
    for (const k of ALLOWED_SETTING_KEYS) {
      if (typeof raw.settings[k] === 'boolean') base.settings[k] = raw.settings[k];
    }
  }
  return base;
}

export class AetherEngine {
  constructor({ sdk = null, rng = Math.random, callbacks = {} } = {}) {
    this.sdk = sdk;
    this.rng = rng;
    this.cb = {
      onSound: callbacks.onSound || (() => {}),
      onStateChange: callbacks.onStateChange || (() => {}),
      onBanner: callbacks.onBanner || (() => {}),
      onHappytime: callbacks.onHappytime || (() => {}),
      onHaptic: callbacks.onHaptic || (() => {}),
      onProfileChange: callbacks.onProfileChange || (() => {}),
    };

    this.profile = defaultProfile();
    this.loadProfile();

    this.state = 'menu';
    this.input = { moveX: 0, moveY: 0, wantDash: false };
    this.camera = { x: 0, y: 0, shake: 0, shakeX: 0, shakeY: 0 };
    this.hitstopTimer = 0;

    // Zero-GC object pools
    this.particles = new ObjectPool(() => ({
      x: 0, y: 0, vx: 0, vy: 0, life: 0, maxLife: 0.4, size: 3, color: '#38e8ff', glow: true,
    }), 160, 420);
    this.popups = new ObjectPool(() => ({
      x: 0, y: 0, vy: -45, text: '', color: '#ffffff', life: 0, maxLife: 0.65, scale: 1,
    }), 48, 120);
    this.shockwaves = new ObjectPool(() => ({
      x: 0, y: 0, r: 10, maxR: 120, life: 0, maxLife: 0.35, color: '#38e8ff', lineWidth: 3,
    }), 24, 60);
    this.beams = new ObjectPool(() => ({
      x1: 0, y1: 0, x2: 0, y2: 0, width: 8, color: '#60a5fa', life: 0, maxLife: 0.22,
    }), 16, 48);
    this.arcs = new ObjectPool(() => ({
      points: [], color: '#7dd3fc', life: 0, maxLife: 0.2,
    }), 16, 48);
    this.projectiles = new ObjectPool(() => ({
      x: 0, y: 0, vx: 0, vy: 0, radius: 5, damage: 10, life: 1.5,
      color: '#38e8ff', kind: 'pulse', pierce: 0, splash: 0,
      homing: false, isCrit: false, hitSet: null,
    }), 120, 360);
    this.enemyProjectiles = new ObjectPool(() => ({
      x: 0, y: 0, vx: 0, vy: 0, radius: 6, damage: 12, life: 3.5,
      color: '#f472b6', kind: 'bolt',
    }), 80, 260);
    this.gems = new ObjectPool(() => ({
      x: 0, y: 0, vx: 0, vy: 0, value: 6, kind: 'xp', color: '#38e8ff', magnet: false, life: 28,
    }), 120, 320);

    this._resetRunObjects();
  }

  _resetRunObjects() {
    this.time = 0;
    this.wave = 1;
    this.waveTimer = WAVE_DURATION;
    this.spawnTimer = 0.4;
    this.eliteTimer = 24;
    this.score = 0;
    this.kills = 0;
    this.eliteKills = 0;
    this.bossKills = 0;
    this.critCount = 0;
    this.runShards = 0;
    this.combo = 0;
    this.maxCombo = 0;
    this.comboTimer = 0;
    this.bannerText = '';
    this.bannerTimer = 0;
    this.lastCompletedWave = 0;
    this.draftChoices = [];

    const maxHp = 100 + this.profile.metaRanks.meta_hull * 20;
    this.player = {
      x: 0, y: 0, vx: 0, vy: 0, angle: -Math.PI / 2, radius: 15,
      hp: maxHp, maxHp, xp: 0, xpNext: 28, level: 1,
      dashCooldown: 0, dashMaxCooldown: 2.3, dashTimer: 0, dashDirX: 1, dashDirY: 0,
      invulnTimer: 0, hitFlash: 0, hasMoved: false,
      upgrades: { pulse_turret: 1 }, bonusDamageMult: 1, vampireCounter: 0,
      reviveUsed: false, rerollsUsed: 0, doubleShardsUsed: false,
      orbitalAngle: 0, droneAngle: 0,
      weaponTimers: {
        pulse: 0.15, arc: 1.0, rail: 1.8, cryo: 2.2, missile: 1.5,
        gravity: 2.5, drone: 0.5, flak: 1.1, lance: 2.4, wake: 0.1,
      },
    };

    this.enemies = [];
    this.boss = null;
    this.gravityWells = [];
    this.solarStrikes = [];
    this.chests = [];
    this.wakeHazards = [];
    this.nextEnemyId = 1;

    this.particles.clear();
    this.popups.clear();
    this.shockwaves.clear();
    this.beams.clear();
    this.arcs.clear();
    this.projectiles.clear();
    this.enemyProjectiles.clear();
    this.gems.clear();
  }

  // === PROFILE & PERSISTENCE ===

  loadProfile() {
    this.profile = this.sdk ? sanitizeProfile(this.sdk.loadJSON('profile', null)) : defaultProfile();
    return this.profile;
  }

  saveProfile() {
    this._ensureDailyDate();
    if (this.sdk) this.sdk.saveJSON('profile', this.profile);
    this.cb.onProfileChange(this.profile);
  }

  _ensureDailyDate() {
    const today = getTodayUtcKey();
    if (this.profile.daily.date !== today) {
      this.profile.daily = {
        date: today,
        progress: {
          kills: 0, maxWave: 0, maxCombo: 0, crits: 0,
          shards: 0, bossKills: 0, surviveSec: 0, elites: 0,
        },
        claimed: {},
      };
    }
  }

  updateSetting(key, value) {
    if (!ALLOWED_SETTING_KEYS.has(key)) return false;
    this.profile.settings[key] = Boolean(value);
    this.saveProfile();
    return true;
  }

  buyMetaUpgrade(id) {
    const rank = this.profile.metaRanks[id];
    if (typeof rank !== 'number') return { ok: false, reason: 'unknown_upgrade' };
    const cost = getMetaUpgradeCost(id, rank);
    if (cost === null) return { ok: false, reason: 'maxed' };
    if (this.profile.shards < cost) return { ok: false, reason: 'insufficient_shards' };

    this.profile.shards -= cost;
    this.profile.metaRanks[id] = rank + 1;
    this.saveProfile();
    this.cb.onSound('ui');
    return { ok: true, newRank: rank + 1, remainingShards: this.profile.shards };
  }

  getDailyMissionStatuses() {
    this._ensureDailyDate();
    return getDailyMissions(this.profile.daily.date).map((m) => {
      const current = this.profile.daily.progress[m.metric] || 0;
      const claimed = Boolean(this.profile.daily.claimed[m.id]);
      return { ...m, current: Math.min(m.target, current), completed: current >= m.target, claimed };
    });
  }

  claimDailyMission(missionId) {
    const found = this.getDailyMissionStatuses().find((m) => m.id === missionId);
    if (!found || !found.completed || found.claimed) return { ok: false };
    this.profile.daily.claimed[missionId] = true;
    this.profile.shards += found.reward;
    this.saveProfile();
    this.cb.onSound('chest');
    return { ok: true, reward: found.reward, shards: this.profile.shards };
  }

  // === RUN LIFECYCLE ===

  startRun() {
    this._ensureDailyDate();
    this._resetRunObjects();
    this.profile.runsPlayed += 1;
    this.setState('playing');
    this._announce('WAVE 1 — ORBITAL BREACH');
    this.saveProfile();
  }

  setState(next) {
    if (this.state === next) return;
    this.state = next;
    this.cb.onStateChange(next);
  }

  pause() { if (this.state === 'playing') this.setState('paused'); }
  resume() { if (this.state === 'paused') this.setState('playing'); }

  setInput(moveX, moveY, wantDash = false) {
    this.input.moveX = Number.isFinite(moveX) ? clamp(moveX, -1, 1) : 0;
    this.input.moveY = Number.isFinite(moveY) ? clamp(moveY, -1, 1) : 0;
    if (wantDash) this.input.wantDash = true;
  }

  jumpToWave(targetWave) {
    const w = Math.max(1, Math.floor(targetWave));
    this.wave = w;
    this.waveTimer = WAVE_DURATION;
    this.boss = null;
    if (w % 5 === 0) spawnBoss(this, w);
  }

  // === STAT COMPUTATION ===

  getDamageMultiplier() { return (1 + this.profile.metaRanks.meta_damage * 0.08) * this.player.bonusDamageMult; }
  getFireRateMultiplier() { return 1 + (this.player.upgrades.overclock || 0) * 0.14; }
  getMoveSpeed() { return 248 * (1 + (this.player.upgrades.thruster_boost || 0) * 0.1 + this.profile.metaRanks.meta_speed * 0.06); }
  getDashCooldownMax() { return Math.max(0.85, 2.3 * Math.pow(0.86, this.player.upgrades.thruster_boost || 0)); }
  getMagnetRadius() { return 108 * (1 + (this.player.upgrades.magnet_field || 0) * 0.35 + this.profile.metaRanks.meta_magnet * 0.2); }
  getDamageReduction() { return clamp((this.player.upgrades.hull_plating || 0) * 0.08, 0, 0.45); }
  getShardMultiplier() { return 1 + this.profile.metaRanks.meta_greed * 0.15; }

  getCritStats() {
    const rank = this.player.upgrades.crit_core || 0;
    const meta = this.profile.metaRanks.meta_crit;
    return {
      chance: clamp(0.08 + rank * 0.1 + meta * 0.05, 0.08, 0.85),
      mult: 1.65 + rank * 0.25 + meta * 0.1,
    };
  }

  // === UPGRADE DRAFTING & MONETIZED BOOSTS ===

  _openLevelUpDraft(boostRare = false) {
    this.draftChoices = draftUpgradeChoices(this.player.upgrades, 3, this.rng, boostRare);
    this.setState('levelup');
    this.cb.onSound('level_up');
    this.cb.onHaptic('medium');
  }

  selectUpgrade(upgradeId) {
    if (this.state !== 'levelup') return false;
    if (!this.draftChoices.some((c) => c.id === upgradeId)) return false;

    if (upgradeId === '__overdrive_heal') {
      this.player.hp = Math.min(this.player.maxHp, this.player.hp + 45);
      this.player.bonusDamageMult += 0.05;
      this._awardShards(15);
    } else {
      const def = UPGRADE_MAP[upgradeId];
      if (!def) return false;
      this.player.upgrades[upgradeId] = Math.min(def.maxLevel, (this.player.upgrades[upgradeId] || 0) + 1);
      if (upgradeId === 'hull_plating') {
        this.player.maxHp += 25;
        this.player.hp = Math.min(this.player.maxHp, this.player.hp + 25);
      }
      if (def.kind === 'evolution') {
        this._announce(`EVOLUTION UNLOCKED: ${def.name}!`);
        this.cb.onHappytime();
        this._spawnShockwave(this.player.x, this.player.y, 260, def.color, 5);
      }
    }

    this.draftChoices = [];
    this.player.invulnTimer = Math.max(this.player.invulnTimer, 0.75);
    this.setState('playing');
    this.cb.onSound('ui');
    if (this.player.xp >= this.player.xpNext) {
      this.player.xp -= this.player.xpNext;
      this.player.level += 1;
      this.player.xpNext = Math.round(28 * Math.pow(1.26, this.player.level - 1) + this.player.level * 9);
      this._openLevelUpDraft(false);
    }
    return true;
  }

  canRerollDraft() {
    if (this.state !== 'levelup' || this.player.rerollsUsed >= 2) return false;
    return this.sdk ? this.sdk.canOfferRewardedAd(this.wave) : this.wave >= 3;
  }

  applyDraftReroll() {
    if (!this.canRerollDraft()) return false;
    this.player.rerollsUsed += 1;
    this.draftChoices = draftUpgradeChoices(this.player.upgrades, 3, this.rng, true);
    this.cb.onSound('ui');
    return true;
  }

  canRevive() {
    if (this.player.reviveUsed) return false;
    return this.sdk ? this.sdk.canOfferRewardedAd(this.wave) : this.wave >= 3;
  }

  applyRevive() {
    if (this.state !== 'revive_prompt' || !this.canRevive()) return false;
    this.player.reviveUsed = true;
    this.player.hp = Math.round(this.player.maxHp * 0.65);
    this.player.invulnTimer = 2.6;
    this.enemyProjectiles.clear();
    for (const e of this.enemies) {
      const dx = e.x - this.player.x;
      const dy = e.y - this.player.y;
      const d = Math.hypot(dx, dy);
      if (d < 360) {
        const nx = d > 1e-4 ? dx / d : 1;
        const ny = d > 1e-4 ? dy / d : 0;
        e.vx += nx * 520;
        e.vy += ny * 520;
        this._damageEnemy(e, 45 * this.getDamageMultiplier(), false, '#fde047');
      }
    }
    this._spawnShockwave(this.player.x, this.player.y, 380, '#fde047', 6);
    this._addShake(14);
    this.cb.onSound('revive');
    this.cb.onHaptic('success');
    this.setState('playing');
    return true;
  }

  declineRevive() { if (this.state === 'revive_prompt') this._finalizeGameOver(); }

  canDoubleRunShards() {
    if (this.state !== 'gameover' || this.player.doubleShardsUsed || this.runShards <= 0) return false;
    return this.sdk ? this.sdk.canOfferRewardedAd(this.wave) : this.wave >= 3;
  }

  applyDoubleRunShards() {
    if (!this.canDoubleRunShards()) return false;
    const bonus = this.runShards;
    this.player.doubleShardsUsed = true;
    this.runShards += bonus;
    this.profile.shards += bonus;
    this.profile.daily.progress.shards += bonus;
    this.saveProfile();
    this.cb.onSound('chest');
    return true;
  }

  // === FIXED-TIMESTEP LOOP ===

  step(rawDt) {
    const dt = clamp(Number.isFinite(rawDt) ? rawDt : 0, 0, MAX_DT);
    if (dt <= 0) return;

    if (this.bannerTimer > 0) this.bannerTimer = Math.max(0, this.bannerTimer - dt);
    this._updateCamera(dt);
    if (this.state !== 'playing') return;

    if (this.hitstopTimer > 0) {
      this.hitstopTimer = Math.max(0, this.hitstopTimer - dt);
      return;
    }

    this.time += dt;
    this.profile.daily.progress.surviveSec = Math.max(this.profile.daily.progress.surviveSec, Math.floor(this.time));
    this.profile.daily.progress.maxWave = Math.max(this.profile.daily.progress.maxWave, this.wave);

    if (this.comboTimer > 0) {
      this.comboTimer -= dt;
      if (this.comboTimer <= 0) this.combo = 0;
    }

    this._updatePlayer(dt);
    updateWaveDirector(this, dt);
    updateWeapons(this, dt);
    updateProjectiles(this, dt);
    updateGravityAndHazards(this, dt);
    updateEnemies(this, dt);
    updateBoss(this, dt);
    updateEnemyProjectiles(this, dt);
    this._updateGemsAndChests(dt);
    this._updateFx(dt);
  }

  _updateCamera(dt) {
    this.camera.x += (this.player.x - this.camera.x) * Math.min(1, dt * 8.5);
    this.camera.y += (this.player.y - this.camera.y) * Math.min(1, dt * 8.5);
    if (this.camera.shake > 0.1 && this.profile.settings.screenShake) {
      const a = this.rng() * Math.PI * 2;
      this.camera.shakeX = Math.cos(a) * this.camera.shake;
      this.camera.shakeY = Math.sin(a) * this.camera.shake;
      this.camera.shake = Math.max(0, this.camera.shake - dt * 36);
    } else {
      this.camera.shake = 0;
      this.camera.shakeX = 0;
      this.camera.shakeY = 0;
    }
  }

  _addShake(amount) {
    if (this.profile.settings.screenShake) {
      this.camera.shake = Math.min(18, Math.max(this.camera.shake, amount));
    }
  }

  _announce(text) {
    this.bannerText = text;
    this.bannerTimer = 2.8;
    this.cb.onBanner(text);
  }

  _updatePlayer(dt) {
    const p = this.player;
    p.dashMaxCooldown = this.getDashCooldownMax();
    if (p.dashCooldown > 0) p.dashCooldown = Math.max(0, p.dashCooldown - dt);
    if (p.invulnTimer > 0) p.invulnTimer = Math.max(0, p.invulnTimer - dt);
    if (p.hitFlash > 0) p.hitFlash = Math.max(0, p.hitFlash - dt);

    let ix = this.input.moveX;
    let iy = this.input.moveY;
    const ilen = Math.hypot(ix, iy);
    if (ilen > 0.08) {
      p.hasMoved = true;
      if (ilen > 1) { ix /= ilen; iy /= ilen; }
      p.angle = Math.atan2(iy, ix);
    }

    if (this.profile.settings.autoDash && p.dashCooldown <= 0 && p.dashTimer <= 0) {
      const danger = this.enemyProjectiles.active.some((ep) => distSq(p.x, p.y, ep.x, ep.y) < 48 * 48)
        || this.enemies.some((e) => distSq(p.x, p.y, e.x, e.y) < (e.radius + p.radius + 14) ** 2);
      if (danger) this.input.wantDash = true;
    }

    if (this.input.wantDash) {
      this.input.wantDash = false;
      if (p.dashCooldown <= 0 && p.dashTimer <= 0) {
        p.dashTimer = 0.21;
        p.dashCooldown = p.dashMaxCooldown;
        p.invulnTimer = Math.max(p.invulnTimer, 0.34);
        p.dashDirX = ilen > 0.08 ? ix : Math.cos(p.angle);
        p.dashDirY = ilen > 0.08 ? iy : Math.sin(p.angle);
        this.cb.onSound('dash');
        this.cb.onHaptic('light');
        this._spawnBurst(p.x, p.y, '#38e8ff', 10, 170);
      }
    }

    const speed = this.getMoveSpeed();
    if (p.dashTimer > 0) {
      p.dashTimer = Math.max(0, p.dashTimer - dt);
      p.vx = p.dashDirX * speed * 2.95;
      p.vy = p.dashDirY * speed * 2.95;
      if ((p.upgrades.thruster_boost || 0) > 0) {
        p.weaponTimers.wake -= dt;
        if (p.weaponTimers.wake <= 0) {
          p.weaponTimers.wake = 0.055;
          this.wakeHazards.push({
            x: p.x, y: p.y,
            radius: 26 + p.upgrades.thruster_boost * 4,
            damage: (14 + p.upgrades.thruster_boost * 6) * this.getDamageMultiplier(),
            life: 1.4, tick: 0,
          });
        }
      }
      this._spawnParticle(p.x, p.y, -p.dashDirX * 60, -p.dashDirY * 60, 0.22, 5, '#67e8f9');
    } else {
      const accel = Math.min(1, dt * 14);
      p.vx += (ix * speed - p.vx) * accel;
      p.vy += (iy * speed - p.vy) * accel;
      if (ilen > 0.2 && this.rng() < 0.45) {
        this._spawnParticle(
          p.x - Math.cos(p.angle) * 14, p.y - Math.sin(p.angle) * 14,
          -Math.cos(p.angle) * 55 + (this.rng() - 0.5) * 28,
          -Math.sin(p.angle) * 55 + (this.rng() - 0.5) * 28,
          0.2, 2.6, '#38bdf8'
        );
      }
    }

    p.x += p.vx * dt;
    p.y += p.vy * dt;
    const distFromCenter = Math.hypot(p.x, p.y);
    const maxR = ARENA_RADIUS - 28;
    if (distFromCenter > maxR && distFromCenter > 1e-6) {
      const scale = maxR / distFromCenter;
      p.x *= scale;
      p.y *= scale;
    }
  }

  // === SHARED TARGETING, COMBAT & LOOT HELPERS ===

  _findNearestTargets(x, y, maxRange, count = 1, preferHighValue = false) {
    const candidates = [];
    const maxSq = maxRange * maxRange;
    if (this.boss) {
      const d2 = distSq(x, y, this.boss.x, this.boss.y);
      if (d2 <= maxSq) candidates.push({ target: this.boss, score: preferHighValue ? d2 * 0.25 : d2 });
    }
    for (let i = 0; i < this.enemies.length; i++) {
      const e = this.enemies[i];
      const d2 = distSq(x, y, e.x, e.y);
      if (d2 <= maxSq) {
        const weight = preferHighValue && (e.isElite || e.type === 'sniper' || e.type === 'brute') ? 0.45 : 1;
        candidates.push({ target: e, score: d2 * weight });
      }
    }
    candidates.sort((a, b) => a.score - b.score);
    return candidates.slice(0, count).map((c) => c.target);
  }

  _rollDamage(base) {
    const { chance, mult } = this.getCritStats();
    const isCrit = this.rng() < chance;
    return { amount: Math.max(1, Math.round(base * this.getDamageMultiplier() * (isCrit ? mult : 1))), isCrit };
  }

  _spawnPlayerProj(cfg) {
    const pr = this.projectiles.acquire();
    pr.x = cfg.x; pr.y = cfg.y; pr.vx = cfg.vx; pr.vy = cfg.vy;
    pr.radius = cfg.radius || 5; pr.damage = cfg.damage || 10;
    pr.life = cfg.life || 1.2; pr.color = cfg.color || '#38e8ff';
    pr.kind = cfg.kind || 'pulse'; pr.pierce = cfg.pierce || 0;
    pr.splash = cfg.splash || 0; pr.homing = Boolean(cfg.homing);
    pr.isCrit = Boolean(cfg.isCrit);
    pr.hitSet = pr.pierce > 0 ? new Set() : null;
  }

  _getAllHostiles() { return this.boss ? [...this.enemies, this.boss] : this.enemies; }

  _damageHostile(target, amount, isCrit, color) {
    if (target === this.boss) this._damageBoss(amount, isCrit, color);
    else this._damageEnemy(target, amount, isCrit, color);
  }

  _damageEnemy(e, amount, isCrit, color) {
    if (e.hp <= 0) return;
    e.hitFlash = 0.11;
    let rem = amount;
    if (e.shield > 0) {
      const absorbed = Math.min(e.shield, rem);
      e.shield -= absorbed;
      rem -= absorbed;
      if (e.shield <= 0) {
        this.cb.onSound('shield');
        this._spawnShockwave(e.x, e.y, e.radius * 2.1, '#7dd3fc', 3);
      }
    }
    if (rem > 0) e.hp -= rem;
    if (isCrit) { this.critCount += 1; this.profile.daily.progress.crits += 1; }
    this._spawnPopup(e.x, e.y - e.radius, isCrit ? `${amount}!` : `${amount}`, isCrit ? '#fde047' : color, isCrit ? 1.28 : 0.95);
    this.cb.onSound(isCrit ? 'crit' : 'hit');
    if (e.hp <= 0) this._onEnemyKilled(e);
  }

  _damageBoss(amount, isCrit, color) {
    const b = this.boss;
    if (!b || b.hp <= 0) return;
    b.hitFlash = 0.1;
    let rem = amount;
    if (b.shield > 0) {
      const absorbed = Math.min(b.shield, rem);
      b.shield -= absorbed;
      rem -= absorbed;
      if (b.shield <= 0) {
        this.cb.onSound('shield');
        this._spawnShockwave(b.x, b.y, b.radius * 2.4, '#bae6fd', 5);
      }
    }
    if (rem > 0) b.hp -= rem;
    if (isCrit) { this.critCount += 1; this.profile.daily.progress.crits += 1; }
    this._spawnPopup(b.x + (this.rng() - 0.5) * 32, b.y - b.radius, isCrit ? `${amount}!` : `${amount}`, isCrit ? '#fde047' : color, isCrit ? 1.35 : 1.0);
    this.cb.onSound(isCrit ? 'crit' : 'hit');
    if (b.hp <= 0) this._onBossDefeated(b);
  }

  _onEnemyKilled(e) {
    this.kills += 1;
    this.profile.totalKills += 1;
    this.profile.daily.progress.kills += 1;

    this.combo += 1;
    this.comboTimer = COMBO_WINDOW;
    if (this.combo > this.maxCombo) this.maxCombo = this.combo;
    this.profile.daily.progress.maxCombo = Math.max(this.profile.daily.progress.maxCombo, this.combo);
    this.score += Math.round(e.score * Math.min(8, 1 + Math.floor(this.combo / 5) * 0.5));

    const vamp = this.player.upgrades.energy_vampire || 0;
    if (vamp > 0) {
      this.player.vampireCounter += 1;
      if (this.player.vampireCounter >= 16) {
        this.player.vampireCounter = 0;
        const heal = 4 + vamp * 3;
        this.player.hp = Math.min(this.player.maxHp, this.player.hp + heal);
        this.player.dashCooldown = Math.max(0, this.player.dashCooldown - 0.45);
        this._spawnPopup(this.player.x, this.player.y - 24, `+${heal} HP`, '#34d399', 1.05);
      }
    }

    if (e.type === 'splitter') {
      for (let m = 0; m < 2; m++) {
        spawnEnemy(this, 'mite', false, { x: e.x + (this.rng() - 0.5) * 28, y: e.y + (this.rng() - 0.5) * 28 });
      }
    }
    if (e.type === 'bomber') detonateBomber(this, e, false);

    this._spawnGem(e.x, e.y, e.xp, 'xp', e.isElite ? '#fde047' : '#38e8ff');
    if (this.rng() < e.shardChance) {
      this._spawnGem(e.x + 8, e.y - 6, Math.max(1, Math.round((e.isElite ? 6 : 1) * this.getShardMultiplier())), 'shard', '#f472b6');
    }
    if (e.isElite) {
      this.eliteKills += 1;
      this.profile.daily.progress.elites += 1;
      this.chests.push({ x: e.x, y: e.y, radius: 18, pulse: 0 });
      this._addShake(7);
      this.hitstopTimer = 0.032;
    }
    this._spawnBurst(e.x, e.y, e.color, e.isElite ? 18 : 8, e.isElite ? 220 : 140);
    this.cb.onSound(e.isElite ? 'elite_pop' : 'pop');
  }

  _onBossDefeated(b) {
    this.bossKills += 1;
    this.profile.daily.progress.bossKills += 1;
    this.score += b.score;
    const shardBonus = Math.round(b.shards * this.getShardMultiplier());
    this._awardShards(shardBonus);
    this.chests.push({ x: b.x, y: b.y, radius: 22, pulse: 0, isBossChest: true });

    for (let i = 0; i < 12; i++) {
      const a = (i * Math.PI * 2) / 12;
      this._spawnGem(b.x + Math.cos(a) * 34, b.y + Math.sin(a) * 34, 14, 'xp', '#fde047');
    }
    this._spawnShockwave(b.x, b.y, 340, b.color, 7);
    this._spawnBurst(b.x, b.y, b.accent, 34, 280);
    this._addShake(16);
    this.hitstopTimer = 0.05;

    this.boss = null;
    this.wave += 1;
    this.waveTimer = WAVE_DURATION;
    this.profile.daily.progress.maxWave = Math.max(this.profile.daily.progress.maxWave, this.wave);

    this._announce(`${b.name} DESTROYED! +${shardBonus} SHARDS`);
    this.cb.onSound('boss_kill');
    this.cb.onHappytime();
    this.saveProfile();
  }

  _damagePlayer(rawAmount) {
    const p = this.player;
    if (p.invulnTimer > 0 || this.state !== 'playing') return;
    const finalDmg = Math.max(1, Math.round(rawAmount * (1 - this.getDamageReduction())));
    p.hp -= finalDmg;
    p.invulnTimer = 0.62;
    p.hitFlash = 0.24;
    this.combo = Math.floor(this.combo * 0.5);
    this._addShake(11);
    this.hitstopTimer = 0.035;
    this._spawnPopup(p.x, p.y - 26, `-${finalDmg}`, '#ff4d6d', 1.2);
    this.cb.onSound('player_hit');
    this.cb.onHaptic('heavy');

    if (p.hp <= 0) {
      p.hp = 0;
      if (this.canRevive()) this.setState('revive_prompt');
      else this._finalizeGameOver();
    }
  }

  _finalizeGameOver() {
    this.lastCompletedWave = this.wave;
    let newRecord = false;
    if (this.score > this.profile.bestScore) { this.profile.bestScore = this.score; newRecord = true; }
    if (this.wave > this.profile.bestWave) { this.profile.bestWave = this.wave; newRecord = true; }
    this.saveProfile();
    if (newRecord && this.wave >= 3) this.cb.onHappytime();
    this.setState('gameover');
  }

  _awardShards(amount) {
    const val = Math.max(0, Math.floor(amount));
    if (val <= 0) return;
    this.runShards += val;
    this.profile.shards += val;
    this.profile.daily.progress.shards += val;
  }

  // === GEMS, CHESTS & FX POOLS ===

  _spawnGem(x, y, value, kind, color) {
    const g = this.gems.acquire();
    g.x = x; g.y = y; g.vx = (this.rng() - 0.5) * 65; g.vy = (this.rng() - 0.5) * 65;
    g.value = value; g.kind = kind; g.color = color; g.magnet = false; g.life = 28;
  }

  _updateGemsAndChests(dt) {
    const p = this.player;
    const magSq = this.getMagnetRadius() ** 2;
    const active = this.gems.active;

    for (let i = active.length - 1; i >= 0; i--) {
      const g = active[i];
      g.life -= dt;
      if (g.life <= 0) { this.gems.releaseAt(i); continue; }

      const dx = p.x - g.x;
      const dy = p.y - g.y;
      const d2 = dx * dx + dy * dy;
      if (d2 <= magSq) g.magnet = true;
      if (g.magnet) {
        const d = Math.sqrt(d2);
        if (d > 1e-4) {
          const pullSpeed = 480 + (this.player.upgrades.magnet_field || 0) * 55;
          g.vx = (dx / d) * pullSpeed;
          g.vy = (dy / d) * pullSpeed;
        }
      } else {
        g.vx *= 0.92;
        g.vy *= 0.92;
      }

      g.x += g.vx * dt;
      g.y += g.vy * dt;

      if (d2 <= (p.radius + 14) ** 2) {
        if (g.kind === 'shard') {
          this._awardShards(g.value);
          this._spawnPopup(p.x, p.y - 22, `+${g.value}◆`, '#f472b6', 1.05);
          this.cb.onSound('xp', this.combo + 4);
        } else {
          p.xp += g.value;
          this.cb.onSound('xp', this.combo);
          if (p.xp >= p.xpNext && this.state === 'playing') {
            p.xp -= p.xpNext;
            p.level += 1;
            p.xpNext = Math.round(28 * Math.pow(1.26, p.level - 1) + p.level * 9);
            this._openLevelUpDraft(false);
          }
        }
        this.gems.releaseAt(i);
      }
    }

    for (let i = this.chests.length - 1; i >= 0; i--) {
      const c = this.chests[i];
      c.pulse += dt * 4;
      if (distSq(p.x, p.y, c.x, c.y) <= (p.radius + c.radius + 8) ** 2) {
        const bonusShards = Math.round((c.isBossChest ? 28 : 14) * this.getShardMultiplier());
        this._awardShards(bonusShards);
        p.hp = Math.min(p.maxHp, p.hp + 30);
        for (const g of this.gems.active) g.magnet = true;
        this._spawnShockwave(c.x, c.y, 180, '#fde047', 4);
        this._spawnPopup(c.x, c.y - 24, `CACHE +${bonusShards}◆ +30HP`, '#fde047', 1.2);
        this.cb.onSound('chest');
        this.chests.splice(i, 1);
        if (this.state === 'playing') this._openLevelUpDraft(true);
      }
    }
  }

  _spawnParticle(x, y, vx, vy, life, size, color) {
    const pt = this.particles.acquire();
    pt.x = x; pt.y = y; pt.vx = vx; pt.vy = vy;
    pt.life = life; pt.maxLife = life; pt.size = size; pt.color = color;
  }

  _spawnBurst(x, y, color, count, maxSpeed) {
    for (let i = 0; i < count; i++) {
      const a = this.rng() * Math.PI * 2;
      const spd = 40 + this.rng() * maxSpeed;
      this._spawnParticle(x, y, Math.cos(a) * spd, Math.sin(a) * spd, 0.28 + this.rng() * 0.28, 2 + this.rng() * 3, color);
    }
  }

  _spawnShockwave(x, y, maxR, color, lineWidth = 3) {
    const sw = this.shockwaves.acquire();
    sw.x = x; sw.y = y; sw.r = 12; sw.maxR = maxR;
    sw.life = 0.34; sw.maxLife = 0.34; sw.color = color; sw.lineWidth = lineWidth;
  }

  _spawnPopup(x, y, text, color, scale = 1) {
    const pop = this.popups.acquire();
    pop.x = x; pop.y = y; pop.vy = -48; pop.text = text;
    pop.color = color; pop.life = 0.62; pop.maxLife = 0.62; pop.scale = scale;
  }

  _updateFx(dt) {
    for (let i = this.particles.active.length - 1; i >= 0; i--) {
      const pt = this.particles.active[i];
      pt.life -= dt;
      if (pt.life <= 0) { this.particles.releaseAt(i); continue; }
      pt.x += pt.vx * dt; pt.y += pt.vy * dt; pt.vx *= 0.94; pt.vy *= 0.94;
    }
    for (let i = this.popups.active.length - 1; i >= 0; i--) {
      const pop = this.popups.active[i];
      pop.life -= dt;
      if (pop.life <= 0) { this.popups.releaseAt(i); continue; }
      pop.y += pop.vy * dt; pop.vy *= 0.95;
    }
    for (let i = this.shockwaves.active.length - 1; i >= 0; i--) {
      const sw = this.shockwaves.active[i];
      sw.life -= dt;
      if (sw.life <= 0) { this.shockwaves.releaseAt(i); continue; }
      const p = 1 - sw.life / sw.maxLife;
      sw.r = 12 + (sw.maxR - 12) * (1 - (1 - p) * (1 - p));
    }
    for (let i = this.beams.active.length - 1; i >= 0; i--) {
      const bm = this.beams.active[i];
      bm.life -= dt;
      if (bm.life <= 0) this.beams.releaseAt(i);
    }
    for (let i = this.arcs.active.length - 1; i >= 0; i--) {
      const arc = this.arcs.active[i];
      arc.life -= dt;
      if (arc.life <= 0) this.arcs.releaseAt(i);
    }
  }
}

export { BOSS_BLUEPRINTS };
