/**
 * Cosmic Drop: Orbital Merge — Main Browser Controller
 * Wires sub-stepped 2D physics engine, DPR-capped Canvas 2D renderer, WebAudio SFX/BGM,
 * CrazyGames SDK v3 / Telegram + Adsgram bridge, 1-finger touch + mouse + keyboard controls,
 * Evolution Wheel, Unlockable Themes, and Settings/Continue overlays (strict DOM textContent APIs).
 */

import { SoundEngine } from './audio.js';
import { ORB_TIERS, VISUAL_THEMES, getOrbDef, isThemeUnlocked } from './orbs.js';
import { CosmicMergeEngine } from './physics.js';
import { CosmicRenderer, renderMiniOrbCanvas } from './renderer.js';
import { MIN_AD_MERGES, MIN_AD_SCORE, SDKBridge } from './sdk-bridge.js';

const $ = (id) => document.getElementById(id);

const canvas = $('game-canvas');
const renderer = new CosmicRenderer(canvas);
const sound = new SoundEngine();

let toastTimer = null;
let bannerHideTimer = null;
let settingsOpenedFromMenu = false;
let lastRenderedNextTier = -1;
let lastRenderedEvoHash = '';

const sdk = new SDKBridge({
  onAdPause: () => {
    sound.setAdPaused(true);
    keys.clear();
    pointerState.active = false;
    pointerState.id = null;
    if (engine.state === 'playing') engine.pause();
  },
  onAdResume: () => {
    sound.setAdPaused(false);
  },
  onMuteChanged: (isMuted) => {
    // STRICT CrazyGames rule: never overwrite saved cloud profile; sdkMuted takes strict priority!
    sound.setSdkMuted(isMuted);
    syncSettingsButtons();
  },
});

const engine = new CosmicMergeEngine({
  sdk,
  callbacks: {
    onSound: (name, arg1, arg2) => {
      if (name === 'drop') sound.playDrop(arg1 || 0);
      else if (name === 'bounce') sound.playBounce(arg1 || 0.35);
      else if (name === 'merge') sound.playMerge(arg1 || 1, arg2 || 1);
      else if (name === 'discovery') sound.playDiscovery(arg1 || 5);
      else if (name === 'shake') sound.playShake();
      else if (name === 'zap') sound.playLaserZap();
      else if (name === 'clear') sound.playClear();
      else if (name === 'danger') sound.playDangerPulse();
      else if (name === 'gameover') sound.playGameOver();
      else if (name === 'ui') sound.playUiClick();
    },
    onStateChange: (state) => onEngineStateChange(state),
    onBanner: (text) => showBanner(text),
    onHappytime: () => sdk.happytime(),
    onHaptic: (kind) => sdk.haptic(kind),
    onProfileChange: () => {
      renderThemePickers();
      renderEvolutionViews();
      syncMenuStats();
    },
  },
});

function unlockAudioOnce() {
  if (!sound.unlocked) {
    sound.unlock();
    sound.setMuted(engine.profile.settings.muted);
    sound.setBgmEnabled(engine.profile.settings.bgm);
    if (engine.profile.settings.bgm) sound.startBgm();
  }
}

function showToast(msg) {
  const el = $('toast');
  el.textContent = msg;
  el.classList.remove('hidden');
  if (toastTimer) clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.add('hidden'), 2200);
}

function showBanner(msg) {
  const el = $('banner');
  el.textContent = msg;
  el.classList.remove('hidden');
  if (bannerHideTimer) clearTimeout(bannerHideTimer);
  bannerHideTimer = setTimeout(() => el.classList.add('hidden'), 2600);
}

// === INPUT HANDLING (1-Finger Touch Drag-Release + Mouse + Keyboard) ===
const keys = new Set();
const pointerState = { active: false, id: null };

window.addEventListener('resize', () => renderer.resize());
window.addEventListener('orientationchange', () => setTimeout(() => renderer.resize(), 80));
if (window.visualViewport) {
  window.visualViewport.addEventListener('resize', () => renderer.resize());
}

function pauseWithOverlaySilently() {
  if (sdk.adInProgress || engine.state !== 'playing') return;
  settingsOpenedFromMenu = false;
  engine.pause();
  syncSettingsButtons();
  renderThemePickers();
  $('settings-overlay').classList.remove('hidden');
}

document.addEventListener('visibilitychange', () => {
  const hidden = document.hidden;
  sound.setTabHidden(hidden);
  if (hidden) {
    pauseWithOverlaySilently();
  }
});

window.addEventListener('blur', () => {
  keys.clear();
  pointerState.active = false;
  pointerState.id = null;
  pauseWithOverlaySilently();
});

window.addEventListener('keydown', (ev) => {
  if (sdk.adInProgress) return;
  unlockAudioOnce();
  const code = ev.code;
  if (['ArrowLeft', 'ArrowRight', 'Space'].includes(code)) {
    ev.preventDefault();
  }
  keys.add(code);

  if (code === 'Escape' || code === 'KeyP') {
    if (!$('settings-overlay').classList.contains('hidden')) {
      closeSettings();
    } else if (engine.state === 'playing') {
      openSettings();
    } else if (engine.state === 'paused') {
      engine.resume();
    }
  } else if (code === 'Space' && engine.state === 'playing') {
    engine.dropCurrentOrb();
    updateLiveHud();
  }
});

window.addEventListener('keyup', (ev) => {
  keys.delete(ev.code);
});

canvas.addEventListener('pointerdown', (ev) => {
  if (sdk.adInProgress) return;
  unlockAudioOnce();
  if (engine.state !== 'playing') return;
  pointerState.active = true;
  pointerState.id = ev.pointerId;
  engine.setAimX(renderer.clientXToWorldX(ev.clientX));
  try {
    canvas.setPointerCapture(ev.pointerId);
  } catch {
    // Safe ignore
  }
});

canvas.addEventListener('pointermove', (ev) => {
  if (sdk.adInProgress) return;
  if (engine.state !== 'playing') return;
  if (ev.pointerType === 'mouse' || (pointerState.active && ev.pointerId === pointerState.id)) {
    engine.setAimX(renderer.clientXToWorldX(ev.clientX));
  }
});

canvas.addEventListener('pointerup', (ev) => {
  if (sdk.adInProgress) return;
  if (!pointerState.active || ev.pointerId !== pointerState.id) return;
  pointerState.active = false;
  pointerState.id = null;
  if (engine.state === 'playing') {
    const x = renderer.clientXToWorldX(ev.clientX);
    engine.dropCurrentOrb(x);
    updateLiveHud();
  }
});

canvas.addEventListener('pointercancel', (ev) => {
  if (pointerState.id === ev.pointerId) {
    pointerState.active = false;
    pointerState.id = null;
  }
});

// === UI RENDERERS (Strict textContent & DOM element APIs) ===

function syncSettingsButtons() {
  const sfxBtn = $('btn-toggle-sfx');
  const bgmBtn = $('btn-toggle-bgm');
  const motionBtn = $('btn-toggle-motion');
  const mAudio = $('m-btn-audio');
  const dAudio = $('d-btn-audio');

  const effectivelyMuted = sound.isEffectivelyMuted();
  const audioIcon = effectivelyMuted ? '🔇' : '🔊';
  mAudio.textContent = audioIcon;
  dAudio.textContent = audioIcon;

  if (sound.sdkMuted) {
    sfxBtn.textContent = 'MUTED (PORTAL)';
    sfxBtn.disabled = true;
  } else {
    sfxBtn.disabled = false;
    sfxBtn.textContent = engine.profile.settings.muted ? 'OFF' : 'ON';
  }
  bgmBtn.textContent = engine.profile.settings.bgm ? 'ON' : 'OFF';
  motionBtn.textContent = engine.profile.settings.reduceMotion ? 'ON' : 'OFF';
}

function syncMenuStats() {
  const daily = engine.dailyInfo;
  $('menu-best').textContent = engine.profile.bestScore.toLocaleString();
  $('menu-discovered').textContent = `${engine.profile.discoveredTiers.length} / ${ORB_TIERS.length}`;
  $('menu-daily-goal').textContent = `Reach ${daily.targetScore.toLocaleString()} pts or ${daily.targetTierName}`;
  $('d-daily-desc').textContent = `Goal: ${daily.targetScore.toLocaleString()} pts or ${daily.targetTierName}`;
  $('d-daily-status').textContent = engine.profile.dailyBest.completed ? 'CLEARED ✓' : 'ACTIVE';
}

function renderEvolutionViews() {
  const hash = `${engine.profile.discoveredTiers.join(',')}|${engine.runHighestTier}`;
  if (hash === lastRenderedEvoHash) return;
  lastRenderedEvoHash = hash;

  const discoveredSet = new Set(engine.profile.discoveredTiers);
  $('d-discovered-count').textContent = `${discoveredSet.size} / ${ORB_TIERS.length}`;

  // Mobile compact evolution strip (11 orbs)
  const strip = $('evo-strip');
  strip.textContent = '';
  for (const def of ORB_TIERS) {
    const cell = document.createElement('div');
    cell.className = 'evo-dot' + (def.tier === engine.runHighestTier ? ' active' : '');
    const c = document.createElement('canvas');
    c.width = 24;
    c.height = 24;
    c.title = discoveredSet.has(def.tier) ? def.name : 'Undiscovered Planet';
    cell.appendChild(c);
    strip.appendChild(cell);
    renderMiniOrbCanvas(c, def.tier, !discoveredSet.has(def.tier));
  }

  // Desktop Evolution Wheel list
  const grid = $('d-evo-grid');
  grid.textContent = '';
  for (const def of ORB_TIERS) {
    const unlocked = discoveredSet.has(def.tier);
    const item = document.createElement('div');
    item.className = 'evo-item'
      + (unlocked ? ' discovered' : '')
      + (def.tier === engine.runHighestTier ? ' highest-now' : '');

    const c = document.createElement('canvas');
    c.width = 30;
    c.height = 30;
    c.style.width = '30px';
    c.style.height = '30px';
    c.style.flexShrink = '0';

    const meta = document.createElement('div');
    meta.className = 'evo-meta';
    const name = document.createElement('span');
    name.className = 'evo-name';
    name.textContent = unlocked ? def.shortName : '???';
    const pts = document.createElement('span');
    pts.className = 'evo-pts';
    pts.textContent = unlocked ? `+${def.score} pts` : `Tier ${def.tier}`;
    meta.append(name, pts);

    item.append(c, meta);
    grid.appendChild(item);
    renderMiniOrbCanvas(c, def.tier, !unlocked);
  }
}

function renderThemePickers() {
  const containers = [$('d-theme-list'), $('modal-theme-list')];
  for (const wrap of containers) {
    wrap.textContent = '';
    for (const theme of VISUAL_THEMES) {
      const unlocked = isThemeUnlocked(theme.id, engine.profile.highestTier);
      const active = engine.profile.selectedTheme === theme.id;
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'theme-btn' + (active ? ' active' : '');
      btn.disabled = !unlocked;

      const label = document.createElement('span');
      label.textContent = active ? `★ ${theme.name}` : theme.name;
      const sub = document.createElement('span');
      sub.className = 'theme-sub';
      sub.textContent = unlocked ? (active ? 'Active' : 'Select') : theme.unlockLabel;

      btn.append(label, sub);
      btn.addEventListener('click', () => {
        if (sdk.adInProgress) return;
        unlockAudioOnce();
        engine.setTheme(theme.id);
      });
      wrap.appendChild(btn);
    }
  }
}

function syncToolButtons() {
  const eligible = engine.canOfferAds();
  const adTag = sdk.isDemoAdMode() ? 'DEMO +1' : 'AD +1';

  const applyToolState = (toolId, btns, badges) => {
    const count = engine.charges[toolId];
    for (let i = 0; i < btns.length; i++) {
      const btn = btns[i];
      const badge = badges[i];
      if (count > 0) {
        badge.textContent = `${count} FREE`;
        btn.classList.remove('refill-ready');
        btn.disabled = false;
      } else if (eligible) {
        badge.textContent = adTag;
        btn.classList.add('refill-ready');
        btn.disabled = false;
      } else {
        badge.textContent = `${MIN_AD_SCORE}pt/${MIN_AD_MERGES}m`;
        btn.classList.remove('refill-ready');
        btn.disabled = true;
      }
    }
  };

  applyToolState('shake', [$('m-tool-shake'), $('d-tool-shake')], [$('m-shake-badge'), $('d-shake-badge')]);
  applyToolState('zap', [$('m-tool-zap'), $('d-tool-zap')], [$('m-zap-badge'), $('d-zap-badge')]);
  applyToolState('clear', [$('m-tool-clear'), $('d-tool-clear')], [$('m-clear-badge'), $('d-clear-badge')]);
}

function updateLiveHud() {
  const scoreStr = engine.score.toLocaleString();
  const bestStr = engine.profile.bestScore.toLocaleString();
  $('m-score').textContent = scoreStr;
  $('m-best').textContent = bestStr;
  $('d-score').textContent = scoreStr;
  $('d-best').textContent = bestStr;

  if (engine.nextTier !== lastRenderedNextTier) {
    lastRenderedNextTier = engine.nextTier;
    $('d-next-name').textContent = getOrbDef(engine.nextTier).name;
    renderMiniOrbCanvas($('m-next-canvas'), engine.nextTier, false);
    renderMiniOrbCanvas($('d-next-canvas'), engine.nextTier, false);
  }

  $('first-drop-hint').classList.toggle('hidden', engine.state !== 'playing' || engine.hasDroppedOnce);
  renderEvolutionViews();
  syncToolButtons();
}

function renderGameOverModal() {
  $('go-title').textContent = engine.isNewBestThisRun ? 'NEW HIGH SCORE!' : 'ORBIT OVERFLOW';
  $('go-score').textContent = engine.score.toLocaleString();
  $('go-best').textContent = engine.profile.bestScore.toLocaleString();
  $('go-merges').textContent = String(engine.merges);
  $('go-highest').textContent = getOrbDef(engine.runHighestTier).shortName;

  const btn = $('btn-continue-clear');
  if (engine.charges.clear > 0) {
    btn.classList.remove('hidden');
    btn.disabled = false;
    btn.textContent = '✨ EMERGENCY CLEAR (FREE)';
  } else if (engine.canOfferAds()) {
    btn.classList.remove('hidden');
    btn.disabled = false;
    btn.textContent = sdk.isDemoAdMode()
      ? '✨ CLEAR TOP 35% (DEMO CONTINUE)'
      : '✨ WATCH AD: CLEAR TOP 35% & CONTINUE';
  } else {
    btn.classList.add('hidden');
  }
}

function onEngineStateChange(state) {
  $('menu-overlay').classList.toggle('hidden', state !== 'menu');
  $('gameover-overlay').classList.toggle('hidden', state !== 'gameover');
  if (state !== 'paused' && !settingsOpenedFromMenu) {
    $('settings-overlay').classList.add('hidden');
  }
  if (state === 'gameover') {
    renderGameOverModal();
  }
  updateLiveHud();
}

function openSettings() {
  if (sdk.adInProgress) return;
  unlockAudioOnce();
  sound.playUiClick();
  if (engine.state === 'playing') {
    settingsOpenedFromMenu = false;
    engine.pause();
  } else if (engine.state === 'menu') {
    settingsOpenedFromMenu = true;
  }
  syncSettingsButtons();
  renderThemePickers();
  $('settings-overlay').classList.remove('hidden');
}

function closeSettings() {
  if (sdk.adInProgress) return;
  sound.playUiClick();
  $('settings-overlay').classList.add('hidden');
  if (settingsOpenedFromMenu) {
    settingsOpenedFromMenu = false;
  } else if (engine.state === 'paused') {
    engine.resume();
  }
}

async function handleToolActivation(toolId) {
  if (sdk.adInProgress) return;
  unlockAudioOnce();
  if (engine.state !== 'playing') return;

  // If charge exists, use immediately!
  if (engine.charges[toolId] > 0) {
    const res = toolId === 'shake'
      ? engine.useGravityShake(true)
      : toolId === 'zap'
        ? engine.useLaserZap(true)
        : engine.useEmergencyClear(true);
    if (!res.ok) {
      if (res.reason === 'no_small_orbs') showToast('No Tier 0–1 clutter orbs to zap!');
      else if (res.reason === 'empty_board') showToast('Drop some planets first!');
    }
    updateLiveHud();
    return;
  }

  // Otherwise refill via Rewarded Ad if Retention Guard allows
  if (!engine.canOfferAds()) {
    showToast(`Refill unlocks at ${MIN_AD_SCORE} pts or ${MIN_AD_MERGES} merges`);
    return;
  }

  // Pre-check board state so player never watches a rewarded ad on an inapplicable board
  if (toolId === 'zap' && !engine.orbs.some((o) => o.tier <= 1)) {
    showToast('No Tier 0–1 clutter orbs to zap!');
    return;
  }
  if ((toolId === 'shake' || toolId === 'clear') && engine.orbs.length === 0) {
    showToast('Drop some planets first!');
    return;
  }

  const res = await sdk.requestRewardedAd(`refill_${toolId}`, engine.score, engine.merges);
  if (res.rewarded) {
    engine.grantToolRefill(toolId);
    if (engine.state === 'paused') engine.resume();
    if (toolId === 'shake') engine.useGravityShake(true);
    else if (toolId === 'zap') engine.useLaserZap(true);
    else engine.useEmergencyClear(true);
    if (document.hidden && engine.state === 'playing') {
      pauseWithOverlaySilently();
    }
    updateLiveHud();
  } else {
    if (document.hidden) {
      if (engine.state === 'paused') $('settings-overlay').classList.remove('hidden');
    } else if (engine.state === 'paused') {
      engine.resume();
    }
    showToast('Rewarded refill unavailable right now.');
  }
}

// === BUTTON BINDINGS (All guarded with sdk.initialized & sdk.adInProgress) ===

$('btn-play').addEventListener('click', () => {
  if (!sdk.initialized || sdk.adInProgress) return;
  unlockAudioOnce();
  sound.playUiClick();
  engine.startRun({ dailyMode: false });
});

$('btn-daily-play').addEventListener('click', () => {
  if (!sdk.initialized || sdk.adInProgress) return;
  unlockAudioOnce();
  sound.playUiClick();
  engine.startRun({ dailyMode: true });
  showBanner(`DAILY SEED ${engine.dailyInfo.dateKey}`);
});

function toggleQuickAudio() {
  if (sdk.adInProgress) return;
  unlockAudioOnce();
  if (sound.sdkMuted) {
    showToast('Audio muted by game portal');
    return;
  }
  const nextMuted = !engine.profile.settings.muted;
  engine.updateSettings({ muted: nextMuted });
  sound.setMuted(nextMuted);
  if (!nextMuted) sound.playUiClick();
  syncSettingsButtons();
}

$('m-btn-audio').addEventListener('click', toggleQuickAudio);
$('d-btn-audio').addEventListener('click', toggleQuickAudio);
$('m-btn-settings').addEventListener('click', openSettings);
$('d-btn-settings').addEventListener('click', openSettings);
$('btn-resume').addEventListener('click', closeSettings);

$('btn-restart-from-pause').addEventListener('click', () => {
  if (sdk.adInProgress) return;
  unlockAudioOnce();
  sound.playUiClick();
  settingsOpenedFromMenu = false;
  $('settings-overlay').classList.add('hidden');
  engine.startRun({ dailyMode: false });
});

$('btn-toggle-sfx').addEventListener('click', toggleQuickAudio);

$('btn-toggle-bgm').addEventListener('click', () => {
  if (sdk.adInProgress) return;
  unlockAudioOnce();
  const nextBgm = !engine.profile.settings.bgm;
  engine.updateSettings({ bgm: nextBgm });
  sound.setBgmEnabled(nextBgm);
  sound.playUiClick();
  syncSettingsButtons();
});

$('btn-toggle-motion').addEventListener('click', () => {
  if (sdk.adInProgress) return;
  unlockAudioOnce();
  const nextMotion = !engine.profile.settings.reduceMotion;
  engine.updateSettings({ reduceMotion: nextMotion });
  sound.playUiClick();
  syncSettingsButtons();
});

$('m-tool-shake').addEventListener('click', () => handleToolActivation('shake'));
$('d-tool-shake').addEventListener('click', () => handleToolActivation('shake'));
$('m-tool-zap').addEventListener('click', () => handleToolActivation('zap'));
$('d-tool-zap').addEventListener('click', () => handleToolActivation('zap'));
$('m-tool-clear').addEventListener('click', () => handleToolActivation('clear'));
$('d-tool-clear').addEventListener('click', () => handleToolActivation('clear'));

$('btn-continue-clear').addEventListener('click', async () => {
  if (sdk.adInProgress) return;
  unlockAudioOnce();
  const btn = $('btn-continue-clear');
  const playAgainBtn = $('btn-play-again');
  const menuBtn = $('btn-back-menu');
  btn.disabled = true;
  playAgainBtn.disabled = true;
  menuBtn.disabled = true;

  try {
    if (engine.charges.clear > 0) {
      engine.useEmergencyClear(true);
    } else if (engine.canOfferAds()) {
      const res = await sdk.requestRewardedAd('emergency_continue', engine.score, engine.merges);
      if (res.rewarded) {
        engine.grantToolRefill('clear');
        engine.useEmergencyClear(true);
      } else {
        showToast('Ad unavailable — try again or start fresh.');
      }
    }
  } finally {
    btn.disabled = false;
    playAgainBtn.disabled = false;
    menuBtn.disabled = false;
    updateLiveHud();
  }
});

$('btn-play-again').addEventListener('click', async () => {
  if (sdk.adInProgress) return;
  unlockAudioOnce();
  sound.playUiClick();
  const playBtn = $('btn-play-again');
  const menuBtn = $('btn-back-menu');
  const contBtn = $('btn-continue-clear');
  playBtn.disabled = true;
  menuBtn.disabled = true;
  contBtn.disabled = true;
  try {
    await sdk.requestMidgameAd(engine.score, engine.merges);
    engine.startRun({ dailyMode: false });
  } finally {
    playBtn.disabled = false;
    menuBtn.disabled = false;
    contBtn.disabled = false;
  }
});

$('btn-back-menu').addEventListener('click', () => {
  if (sdk.adInProgress) return;
  sound.playUiClick();
  engine.setState('menu');
});

// === BOOTSTRAP & 60FPS LOOP (Strict CrazyGames Lifecycle Order) ===

async function boot() {
  // 1. Initialize SDK FIRST so cgSdk.data and settings listeners are ready before loading profile
  const platform = await sdk.init();
  // 2. Signal loading start -> load profile -> apply audio prefs -> signal loading stop
  sdk.loadingStart();
  engine.loadProfile();
  sound.setMuted(engine.profile.settings.muted);
  sound.setBgmEnabled(engine.profile.settings.bgm);
  syncSettingsButtons();
  syncMenuStats();
  renderThemePickers();
  renderEvolutionViews();
  updateLiveHud();

  const badgeLabels = {
    crazygames: 'CRAZYGAMES EDITION',
    telegram: 'TELEGRAM MINI APP',
    standalone: 'ORBITAL MERGE',
  };
  $('platform-badge').textContent = badgeLabels[platform] || 'ORBITAL MERGE';
  renderer.resize();
  sdk.loadingStop();
  $('btn-play').disabled = false;
  $('btn-daily-play').disabled = false;

  let lastTs = performance.now();
  function frame(ts) {
    const dt = Math.min(0.05, Math.max(0, (ts - lastTs) / 1000));
    lastTs = ts;

    if (engine.state === 'playing' && !sdk.adInProgress) {
      let aimVel = 0;
      if (keys.has('ArrowLeft') || keys.has('KeyA')) aimVel -= 260;
      if (keys.has('ArrowRight') || keys.has('KeyD')) aimVel += 260;
      if (aimVel !== 0) engine.moveAimBy(aimVel * dt);
      engine.step(dt);
      updateLiveHud();
    } else {
      engine.step(dt * 0.25);
    }

    renderer.render(engine);
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
}

boot();
