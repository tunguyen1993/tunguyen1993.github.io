/**
 * Aether Core: Orbital Survivor — Main Browser Controller
 * Wires Engine, DPR Canvas Renderer, WebAudio SFX/BGM, SDK Bridge,
 * Dual Keyboard + Touch/Mouse Virtual Joystick controls, Hangar Shop & Daily Missions.
 */

import { SoundEngine } from './audio.js';
import { AetherEngine } from './engine.js';
import { AetherRenderer } from './renderer.js';
import { SDKBridge } from './sdk-bridge.js';
import { META_UPGRADES, UPGRADE_MAP, getMetaUpgradeCost } from './upgrades.js';

const $ = (id) => document.getElementById(id);

const canvas = $('game-canvas');
const renderer = new AetherRenderer(canvas);
const sound = new SoundEngine();

const sdk = new SDKBridge({
  onAdPause: () => {
    sound.setAdPaused(true);
    if (engine.state === 'playing') engine.pause();
  },
  onAdResume: () => {
    sound.setAdPaused(false);
  },
  onMuteChanged: (isMuted) => {
    sound.setSdkMuted(isMuted);
    syncSettingsButtons();
  },
});

const soundDispatch = {
  shoot_pulse: () => sound.playShoot('pulse'),
  shoot_rail: () => sound.playShoot('rail'),
  shoot_arc: () => sound.playShoot('arc'),
  shoot_missile: () => sound.playShoot('missile'),
  shoot_cryo: () => sound.playShoot('cryo'),
  shoot_flak: () => sound.playShoot('flak'),
  shoot_lance: () => sound.playShoot('lance'),
  shoot_drone: () => sound.playShoot('drone'),
  hit: () => sound.playHit(false),
  crit: () => sound.playHit(true),
  pop: () => sound.playEnemyPop(false),
  elite_pop: () => sound.playEnemyPop(true),
  shield: () => sound.playShieldBreak(),
  dash: () => sound.playDash(),
  player_hit: () => sound.playPlayerHit(),
  level_up: () => sound.playLevelUp(),
  chest: () => sound.playChest(),
  boss_warn: () => sound.playBossWarning(),
  boss_kill: () => sound.playBossDefeat(),
  revive: () => sound.playRevive(),
  ui: () => sound.playUiClick(),
};

const engine = new AetherEngine({
  sdk,
  callbacks: {
    onSound: (name, arg) => {
      if (name === 'xp') sound.playXpPickup(arg || 1);
      else if (soundDispatch[name]) soundDispatch[name]();
    },
    onStateChange: (state) => onEngineStateChange(state),
    onBanner: (text) => showBanner(text),
    onHappytime: () => sdk.happytime(),
    onHaptic: (kind) => sdk.haptic(kind),
    onProfileChange: () => renderMenuStats(),
  },
});

// === INPUT STATE (KEYBOARD + VIRTUAL JOYSTICK) ===
const keys = new Set();
const pointerJoy = { active: false, id: null, ox: 0, oy: 0, vx: 0, vy: 0 };
let settingsOpenedFromMenu = false;

function unlockAudioOnce() {
  if (!sound.unlocked) {
    sound.unlock();
    sound.setMuted(engine.profile.settings.muted);
    sound.setBgmEnabled(engine.profile.settings.bgm);
    if (engine.profile.settings.bgm) sound.startBgm();
  }
}

window.addEventListener('resize', () => renderer.resize());
window.addEventListener('orientationchange', () => setTimeout(() => renderer.resize(), 80));
if (window.visualViewport) {
  window.visualViewport.addEventListener('resize', () => renderer.resize());
}

document.addEventListener('visibilitychange', () => {
  const hidden = document.hidden;
  sound.setTabHidden(hidden);
  if (hidden && engine.state === 'playing') {
    engine.pause();
  }
});

window.addEventListener('blur', () => {
  keys.clear();
  releaseJoystick();
  if (engine.state === 'playing') engine.pause();
});

window.addEventListener('keydown', (ev) => {
  if (sdk.adInProgress) return;
  unlockAudioOnce();
  const code = ev.code;
  if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(code)) {
    ev.preventDefault();
  }
  keys.add(code);

  if (code === 'Escape' && settingsOpenedFromMenu && engine.state === 'menu') {
    settingsOpenedFromMenu = false;
    $('pause-overlay').classList.add('hidden');
  } else if (code === 'Space' && engine.state === 'playing') {
    engine.setInput(computeMoveX(), computeMoveY(), true);
  } else if ((code === 'Escape' || code === 'KeyP') && (engine.state === 'playing' || engine.state === 'paused')) {
    if (engine.state === 'playing') engine.pause();
    else engine.resume();
  } else if (engine.state === 'levelup') {
    if (code === 'Digit1' && engine.draftChoices[0]) engine.selectUpgrade(engine.draftChoices[0].id);
    if (code === 'Digit2' && engine.draftChoices[1]) engine.selectUpgrade(engine.draftChoices[1].id);
    if (code === 'Digit3' && engine.draftChoices[2]) engine.selectUpgrade(engine.draftChoices[2].id);
  }
});

window.addEventListener('keyup', (ev) => {
  keys.delete(ev.code);
});

canvas.addEventListener('pointerdown', (ev) => {
  if (sdk.adInProgress) return;
  unlockAudioOnce();
  if (engine.state !== 'playing' || pointerJoy.active) return;
  pointerJoy.active = true;
  pointerJoy.id = ev.pointerId;
  pointerJoy.ox = ev.clientX;
  pointerJoy.oy = ev.clientY;
  pointerJoy.vx = 0;
  pointerJoy.vy = 0;
  try {
    canvas.setPointerCapture(ev.pointerId);
  } catch {
    // Ignore unsupported pointer capture environments
  }
  renderer.setJoystickVisual(true, ev.clientX, ev.clientY, ev.clientX, ev.clientY);
});

canvas.addEventListener('pointermove', (ev) => {
  if (!pointerJoy.active || ev.pointerId !== pointerJoy.id) return;
  const maxR = 54;
  const dx = ev.clientX - pointerJoy.ox;
  const dy = ev.clientY - pointerJoy.oy;
  const d = Math.hypot(dx, dy);
  const clamped = Math.min(maxR, d);
  const nx = d > 1 ? dx / d : 0;
  const ny = d > 1 ? dy / d : 0;
  pointerJoy.vx = (nx * clamped) / maxR;
  pointerJoy.vy = (ny * clamped) / maxR;
  renderer.setJoystickVisual(true, pointerJoy.ox, pointerJoy.oy, pointerJoy.ox + nx * clamped, pointerJoy.oy + ny * clamped);
});

function releaseJoystick(ev) {
  if (!pointerJoy.active || (ev && ev.pointerId !== pointerJoy.id)) return;
  pointerJoy.active = false;
  pointerJoy.id = null;
  pointerJoy.vx = 0;
  pointerJoy.vy = 0;
  renderer.setJoystickVisual(false);
}
canvas.addEventListener('pointerup', releaseJoystick);
canvas.addEventListener('pointercancel', releaseJoystick);

function computeMoveX() {
  let x = 0;
  if (keys.has('KeyA') || keys.has('ArrowLeft')) x -= 1;
  if (keys.has('KeyD') || keys.has('ArrowRight')) x += 1;
  if (x === 0 && pointerJoy.active) x = pointerJoy.vx;
  return x;
}

function computeMoveY() {
  let y = 0;
  if (keys.has('KeyW') || keys.has('ArrowUp')) y -= 1;
  if (keys.has('KeyS') || keys.has('ArrowDown')) y += 1;
  if (y === 0 && pointerJoy.active) y = pointerJoy.vy;
  return y;
}

// === UI RENDERING ===

function showBanner(text) {
  const el = $('banner');
  el.textContent = text;
  el.classList.remove('hidden');
}

function renderMenuStats() {
  $('menu-shards').textContent = `◆ ${engine.profile.shards}`;
  $('menu-best-wave').textContent = String(engine.profile.bestWave);
  $('menu-best-score').textContent = engine.profile.bestScore.toLocaleString();
  renderHangarGrid();
  renderDailyMissions();
}

function renderHangarGrid() {
  const grid = $('hangar-grid');
  grid.textContent = '';
  for (const def of META_UPGRADES) {
    const rank = engine.profile.metaRanks[def.id] || 0;
    const cost = getMetaUpgradeCost(def.id, rank);

    const card = document.createElement('div');
    card.className = 'meta-card';

    const head = document.createElement('div');
    head.className = 'meta-head';
    const title = document.createElement('span');
    title.textContent = `${def.icon} ${def.name}`;
    const rk = document.createElement('span');
    rk.style.color = '#38e8ff';
    rk.textContent = `${rank}/${def.maxRank}`;
    head.append(title, rk);

    const eff = document.createElement('div');
    eff.className = 'meta-eff';
    eff.textContent = rank > 0 ? def.effectLabel(rank) : `Next: ${def.effectLabel(1)}`;

    const btn = document.createElement('button');
    btn.className = 'btn btn-sm ' + (cost !== null && engine.profile.shards >= cost ? 'btn-primary' : 'btn-ghost');
    if (cost === null) {
      btn.textContent = 'MAXED';
      btn.disabled = true;
    } else {
      btn.textContent = `UPGRADE ◆ ${cost}`;
      btn.disabled = engine.profile.shards < cost;
      btn.addEventListener('click', () => {
        unlockAudioOnce();
        engine.buyMetaUpgrade(def.id);
      });
    }

    card.append(head, eff, btn);
    grid.appendChild(card);
  }
}

function renderDailyMissions() {
  const wrap = $('missions-list');
  wrap.textContent = '';
  const list = engine.getDailyMissionStatuses();
  let claimableCount = 0;

  for (const m of list) {
    if (m.completed && !m.claimed) claimableCount++;
    const row = document.createElement('div');
    row.className = 'mission-row';

    const info = document.createElement('div');
    const t = document.createElement('div');
    t.className = 'mission-title';
    t.textContent = m.title;
    const p = document.createElement('div');
    p.className = 'mission-prog';
    p.textContent = `Progress: ${m.current} / ${m.target} • Reward ◆ ${m.reward}`;
    info.append(t, p);

    const btn = document.createElement('button');
    btn.className = 'btn btn-sm ' + (m.completed && !m.claimed ? 'btn-gold' : 'btn-ghost');
    if (m.claimed) {
      btn.textContent = 'CLAIMED';
      btn.disabled = true;
    } else if (m.completed) {
      btn.textContent = `CLAIM ◆${m.reward}`;
      btn.addEventListener('click', () => {
        unlockAudioOnce();
        engine.claimDailyMission(m.id);
      });
    } else {
      btn.textContent = `${Math.floor((m.current / m.target) * 100)}%`;
      btn.disabled = true;
    }

    row.append(info, btn);
    wrap.appendChild(row);
  }

  $('tab-missions').textContent = claimableCount > 0 ? `DAILY MISSIONS (${claimableCount}!)` : 'DAILY MISSIONS';
}

function renderDraftModal() {
  const grid = $('draft-grid');
  grid.textContent = '';
  $('draft-title').textContent = `LEVEL ${engine.player.level} — CHOOSE MODULE`;

  engine.draftChoices.forEach((choice, idx) => {
    const card = document.createElement('button');
    card.className = `draft-card ${choice.kind}`;

    const top = document.createElement('div');
    top.className = 'draft-top';
    const icon = document.createElement('div');
    icon.className = 'draft-icon';
    icon.style.color = choice.color;
    icon.textContent = choice.glyph;
    const badge = document.createElement('span');
    badge.className = `draft-badge ${choice.kind}`;
    badge.textContent = choice.kind === 'evolution' ? '★ EVOLUTION' : choice.kind.toUpperCase();
    top.append(icon, badge);

    const name = document.createElement('div');
    name.className = 'draft-name';
    name.style.color = choice.kind === 'evolution' ? '#fde047' : '#f8fafc';
    name.textContent = `[${idx + 1}] ${choice.name}`;

    const desc = document.createElement('div');
    desc.className = 'draft-desc';
    desc.textContent = choice.description;

    const lvl = document.createElement('div');
    lvl.className = 'draft-lvl';
    lvl.textContent = choice.kind === 'bonus'
      ? 'Instant Overdrive Bonus'
      : choice.currentLevel === 0
        ? `NEW → LV 1 / ${choice.maxLevel}`
        : `LV ${choice.currentLevel} → LV ${choice.nextLevel} / ${choice.maxLevel}`;

    card.append(top, name, desc, lvl);
    card.addEventListener('click', () => {
      if (sdk.adInProgress) return;
      unlockAudioOnce();
      engine.selectUpgrade(choice.id);
    });
    grid.appendChild(card);
  });

  const canReroll = engine.canRerollDraft();
  $('draft-reroll-wrap').classList.toggle('hidden', !canReroll);
  if (canReroll) {
    const btn = $('btn-reroll');
    btn.disabled = false;
    btn.textContent = '';
    btn.append(document.createTextNode('↻ REROLL CARDS (BOOSTED) '));
    if (sdk.isDemoAdMode()) {
      const tag = document.createElement('span');
      tag.className = 'demo-tag';
      tag.textContent = 'DEMO PREVIEW';
      btn.appendChild(tag);
    }
  }
}

function renderGameOverModal() {
  $('go-wave').textContent = String(engine.wave);
  $('go-score').textContent = engine.score.toLocaleString();
  $('go-shards').textContent = `+${engine.runShards}`;
  $('go-details').textContent = `Hostiles Eliminated: ${engine.kills} • Max Combo: ${engine.maxCombo}x • Bosses: ${engine.bossKills}`;

  const canDouble = engine.canDoubleRunShards();
  $('go-double-wrap').classList.toggle('hidden', !canDouble);
  if (canDouble) {
    const btn = $('btn-double-shards');
    btn.disabled = false;
    btn.textContent = '';
    btn.append(document.createTextNode(`◆ DOUBLE SHARDS (+${engine.runShards} MORE) `));
    if (sdk.isDemoAdMode()) {
      const tag = document.createElement('span');
      tag.className = 'demo-tag';
      tag.textContent = 'DEMO PREVIEW';
      btn.appendChild(tag);
    }
  }
}

function syncSettingsButtons() {
  const s = engine.profile.settings;
  const effMuted = sound.isEffectivelyMuted();
  $('btn-mute').textContent = effMuted ? '🔇' : '🔊';
  $('set-mute').textContent = sound.sdkMuted ? 'PORTAL MUTED' : (effMuted ? 'MUTED' : 'ON');
  $('btn-mute').disabled = sound.sdkMuted;
  $('set-mute').disabled = sound.sdkMuted;
  $('set-bgm').textContent = s.bgm ? 'ON' : 'OFF';
  $('set-shake').textContent = s.screenShake ? 'ON' : 'OFF';
  $('set-autodash').textContent = s.autoDash ? 'ON' : 'OFF';
}

function onEngineStateChange(state) {
  $('menu-overlay').classList.toggle('hidden', state !== 'menu');
  $('hud').classList.toggle('hidden', state === 'menu');
  $('draft-overlay').classList.toggle('hidden', state !== 'levelup');
  $('pause-overlay').classList.toggle('hidden', state !== 'paused');
  $('revive-overlay').classList.toggle('hidden', state !== 'revive_prompt');
  $('gameover-overlay').classList.toggle('hidden', state !== 'gameover');

  if (state === 'playing') {
    sdk.gameplayStart();
    if (!engine.player.hasMoved) {
      $('tutorial-pill').classList.remove('hidden', 'fade-out');
    }
  } else {
    sdk.gameplayStop();
    releaseJoystick();
    $('banner').classList.add('hidden');
  }

  if (state === 'paused') {
    settingsOpenedFromMenu = false;
    $('pause-heading').textContent = 'PAUSED';
    $('btn-resume').textContent = 'RESUME';
    $('btn-quit-menu').classList.remove('hidden');
    syncSettingsButtons();
  } else if (state === 'menu') {
    $('tutorial-pill').classList.add('hidden');
    renderMenuStats();
  } else if (state === 'levelup') {
    renderDraftModal();
  } else if (state === 'revive_prompt') {
    const btn = $('btn-revive-accept');
    btn.disabled = false;
    btn.textContent = '';
    btn.append(document.createTextNode('⚡ REVIVE (+65% HP) '));
    if (sdk.isDemoAdMode()) {
      const tag = document.createElement('span');
      tag.className = 'demo-tag';
      tag.textContent = 'DEMO PREVIEW';
      btn.appendChild(tag);
    }
  } else if (state === 'gameover') {
    renderGameOverModal();
  }
}

function updateHudLive() {
  const p = engine.player;
  const hpPct = Math.max(0, Math.min(100, (p.hp / p.maxHp) * 100));
  const xpPct = Math.max(0, Math.min(100, (p.xp / p.xpNext) * 100));

  $('hud-hp-label').textContent = `HULL ${Math.ceil(p.hp)}/${p.maxHp}`;
  $('hud-lvl-label').textContent = `LV ${p.level}`;
  const hpFill = $('hud-hp-fill');
  hpFill.style.width = `${hpPct}%`;
  hpFill.classList.toggle('low', hpPct < 30);
  $('hud-xp-fill').style.width = `${xpPct}%`;

  $('hud-wave').textContent = engine.boss ? `BOSS WAVE ${engine.wave}` : `WAVE ${engine.wave}`;
  const sec = Math.ceil(engine.waveTimer);
  const mm = String(Math.floor(sec / 60)).padStart(2, '0');
  const ss = String(sec % 60).padStart(2, '0');
  $('hud-timer').textContent = engine.boss
    ? `SCORE ${engine.score.toLocaleString()}`
    : `${mm}:${ss} • SCORE ${engine.score.toLocaleString()}`;

  $('hud-shards').textContent = `◆ ${engine.runShards}`;
  const comboEl = $('hud-combo');
  if (engine.combo >= 3) {
    comboEl.classList.remove('hidden');
    comboEl.textContent = `${engine.combo}x COMBO`;
  } else {
    comboEl.classList.add('hidden');
  }

  // Boss bar
  const bossWrap = $('boss-bar-wrap');
  if (engine.boss) {
    bossWrap.classList.remove('hidden');
    $('boss-name').textContent = `${engine.boss.name} — ${engine.boss.subtitle}`;
    $('boss-hp-fill').style.width = `${Math.max(0, (engine.boss.hp / engine.boss.maxHp) * 100)}%`;
    $('boss-shield-fill').style.width = engine.boss.maxShield > 0
      ? `${Math.max(0, (engine.boss.shield / engine.boss.maxShield) * 100)}%`
      : '0%';
  } else {
    bossWrap.classList.add('hidden');
  }

  // Banner visibility
  if (engine.bannerTimer <= 0) {
    $('banner').classList.add('hidden');
  }

  // Tutorial auto-fade once moved
  if (p.hasMoved && !$('tutorial-pill').classList.contains('fade-out')) {
    $('tutorial-pill').classList.add('fade-out');
  }

  // Dash button cooldown
  const dashBtn = $('dash-btn');
  const cooling = p.dashCooldown > 0.05;
  dashBtn.classList.toggle('cooling', cooling);
  $('dash-cd-label').textContent = cooling ? `${p.dashCooldown.toFixed(1)}s` : 'READY';

  // Compact active loadout chips
  const bar = $('loadout-bar');
  const entries = Object.entries(p.upgrades).filter(([, lv]) => lv > 0);
  if (bar.dataset.sig !== JSON.stringify(entries)) {
    bar.dataset.sig = JSON.stringify(entries);
    bar.textContent = '';
    for (const [id, lv] of entries) {
      const def = UPGRADE_MAP[id];
      if (!def) continue;
      const chip = document.createElement('div');
      chip.className = 'loadout-chip';
      chip.style.borderColor = def.color;
      chip.style.color = def.color;
      chip.textContent = `${def.glyph} ${lv}`;
      bar.appendChild(chip);
    }
  }
}

// === BUTTON WIRING ===

$('tab-hangar').addEventListener('click', () => {
  $('tab-hangar').classList.add('active');
  $('tab-missions').classList.remove('active');
  $('hangar-grid').classList.remove('hidden');
  $('missions-list').classList.add('hidden');
  sound.playUiClick();
});

$('tab-missions').addEventListener('click', () => {
  $('tab-missions').classList.add('active');
  $('tab-hangar').classList.remove('active');
  $('missions-list').classList.remove('hidden');
  $('hangar-grid').classList.add('hidden');
  sound.playUiClick();
});

$('btn-deploy').addEventListener('click', () => {
  unlockAudioOnce();
  sound.playUiClick();
  engine.startRun();
});

$('btn-open-settings').addEventListener('click', () => {
  unlockAudioOnce();
  settingsOpenedFromMenu = true;
  $('pause-heading').textContent = 'SETTINGS';
  $('btn-resume').textContent = 'CLOSE';
  $('btn-quit-menu').classList.add('hidden');
  $('pause-overlay').classList.remove('hidden');
  syncSettingsButtons();
});

$('btn-pause').addEventListener('click', () => {
  settingsOpenedFromMenu = false;
  $('pause-heading').textContent = 'PAUSED';
  $('btn-resume').textContent = 'RESUME';
  $('btn-quit-menu').classList.remove('hidden');
  engine.pause();
  syncSettingsButtons();
});

$('btn-resume').addEventListener('click', () => {
  sound.playUiClick();
  if (settingsOpenedFromMenu) {
    settingsOpenedFromMenu = false;
    $('pause-overlay').classList.add('hidden');
  } else {
    engine.resume();
  }
});

$('btn-quit-menu').addEventListener('click', () => {
  if (sdk.adInProgress) return;
  sound.playUiClick();
  engine.saveProfile();
  engine.setState('menu');
});

$('btn-mute').addEventListener('click', () => {
  if (sound.sdkMuted) return;
  unlockAudioOnce();
  const next = !engine.profile.settings.muted;
  engine.updateSetting('muted', next);
  sound.setMuted(next);
  syncSettingsButtons();
});

$('set-mute').addEventListener('click', () => {
  if (sound.sdkMuted) return;
  unlockAudioOnce();
  const next = !engine.profile.settings.muted;
  engine.updateSetting('muted', next);
  sound.setMuted(next);
  syncSettingsButtons();
});

$('set-bgm').addEventListener('click', () => {
  unlockAudioOnce();
  const next = !engine.profile.settings.bgm;
  engine.updateSetting('bgm', next);
  sound.setBgmEnabled(next);
  syncSettingsButtons();
});

$('set-shake').addEventListener('click', () => {
  engine.updateSetting('screenShake', !engine.profile.settings.screenShake);
  syncSettingsButtons();
});

$('set-autodash').addEventListener('click', () => {
  engine.updateSetting('autoDash', !engine.profile.settings.autoDash);
  syncSettingsButtons();
});

$('dash-btn').addEventListener('pointerdown', (ev) => {
  ev.stopPropagation();
  unlockAudioOnce();
  if (engine.state === 'playing') {
    engine.setInput(computeMoveX(), computeMoveY(), true);
  }
});

$('btn-reroll').addEventListener('click', async () => {
  if (sdk.adInProgress) return;
  const btn = $('btn-reroll');
  btn.disabled = true;
  const res = await sdk.requestRewardedAd('draft_reroll', engine.wave);
  if (res.rewarded) {
    engine.applyDraftReroll();
    renderDraftModal();
  } else {
    btn.disabled = false;
  }
});

$('btn-revive-accept').addEventListener('click', async () => {
  if (sdk.adInProgress) return;
  const btn = $('btn-revive-accept');
  const declineBtn = $('btn-revive-decline');
  btn.disabled = true;
  declineBtn.disabled = true;
  try {
    const res = await sdk.requestRewardedAd('emergency_revive', engine.wave);
    if (res.rewarded) {
      engine.applyRevive();
    } else {
      btn.disabled = false;
    }
  } finally {
    declineBtn.disabled = false;
  }
});

$('btn-revive-decline').addEventListener('click', () => {
  if (sdk.adInProgress) return;
  sound.playUiClick();
  engine.declineRevive();
});

$('btn-double-shards').addEventListener('click', async () => {
  if (sdk.adInProgress) return;
  const btn = $('btn-double-shards');
  const playBtn = $('btn-play-again');
  const hangarBtn = $('btn-go-hangar');
  btn.disabled = true;
  playBtn.disabled = true;
  hangarBtn.disabled = true;
  try {
    const res = await sdk.requestRewardedAd('double_shards', engine.wave);
    if (res.rewarded) {
      engine.applyDoubleRunShards();
      renderGameOverModal();
    } else {
      btn.disabled = false;
    }
  } finally {
    playBtn.disabled = false;
    hangarBtn.disabled = false;
  }
});

$('btn-play-again').addEventListener('click', async () => {
  if (sdk.adInProgress) return;
  const playBtn = $('btn-play-again');
  const hangarBtn = $('btn-go-hangar');
  playBtn.disabled = true;
  hangarBtn.disabled = true;
  try {
    unlockAudioOnce();
    sound.playUiClick();
    await sdk.requestMidgameAd(engine.lastCompletedWave);
    engine.startRun();
  } finally {
    playBtn.disabled = false;
    hangarBtn.disabled = false;
  }
});

$('btn-go-hangar').addEventListener('click', () => {
  if (sdk.adInProgress) return;
  sound.playUiClick();
  engine.setState('menu');
});

// === BOOTSTRAP & 60FPS LOOP ===

async function boot() {
  const platform = await sdk.init();
  sdk.loadingStart();
  engine.loadProfile();
  sound.setMuted(engine.profile.settings.muted);
  sound.setBgmEnabled(engine.profile.settings.bgm);
  syncSettingsButtons();
  renderMenuStats();

  const labelMap = {
    crazygames: 'CRAZYGAMES EDITION',
    telegram: 'TELEGRAM MINI APP',
    standalone: 'ORBITAL SURVIVOR',
  };
  $('platform-badge').textContent = labelMap[platform] || 'ORBITAL SURVIVOR';
  sdk.loadingStop();

  let lastTs = performance.now();
  function frame(ts) {
    const dt = Math.min(0.05, Math.max(0, (ts - lastTs) / 1000));
    lastTs = ts;

    if (engine.state === 'playing') {
      engine.setInput(computeMoveX(), computeMoveY(), false);
      engine.step(dt);
      updateHudLive();
    } else {
      engine.step(dt * 0.25);
    }

    renderer.render(engine);
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
}

boot();
