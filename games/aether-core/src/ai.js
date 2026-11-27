/**
 * Aether Core: Orbital Survivor — Wave Director, 6 Enemy Classes & 3 Boss AI Systems.
 */

import { ARENA_RADIUS, ENEMY_TYPES, clamp, distSq, getBossBlueprintForWave } from './entities.js';

export const WAVE_DURATION = 22;

function pickEnemyTypeForWave(engine, wave) {
  const r = engine.rng();
  if (wave <= 1) return 'swarmer';
  if (wave === 2) return r < 0.72 ? 'swarmer' : 'dasher';
  if (wave === 3) return r < 0.52 ? 'swarmer' : r < 0.8 ? 'dasher' : 'sniper';
  if (wave === 4) {
    if (r < 0.36) return 'swarmer';
    if (r < 0.58) return 'dasher';
    if (r < 0.76) return 'sniper';
    if (r < 0.9) return 'splitter';
    return 'brute';
  }
  if (r < 0.28) return 'swarmer';
  if (r < 0.46) return 'dasher';
  if (r < 0.62) return 'sniper';
  if (r < 0.76) return 'splitter';
  if (r < 0.9) return 'brute';
  return 'bomber';
}

export function spawnEnemy(engine, typeId, isElite = false, customPos = null) {
  const tpl = ENEMY_TYPES[typeId] || ENEMY_TYPES.swarmer;
  const angle = engine.rng() * Math.PI * 2;
  const dist = 540 + engine.rng() * 140;
  const sx = customPos
    ? customPos.x
    : clamp(engine.player.x + Math.cos(angle) * dist, -ARENA_RADIUS + 40, ARENA_RADIUS - 40);
  const sy = customPos
    ? customPos.y
    : clamp(engine.player.y + Math.sin(angle) * dist, -ARENA_RADIUS + 40, ARENA_RADIUS - 40);

  const waveScale = 1 + (engine.wave - 1) * 0.22;
  const eliteScale = isElite ? 3.2 : 1;
  const maxHp = Math.round(tpl.hp * waveScale * eliteScale);
  const maxShield = Math.round(tpl.shield * waveScale * (isElite ? 2.2 : 1));

  engine.enemies.push({
    id: engine.nextEnemyId++,
    type: tpl.id,
    x: sx, y: sy, vx: 0, vy: 0, angle: 0,
    radius: tpl.radius * (isElite ? 1.38 : 1),
    hp: maxHp, maxHp, shield: maxShield, maxShield,
    speed: tpl.speed * (1 + Math.min(0.45, (engine.wave - 1) * 0.025)),
    damage: Math.round(tpl.damage * (1 + (engine.wave - 1) * 0.1) * (isElite ? 1.35 : 1)),
    xp: Math.round(tpl.xp * (isElite ? 3.5 : 1)),
    score: Math.round(tpl.score * (isElite ? 4 : 1)),
    shardChance: isElite ? 1 : tpl.shardChance,
    color: tpl.color, accent: tpl.accent, isElite,
    hitFlash: 0, chillTimer: 0, bladeCooldown: 0,
    aiTimer: 0.7 + engine.rng() * 1.1,
    aiState: 'chase', aimAngle: 0, fuseTimer: 0,
  });
}

export function spawnBoss(engine, wave) {
  const bp = getBossBlueprintForWave(wave);
  const angle = engine.rng() * Math.PI * 2;
  const bx = clamp(engine.player.x + Math.cos(angle) * 460, -ARENA_RADIUS + 120, ARENA_RADIUS - 120);
  const by = clamp(engine.player.y + Math.sin(angle) * 460, -ARENA_RADIUS + 120, ARENA_RADIUS - 120);

  engine.boss = {
    id: engine.nextEnemyId++,
    blueprintId: bp.id, name: bp.name, subtitle: bp.subtitle, pattern: bp.pattern,
    x: bx, y: by, vx: 0, vy: 0, angle: 0, radius: bp.radius,
    hp: bp.hp, maxHp: bp.hp, shield: bp.shield, maxShield: bp.shield,
    speed: bp.speed, damage: bp.damage, score: bp.score, shards: bp.shards,
    color: bp.color, accent: bp.accent,
    hitFlash: 0, chillTimer: 0, bladeCooldown: 0,
    attackTimer: 1.6, attackPhase: 0,
    laserTelegraph: 0, laserActive: 0, laserAngle: 0,
    pullTelegraph: 0, dashCharge: 0, dashDirX: 1, dashDirY: 0,
  };

  engine._announce(`WARNING: ${bp.name}`);
  engine._addShake(10);
  engine.cb.onSound('boss_warn');
  engine.cb.onHaptic('warning');
}

export function updateWaveDirector(engine, dt) {
  if (engine.boss) {
    engine.spawnTimer -= dt;
    if (engine.spawnTimer <= 0 && engine.enemies.length < 12) {
      engine.spawnTimer = 2.4;
      spawnEnemy(engine, 'swarmer', false);
    }
    return;
  }

  engine.waveTimer -= dt;
  if (engine.waveTimer <= 0) {
    engine.wave += 1;
    engine.waveTimer = WAVE_DURATION;
    engine.profile.daily.progress.maxWave = Math.max(engine.profile.daily.progress.maxWave, engine.wave);
    if (engine.wave % 5 === 0) {
      spawnBoss(engine, engine.wave);
      return;
    }
    engine._announce(`WAVE ${engine.wave}`);
    engine.cb.onSound('ui');
  }

  const maxEnemies = Math.min(82, 16 + engine.wave * 5);
  const spawnInterval = Math.max(0.24, 1.08 - engine.wave * 0.055);
  engine.spawnTimer -= dt;
  if (engine.spawnTimer <= 0 && engine.enemies.length < maxEnemies) {
    engine.spawnTimer = spawnInterval;
    const packCount = engine.wave >= 6 ? 2 : 1;
    for (let i = 0; i < packCount; i++) {
      spawnEnemy(engine, pickEnemyTypeForWave(engine, engine.wave), false);
    }
  }

  if (engine.wave >= 2) {
    engine.eliteTimer -= dt;
    if (engine.eliteTimer <= 0) {
      engine.eliteTimer = Math.max(17, 27 - engine.wave * 0.7);
      const eliteKind = engine.wave >= 4 ? (engine.rng() < 0.5 ? 'brute' : 'dasher') : 'dasher';
      spawnEnemy(engine, eliteKind, true);
      engine._announce('ELITE HOSTILE DETECTED — SUPPLY CACHE');
    }
  }
}

export function spawnEnemyProj(engine, x, y, vx, vy, radius, damage, color, life = 3.2) {
  const ep = engine.enemyProjectiles.acquire();
  ep.x = x; ep.y = y; ep.vx = vx; ep.vy = vy;
  ep.radius = radius; ep.damage = Math.round(damage); ep.color = color; ep.life = life;
}

export function detonateBomber(engine, e, hurtsPlayer) {
  const blastR = 115;
  engine._spawnShockwave(e.x, e.y, blastR, '#f43f5e', 5);
  engine._spawnBurst(e.x, e.y, '#fda4af', 14, 200);
  engine._addShake(7);
  engine.cb.onSound('elite_pop');

  if (hurtsPlayer && distSq(e.x, e.y, engine.player.x, engine.player.y) <= (blastR + engine.player.radius) ** 2) {
    engine._damagePlayer(e.damage + 6);
  }
  for (const other of engine.enemies) {
    if (other === e || other.hp <= 0) continue;
    if (distSq(e.x, e.y, other.x, other.y) <= (blastR + other.radius) ** 2) {
      engine._damageEnemy(other, 42, false, '#fda4af');
    }
  }
}

export function updateEnemies(engine, dt) {
  const p = engine.player;
  for (let i = engine.enemies.length - 1; i >= 0; i--) {
    const e = engine.enemies[i];
    if (e.hp <= 0) {
      engine.enemies.splice(i, 1);
      continue;
    }

    if (e.hitFlash > 0) e.hitFlash = Math.max(0, e.hitFlash - dt);
    if (e.chillTimer > 0) e.chillTimer = Math.max(0, e.chillTimer - dt);
    if (e.bladeCooldown > 0) e.bladeCooldown = Math.max(0, e.bladeCooldown - dt);

    const slow = e.chillTimer > 0 ? 0.55 : 1;
    const dx = p.x - e.x;
    const dy = p.y - e.y;
    const dist = Math.hypot(dx, dy);
    const nx = dist > 1e-4 ? dx / dist : 1;
    const ny = dist > 1e-4 ? dy / dist : 0;

    if (e.type === 'dasher') {
      e.aiTimer -= dt;
      if (e.aiState === 'chase') {
        e.angle = Math.atan2(ny, nx);
        e.vx += (nx * e.speed * slow - e.vx) * Math.min(1, dt * 6);
        e.vy += (ny * e.speed * slow - e.vy) * Math.min(1, dt * 6);
        if (dist < 280 && e.aiTimer <= 0) {
          e.aiState = 'telegraph';
          e.aiTimer = 0.55;
          e.aimAngle = e.angle;
        }
      } else if (e.aiState === 'telegraph') {
        e.vx *= 0.85;
        e.vy *= 0.85;
        if (e.aiTimer <= 0) {
          e.aiState = 'lunge';
          e.aiTimer = 0.36;
          e.vx = Math.cos(e.aimAngle) * e.speed * 3.3 * slow;
          e.vy = Math.sin(e.aimAngle) * e.speed * 3.3 * slow;
        }
      } else if (e.aiTimer <= 0) {
        e.aiState = 'chase';
        e.aiTimer = 1.9;
      }
    } else if (e.type === 'sniper') {
      e.angle = Math.atan2(ny, nx);
      const radial = dist > 325 ? 1 : dist < 250 ? -0.8 : 0;
      const tvx = (nx * radial - ny * 0.7) * e.speed * slow;
      const tvy = (ny * radial + nx * 0.7) * e.speed * slow;
      e.vx += (tvx - e.vx) * Math.min(1, dt * 5);
      e.vy += (tvy - e.vy) * Math.min(1, dt * 5);
      e.aiTimer -= dt;
      if (e.aiTimer <= 0 && dist < 540) {
        e.aiTimer = 2.4;
        spawnEnemyProj(engine, e.x, e.y, nx * 310, ny * 310, 6, e.damage, '#e879f9');
      }
    } else if (e.type === 'bomber') {
      e.angle = Math.atan2(ny, nx);
      if (dist < 105 || e.fuseTimer > 0) {
        e.fuseTimer += dt;
        e.vx *= 0.88;
        e.vy *= 0.88;
        if (e.fuseTimer >= 0.72) {
          e.hp = 0;
          detonateBomber(engine, e, true);
          engine.enemies.splice(i, 1);
          continue;
        }
      } else {
        e.vx += (nx * e.speed * slow - e.vx) * Math.min(1, dt * 6);
        e.vy += (ny * e.speed * slow - e.vy) * Math.min(1, dt * 6);
      }
    } else {
      e.angle = Math.atan2(ny, nx);
      e.vx += (nx * e.speed * slow - e.vx) * Math.min(1, dt * 6);
      e.vy += (ny * e.speed * slow - e.vy) * Math.min(1, dt * 6);
    }

    e.x += e.vx * dt;
    e.y += e.vy * dt;

    if (i > 0) {
      const prev = engine.enemies[i - 1];
      const sdx = e.x - prev.x;
      const sdy = e.y - prev.y;
      const minD = e.radius + prev.radius;
      const sd2 = sdx * sdx + sdy * sdy;
      if (sd2 > 1e-4 && sd2 < minD * minD) {
        const sd = Math.sqrt(sd2);
        const push = (minD - sd) * 0.35;
        e.x += (sdx / sd) * push;
        e.y += (sdy / sd) * push;
      }
    }

    const hitR = e.radius + p.radius - 2;
    if (distSq(e.x, e.y, p.x, p.y) <= hitR * hitR) {
      engine._damagePlayer(e.damage);
    }
  }
}

export function updateBoss(engine, dt) {
  const b = engine.boss;
  if (!b) return;
  if (b.hitFlash > 0) b.hitFlash = Math.max(0, b.hitFlash - dt);
  if (b.chillTimer > 0) b.chillTimer = Math.max(0, b.chillTimer - dt);
  if (b.bladeCooldown > 0) b.bladeCooldown = Math.max(0, b.bladeCooldown - dt);

  const p = engine.player;
  const dx = p.x - b.x;
  const dy = p.y - b.y;
  const dist = Math.hypot(dx, dy);
  const nx = dist > 1e-4 ? dx / dist : 1;
  const ny = dist > 1e-4 ? dy / dist : 0;
  const slow = b.chillTimer > 0 ? 0.72 : 1;
  b.angle += dt * 0.9;

  if (b.dashCharge > 0) {
    b.dashCharge -= dt;
    b.x = clamp(b.x + b.dashDirX * 420 * dt, -ARENA_RADIUS + 90, ARENA_RADIUS - 90);
    b.y = clamp(b.y + b.dashDirY * 420 * dt, -ARENA_RADIUS + 90, ARENA_RADIUS - 90);
    if (engine.rng() < 0.25) {
      spawnEnemyProj(engine, b.x, b.y, 0, 0, 8, b.damage * 0.7, '#a5b4fc', 3.2);
    }
  } else {
    const move = dist > 250 ? 1 : dist < 160 ? -0.4 : 0.2;
    b.vx += (nx * move * b.speed * slow - b.vx) * Math.min(1, dt * 4);
    b.vy += (ny * move * b.speed * slow - b.vy) * Math.min(1, dt * 4);
    b.x = clamp(b.x + b.vx * dt, -ARENA_RADIUS + 90, ARENA_RADIUS - 90);
    b.y = clamp(b.y + b.vy * dt, -ARENA_RADIUS + 90, ARENA_RADIUS - 90);
  }

  if (b.laserTelegraph > 0) {
    b.laserTelegraph -= dt;
    if (b.laserTelegraph <= 0) {
      b.laserActive = 1.5;
      engine.cb.onSound('shoot_rail');
    }
  } else if (b.laserActive > 0) {
    b.laserActive -= dt;
    b.laserAngle += dt * 0.82;
    for (let k = 0; k < 4; k++) {
      const a = b.laserAngle + (k * Math.PI) / 2;
      const bx = Math.cos(a);
      const by = Math.sin(a);
      const rx = p.x - b.x;
      const ry = p.y - b.y;
      const proj = rx * bx + ry * by;
      if (proj > 0 && proj < 540 && Math.abs(rx * -by + ry * bx) < p.radius + 10) {
        engine._damagePlayer(b.damage);
      }
    }
  }

  if (b.pullTelegraph > 0) {
    b.pullTelegraph -= dt;
    if (dist > 70 && p.dashTimer <= 0) {
      p.x -= nx * 165 * dt;
      p.y -= ny * 165 * dt;
    }
  }

  b.attackTimer -= dt;
  if (b.attackTimer <= 0) {
    const phase = b.attackPhase % 3;
    b.attackPhase++;
    if (b.pattern === 'solaris') {
      if (phase === 0) {
        for (let i = 0; i < 12; i++) {
          const a = b.angle + (i * Math.PI * 2) / 12;
          spawnEnemyProj(engine, b.x, b.y, Math.cos(a) * 235, Math.sin(a) * 235, 7, b.damage * 0.75, '#fbbf24');
        }
        b.attackTimer = 1.8;
      } else if (phase === 1) {
        b.laserAngle = Math.atan2(ny, nx) + 0.35;
        b.laserTelegraph = 0.85;
        b.attackTimer = 3.2;
      } else {
        for (let s = 0; s < 3; s++) {
          if (engine.enemies.length < 36) spawnEnemy(engine, 'swarmer', false);
        }
        b.attackTimer = 2.0;
      }
    } else if (b.pattern === 'chrono') {
      if (phase === 0) {
        b.dashDirX = nx; b.dashDirY = ny; b.dashCharge = 0.65; b.attackTimer = 2.1;
      } else if (phase === 1) {
        const gapA = Math.atan2(ny, nx);
        for (let i = 0; i < 16; i++) {
          if (i === 0 || i === 8) continue;
          const a = gapA + (i * Math.PI * 2) / 16;
          spawnEnemyProj(engine, b.x, b.y, Math.cos(a) * 260, Math.sin(a) * 260, 7, b.damage * 0.8, '#818cf8');
        }
        b.attackTimer = 2.0;
      } else {
        if (engine.enemies.length < 36) spawnEnemy(engine, 'sniper', false);
        if (engine.enemies.length < 36) spawnEnemy(engine, 'sniper', false);
        b.attackTimer = 2.2;
      }
    } else if (phase === 0) {
      b.pullTelegraph = 1.4;
      engine._spawnShockwave(b.x, b.y, 340, '#f43f5e', 4);
      b.attackTimer = 2.3;
    } else if (phase === 1) {
      for (let i = 0; i < 18; i++) {
        const a = b.angle + (i * Math.PI * 2) / 18;
        const spd = i % 2 === 0 ? 220 : 285;
        spawnEnemyProj(engine, b.x, b.y, Math.cos(a) * spd, Math.sin(a) * spd, 7, b.damage * 0.8, '#f43f5e');
      }
      b.attackTimer = 1.9;
    } else {
      if (engine.enemies.length < 36) spawnEnemy(engine, 'bomber', false);
      if (engine.enemies.length < 36) spawnEnemy(engine, 'bomber', false);
      b.attackTimer = 2.3;
    }
  }

  if (distSq(b.x, b.y, p.x, p.y) <= (b.radius + p.radius - 4) ** 2) {
    engine._damagePlayer(b.damage);
  }
}

export function updateEnemyProjectiles(engine, dt) {
  const p = engine.player;
  const active = engine.enemyProjectiles.active;
  for (let i = active.length - 1; i >= 0; i--) {
    const ep = active[i];
    ep.life -= dt;
    ep.x += ep.vx * dt;
    ep.y += ep.vy * dt;
    if (ep.life <= 0) {
      engine.enemyProjectiles.releaseAt(i);
      continue;
    }
    const rr = ep.radius + p.radius - 3;
    if (distSq(ep.x, ep.y, p.x, p.y) <= rr * rr) {
      engine._damagePlayer(ep.damage);
      engine.enemyProjectiles.releaseAt(i);
    }
  }
}
