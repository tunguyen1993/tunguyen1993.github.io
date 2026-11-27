/**
 * Aether Core: Orbital Survivor — Entity Archetypes, Boss Blueprints & Zero-GC Object Pools.
 */

export const ARENA_RADIUS = 1550;

export function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

export function distSq(ax, ay, bx, by) {
  const dx = ax - bx;
  const dy = ay - by;
  return dx * dx + dy * dy;
}

export function createSeededRng(seed = 1337) {
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

/**
 * Compact array-backed object pool to keep GC allocations near zero during intense waves.
 */
export class ObjectPool {
  constructor(factory, initialCap = 64, maxCap = 600) {
    this.factory = factory;
    this.maxCap = maxCap;
    this.active = [];
    this.free = [];
    for (let i = 0; i < initialCap; i++) {
      this.free.push(factory());
    }
  }

  acquire() {
    if (this.active.length >= this.maxCap) {
      // Recycle oldest entry cleanly instead of overflowing memory
      const reused = this.active.shift();
      this.active.push(reused);
      return reused;
    }
    const obj = this.free.length > 0 ? this.free.pop() : this.factory();
    this.active.push(obj);
    return obj;
  }

  releaseAt(index) {
    const last = this.active.length - 1;
    const item = this.active[index];
    if (index !== last) {
      this.active[index] = this.active[last];
    }
    this.active.pop();
    this.free.push(item);
  }

  clear() {
    while (this.active.length > 0) {
      this.free.push(this.active.pop());
    }
  }
}

export const ENEMY_TYPES = Object.freeze({
  swarmer: {
    id: 'swarmer',
    label: 'Swarmer',
    radius: 13,
    hp: 26,
    shield: 0,
    speed: 132,
    damage: 11,
    xp: 6,
    score: 25,
    shardChance: 0.14,
    color: '#ff4d6d',
    accent: '#ffb3c1',
  },
  dasher: {
    id: 'dasher',
    label: 'Dasher',
    radius: 15,
    hp: 46,
    shield: 0,
    speed: 118,
    damage: 16,
    xp: 11,
    score: 45,
    shardChance: 0.2,
    color: '#ff9f1c',
    accent: '#fde68a',
  },
  sniper: {
    id: 'sniper',
    label: 'Orbit-Sniper',
    radius: 15,
    hp: 42,
    shield: 0,
    speed: 102,
    damage: 13,
    xp: 13,
    score: 55,
    shardChance: 0.24,
    color: '#c084fc',
    accent: '#f5d0fe',
  },
  brute: {
    id: 'brute',
    label: 'Shielded Brute',
    radius: 22,
    hp: 105,
    shield: 70,
    speed: 74,
    damage: 22,
    xp: 22,
    score: 85,
    shardChance: 0.34,
    color: '#38bdf8',
    accent: '#bae6fd',
  },
  splitter: {
    id: 'splitter',
    label: 'Splitter',
    radius: 17,
    hp: 64,
    shield: 0,
    speed: 96,
    damage: 14,
    xp: 14,
    score: 60,
    shardChance: 0.22,
    color: '#34d399',
    accent: '#a7f3d0',
  },
  mite: {
    id: 'mite',
    label: 'Splitter Mite',
    radius: 9,
    hp: 16,
    shield: 0,
    speed: 178,
    damage: 8,
    xp: 4,
    score: 18,
    shardChance: 0.08,
    color: '#6ee7b7',
    accent: '#d1fae5',
  },
  bomber: {
    id: 'bomber',
    label: 'Void Bomber',
    radius: 16,
    hp: 58,
    shield: 0,
    speed: 108,
    damage: 24,
    xp: 16,
    score: 70,
    shardChance: 0.28,
    color: '#f43f5e',
    accent: '#fecdd3',
  },
});

export const BOSS_BLUEPRINTS = [
  {
    id: 'solaris_warden',
    name: 'SOLARIS WARDEN',
    subtitle: 'Solar Fortress Mk-V',
    radius: 46,
    baseHp: 1350,
    baseShield: 360,
    speed: 68,
    damage: 26,
    score: 1200,
    shards: 45,
    color: '#fbbf24',
    accent: '#fef08a',
    pattern: 'solaris',
  },
  {
    id: 'chrono_leviathan',
    name: 'CHRONO LEVIATHAN',
    subtitle: 'Hyper-Pulse Striker',
    radius: 44,
    baseHp: 2400,
    baseShield: 520,
    speed: 88,
    damage: 30,
    score: 2200,
    shards: 75,
    color: '#818cf8',
    accent: '#e0e7ff',
    pattern: 'chrono',
  },
  {
    id: 'aether_singularity',
    name: 'AETHER SINGULARITY',
    subtitle: 'Void Horizon Overlord',
    radius: 52,
    baseHp: 3800,
    baseShield: 750,
    speed: 62,
    damage: 34,
    score: 3600,
    shards: 115,
    color: '#f43f5e',
    accent: '#fda4af',
    pattern: 'singularity',
  },
];

export function getBossBlueprintForWave(wave) {
  const tier = Math.max(0, Math.floor(wave / 5) - 1);
  const bp = BOSS_BLUEPRINTS[tier % BOSS_BLUEPRINTS.length];
  const cycle = Math.floor(tier / BOSS_BLUEPRINTS.length);
  const scale = 1 + cycle * 0.85;
  return {
    ...bp,
    hp: Math.round(bp.baseHp * scale),
    shield: Math.round(bp.baseShield * scale),
    shards: Math.round(bp.shards * (1 + cycle * 0.45)),
    score: Math.round(bp.score * scale),
  };
}
