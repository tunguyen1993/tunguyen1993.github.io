/**
 * Cosmic Drop: Orbital Merge — 11 Cosmic Orb Definitions, Themes & Daily Challenge
 * Pure data + deterministic helpers (zero DOM dependencies).
 */

export const WORLD_WIDTH = 380;
export const WORLD_HEIGHT = 560;
export const WALL_THICKNESS = 14;
export const INNER_LEFT = WALL_THICKNESS;
export const INNER_RIGHT = WORLD_WIDTH - WALL_THICKNESS;
export const INNER_WIDTH = INNER_RIGHT - INNER_LEFT; // 352px
export const FLOOR_Y = 544;
export const CORNER_BEVEL = 22;
export const DANGER_LINE_Y = 104;
export const SPAWN_Y = 48;
export const DANGER_GRACE_SECONDS = 2.5;
export const DROP_COOLDOWN_SECONDS = 0.42;

/**
 * 11 Distinct Glossy Shaded Cosmic Orbs (Tier 0 -> Tier 10)
 * Radii progression carefully tuned for 352px inner container width.
 */
export const ORB_TIERS = Object.freeze([
  {
    tier: 0,
    id: 'stardust_berry',
    name: 'Stardust Berry',
    shortName: 'Berry',
    radius: 15,
    score: 2,
    dropWeight: 32,
    coreColor: '#ffd4e6',
    midColor: '#ff5294',
    edgeColor: '#9e134f',
    rimColor: '#ff9ec7',
    glowColor: 'rgba(255, 82, 148, 0.45)',
    detail: 'speckles',
    hasRing: false,
    ringColor: null,
  },
  {
    tier: 1,
    id: 'lunar_pearl',
    name: 'Lunar Pearl',
    shortName: 'Pearl',
    radius: 20,
    score: 6,
    dropWeight: 28,
    coreColor: '#ffffff',
    midColor: '#b8dcff',
    edgeColor: '#5679ab',
    rimColor: '#e4f4ff',
    glowColor: 'rgba(184, 220, 255, 0.45)',
    detail: 'craters',
    hasRing: false,
    ringColor: null,
  },
  {
    tier: 2,
    id: 'ember_mars',
    name: 'Ember Mars',
    shortName: 'Mars',
    radius: 26,
    score: 12,
    dropWeight: 21,
    coreColor: '#ffd6ad',
    midColor: '#ff703d',
    edgeColor: '#9e2511',
    rimColor: '#ffad7a',
    glowColor: 'rgba(255, 112, 61, 0.48)',
    detail: 'bands',
    hasRing: false,
    ringColor: null,
  },
  {
    tier: 3,
    id: 'jade_comet',
    name: 'Jade Comet',
    shortName: 'Jade',
    radius: 33,
    score: 20,
    dropWeight: 13,
    coreColor: '#d4ffef',
    midColor: '#29e8a4',
    edgeColor: '#097354',
    rimColor: '#8dffda',
    glowColor: 'rgba(41, 232, 164, 0.48)',
    detail: 'facets',
    hasRing: false,
    ringColor: null,
  },
  {
    tier: 4,
    id: 'aqua_neptune',
    name: 'Aqua Neptune',
    shortName: 'Neptune',
    radius: 41,
    score: 30,
    dropWeight: 6,
    coreColor: '#ccf6ff',
    midColor: '#2ec7ff',
    edgeColor: '#0b44a8',
    rimColor: '#8ce6ff',
    glowColor: 'rgba(46, 199, 255, 0.5)',
    detail: 'waves',
    hasRing: false,
    ringColor: null,
  },
  {
    tier: 5,
    id: 'golden_saturn',
    name: 'Golden Saturn',
    shortName: 'Saturn',
    radius: 50,
    score: 44,
    dropWeight: 0,
    coreColor: '#fff6c7',
    midColor: '#ffbe33',
    edgeColor: '#a65407',
    rimColor: '#ffe48a',
    glowColor: 'rgba(255, 190, 51, 0.55)',
    detail: 'saturn_bands',
    hasRing: true,
    ringColor: 'rgba(255, 224, 130, 0.85)',
  },
  {
    tier: 6,
    id: 'amethyst_nebula',
    name: 'Amethyst Nebula',
    shortName: 'Nebula',
    radius: 60,
    score: 62,
    dropWeight: 0,
    coreColor: '#f5dcff',
    midColor: '#b85cff',
    edgeColor: '#4c149e',
    rimColor: '#e2a8ff',
    glowColor: 'rgba(184, 92, 255, 0.56)',
    detail: 'swirl',
    hasRing: false,
    ringColor: null,
  },
  {
    tier: 7,
    id: 'crimson_nova',
    name: 'Crimson Nova',
    shortName: 'Nova',
    radius: 71,
    score: 86,
    dropWeight: 0,
    coreColor: '#ffd1df',
    midColor: '#ff2f67',
    edgeColor: '#7d082d',
    rimColor: '#ff8aae',
    glowColor: 'rgba(255, 47, 103, 0.6)',
    detail: 'corona',
    hasRing: false,
    ringColor: null,
  },
  {
    tier: 8,
    id: 'prism_pulsar',
    name: 'Prism Pulsar',
    shortName: 'Pulsar',
    radius: 82,
    score: 118,
    dropWeight: 0,
    coreColor: '#ffffff',
    midColor: '#5eeeff',
    edgeColor: '#5b38f5',
    rimColor: '#ff8cf0',
    glowColor: 'rgba(94, 238, 255, 0.62)',
    detail: 'prism',
    hasRing: true,
    ringColor: 'rgba(130, 245, 255, 0.82)',
  },
  {
    tier: 9,
    id: 'solar_crown',
    name: 'Solar Crown',
    shortName: 'Solar',
    radius: 95,
    score: 160,
    dropWeight: 0,
    coreColor: '#ffffff',
    midColor: '#ffe047',
    edgeColor: '#d93d04',
    rimColor: '#fff09c',
    glowColor: 'rgba(255, 212, 61, 0.68)',
    detail: 'flares',
    hasRing: false,
    ringColor: null,
  },
  {
    tier: 10,
    id: 'aether_supernova',
    name: 'Aether Supernova',
    shortName: 'Supernova',
    radius: 108,
    score: 250,
    dropWeight: 0,
    coreColor: '#ffffff',
    midColor: '#7af7ff',
    edgeColor: '#7c3aed',
    rimColor: '#fde047',
    glowColor: 'rgba(122, 247, 255, 0.78)',
    detail: 'supernova',
    hasRing: true,
    ringColor: 'rgba(253, 224, 71, 0.9)',
  },
]);

export const MAX_ORB_TIER = ORB_TIERS.length - 1; // 10
export const MAX_DROP_TIER = 4; // Orbs 0..4 can drop from top

/**
 * Unlockable Visual Themes — unlocked purely by reaching milestone tiers!
 */
export const VISUAL_THEMES = Object.freeze([
  {
    id: 'deep_nebula',
    name: 'Deep Nebula',
    unlockTier: 0,
    unlockLabel: 'Unlocked',
    bgTop: '#070b1f',
    bgBottom: '#130b2e',
    nebulaA: 'rgba(56, 189, 248, 0.16)',
    nebulaB: 'rgba(168, 85, 247, 0.18)',
    glassFill: 'rgba(10, 18, 44, 0.72)',
    glassBorder: 'rgba(94, 234, 255, 0.45)',
    glassGlow: 'rgba(56, 232, 255, 0.25)',
    guideColor: 'rgba(125, 249, 255, 0.55)',
    starTint: '#e0f2fe',
    accent: '#38e8ff',
  },
  {
    id: 'sakura_dawn',
    name: 'Sakura Dawn',
    unlockTier: 6,
    unlockLabel: 'Reach Tier 6 (Nebula)',
    bgTop: '#1c0b24',
    bgBottom: '#33122c',
    nebulaA: 'rgba(244, 114, 182, 0.22)',
    nebulaB: 'rgba(251, 191, 36, 0.14)',
    glassFill: 'rgba(32, 12, 36, 0.72)',
    glassBorder: 'rgba(249, 168, 212, 0.52)',
    glassGlow: 'rgba(244, 114, 182, 0.28)',
    guideColor: 'rgba(251, 207, 232, 0.6)',
    starTint: '#fce7f3',
    accent: '#f472b6',
  },
  {
    id: 'cyber_prism',
    name: 'Cyber Prism',
    unlockTier: 8,
    unlockLabel: 'Reach Tier 8 (Pulsar)',
    bgTop: '#04141c',
    bgBottom: '#0a0726',
    nebulaA: 'rgba(45, 212, 191, 0.2)',
    nebulaB: 'rgba(232, 121, 249, 0.2)',
    glassFill: 'rgba(6, 20, 34, 0.76)',
    glassBorder: 'rgba(45, 212, 191, 0.55)',
    glassGlow: 'rgba(45, 212, 191, 0.3)',
    guideColor: 'rgba(94, 234, 212, 0.65)',
    starTint: '#ccfbf1',
    accent: '#2dd4bf',
  },
  {
    id: 'solar_crown',
    name: 'Solar Crown',
    unlockTier: 9,
    unlockLabel: 'Reach Tier 9 (Solar)',
    bgTop: '#1c0d07',
    bgBottom: '#2d1122',
    nebulaA: 'rgba(251, 191, 36, 0.24)',
    nebulaB: 'rgba(244, 63, 94, 0.18)',
    glassFill: 'rgba(30, 14, 12, 0.74)',
    glassBorder: 'rgba(253, 224, 71, 0.56)',
    glassGlow: 'rgba(251, 191, 36, 0.32)',
    guideColor: 'rgba(254, 240, 138, 0.65)',
    starTint: '#fef9c3',
    accent: '#fde047',
  },
]);

export const THEME_MAP = Object.freeze(
  Object.fromEntries(VISUAL_THEMES.map((theme) => [theme.id, theme])),
);

export function getOrbDef(tier) {
  const clamped = Math.max(0, Math.min(MAX_ORB_TIER, tier | 0));
  return ORB_TIERS[clamped];
}

export function getThemeDef(themeId) {
  return THEME_MAP[themeId] || VISUAL_THEMES[0];
}

export function isThemeUnlocked(themeId, highestTier) {
  const theme = getThemeDef(themeId);
  return (highestTier | 0) >= theme.unlockTier;
}

/**
 * Deterministic PRNG (Mulberry32) for reproducible simulation & Daily Challenge.
 */
export function createSeededRng(seed) {
  let state = (seed >>> 0) || 0x9e3779b9;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Deterministic Daily High-Score Challenge metadata keyed by UTC date.
 */
export function getDailyChallengeInfo(date = new Date()) {
  const yyyy = date.getUTCFullYear();
  const mm = String(date.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(date.getUTCDate()).padStart(2, '0');
  const dateKey = `${yyyy}-${mm}-${dd}`;
  let hash = 2166136261;
  for (let i = 0; i < dateKey.length; i++) {
    hash ^= dateKey.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  const seed = hash >>> 0;
  const rng = createSeededRng(seed);
  const targetScore = 1200 + Math.floor(rng() * 6) * 250; // 1200..2450
  const targetTier = rng() > 0.45 ? 7 : 6; // Tier 6 Nebula or Tier 7 Nova
  return {
    dateKey,
    seed,
    targetScore,
    targetTier,
    targetTierName: getOrbDef(targetTier).name,
  };
}
