/**
 * Aether Core: Orbital Survivor — Weapons, Evolutions, Projectiles & Hazards System
 * Handles all 10 active weapons, 2 signature evolutions, homing missiles, gravity wells,
 * solar orbital lances, and thruster dash-wake hazards.
 */

import { clamp, distSq } from './entities.js';

function checkOrbitalBladeHit(engine, bx, by, hitR, baseDmg, evolved, bladeAngle) {
  const targets = engine._getAllHostiles();
  for (const h of targets) {
    if (h.bladeCooldown > 0) continue;
    const rr = hitR + h.radius;
    if (distSq(bx, by, h.x, h.y) <= rr * rr) {
      h.bladeCooldown = evolved ? 0.14 : 0.22;
      const roll = engine._rollDamage(baseDmg);
      engine._damageHostile(h, roll.amount, roll.isCrit, evolved ? '#fde047' : '#2ef2a4');
      if (h !== engine.boss) {
        const dx = h.x - engine.player.x;
        const dy = h.y - engine.player.y;
        const d = Math.hypot(dx, dy);
        if (d > 1e-4) {
          h.vx += (dx / d) * 165;
          h.vy += (dy / d) * 165;
        }
      }
      if (evolved) {
        for (let s = -1; s <= 1; s += 2) {
          const sa = bladeAngle + s * 0.35;
          engine._spawnPlayerProj({
            x: bx, y: by,
            vx: Math.cos(sa) * 520, vy: Math.sin(sa) * 520,
            radius: 4, damage: Math.round(roll.amount * 0.55), isCrit: false,
            life: 0.45, color: '#fde047', kind: 'pulse',
          });
        }
      }
    }
  }
}

function triggerChainLightning(engine, startX, startY, firstTarget, maxJumps, baseDmg, jumpRange, color) {
  const visited = new Set();
  const pts = [{ x: startX, y: startY }];
  let cur = firstTarget;
  let jumps = 0;

  while (cur && jumps < maxJumps) {
    visited.add(cur.id);
    pts.push({ x: cur.x, y: cur.y });
    const roll = engine._rollDamage(baseDmg);
    engine._damageHostile(cur, roll.amount, roll.isCrit, color);
    jumps++;

    let best = null;
    let bestD2 = jumpRange * jumpRange;
    for (const h of engine._getAllHostiles()) {
      if (visited.has(h.id) || h.hp <= 0) continue;
      const d2 = distSq(cur.x, cur.y, h.x, h.y);
      if (d2 < bestD2) {
        bestD2 = d2;
        best = h;
      }
    }
    cur = best;
  }

  const arc = engine.arcs.acquire();
  arc.points = pts;
  arc.color = color;
  arc.life = 0.2;
  arc.maxLife = 0.2;
}

function fireRailgun(engine, target, lv, evolved) {
  const p = engine.player;
  const angle = Math.atan2(target.y - p.y, target.x - p.x);
  const len = 780;
  const x2 = p.x + Math.cos(angle) * len;
  const y2 = p.y + Math.sin(angle) * len;
  const halfW = 14 + lv * 3;

  const beam = engine.beams.acquire();
  beam.x1 = p.x;
  beam.y1 = p.y;
  beam.x2 = x2;
  beam.y2 = y2;
  beam.width = halfW;
  beam.color = evolved ? '#e879f9' : '#60a5fa';
  beam.life = 0.26;
  beam.maxLife = 0.26;
  engine._addShake(5);

  const dx = Math.cos(angle);
  const dy = Math.sin(angle);
  const baseDmg = (44 + lv * 18) * (evolved ? 1.35 : 1);

  for (const h of engine._getAllHostiles()) {
    const rx = h.x - p.x;
    const ry = h.y - p.y;
    const proj = rx * dx + ry * dy;
    if (proj < 0 || proj > len) continue;
    const perp = Math.abs(rx * -dy + ry * dx);
    if (perp <= halfW + h.radius) {
      const roll = engine._rollDamage(baseDmg);
      engine._damageHostile(h, roll.amount, roll.isCrit, beam.color);
      if (evolved) {
        let secondary = null;
        let bestD2 = 190 * 190;
        for (const cand of engine._getAllHostiles()) {
          if (cand.id === h.id || cand.hp <= 0) continue;
          const cd2 = distSq(h.x, h.y, cand.x, cand.y);
          if (cd2 < bestD2) {
            bestD2 = cd2;
            secondary = cand;
          }
        }
        if (secondary) {
          triggerChainLightning(engine, h.x, h.y, secondary, 2, 20 + lv * 5, 190, '#e879f9');
        }
      }
    }
  }
}

export function updateWeapons(engine, dt) {
  const p = engine.player;
  const u = p.upgrades;
  const rate = engine.getFireRateMultiplier();
  const t = p.weaponTimers;

  // 1. Pulse Turret
  if (u.pulse_turret > 0) {
    t.pulse -= dt * rate;
    if (t.pulse <= 0) {
      const lv = u.pulse_turret;
      t.pulse = Math.max(0.18, 0.46 - lv * 0.045);
      const [target] = engine._findNearestTargets(p.x, p.y, 560, 1);
      if (target) {
        const baseAngle = Math.atan2(target.y - p.y, target.x - p.x);
        const bolts = lv;
        const spread = 0.13;
        const speed = 640 + lv * 35;
        const dmg = 16 + lv * 5;
        for (let i = 0; i < bolts; i++) {
          const a = baseAngle + (i - (bolts - 1) / 2) * spread;
          const roll = engine._rollDamage(dmg);
          engine._spawnPlayerProj({
            x: p.x + Math.cos(a) * 16, y: p.y + Math.sin(a) * 16,
            vx: Math.cos(a) * speed, vy: Math.sin(a) * speed,
            radius: 5, damage: roll.amount, isCrit: roll.isCrit,
            life: 1.1, color: '#38e8ff', kind: 'pulse', pierce: lv >= 5 ? 1 : 0,
          });
        }
        engine.cb.onSound('shoot_pulse');
      }
    }
  }

  // 2. Orbital Blades (+ Evolution: HYPERION SAWBLADES)
  if (u.orbital_blades > 0) {
    const lv = u.orbital_blades;
    const evolved = (u.evo_supernova_ring || 0) > 0;
    const count = evolved ? 7 : lv + 1;
    const orbitR = 76 + lv * 9 + (evolved ? 14 : 0);
    const spinSpeed = (2.6 + lv * 0.36) * (evolved ? 1.55 : 1) * rate;
    p.orbitalAngle += spinSpeed * dt;

    const bladeDmg = (18 + lv * 7) * (evolved ? 1.45 : 1);
    const bladeHitR = evolved ? 22 : 16;

    for (let i = 0; i < count; i++) {
      const a = p.orbitalAngle + (i * Math.PI * 2) / count;
      checkOrbitalBladeHit(engine, p.x + Math.cos(a) * orbitR, p.y + Math.sin(a) * orbitR, bladeHitR, bladeDmg, evolved, a);
    }
  }

  // 3. Chain Arc Coil
  if (u.chain_arc > 0) {
    t.arc -= dt * rate;
    if (t.arc <= 0) {
      const lv = u.chain_arc;
      t.arc = Math.max(0.75, 1.95 - lv * 0.18);
      const [first] = engine._findNearestTargets(p.x, p.y, 380, 1);
      if (first) {
        triggerChainLightning(engine, p.x, p.y, first, 2 + lv, 22 + lv * 8, 220 + lv * 20, '#7dd3fc');
        engine.cb.onSound('shoot_arc');
      }
    }
  }

  // 4. Piercing Railgun (+ Evolution: TEMPEST RAIL-ARC)
  if (u.railgun > 0) {
    t.rail -= dt * rate;
    if (t.rail <= 0) {
      const lv = u.railgun;
      t.rail = Math.max(1.05, 2.55 - lv * 0.22);
      const [target] = engine._findNearestTargets(p.x, p.y, 700, 1, true);
      if (target) {
        fireRailgun(engine, target, lv, (u.evo_storm_rail || 0) > 0);
        engine.cb.onSound('shoot_rail');
      }
    }
  }

  // 5. Cryo Nova Ring
  if (u.cryo_nova > 0) {
    t.cryo -= dt * rate;
    if (t.cryo <= 0) {
      const lv = u.cryo_nova;
      t.cryo = Math.max(1.9, 4.1 - lv * 0.35);
      const radius = 165 + lv * 32;
      const chillDur = 2.4 + lv * 0.25;
      const baseDmg = 18 + lv * 8;
      engine._spawnShockwave(p.x, p.y, radius, '#67e8f9', 4);
      for (const h of engine._getAllHostiles()) {
        if (distSq(p.x, p.y, h.x, h.y) <= (radius + h.radius) ** 2) {
          h.chillTimer = Math.max(h.chillTimer, chillDur);
          const roll = engine._rollDamage(baseDmg);
          engine._damageHostile(h, roll.amount, roll.isCrit, '#67e8f9');
        }
      }
      engine.cb.onSound('shoot_cryo');
    }
  }

  // 6. Homing Micro-Missiles
  if (u.micro_missiles > 0) {
    t.missile -= dt * rate;
    if (t.missile <= 0) {
      const lv = u.micro_missiles;
      t.missile = Math.max(1.05, 2.35 - lv * 0.18);
      const count = lv + 1;
      const targets = engine._findNearestTargets(p.x, p.y, 680, count, true);
      if (targets.length > 0) {
        for (let i = 0; i < count; i++) {
          const a = p.angle + (i - (count - 1) / 2) * 0.48;
          const roll = engine._rollDamage(26 + lv * 9);
          engine._spawnPlayerProj({
            x: p.x, y: p.y,
            vx: Math.cos(a) * 340, vy: Math.sin(a) * 340,
            radius: 6, damage: roll.amount, isCrit: roll.isCrit,
            life: 2.3, color: '#fb923c', kind: 'missile', splash: 58 + lv * 10, homing: true,
          });
        }
        engine.cb.onSound('shoot_missile');
      }
    }
  }

  // 7. Gravity Singularity
  if (u.gravity_well > 0) {
    t.gravity -= dt * rate;
    if (t.gravity <= 0) {
      const lv = u.gravity_well;
      t.gravity = Math.max(3.2, 5.8 - lv * 0.42);
      const count = lv >= 4 ? 2 : 1;
      const targets = engine._findNearestTargets(p.x, p.y, 500, count);
      for (const trg of targets) {
        engine.gravityWells.push({
          x: trg.x, y: trg.y,
          radius: 115 + lv * 22,
          damage: (14 + lv * 6) * engine.getDamageMultiplier(),
          life: 2.8 + lv * 0.35, maxLife: 2.8 + lv * 0.35,
          tick: 0.15, implode: lv >= 5,
        });
      }
    }
  }

  // 8. Wingman Drones
  if (u.wingman_drones > 0) {
    const lv = u.wingman_drones;
    p.droneAngle += dt * 1.45;
    t.drone -= dt * rate;
    if (t.drone <= 0) {
      t.drone = Math.max(0.28, 0.72 - lv * 0.08);
      const count = lv >= 4 ? 3 : lv >= 2 ? 2 : 1;
      const [target] = engine._findNearestTargets(p.x, p.y, 520, 1);
      if (target) {
        for (let i = 0; i < count; i++) {
          const a = p.droneAngle + (i * Math.PI * 2) / count;
          const dx = p.x + Math.cos(a) * 52;
          const dy = p.y + Math.sin(a) * 52;
          const fireA = Math.atan2(target.y - dy, target.x - dx);
          const shots = lv >= 5 ? 2 : 1;
          for (let s = 0; s < shots; s++) {
            const sa = fireA + (s - (shots - 1) / 2) * 0.1;
            const roll = engine._rollDamage(13 + lv * 5);
            engine._spawnPlayerProj({
              x: dx, y: dy,
              vx: Math.cos(sa) * 590, vy: Math.sin(sa) * 590,
              radius: 4, damage: roll.amount, isCrit: roll.isCrit,
              life: 0.95, color: '#a3e635', kind: 'drone',
            });
          }
        }
        engine.cb.onSound('shoot_drone');
      }
    }
  }

  // 9. Plasma Flak Cannon
  if (u.plasma_flak > 0) {
    t.flak -= dt * rate;
    if (t.flak <= 0) {
      const lv = u.plasma_flak;
      t.flak = Math.max(0.62, 1.35 - lv * 0.12);
      const [target] = engine._findNearestTargets(p.x, p.y, 320, 1);
      if (target) {
        const baseA = Math.atan2(target.y - p.y, target.x - p.x);
        const pellets = 3 + lv * 2;
        for (let i = 0; i < pellets; i++) {
          const a = baseA + (engine.rng() - 0.5) * 0.68;
          const spd = 480 + engine.rng() * 140;
          const roll = engine._rollDamage(12 + lv * 4);
          engine._spawnPlayerProj({
            x: p.x, y: p.y,
            vx: Math.cos(a) * spd, vy: Math.sin(a) * spd,
            radius: 4.2, damage: roll.amount, isCrit: roll.isCrit,
            life: 0.44, color: '#f43f5e', kind: 'flak',
          });
        }
        engine.cb.onSound('shoot_flak');
      }
    }
  }

  // 10. Solar Orbital Lance
  if (u.solar_lance > 0) {
    t.lance -= dt * rate;
    if (t.lance <= 0) {
      const lv = u.solar_lance;
      t.lance = Math.max(1.8, 3.8 - lv * 0.34);
      const strikes = lv >= 5 ? 3 : lv >= 3 ? 2 : 1;
      const targets = engine._findNearestTargets(p.x, p.y, 580, strikes, true);
      for (const trg of targets) {
        engine.solarStrikes.push({
          x: trg.x, y: trg.y,
          radius: 62 + lv * 14,
          damage: 58 + lv * 22,
          delay: 0.42, maxDelay: 0.42,
        });
      }
      if (targets.length > 0) engine.cb.onSound('shoot_lance');
    }
  }
}

export function updateProjectiles(engine, dt) {
  const active = engine.projectiles.active;
  const hostiles = engine._getAllHostiles();

  for (let i = active.length - 1; i >= 0; i--) {
    const pr = active[i];
    pr.life -= dt;
    if (pr.life <= 0) {
      engine.projectiles.releaseAt(i);
      continue;
    }

    if (pr.homing && hostiles.length > 0) {
      let nearest = null;
      let bestD2 = 460 * 460;
      for (const h of hostiles) {
        if (h.hp <= 0) continue;
        const d2 = distSq(pr.x, pr.y, h.x, h.y);
        if (d2 < bestD2) {
          bestD2 = d2;
          nearest = h;
        }
      }
      if (nearest) {
        const curA = Math.atan2(pr.vy, pr.vx);
        const wantA = Math.atan2(nearest.y - pr.y, nearest.x - pr.x);
        let diff = wantA - curA;
        while (diff > Math.PI) diff -= Math.PI * 2;
        while (diff < -Math.PI) diff += Math.PI * 2;
        const nextA = curA + clamp(diff, -5.5 * dt, 5.5 * dt);
        const spd = Math.min(540, Math.hypot(pr.vx, pr.vy) + 180 * dt);
        pr.vx = Math.cos(nextA) * spd;
        pr.vy = Math.sin(nextA) * spd;
      }
      if (engine.rng() < 0.45) {
        engine._spawnParticle(pr.x, pr.y, -pr.vx * 0.15, -pr.vy * 0.15, 0.18, 2.5, '#fb923c');
      }
    }

    pr.x += pr.vx * dt;
    pr.y += pr.vy * dt;

    let remove = false;
    for (const h of hostiles) {
      if (h.hp <= 0) continue;
      if (pr.hitSet && pr.hitSet.has(h.id)) continue;
      const rr = pr.radius + h.radius;
      if (distSq(pr.x, pr.y, h.x, h.y) <= rr * rr) {
        engine._damageHostile(h, pr.damage, pr.isCrit, pr.color);
        if (pr.splash > 0) {
          engine._spawnShockwave(pr.x, pr.y, pr.splash, pr.color, 3);
          for (const other of hostiles) {
            if (other === h || other.hp <= 0) continue;
            if (distSq(pr.x, pr.y, other.x, other.y) <= (pr.splash + other.radius) ** 2) {
              engine._damageHostile(other, Math.round(pr.damage * 0.65), false, pr.color);
            }
          }
        }
        if (pr.pierce > 0) {
          pr.pierce -= 1;
          if (pr.hitSet) pr.hitSet.add(h.id);
        } else {
          remove = true;
          break;
        }
      }
    }

    if (remove) engine.projectiles.releaseAt(i);
  }
}

export function updateGravityAndHazards(engine, dt) {
  for (let i = engine.gravityWells.length - 1; i >= 0; i--) {
    const gw = engine.gravityWells[i];
    gw.life -= dt;
    gw.tick -= dt;
    for (const e of engine.enemies) {
      const dx = gw.x - e.x;
      const dy = gw.y - e.y;
      const d = Math.hypot(dx, dy);
      if (d < gw.radius && d > 8) {
        const pull = 220 * (1 - d / gw.radius);
        e.vx += (dx / d) * pull * dt * 6;
        e.vy += (dy / d) * pull * dt * 6;
      }
    }
    if (gw.tick <= 0) {
      gw.tick = 0.28;
      for (const h of engine._getAllHostiles()) {
        if (distSq(gw.x, gw.y, h.x, h.y) <= (gw.radius + h.radius) ** 2) {
          engine._damageHostile(h, Math.round(gw.damage), false, '#c084fc');
        }
      }
    }
    if (gw.life <= 0) {
      if (gw.implode) {
        engine._spawnShockwave(gw.x, gw.y, gw.radius * 1.15, '#c084fc', 5);
        for (const h of engine._getAllHostiles()) {
          if (distSq(gw.x, gw.y, h.x, h.y) <= (gw.radius * 1.15 + h.radius) ** 2) {
            engine._damageHostile(h, Math.round(gw.damage * 3.2), true, '#e879f9');
          }
        }
      }
      engine.gravityWells.splice(i, 1);
    }
  }

  for (let i = engine.solarStrikes.length - 1; i >= 0; i--) {
    const s = engine.solarStrikes[i];
    s.delay -= dt;
    if (s.delay <= 0) {
      engine._spawnShockwave(s.x, s.y, s.radius, '#facc15', 5);
      engine._spawnBurst(s.x, s.y, '#fef08a', 14, 190);
      engine._addShake(6);
      for (const h of engine._getAllHostiles()) {
        if (distSq(s.x, s.y, h.x, h.y) <= (s.radius + h.radius) ** 2) {
          const roll = engine._rollDamage(s.damage);
          engine._damageHostile(h, roll.amount, roll.isCrit, '#facc15');
        }
      }
      engine.solarStrikes.splice(i, 1);
    }
  }

  for (let i = engine.wakeHazards.length - 1; i >= 0; i--) {
    const w = engine.wakeHazards[i];
    w.life -= dt;
    w.tick -= dt;
    if (w.tick <= 0) {
      w.tick = 0.25;
      for (const h of engine._getAllHostiles()) {
        if (distSq(w.x, w.y, h.x, h.y) <= (w.radius + h.radius) ** 2) {
          engine._damageHostile(h, Math.round(w.damage), false, '#2dd4bf');
        }
      }
    }
    if (w.life <= 0) engine.wakeHazards.splice(i, 1);
  }
}
