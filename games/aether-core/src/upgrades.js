/**
 * Aether Core: Orbital Survivor — 18 Roguelite Upgrades, 6 Persistent Meta-Upgrades,
 * and Deterministic Rotating Daily Missions.
 */

export const MAX_WEAPON_SLOTS = 6;
export const MAX_PASSIVE_SLOTS = 6;

export const UPGRADE_CATALOG = [
  // === 10 ACTIVE WEAPONS ===
  {
    id: 'pulse_turret',
    name: 'Pulse Turret',
    kind: 'weapon',
    maxLevel: 5,
    color: '#38e8ff',
    glyph: '✦',
    desc: (lv) => [
      'Auto-aimed twin cyan plasma bolts.',
      '+1 bolt, +22% dmg & faster volley.',
      '3-bolt fan volley +25% damage.',
      '4-bolt rapid plasma stream +20% velocity.',
      '5-bolt hyper-barrage with pierce +1.',
    ][Math.min(4, Math.max(0, lv))],
  },
  {
    id: 'orbital_blades',
    name: 'Orbital Blades',
    kind: 'weapon',
    maxLevel: 5,
    color: '#2ef2a4',
    glyph: '❖',
    desc: (lv) => [
      '2 plasma sabers orbit your core, slicing foes.',
      '+1 blade & +20% rotation speed.',
      '4 blades, wider orbit & +25% damage.',
      '5 blades with stronger knockback.',
      '6 blazing sabers shredding everything nearby.',
    ][Math.min(4, Math.max(0, lv))],
  },
  {
    id: 'chain_arc',
    name: 'Chain Arc Coil',
    kind: 'weapon',
    maxLevel: 5,
    color: '#7dd3fc',
    glyph: '⚡',
    desc: (lv) => [
      'Arc lightning jumps across 3 hostiles.',
      '+1 jump target & +25% shock damage.',
      '5 targets & shorter discharge cooldown.',
      '6 targets with extended chain reach.',
      '7 targets & storm overcharge burst.',
    ][Math.min(4, Math.max(0, lv))],
  },
  {
    id: 'railgun',
    name: 'Piercing Railgun',
    kind: 'weapon',
    maxLevel: 5,
    color: '#60a5fa',
    glyph: '━',
    desc: (lv) => [
      'High-velocity beam piercing entire enemy lines.',
      '+35% beam damage & faster capacitor charge.',
      'Wider rail beam + guaranteed armor shred.',
      'Twin staggered hyper-rail volleys.',
      'Devastating ultra-rail with +60% crit power.',
    ][Math.min(4, Math.max(0, lv))],
  },
  {
    id: 'cryo_nova',
    name: 'Cryo Nova Ring',
    kind: 'weapon',
    maxLevel: 5,
    color: '#67e8f9',
    glyph: '❄',
    desc: (lv) => [
      'Expanding frost wave slows foes 45% for 2.5s.',
      '+25% frost radius & +30% chill damage.',
      'Shorter pulse cooldown & 3.2s deep chill.',
      '+30% nova radius & brittle bonus damage.',
      'Absolute-zero shockwave freezing waves.',
    ][Math.min(4, Math.max(0, lv))],
  },
  {
    id: 'micro_missiles',
    name: 'Homing Micro-Missiles',
    kind: 'weapon',
    maxLevel: 5,
    color: '#fb923c',
    glyph: '➤',
    desc: (lv) => [
      'Launches 2 seeking warheads with splash damage.',
      '+1 missile & larger explosive blast radius.',
      '4 missiles prioritizing elites & snipers.',
      '5 warheads with +30% warhead yield.',
      '6 swarm salvo missiles on rapid cycle.',
    ][Math.min(4, Math.max(0, lv))],
  },
  {
    id: 'gravity_well',
    name: 'Gravity Singularity',
    kind: 'weapon',
    maxLevel: 5,
    color: '#c084fc',
    glyph: '◎',
    desc: (lv) => [
      'Deploys a vortex pulling & crushing enemies.',
      '+25% vortex pull radius & +30% crush DPS.',
      'Longer vortex duration & tighter pull.',
      'Deploys dual overlapping singularities.',
      'Supermassive rift with implosion finish.',
    ][Math.min(4, Math.max(0, lv))],
  },
  {
    id: 'wingman_drones',
    name: 'Wingman Drones',
    kind: 'weapon',
    maxLevel: 5,
    color: '#a3e635',
    glyph: '▲',
    desc: (lv) => [
      'Deploys 1 autonomous interceptor firing darts.',
      'Deploys 2 wingman drones with faster fire.',
      '+35% drone bolt damage & longer lock range.',
      'Deploys 3 tactical interceptors in formation.',
      '3 overclocked drones firing twin bursts.',
    ][Math.min(4, Math.max(0, lv))],
  },
  {
    id: 'plasma_flak',
    name: 'Plasma Flak Cannon',
    kind: 'weapon',
    maxLevel: 5,
    color: '#f43f5e',
    glyph: '✺',
    desc: (lv) => [
      'Close-range 5-pellet thermal spread blast.',
      '7 pellets with heavier brute knockback.',
      '9 superheated pellets + faster reload.',
      '11 pellets with +25% armor-breaking punch.',
      '13-pellet incinerator wall.',
    ][Math.min(4, Math.max(0, lv))],
  },
  {
    id: 'solar_lance',
    name: 'Solar Orbital Lance',
    kind: 'weapon',
    maxLevel: 5,
    color: '#facc15',
    glyph: '☀',
    desc: (lv) => [
      'Calls down an orbital beam on dense targets.',
      '+30% beam radius & scorched blast damage.',
      'Calls 2 sequential orbital strikes.',
      'Shorter satellite lock & +35% solar power.',
      'Triple starlight bombardment.',
    ][Math.min(4, Math.max(0, lv))],
  },

  // === 6 TACTICAL PASSIVES ===
  {
    id: 'overclock',
    name: 'Overclock Core',
    kind: 'passive',
    maxLevel: 5,
    color: '#fbbf24',
    glyph: '⚙',
    desc: () => '+14% fire rate & cooldown reduction across all weapons.',
  },
  {
    id: 'hull_plating',
    name: 'Reactive Hull Plating',
    kind: 'passive',
    maxLevel: 5,
    color: '#34d399',
    glyph: '⬡',
    desc: () => '+25 Max HP, repairs 25 HP now & +8% armor mitigation.',
  },
  {
    id: 'magnet_field',
    name: 'Quantum Magnet Field',
    kind: 'passive',
    maxLevel: 5,
    color: '#818cf8',
    glyph: '◉',
    desc: () => '+35% XP & Shard attraction range and gem speed.',
  },
  {
    id: 'crit_core',
    name: 'Critical Core Matrix',
    kind: 'passive',
    maxLevel: 5,
    color: '#f472b6',
    glyph: '✧',
    desc: () => '+10% Critical Chance & +25% Critical Hit multiplier.',
  },
  {
    id: 'energy_vampire',
    name: 'Aether Siphon',
    kind: 'passive',
    maxLevel: 5,
    color: '#fb7185',
    glyph: '♥',
    desc: () => 'Restores HP every 16 kills & accelerates Dash recharge.',
  },
  {
    id: 'thruster_boost',
    name: 'Ion Thrusters',
    kind: 'passive',
    maxLevel: 5,
    color: '#2dd4bf',
    glyph: '»',
    desc: () => '+10% flight speed, -14% Dash cooldown & burning dash wake.',
  },

  // === 2 SIGNATURE EVOLUTIONS ===
  {
    id: 'evo_supernova_ring',
    name: 'HYPERION SAWBLADES',
    kind: 'evolution',
    maxLevel: 1,
    color: '#fde047',
    glyph: '★',
    requires: { orbital_blades: 3, overclock: 1 },
    desc: () => 'EVOLUTION: Overdrives Orbital Blades into a blazing saw ring firing outward plasma sparks on every hit.',
  },
  {
    id: 'evo_storm_rail',
    name: 'TEMPEST RAIL-ARC',
    kind: 'evolution',
    maxLevel: 1,
    color: '#e879f9',
    glyph: '⚡',
    requires: { railgun: 3, chain_arc: 1 },
    desc: () => 'EVOLUTION: Every Piercing Railgun hit unleashes cascading chain lightning across nearby hostiles.',
  },
];

export const UPGRADE_MAP = Object.freeze(
  Object.fromEntries(UPGRADE_CATALOG.map((u) => [u.id, u]))
);

export const META_UPGRADES = [
  {
    id: 'meta_damage',
    name: 'Reactor Damage',
    icon: '⚔',
    maxRank: 5,
    costs: [35, 75, 140, 240, 380],
    effectLabel: (r) => `+${r * 8}% All Weapon DMG`,
  },
  {
    id: 'meta_hull',
    name: 'Core Integrity',
    icon: '⬡',
    maxRank: 5,
    costs: [30, 65, 125, 210, 340],
    effectLabel: (r) => `+${r * 20} Starting Max HP`,
  },
  {
    id: 'meta_speed',
    name: 'Thruster Speed',
    icon: '»',
    maxRank: 5,
    costs: [30, 65, 120, 200, 320],
    effectLabel: (r) => `+${r * 6}% Flight & Dash Speed`,
  },
  {
    id: 'meta_magnet',
    name: 'Magnet Radius',
    icon: '◉',
    maxRank: 5,
    costs: [25, 55, 105, 180, 290],
    effectLabel: (r) => `+${r * 20}% Gem Pull Range`,
  },
  {
    id: 'meta_crit',
    name: 'Crit Matrix',
    icon: '✧',
    maxRank: 5,
    costs: [40, 85, 155, 260, 410],
    effectLabel: (r) => `+${r * 5}% Crit / +${r * 10}% Mult`,
  },
  {
    id: 'meta_greed',
    name: 'Shard Greed',
    icon: '◆',
    maxRank: 5,
    costs: [45, 95, 175, 290, 460],
    effectLabel: (r) => `+${r * 15}% Shards Earned`,
  },
];

export const META_UPGRADE_MAP = Object.freeze(
  Object.fromEntries(META_UPGRADES.map((m) => [m.id, m]))
);

export function getMetaUpgradeCost(id, currentRank) {
  const def = META_UPGRADE_MAP[id];
  if (!def || !Number.isInteger(currentRank) || currentRank < 0 || currentRank >= def.maxRank) return null;
  return def.costs[currentRank];
}

/**
 * Draft 3 roguelite upgrade choices respecting weapon/passive slot caps & Evolution unlocks.
 */
export function draftUpgradeChoices(ownedMap, count = 3, rng = Math.random, boostRare = false) {
  let weaponCount = 0;
  let passiveCount = 0;
  for (const [id, lv] of Object.entries(ownedMap)) {
    if (lv <= 0) continue;
    const def = UPGRADE_MAP[id];
    if (!def) continue;
    if (def.kind === 'weapon') weaponCount++;
    else if (def.kind === 'passive') passiveCount++;
  }

  const eligible = [];
  for (const def of UPGRADE_CATALOG) {
    const cur = ownedMap[def.id] || 0;
    if (cur >= def.maxLevel) continue;

    if (def.kind === 'evolution') {
      const met = Object.entries(def.requires).every(([reqId, reqLv]) => (ownedMap[reqId] || 0) >= reqLv);
      if (!met) continue;
      eligible.push({ def, cur, weight: boostRare ? 8 : 5 });
      continue;
    }

    if (def.kind === 'weapon' && cur === 0 && weaponCount >= MAX_WEAPON_SLOTS) continue;
    if (def.kind === 'passive' && cur === 0 && passiveCount >= MAX_PASSIVE_SLOTS) continue;

    let weight = cur > 0 ? 2.4 : 1.4;
    if (boostRare && cur >= 2) weight *= 1.6;
    eligible.push({ def, cur, weight });
  }

  const picked = [];
  const pool = [...eligible];
  while (picked.length < count && pool.length > 0) {
    const totalW = pool.reduce((acc, item) => acc + item.weight, 0);
    let r = rng() * totalW;
    let chosenIdx = pool.length - 1;
    for (let i = 0; i < pool.length; i++) {
      r -= pool[i].weight;
      if (r <= 0) {
        chosenIdx = i;
        break;
      }
    }
    const [chosen] = pool.splice(chosenIdx, 1);
    picked.push({
      id: chosen.def.id,
      name: chosen.def.name,
      kind: chosen.def.kind,
      color: chosen.def.color,
      glyph: chosen.def.glyph,
      currentLevel: chosen.cur,
      nextLevel: chosen.cur + 1,
      maxLevel: chosen.def.maxLevel,
      description: chosen.def.desc(chosen.cur),
    });
  }

  // Fallback bonus card if everything is maxed in deep Endless mode
  while (picked.length < count) {
    picked.push({
      id: '__overdrive_heal',
      name: 'Aether Overdrive',
      kind: 'bonus',
      color: '#38bdf8',
      glyph: '✚',
      currentLevel: 0,
      nextLevel: 1,
      maxLevel: 1,
      description: 'Restores 45 HP, +5% run damage & awards +15 Aether Shards.',
    });
  }

  return picked;
}

const DAILY_MISSION_POOL = [
  { id: 'kills_120', metric: 'kills', target: 120, reward: 60, title: 'Eliminate 120 Hostiles' },
  { id: 'wave_5', metric: 'maxWave', target: 5, reward: 95, title: 'Reach Wave 5' },
  { id: 'combo_15', metric: 'maxCombo', target: 15, reward: 70, title: 'Hit a 15x Combo Streak' },
  { id: 'crits_35', metric: 'crits', target: 35, reward: 65, title: 'Land 35 Critical Hits' },
  { id: 'shards_80', metric: 'shards', target: 80, reward: 85, title: 'Harvest 80 Aether Shards' },
  { id: 'boss_1', metric: 'bossKills', target: 1, reward: 120, title: 'Defeat 1 Orbital Boss' },
  { id: 'survive_180', metric: 'surviveSec', target: 180, reward: 80, title: 'Survive 3 Minutes in a Run' },
  { id: 'elites_3', metric: 'elites', target: 3, reward: 75, title: 'Destroy 3 Elite Units' },
];

export function getTodayUtcKey(now = new Date()) {
  const y = now.getUTCFullYear();
  const m = String(now.getUTCMonth() + 1).padStart(2, '0');
  const d = String(now.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function getDailyMissions(dateKey = getTodayUtcKey()) {
  let hash = 2166136261;
  for (let i = 0; i < dateKey.length; i++) {
    hash ^= dateKey.charCodeAt(i);
    hash = Math.imul(hash, 16777619) >>> 0;
  }
  const indices = DAILY_MISSION_POOL.map((_, i) => i);
  const chosen = [];
  for (let k = 0; k < 3; k++) {
    hash = (Math.imul(hash, 1664525) + 1013904223) >>> 0;
    const idx = hash % indices.length;
    const poolIndex = indices.splice(idx, 1)[0];
    chosen.push({ ...DAILY_MISSION_POOL[poolIndex] });
  }
  return chosen;
}
