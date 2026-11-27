/**
 * Aether Core: Orbital Survivor — DPR-Aware Canvas 2D Procedural Vector/Bloom Renderer
 * Crisp 60fps desktop & mobile rendering (DPR capped at 2), parallax cosmic starfield,
 * distinct silhouettes for 6 enemy classes + 3 bosses, orbital halos & zero GC churn.
 */

import { ARENA_RADIUS } from './entities.js';

export class AetherRenderer {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d', { alpha: false });
    this.width = 1280;
    this.height = 720;
    this.dpr = 1;
    this.stars = this._generateStarfield();
    this.joystick = { active: false, originX: 0, originY: 0, curX: 0, curY: 0 };
    this.resize();
  }

  _generateStarfield() {
    const layers = [];
    let s = 9001;
    const rand = () => {
      s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
      return s / 4294967296;
    };
    const specs = [
      { count: 95, parallax: 0.14, size: 1.3, alpha: 0.45, colors: ['#93c5fd', '#cbd5e1', '#e0f2fe'] },
      { count: 65, parallax: 0.3, size: 2.0, alpha: 0.65, colors: ['#67e8f9', '#fde68a', '#c4b5fd'] },
      { count: 35, parallax: 0.52, size: 2.6, alpha: 0.78, colors: ['#38e8ff', '#f9a8d4', '#a5f3fc'] },
    ];
    for (const sp of specs) {
      const pts = [];
      for (let i = 0; i < sp.count; i++) {
        pts.push({
          x: (rand() - 0.5) * 2600,
          y: (rand() - 0.5) * 2600,
          r: sp.size * (0.65 + rand() * 0.7),
          color: sp.colors[Math.floor(rand() * sp.colors.length)],
          phase: rand() * Math.PI * 2,
        });
      }
      layers.push({ parallax: sp.parallax, alpha: sp.alpha, pts });
    }
    return layers;
  }

  resize() {
    const rect = this.canvas.getBoundingClientRect();
    this.width = Math.max(320, Math.floor(rect.width || window.innerWidth));
    this.height = Math.max(320, Math.floor(rect.height || window.innerHeight));
    this.dpr = Math.min(2, window.devicePixelRatio || 1);
    this.canvas.width = Math.floor(this.width * this.dpr);
    this.canvas.height = Math.floor(this.height * this.dpr);
  }

  setJoystickVisual(active, originX = 0, originY = 0, curX = 0, curY = 0) {
    this.joystick.active = active;
    this.joystick.originX = originX;
    this.joystick.originY = originY;
    this.joystick.curX = curX;
    this.joystick.curY = curY;
  }

  render(engine) {
    const ctx = this.ctx;
    const w = this.width;
    const h = this.height;
    const t = engine.time;

    ctx.save();
    ctx.scale(this.dpr, this.dpr);

    // 1. Deep Cosmic Void Backdrop + Nebula Glow
    const bgGrad = ctx.createRadialGradient(w * 0.5, h * 0.45, 40, w * 0.5, h * 0.5, Math.max(w, h) * 0.85);
    bgGrad.addColorStop(0, '#0c1430');
    bgGrad.addColorStop(0.55, '#070b1e');
    bgGrad.addColorStop(1, '#040611');
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, w, h);

    const camX = engine.camera.x + engine.camera.shakeX;
    const camY = engine.camera.y + engine.camera.shakeY;

    // 2. Parallax Starfield
    this._drawStars(ctx, w, h, camX, camY, t);

    // World Space Transform (responsive viewport scaling so portrait mobile sees full telegraph radius)
    const viewScale = Math.max(0.68, Math.min(1, Math.min(w, h) / 560));
    ctx.save();
    ctx.translate(w * 0.5, h * 0.5);
    ctx.scale(viewScale, viewScale);
    ctx.translate(-camX, -camY);

    // 3. Tactical Orbital Grid & Containment Boundary
    this._drawArenaGrid(ctx, camX, camY, w / viewScale, h / viewScale, t);

    // 4. Ground Hazards (Gravity Wells, Wake Flames, Solar Telegraphs)
    this._drawGroundEffects(ctx, engine, t);

    // 5. Loot Gems & Supply Caches
    this._drawLoot(ctx, engine, t);

    // 6. Enemies & Boss
    this._drawEnemies(ctx, engine, t);
    if (engine.boss) this._drawBoss(ctx, engine.boss, t);

    // 7. Player Core, Orbital Blades & Wingman Drones
    this._drawPlayer(ctx, engine, t);

    // 8. Projectiles, Beams, Lightning Arcs, Shockwaves & Particles
    this._drawProjectilesAndFx(ctx, engine);

    ctx.restore();

    // 9. Screen-Space Vignette on Low HP + Virtual Joystick Overlay
    if (engine.player.hp > 0 && engine.player.hp / engine.player.maxHp < 0.3) {
      const pulse = 0.2 + Math.sin(t * 7) * 0.08;
      const vig = ctx.createRadialGradient(w * 0.5, h * 0.5, Math.min(w, h) * 0.25, w * 0.5, h * 0.5, Math.max(w, h) * 0.72);
      vig.addColorStop(0, 'rgba(255,30,68,0)');
      vig.addColorStop(1, `rgba(255,30,68,${pulse.toFixed(3)})`);
      ctx.fillStyle = vig;
      ctx.fillRect(0, 0, w, h);
    }

    if (this.joystick.active) {
      this._drawVirtualJoystick(ctx);
    }

    ctx.restore();
  }

  _drawStars(ctx, w, h, camX, camY, t) {
    const span = 2600;
    const half = span * 0.5;
    for (const layer of this.stars) {
      ctx.globalAlpha = layer.alpha;
      for (let i = 0; i < layer.pts.length; i++) {
        const s = layer.pts[i];
        let sx = ((s.x - camX * layer.parallax + half) % span + span) % span - half + w * 0.5;
        let sy = ((s.y - camY * layer.parallax + half) % span + span) % span - half + h * 0.5;
        if (sx < -6 || sx > w + 6 || sy < -6 || sy > h + 6) continue;
        const twinkle = 0.78 + Math.sin(t * 2.4 + s.phase) * 0.22;
        ctx.fillStyle = s.color;
        ctx.beginPath();
        ctx.arc(sx, sy, s.r * twinkle, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.globalAlpha = 1;
  }

  _drawArenaGrid(ctx, camX, camY, w, h, t) {
    const step = 120;
    const minX = Math.floor((camX - w * 0.6) / step) * step;
    const maxX = Math.ceil((camX + w * 0.6) / step) * step;
    const minY = Math.floor((camY - h * 0.6) / step) * step;
    const maxY = Math.ceil((camY + h * 0.6) / step) * step;

    ctx.strokeStyle = 'rgba(56, 189, 248, 0.055)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let x = minX; x <= maxX; x += step) {
      ctx.moveTo(x, minY);
      ctx.lineTo(x, maxY);
    }
    for (let y = minY; y <= maxY; y += step) {
      ctx.moveTo(minX, y);
      ctx.lineTo(maxX, y);
    }
    ctx.stroke();

    // Subtle polar reference rings
    ctx.strokeStyle = 'rgba(99, 102, 241, 0.08)';
    for (const r of [420, 920]) {
      ctx.beginPath();
      ctx.arc(0, 0, r, 0, Math.PI * 2);
      ctx.stroke();
    }

    // Outer Orbital Containment Ring
    ctx.strokeStyle = `rgba(56, 232, 255, ${(0.38 + Math.sin(t * 3) * 0.1).toFixed(3)})`;
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.arc(0, 0, ARENA_RADIUS, 0, Math.PI * 2);
    ctx.stroke();
  }

  _drawGroundEffects(ctx, engine, t) {
    // Gravity Wells
    for (const gw of engine.gravityWells) {
      const grad = ctx.createRadialGradient(gw.x, gw.y, 4, gw.x, gw.y, gw.radius);
      grad.addColorStop(0, 'rgba(192, 132, 252, 0.55)');
      grad.addColorStop(0.55, 'rgba(126, 34, 206, 0.22)');
      grad.addColorStop(1, 'rgba(126, 34, 206, 0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(gw.x, gw.y, gw.radius, 0, Math.PI * 2);
      ctx.fill();

      ctx.strokeStyle = 'rgba(216, 180, 254, 0.65)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(gw.x, gw.y, gw.radius * (0.45 + ((t * 1.4) % 0.5)), 0, Math.PI * 2);
      ctx.stroke();
    }

    // Dash Wake Plasma
    for (const wk of engine.wakeHazards) {
      const a = Math.min(0.6, wk.life * 0.45);
      ctx.fillStyle = `rgba(45, 212, 191, ${a.toFixed(3)})`;
      ctx.beginPath();
      ctx.arc(wk.x, wk.y, wk.radius, 0, Math.PI * 2);
      ctx.fill();
    }

    // Solar Orbital Lance Telegraphs
    for (const s of engine.solarStrikes) {
      const prog = 1 - s.delay / s.maxDelay;
      ctx.strokeStyle = '#facc15';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(s.x, s.y, s.radius, 0, Math.PI * 2);
      ctx.stroke();
      ctx.fillStyle = `rgba(250, 204, 21, ${(0.12 + prog * 0.28).toFixed(3)})`;
      ctx.beginPath();
      ctx.arc(s.x, s.y, s.radius * prog, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  _drawLoot(ctx, engine, t) {
    // XP & Shard Gems
    const gems = engine.gems.active;
    for (let i = 0; i < gems.length; i++) {
      const g = gems[i];
      ctx.save();
      ctx.translate(g.x, g.y);
      ctx.rotate(t * 2.2 + i);
      ctx.fillStyle = g.color;
      const sz = g.kind === 'shard' ? 6.5 : 4.5;
      ctx.beginPath();
      ctx.moveTo(0, -sz);
      ctx.lineTo(sz * 0.72, 0);
      ctx.lineTo(0, sz);
      ctx.lineTo(-sz * 0.72, 0);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }

    // Supply Cache Chests
    for (const c of engine.chests) {
      const glowR = c.radius + 7 + Math.sin(c.pulse) * 4;
      ctx.strokeStyle = 'rgba(253, 224, 71, 0.55)';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(c.x, c.y, glowR, 0, Math.PI * 2);
      ctx.stroke();

      ctx.save();
      ctx.translate(c.x, c.y);
      ctx.fillStyle = '#fbbf24';
      ctx.strokeStyle = '#fef9c3';
      ctx.lineWidth = 2;
      ctx.fillRect(-12, -10, 24, 20);
      ctx.strokeRect(-12, -10, 24, 20);
      ctx.fillStyle = '#0f172a';
      ctx.fillRect(-12, -2, 24, 4);
      ctx.fillStyle = '#38e8ff';
      ctx.fillRect(-4, -4, 8, 8);
      ctx.restore();
    }
  }

  _drawEnemies(ctx, engine, t) {
    for (let i = 0; i < engine.enemies.length; i++) {
      const e = engine.enemies[i];
      ctx.save();
      ctx.translate(e.x, e.y);

      // Elite Golden Aura
      if (e.isElite) {
        ctx.strokeStyle = 'rgba(253, 224, 71, 0.75)';
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.arc(0, 0, e.radius + 7 + Math.sin(t * 6) * 2, 0, Math.PI * 2);
        ctx.stroke();
      }

      // Dasher Laser Lock Telegraph
      if (e.type === 'dasher' && e.aiState === 'telegraph') {
        ctx.strokeStyle = 'rgba(255, 159, 28, 0.78)';
        ctx.lineWidth = 2;
        ctx.setLineDash([7, 6]);
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.lineTo(Math.cos(e.aimAngle) * 260, Math.sin(e.aimAngle) * 260);
        ctx.stroke();
        ctx.setLineDash([]);
      }

      // Bomber Detonation Ring Telegraph
      if (e.type === 'bomber' && e.fuseTimer > 0) {
        const prog = Math.min(1, e.fuseTimer / 0.72);
        ctx.strokeStyle = 'rgba(244, 63, 94, 0.85)';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(0, 0, 115 * prog, 0, Math.PI * 2);
        ctx.stroke();
      }

      ctx.rotate(e.angle);
      const fill = e.hitFlash > 0 ? '#ffffff' : e.chillTimer > 0 ? '#67e8f9' : e.color;
      const r = e.radius;
      ctx.fillStyle = fill;
      ctx.strokeStyle = e.accent;
      ctx.lineWidth = 1.8;

      if (e.type === 'swarmer' || e.type === 'mite') {
        // Sharp diamond dart
        ctx.beginPath();
        ctx.moveTo(r * 1.25, 0);
        ctx.lineTo(-r * 0.75, -r * 0.8);
        ctx.lineTo(-r * 0.35, 0);
        ctx.lineTo(-r * 0.75, r * 0.8);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      } else if (e.type === 'dasher') {
        // Sleek swept-wing chevron
        ctx.beginPath();
        ctx.moveTo(r * 1.35, 0);
        ctx.lineTo(-r * 0.9, -r);
        ctx.lineTo(-r * 0.25, 0);
        ctx.lineTo(-r * 0.9, r);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      } else if (e.type === 'sniper') {
        // Prism eye diamond
        ctx.beginPath();
        ctx.moveTo(r * 1.1, 0);
        ctx.lineTo(0, -r * 0.95);
        ctx.lineTo(-r * 1.1, 0);
        ctx.lineTo(0, r * 0.95);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#0f172a';
        ctx.beginPath();
        ctx.arc(0, 0, r * 0.38, 0, Math.PI * 2);
        ctx.fill();
      } else if (e.type === 'brute') {
        // Heavy hexagon hull
        this._drawPoly(ctx, 6, r);
        ctx.fill();
        ctx.stroke();
      } else if (e.type === 'splitter') {
        // Octagonal twin-core
        this._drawPoly(ctx, 8, r);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#064e3b';
        ctx.beginPath();
        ctx.arc(-r * 0.28, 0, r * 0.25, 0, Math.PI * 2);
        ctx.arc(r * 0.28, 0, r * 0.25, 0, Math.PI * 2);
        ctx.fill();
      } else {
        // Void Bomber unstable orb
        const pulse = 1 + Math.sin(t * (e.fuseTimer > 0 ? 28 : 8)) * 0.12;
        ctx.beginPath();
        ctx.arc(0, 0, r * pulse, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }

      // Rotating Energy Shield Ring (Brutes)
      if (e.shield > 0) {
        ctx.strokeStyle = 'rgba(125, 211, 252, 0.9)';
        ctx.lineWidth = 3;
        const arcSpan = Math.PI * 2 * (e.shield / e.maxShield);
        ctx.beginPath();
        ctx.arc(0, 0, r + 6, t * 2, t * 2 + arcSpan);
        ctx.stroke();
      }

      ctx.restore();

      // Tiny crisp HP bar when damaged
      if (e.hp < e.maxHp || e.isElite) {
        const bw = e.radius * 2;
        const bx = e.x - bw * 0.5;
        const by = e.y - e.radius - 11;
        ctx.fillStyle = 'rgba(15, 23, 42, 0.8)';
        ctx.fillRect(bx, by, bw, 4);
        ctx.fillStyle = e.isElite ? '#fde047' : '#fb7185';
        ctx.fillRect(bx, by, bw * Math.max(0, e.hp / e.maxHp), 4);
      }
    }
  }

  _drawBoss(ctx, b, t) {
    ctx.save();
    ctx.translate(b.x, b.y);

    // Laser Sweep Telegraph / Active Beams
    if (b.laserTelegraph > 0 || b.laserActive > 0) {
      const live = b.laserActive > 0;
      for (let k = 0; k < 4; k++) {
        const a = b.laserAngle + (k * Math.PI) / 2;
        ctx.strokeStyle = live ? '#fef08a' : 'rgba(251, 191, 36, 0.55)';
        ctx.lineWidth = live ? 16 : 3;
        if (!live) ctx.setLineDash([10, 8]);
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.lineTo(Math.cos(a) * 540, Math.sin(a) * 540);
        ctx.stroke();
        ctx.setLineDash([]);
      }
    }

    // Gravity Pull Visual
    if (b.pullTelegraph > 0) {
      ctx.strokeStyle = 'rgba(244, 63, 94, 0.5)';
      ctx.lineWidth = 3;
      const ringR = 320 * (1 - ((t * 1.5) % 1));
      ctx.beginPath();
      ctx.arc(0, 0, ringR, 0, Math.PI * 2);
      ctx.stroke();
    }

    // Outer Halo
    ctx.strokeStyle = b.color;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(0, 0, b.radius + 14, t, t + Math.PI * 1.45);
    ctx.stroke();

    // Boss Shield
    if (b.shield > 0) {
      ctx.strokeStyle = '#7dd3fc';
      ctx.lineWidth = 4.5;
      ctx.beginPath();
      ctx.arc(0, 0, b.radius + 8, -t * 1.6, -t * 1.6 + Math.PI * 2 * (b.shield / b.maxShield));
      ctx.stroke();
    }

    // Distinct Boss Geometry
    ctx.rotate(b.angle);
    ctx.fillStyle = b.hitFlash > 0 ? '#ffffff' : b.color;
    ctx.strokeStyle = b.accent;
    ctx.lineWidth = 3;

    if (b.pattern === 'solaris') {
      this._drawStar(ctx, 8, b.radius * 1.15, b.radius * 0.72);
    } else if (b.pattern === 'chrono') {
      this._drawPoly(ctx, 5, b.radius * 1.12);
    } else {
      this._drawPoly(ctx, 12, b.radius);
    }
    ctx.fill();
    ctx.stroke();

    // Glowing Boss Core
    ctx.fillStyle = '#090d1f';
    ctx.beginPath();
    ctx.arc(0, 0, b.radius * 0.42, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = b.accent;
    ctx.beginPath();
    ctx.arc(0, 0, b.radius * (0.2 + Math.sin(t * 7) * 0.04), 0, Math.PI * 2);
    ctx.fill();

    ctx.restore();
  }

  _drawPlayer(ctx, engine, t) {
    const p = engine.player;
    const u = p.upgrades;

    // Orbital Blades
    if (u.orbital_blades > 0) {
      const lv = u.orbital_blades;
      const evolved = (u.evo_supernova_ring || 0) > 0;
      const count = evolved ? 7 : lv + 1;
      const orbitR = 76 + lv * 9 + (evolved ? 14 : 0);

      ctx.strokeStyle = evolved ? 'rgba(253, 224, 71, 0.28)' : 'rgba(46, 242, 164, 0.2)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(p.x, p.y, orbitR, 0, Math.PI * 2);
      ctx.stroke();

      for (let i = 0; i < count; i++) {
        const a = p.orbitalAngle + (i * Math.PI * 2) / count;
        const bx = p.x + Math.cos(a) * orbitR;
        const by = p.y + Math.sin(a) * orbitR;
        ctx.save();
        ctx.translate(bx, by);
        ctx.rotate(a + Math.PI * 0.5);
        ctx.fillStyle = evolved ? '#fde047' : '#2ef2a4';
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(16, 0);
        ctx.lineTo(0, -6);
        ctx.lineTo(-14, 0);
        ctx.lineTo(0, 6);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        ctx.restore();
      }
    }

    // Wingman Drones
    if (u.wingman_drones > 0) {
      const lv = u.wingman_drones;
      const count = lv >= 4 ? 3 : lv >= 2 ? 2 : 1;
      for (let i = 0; i < count; i++) {
        const a = p.droneAngle + (i * Math.PI * 2) / count;
        const dx = p.x + Math.cos(a) * 52;
        const dy = p.y + Math.sin(a) * 52;
        ctx.save();
        ctx.translate(dx, dy);
        ctx.rotate(a + Math.PI * 0.5);
        ctx.fillStyle = '#a3e635';
        ctx.beginPath();
        ctx.moveTo(9, 0);
        ctx.lineTo(-6, -6);
        ctx.lineTo(-3, 0);
        ctx.lineTo(-6, 6);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
      }
    }

    // Player Ship + Radial Dash Cooldown Halo
    ctx.save();
    ctx.translate(p.x, p.y);

    // Dash Cooldown Ring
    const dashReadyFrac = p.dashCooldown <= 0 ? 1 : 1 - p.dashCooldown / p.dashMaxCooldown;
    ctx.strokeStyle = dashReadyFrac >= 1 ? 'rgba(56, 232, 255, 0.72)' : 'rgba(148, 163, 184, 0.35)';
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    ctx.arc(0, 0, p.radius + 11, -Math.PI * 0.5, -Math.PI * 0.5 + Math.PI * 2 * dashReadyFrac);
    ctx.stroke();

    // Invulnerability Shimmer
    if (p.invulnTimer > 0) {
      ctx.strokeStyle = 'rgba(253, 224, 71, 0.85)';
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.arc(0, 0, p.radius + 17 + Math.sin(t * 24) * 2, 0, Math.PI * 2);
      ctx.stroke();
    }

    // Ship Body
    ctx.rotate(p.angle);
    const shipGrad = ctx.createLinearGradient(-16, 0, 20, 0);
    shipGrad.addColorStop(0, p.hitFlash > 0 ? '#ff4d6d' : '#0ea5e9');
    shipGrad.addColorStop(1, p.hitFlash > 0 ? '#ffffff' : '#67e8f9');
    ctx.fillStyle = shipGrad;
    ctx.strokeStyle = '#e0f2fe';
    ctx.lineWidth = 2;

    ctx.beginPath();
    ctx.moveTo(20, 0);
    ctx.lineTo(-12, -13);
    ctx.lineTo(-6, 0);
    ctx.lineTo(-12, 13);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Glowing Aether Core Center
    ctx.fillStyle = '#fde047';
    ctx.beginPath();
    ctx.arc(2, 0, 4.5, 0, Math.PI * 2);
    ctx.fill();

    ctx.restore();
  }

  _drawProjectilesAndFx(ctx, engine) {
    // Railgun Beams
    for (const bm of engine.beams.active) {
      const alpha = bm.life / bm.maxLife;
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.strokeStyle = bm.color;
      ctx.lineWidth = bm.width * 1.4;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(bm.x1, bm.y1);
      ctx.lineTo(bm.x2, bm.y2);
      ctx.stroke();

      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = bm.width * 0.45;
      ctx.stroke();
      ctx.restore();
    }

    // Chain Lightning Arcs
    for (const arc of engine.arcs.active) {
      if (arc.points.length < 2) continue;
      ctx.save();
      ctx.globalAlpha = arc.life / arc.maxLife;
      ctx.strokeStyle = arc.color;
      ctx.lineWidth = 3.2;
      ctx.beginPath();
      ctx.moveTo(arc.points[0].x, arc.points[0].y);
      for (let i = 1; i < arc.points.length; i++) {
        const prev = arc.points[i - 1];
        const curr = arc.points[i];
        const mx = (prev.x + curr.x) * 0.5 + (Math.sin(i * 19 + arc.life * 90) * 14);
        const my = (prev.y + curr.y) * 0.5 + (Math.cos(i * 23 + arc.life * 90) * 14);
        ctx.lineTo(mx, my);
        ctx.lineTo(curr.x, curr.y);
      }
      ctx.stroke();
      ctx.restore();
    }

    // Player Projectiles
    for (const pr of engine.projectiles.active) {
      ctx.fillStyle = pr.isCrit ? '#fde047' : pr.color;
      ctx.beginPath();
      ctx.arc(pr.x, pr.y, pr.radius, 0, Math.PI * 2);
      ctx.fill();
    }

    // Enemy Projectiles
    for (const ep of engine.enemyProjectiles.active) {
      ctx.fillStyle = ep.color;
      ctx.beginPath();
      ctx.arc(ep.x, ep.y, ep.radius, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(ep.x, ep.y, ep.radius * 0.42, 0, Math.PI * 2);
      ctx.fill();
    }

    // Shockwaves
    for (const sw of engine.shockwaves.active) {
      ctx.save();
      ctx.globalAlpha = sw.life / sw.maxLife;
      ctx.strokeStyle = sw.color;
      ctx.lineWidth = sw.lineWidth;
      ctx.beginPath();
      ctx.arc(sw.x, sw.y, sw.r, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    // Particles
    for (const pt of engine.particles.active) {
      ctx.globalAlpha = Math.max(0, pt.life / pt.maxLife);
      ctx.fillStyle = pt.color;
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, pt.size, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;

    // Floating Damage & Crit Numbers
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (const pop of engine.popups.active) {
      ctx.save();
      ctx.globalAlpha = Math.min(1, (pop.life / pop.maxLife) * 1.4);
      const px = Math.round(13 * pop.scale);
      ctx.font = `700 ${px}px "Segoe UI", Inter, system-ui, sans-serif`;
      ctx.fillStyle = 'rgba(4, 6, 17, 0.78)';
      ctx.fillText(pop.text, pop.x + 1, pop.y + 1);
      ctx.fillStyle = pop.color;
      ctx.fillText(pop.text, pop.x, pop.y);
      ctx.restore();
    }
  }

  _drawVirtualJoystick(ctx) {
    const j = this.joystick;
    ctx.save();
    ctx.strokeStyle = 'rgba(56, 232, 255, 0.45)';
    ctx.fillStyle = 'rgba(15, 23, 42, 0.35)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(j.originX, j.originY, 54, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = 'rgba(56, 232, 255, 0.78)';
    ctx.beginPath();
    ctx.arc(j.curX, j.curY, 22, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  _drawPoly(ctx, sides, r) {
    ctx.beginPath();
    for (let i = 0; i < sides; i++) {
      const a = (i * Math.PI * 2) / sides;
      const x = Math.cos(a) * r;
      const y = Math.sin(a) * r;
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.closePath();
  }

  _drawStar(ctx, spikes, outerR, innerR) {
    ctx.beginPath();
    for (let i = 0; i < spikes * 2; i++) {
      const r = i % 2 === 0 ? outerR : innerR;
      const a = (i * Math.PI) / spikes;
      const x = Math.cos(a) * r;
      const y = Math.sin(a) * r;
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.closePath();
  }
}
