/**
 * Cosmic Drop: Orbital Merge — DPR-Capped (<=2) Glossy 3D Canvas 2D Renderer
 * Draws luminous cosmic container, multi-stop radial shaded planets, orbital rings,
 * animated cute expressions, squash-and-stretch, drop laser preview, particles,
 * shockwaves, floating popups, and pulsing danger-line countdown ring.
 */

import {
  CORNER_BEVEL,
  DANGER_GRACE_SECONDS,
  DANGER_LINE_Y,
  FLOOR_Y,
  INNER_LEFT,
  INNER_RIGHT,
  SPAWN_Y,
  WORLD_HEIGHT,
  WORLD_WIDTH,
  getOrbDef,
  getThemeDef,
} from './orbs.js';

const STAR_COUNT = 46;

function buildBackgroundStars() {
  const stars = [];
  let s = 1337;
  const rand = () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
  for (let i = 0; i < STAR_COUNT; i++) {
    stars.push({
      x: rand() * WORLD_WIDTH,
      y: rand() * WORLD_HEIGHT,
      r: 0.7 + rand() * 1.8,
      phase: rand() * Math.PI * 2,
      speed: 0.9 + rand() * 1.8,
    });
  }
  return stars;
}

/**
 * Shared procedural glossy planet painter — used both on the main stage and
 * mini preview canvases (Next Orb & Evolution Wheel icons).
 */
export function drawGlossyOrb(ctx, tier, cx, cy, r, opts = {}) {
  const def = getOrbDef(tier);
  const angle = opts.angle || 0;
  const squash = opts.squash || 0;
  const time = opts.time || 0;
  const happy = Boolean(opts.happy);
  const falling = Boolean(opts.falling);
  const inDanger = Boolean(opts.inDanger);
  const blink = Boolean(opts.blink);
  const showFace = opts.showFace !== false;
  const drawShadow = opts.drawShadow !== false;

  ctx.save();
  ctx.translate(cx, cy);

  // Elastic squash-and-stretch (volume preserving)
  const sx = Math.max(0.76, Math.min(1.32, 1 + squash));
  const sy = Math.max(0.76, Math.min(1.32, 1 / sx));
  ctx.scale(sx, sy);

  // Soft contact shadow / ambient aura
  if (drawShadow) {
    ctx.save();
    const glow = ctx.createRadialGradient(0, r * 0.14, r * 0.35, 0, r * 0.14, r * 1.24);
    glow.addColorStop(0, def.glowColor);
    glow.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(0, r * 0.14, r * 1.24, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  // Back half of orbital ring (Golden Saturn, Prism Pulsar, Aether Supernova)
  if (def.hasRing) {
    drawOrbitalRing(ctx, r, def.ringColor, -0.32, true, tier === 10);
  }

  // Solar Crown / Supernova outer radiant flares
  if (def.detail === 'flares' || def.detail === 'supernova') {
    const spikes = def.detail === 'supernova' ? 12 : 10;
    ctx.save();
    ctx.rotate(time * 0.45);
    ctx.fillStyle = def.detail === 'supernova' ? 'rgba(122, 247, 255, 0.28)' : 'rgba(255, 224, 71, 0.28)';
    ctx.beginPath();
    for (let i = 0; i < spikes * 2; i++) {
      const a = (i * Math.PI) / spikes;
      const rad = i % 2 === 0 ? r * 1.18 : r * 0.96;
      const px = Math.cos(a) * rad;
      const py = Math.sin(a) * rad;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  // Main 3D multi-stop shaded sphere
  const sphereGrad = ctx.createRadialGradient(-r * 0.34, -r * 0.36, r * 0.08, 0, 0, r);
  sphereGrad.addColorStop(0, def.coreColor);
  sphereGrad.addColorStop(0.45, def.midColor);
  sphereGrad.addColorStop(0.88, def.edgeColor);
  sphereGrad.addColorStop(1, def.rimColor);

  ctx.beginPath();
  ctx.arc(0, 0, r, 0, Math.PI * 2);
  ctx.fillStyle = sphereGrad;
  ctx.fill();

  // Clip interior for planetary textures & glossy rim
  ctx.save();
  ctx.beginPath();
  ctx.arc(0, 0, r, 0, Math.PI * 2);
  ctx.clip();

  // Planetary surface markings rotating with spin angle
  ctx.save();
  ctx.rotate(angle);
  drawPlanetDetail(ctx, r, def.detail, def.rimColor, time);
  ctx.restore();

  // Bottom-right subtle inner bounce rim crescent
  ctx.strokeStyle = def.rimColor;
  ctx.globalAlpha = 0.42;
  ctx.lineWidth = Math.max(1.5, r * 0.09);
  ctx.beginPath();
  ctx.arc(0, 0, r * 0.92, 0.15, Math.PI * 0.72);
  ctx.stroke();
  ctx.globalAlpha = 1;

  // Crisp top-left glossy glass specular highlight
  ctx.save();
  ctx.translate(-r * 0.34, -r * 0.36);
  ctx.rotate(-0.55);
  ctx.fillStyle = 'rgba(255, 255, 255, 0.62)';
  ctx.beginPath();
  ctx.ellipse(0, 0, r * 0.28, r * 0.15, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = 'rgba(255, 255, 255, 0.85)';
  ctx.beginPath();
  ctx.arc(-r * 0.11, -r * 0.02, r * 0.065, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  ctx.restore(); // End sphere clip

  // Subtle dark-glass outer border for razor-sharp visual separation in dense piles
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.32)';
  ctx.lineWidth = Math.max(1, r * 0.035);
  ctx.beginPath();
  ctx.arc(0, 0, r - 0.5, 0, Math.PI * 2);
  ctx.stroke();

  // Cute expressive animated face (upright-biased with playful soft tilt)
  if (showFace && r >= 13) {
    ctx.save();
    ctx.rotate(Math.sin(angle) * 0.2);
    drawCuteFace(ctx, r, { happy, falling, inDanger, blink });
    ctx.restore();
  }

  // Front half of orbital ring
  if (def.hasRing) {
    drawOrbitalRing(ctx, r, def.ringColor, -0.32, false, tier === 10);
  }

  ctx.restore();
}

function drawOrbitalRing(ctx, r, color, tilt, isBack, doubleRing) {
  ctx.save();
  ctx.rotate(tilt);
  ctx.strokeStyle = color;
  ctx.lineWidth = Math.max(2.2, r * 0.12);
  ctx.lineCap = 'round';
  ctx.beginPath();
  if (isBack) {
    ctx.ellipse(0, 0, r * 1.44, r * 0.4, 0, Math.PI, Math.PI * 2);
  } else {
    ctx.ellipse(0, 0, r * 1.44, r * 0.4, 0, 0, Math.PI);
  }
  ctx.stroke();

  if (doubleRing) {
    ctx.strokeStyle = 'rgba(122, 247, 255, 0.72)';
    ctx.lineWidth = Math.max(1.5, r * 0.065);
    ctx.beginPath();
    if (isBack) {
      ctx.ellipse(0, 0, r * 1.62, r * 0.5, 0, Math.PI, Math.PI * 2);
    } else {
      ctx.ellipse(0, 0, r * 1.62, r * 0.5, 0, 0, Math.PI);
    }
    ctx.stroke();
  }
  ctx.restore();
}

function drawPlanetDetail(ctx, r, detail, rimColor, time) {
  ctx.fillStyle = 'rgba(255, 255, 255, 0.22)';
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.22)';

  if (detail === 'speckles') {
    const pts = [[-0.3, 0.25], [0.35, -0.15], [0.1, 0.45], [-0.4, -0.25]];
    for (const [px, py] of pts) {
      ctx.beginPath();
      ctx.arc(px * r, py * r, r * 0.09, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (detail === 'craters') {
    ctx.fillStyle = 'rgba(65, 95, 145, 0.24)';
    ctx.beginPath();
    ctx.arc(r * 0.34, r * 0.28, r * 0.19, 0, Math.PI * 2);
    ctx.arc(-r * 0.36, r * 0.34, r * 0.13, 0, Math.PI * 2);
    ctx.arc(r * 0.18, -r * 0.4, r * 0.11, 0, Math.PI * 2);
    ctx.fill();
  } else if (detail === 'bands' || detail === 'saturn_bands') {
    ctx.lineWidth = r * 0.16;
    ctx.strokeStyle = detail === 'saturn_bands' ? 'rgba(255, 245, 194, 0.28)' : 'rgba(255, 195, 130, 0.25)';
    ctx.beginPath();
    ctx.moveTo(-r * 1.1, -r * 0.18);
    ctx.quadraticCurveTo(0, -r * 0.02, r * 1.1, -r * 0.18);
    ctx.moveTo(-r * 1.1, r * 0.32);
    ctx.quadraticCurveTo(0, r * 0.46, r * 1.1, r * 0.32);
    ctx.stroke();
  } else if (detail === 'facets') {
    ctx.strokeStyle = 'rgba(212, 255, 239, 0.28)';
    ctx.lineWidth = Math.max(1.2, r * 0.05);
    ctx.beginPath();
    ctx.moveTo(-r * 0.55, -r * 0.1);
    ctx.lineTo(0, -r * 0.65);
    ctx.lineTo(r * 0.58, 0.05 * r);
    ctx.lineTo(0, r * 0.65);
    ctx.closePath();
    ctx.stroke();
  } else if (detail === 'waves') {
    ctx.lineWidth = r * 0.12;
    ctx.strokeStyle = 'rgba(204, 246, 255, 0.25)';
    for (const oy of [-0.26, 0.24]) {
      ctx.beginPath();
      ctx.moveTo(-r, oy * r);
      ctx.bezierCurveTo(-r * 0.35, (oy - 0.16) * r, r * 0.35, (oy + 0.16) * r, r, oy * r);
      ctx.stroke();
    }
  } else if (detail === 'swirl' || detail === 'corona') {
    ctx.strokeStyle = rimColor;
    ctx.globalAlpha = 0.26;
    ctx.lineWidth = r * 0.09;
    ctx.beginPath();
    ctx.arc(0, 0, r * 0.58, 0.4, Math.PI * 1.55);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(0, 0, r * 0.34, Math.PI, Math.PI * 2.25);
    ctx.stroke();
    ctx.globalAlpha = 1;
  } else if (detail === 'prism' || detail === 'supernova') {
    ctx.save();
    ctx.rotate(time * 0.6);
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.32)';
    ctx.lineWidth = Math.max(1.5, r * 0.045);
    for (let k = 0; k < 3; k++) {
      ctx.rotate(Math.PI / 3);
      ctx.beginPath();
      ctx.ellipse(0, 0, r * 0.72, r * 0.24, 0, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.restore();
  } else if (detail === 'flares') {
    ctx.fillStyle = 'rgba(255, 255, 255, 0.22)';
    ctx.beginPath();
    ctx.arc(0, 0, r * 0.5, 0, Math.PI * 2);
    ctx.fill();
  }
}

function drawCuteFace(ctx, r, state) {
  const eyeX = r * 0.27;
  const eyeY = -r * 0.02;
  const eyeR = Math.max(2.0, r * 0.105);
  const mouthY = r * 0.19;

  ctx.save();
  // Rosy cheeks
  ctx.fillStyle = 'rgba(255, 130, 175, 0.42)';
  ctx.beginPath();
  ctx.ellipse(-eyeX * 1.28, mouthY - r * 0.05, r * 0.12, r * 0.075, 0, 0, Math.PI * 2);
  ctx.ellipse(eyeX * 1.28, mouthY - r * 0.05, r * 0.12, r * 0.075, 0, 0, Math.PI * 2);
  ctx.fill();

  ctx.strokeStyle = '#18102b';
  ctx.fillStyle = '#18102b';
  ctx.lineWidth = Math.max(1.4, r * 0.06);
  ctx.lineCap = 'round';

  if (state.happy) {
    // Happy squinting ^ ^ eyes on merge!
    for (const dir of [-1, 1]) {
      ctx.beginPath();
      ctx.arc(dir * eyeX, eyeY + eyeR * 0.35, eyeR * 1.05, Math.PI * 1.12, Math.PI * 1.88);
      ctx.stroke();
    }
    // Big cheerful open smile
    ctx.beginPath();
    ctx.arc(0, mouthY - r * 0.04, r * 0.16, 0.1, Math.PI - 0.1);
    ctx.fill();
  } else if (state.inDanger) {
    // Wide-eyed worried look near danger line
    for (const dir of [-1, 1]) {
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(dir * eyeX, eyeY, eyeR * 1.35, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#18102b';
      ctx.beginPath();
      ctx.arc(dir * eyeX, eyeY, eyeR * 0.62, 0, Math.PI * 2);
      ctx.fill();
    }
    // Wavy nervous O mouth
    ctx.beginPath();
    ctx.ellipse(0, mouthY + r * 0.02, r * 0.09, r * 0.11, 0, 0, Math.PI * 2);
    ctx.stroke();
  } else if (state.falling) {
    // Surprised falling wide eyes + cute O mouth
    for (const dir of [-1, 1]) {
      ctx.fillStyle = '#18102b';
      ctx.beginPath();
      ctx.arc(dir * eyeX, eyeY, eyeR * 1.18, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(dir * eyeX - eyeR * 0.32, eyeY - eyeR * 0.32, eyeR * 0.42, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.fillStyle = '#18102b';
    ctx.beginPath();
    ctx.ellipse(0, mouthY + r * 0.02, r * 0.085, r * 0.105, 0, 0, Math.PI * 2);
    ctx.fill();
  } else if (state.blink) {
    // Soft blink
    for (const dir of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(dir * eyeX - eyeR, eyeY);
      ctx.lineTo(dir * eyeX + eyeR, eyeY);
      ctx.stroke();
    }
    ctx.beginPath();
    ctx.arc(0, mouthY - r * 0.04, r * 0.12, 0.2, Math.PI - 0.2);
    ctx.stroke();
  } else {
    // Cute sparkling glossy eyes + friendly smile
    for (const dir of [-1, 1]) {
      ctx.fillStyle = '#18102b';
      ctx.beginPath();
      ctx.arc(dir * eyeX, eyeY, eyeR, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(dir * eyeX - eyeR * 0.32, eyeY - eyeR * 0.32, eyeR * 0.38, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.arc(dir * eyeX + eyeR * 0.28, eyeY + eyeR * 0.26, eyeR * 0.18, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.beginPath();
    ctx.arc(0, mouthY - r * 0.05, r * 0.125, 0.18, Math.PI - 0.18);
    ctx.stroke();
  }
  ctx.restore();
}

export class CosmicRenderer {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.dpr = 1;
    this.cssWidth = WORLD_WIDTH;
    this.cssHeight = WORLD_HEIGHT;
    this.scale = 1;
    this.offsetX = 0;
    this.offsetY = 0;
    this.stars = buildBackgroundStars();
    this.resize();
  }

  resize() {
    const parent = this.canvas.parentElement;
    const rect = parent ? parent.getBoundingClientRect() : { width: WORLD_WIDTH, height: WORLD_HEIGHT };
    const availW = rect.width > 0 ? Math.max(140, rect.width) : WORLD_WIDTH;
    const availH = rect.height > 0 ? Math.max(200, rect.height) : WORLD_HEIGHT;

    // Fit 380x560 world proportionally inside container with crisp DPR <= 2
    const aspect = WORLD_WIDTH / WORLD_HEIGHT;
    let targetW = availW;
    let targetH = targetW / aspect;
    if (targetH > availH) {
      targetH = availH;
      targetW = targetH * aspect;
    }

    this.cssWidth = Math.floor(targetW);
    this.cssHeight = Math.floor(targetH);
    this.dpr = Math.min(window.devicePixelRatio || 1, 2);

    this.canvas.style.width = `${this.cssWidth}px`;
    this.canvas.style.height = `${this.cssHeight}px`;
    this.canvas.width = Math.round(this.cssWidth * this.dpr);
    this.canvas.height = Math.round(this.cssHeight * this.dpr);

    this.scale = this.cssWidth / WORLD_WIDTH;
    this.offsetX = 0;
    this.offsetY = 0;
  }

  clientXToWorldX(clientX) {
    const rect = this.canvas.getBoundingClientRect();
    if (!rect.width) return WORLD_WIDTH * 0.5;
    return ((clientX - rect.left) / rect.width) * WORLD_WIDTH;
  }

  render(engine) {
    const ctx = this.ctx;
    const theme = getThemeDef(engine.profile.selectedTheme);

    ctx.save();
    ctx.setTransform(this.dpr * this.scale, 0, 0, this.dpr * this.scale, 0, 0);

    // Subtle screen shake on big merges / power-ups
    if (engine.screenShake > 0.2 && !engine.profile.settings.reduceMotion) {
      const mag = engine.screenShake;
      const sx = (Math.sin(engine.time * 57) * mag) * 0.55;
      const sy = (Math.cos(engine.time * 43) * mag) * 0.55;
      ctx.translate(sx, sy);
    }

    this._drawBackdrop(ctx, theme, engine.time);
    this._drawGlassContainer(ctx, theme, engine);

    // Drop laser guide & hovering orb while playing
    if (engine.state === 'playing') {
      this._drawAimPreview(ctx, theme, engine);
    }

    // Laser Zap beams
    for (const beam of engine.laserBeams) {
      ctx.save();
      ctx.globalAlpha = Math.max(0, beam.alpha);
      const grad = ctx.createLinearGradient(beam.x, 0, beam.x, beam.yEnd);
      grad.addColorStop(0, 'rgba(94, 242, 255, 0.1)');
      grad.addColorStop(1, '#5ef2ff');
      ctx.strokeStyle = grad;
      ctx.lineWidth = 8 * beam.alpha + 2;
      ctx.beginPath();
      ctx.moveTo(beam.x, 20);
      ctx.lineTo(beam.x, beam.yEnd);
      ctx.stroke();
      ctx.restore();
    }

    // Render all physics orbs sorted subtly by id for stable layering
    for (let i = 0; i < engine.orbs.length; i++) {
      const o = engine.orbs[i];
      const blinkCycle = (engine.time + o.blinkPhase) % 4.4;
      const isBlinking = blinkCycle > 4.24;
      const isFalling = (!o.hasTouched && o.vy > 140) || o.vy > 280;

      drawGlossyOrb(ctx, o.tier, o.x, o.y, o.r, {
        angle: o.angle,
        squash: o.squash,
        time: engine.time,
        happy: o.happyTimer > 0,
        falling: isFalling,
        inDanger: o.inDanger,
        blink: isBlinking,
      });

      // Highlight highest danger orb with glowing countdown ring
      if (engine.dangerActive && o.id === engine.dangerOrbId && engine.dangerTimer > 0.05) {
        this._drawDangerCountdownRing(ctx, o, engine.dangerTimer);
      }
    }

    // Shockwave rings
    for (const sw of engine.shockwaves) {
      ctx.save();
      ctx.globalAlpha = Math.max(0, sw.alpha);
      ctx.strokeStyle = sw.color;
      ctx.lineWidth = 3.5;
      ctx.beginPath();
      ctx.arc(sw.x, sw.y, sw.r, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    // Radial star confetti & dust particles
    for (const p of engine.particles) {
      const alpha = Math.max(0, Math.min(1, p.life / p.maxLife));
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.translate(p.x, p.y);
      ctx.rotate(p.rot);
      ctx.fillStyle = p.color;
      if (p.star) {
        this._drawStar4(ctx, p.size);
      } else {
        ctx.beginPath();
        ctx.arc(0, 0, p.size * 0.6, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    // Floating score / combo / discovery popups
    for (const pop of engine.popups) {
      const alpha = Math.max(0, Math.min(1, pop.life / (pop.maxLife * 0.45)));
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.font = `800 ${Math.round(16 * pop.scale)}px "Segoe UI", system-ui, sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.lineWidth = 4;
      ctx.strokeStyle = 'rgba(7, 11, 31, 0.85)';
      ctx.strokeText(pop.text, pop.x, pop.y);
      ctx.fillStyle = pop.color;
      ctx.fillText(pop.text, pop.x, pop.y);
      ctx.restore();
    }

    // Top-right active combo pill inside stage
    if (engine.state === 'playing' && engine.comboCount >= 2 && engine.comboTimer > 0) {
      this._drawComboBadge(ctx, engine.comboCount, engine.comboTimer);
    }

    // Screen flash on supernova / emergency clear
    if (engine.flashAlpha > 0.01) {
      ctx.save();
      ctx.fillStyle = `rgba(255, 250, 220, ${engine.flashAlpha * 0.45})`;
      ctx.fillRect(0, 0, WORLD_WIDTH, WORLD_HEIGHT);
      ctx.restore();
    }

    ctx.restore();
  }

  _drawBackdrop(ctx, theme, time) {
    const bg = ctx.createLinearGradient(0, 0, 0, WORLD_HEIGHT);
    bg.addColorStop(0, theme.bgTop);
    bg.addColorStop(1, theme.bgBottom);
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, WORLD_WIDTH, WORLD_HEIGHT);

    // Soft glowing nebula clouds
    const n1 = ctx.createRadialGradient(80, 140, 10, 80, 140, 190);
    n1.addColorStop(0, theme.nebulaA);
    n1.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = n1;
    ctx.fillRect(0, 0, WORLD_WIDTH, WORLD_HEIGHT);

    const n2 = ctx.createRadialGradient(310, 420, 12, 310, 420, 210);
    n2.addColorStop(0, theme.nebulaB);
    n2.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = n2;
    ctx.fillRect(0, 0, WORLD_WIDTH, WORLD_HEIGHT);

    // Twinkling stars
    ctx.fillStyle = theme.starTint;
    for (const star of this.stars) {
      const a = 0.28 + 0.55 * (0.5 + 0.5 * Math.sin(time * star.speed + star.phase));
      ctx.globalAlpha = a;
      ctx.beginPath();
      ctx.arc(star.x, star.y, star.r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  _drawGlassContainer(ctx, theme, engine) {
    const topY = DANGER_LINE_Y - 12;
    const left = INNER_LEFT;
    const right = INNER_RIGHT;
    const bottom = FLOOR_Y;
    const b = CORNER_BEVEL;

    // Container interior translucent fill
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(left, topY);
    ctx.lineTo(left, bottom - b);
    ctx.quadraticCurveTo(left, bottom, left + b, bottom);
    ctx.lineTo(right - b, bottom);
    ctx.quadraticCurveTo(right, bottom, right, bottom - b);
    ctx.lineTo(right, topY);
    ctx.closePath();

    ctx.fillStyle = theme.glassFill;
    ctx.fill();

    // Subtle interior cosmic grid shimmer
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.035)';
    ctx.lineWidth = 1;
    for (let gx = left + 44; gx < right; gx += 44) {
      ctx.beginPath();
      ctx.moveTo(gx, DANGER_LINE_Y);
      ctx.lineTo(gx, bottom - 4);
      ctx.stroke();
    }

    // Outer luminous glass vessel walls (left, curved bottom, right)
    ctx.shadowColor = theme.glassGlow;
    ctx.shadowBlur = 14;
    ctx.strokeStyle = theme.glassBorder;
    ctx.lineWidth = 3.2;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(left, topY);
    ctx.lineTo(left, bottom - b);
    ctx.quadraticCurveTo(left, bottom, left + b, bottom);
    ctx.lineTo(right - b, bottom);
    ctx.quadraticCurveTo(right, bottom, right, bottom - b);
    ctx.lineTo(right, topY);
    ctx.stroke();
    ctx.shadowBlur = 0;
    ctx.restore();

    // Danger Laser Line
    const dangerRatio = Math.min(1, engine.dangerTimer / DANGER_GRACE_SECONDS);
    const pulse = engine.dangerActive ? (0.55 + 0.45 * Math.sin(engine.time * 12)) : 0;

    ctx.save();
    ctx.setLineDash([8, 7]);
    ctx.lineWidth = engine.dangerActive ? 2.6 : 1.5;
    ctx.strokeStyle = engine.dangerActive
      ? `rgba(255, 77, 109, ${0.65 + pulse * 0.35})`
      : 'rgba(148, 163, 184, 0.35)';
    if (engine.dangerActive) {
      ctx.shadowColor = 'rgba(255, 77, 109, 0.9)';
      ctx.shadowBlur = 10;
    }
    ctx.beginPath();
    ctx.moveTo(left + 4, DANGER_LINE_Y);
    ctx.lineTo(right - 4, DANGER_LINE_Y);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.shadowBlur = 0;

    // Danger countdown banner pill when active
    if (dangerRatio > 0.04) {
      const rem = Math.max(0, DANGER_GRACE_SECONDS - engine.dangerTimer).toFixed(1);
      ctx.fillStyle = 'rgba(225, 29, 72, 0.9)';
      ctx.beginPath();
      ctx.roundRect(WORLD_WIDTH * 0.5 - 64, DANGER_LINE_Y - 14, 128, 22, 11);
      ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.font = '800 11px "Segoe UI", system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(`OVERFLOW ${rem}s`, WORLD_WIDTH * 0.5, DANGER_LINE_Y - 3);
    }
    ctx.restore();
  }

  _drawAimPreview(ctx, theme, engine) {
    const def = getOrbDef(engine.currentTier);
    const x = engine.aimX;
    const landY = engine.computeDropLandingY();
    const bob = Math.sin(engine.time * 4.2) * 2.2;

    // Dotted vertical laser drop guide
    ctx.save();
    const grad = ctx.createLinearGradient(x, SPAWN_Y + def.radius, x, landY);
    grad.addColorStop(0, theme.guideColor);
    grad.addColorStop(1, 'rgba(255, 255, 255, 0.08)');
    ctx.strokeStyle = grad;
    ctx.lineWidth = 2;
    ctx.setLineDash([5, 6]);
    ctx.beginPath();
    ctx.moveTo(x, SPAWN_Y + def.radius + 2);
    ctx.lineTo(x, Math.max(SPAWN_Y + def.radius + 4, landY));
    ctx.stroke();
    ctx.setLineDash([]);

    // Soft target landing ring
    ctx.strokeStyle = def.glowColor;
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.arc(x, landY, def.radius * 0.85, 0, Math.PI * 2);
    ctx.stroke();

    // Hovering orb ready to drop (slight translucent fade during tiny 0.42s cooldown)
    const readyAlpha = engine.dropCooldown > 0 ? 0.5 : 1;
    ctx.globalAlpha = readyAlpha;
    drawGlossyOrb(ctx, engine.currentTier, x, SPAWN_Y + bob, def.radius, {
      time: engine.time,
      happy: false,
      drawShadow: true,
    });
    ctx.restore();
  }

  _drawDangerCountdownRing(ctx, orb, dangerTimer) {
    const progress = Math.min(1, dangerTimer / DANGER_GRACE_SECONDS);
    ctx.save();
    ctx.strokeStyle = 'rgba(255, 77, 109, 0.35)';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.arc(orb.x, orb.y, orb.r + 7, 0, Math.PI * 2);
    ctx.stroke();

    ctx.strokeStyle = '#ff4d6d';
    ctx.lineWidth = 4.5;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.arc(orb.x, orb.y, orb.r + 7, -Math.PI * 0.5, -Math.PI * 0.5 + progress * Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  _drawComboBadge(ctx, comboCount, comboTimer) {
    const mult = Math.min(4, comboCount);
    const pulse = 1 + Math.min(0.15, comboTimer * 0.08);
    ctx.save();
    ctx.translate(INNER_RIGHT - 56, DANGER_LINE_Y + 26);
    ctx.scale(pulse, pulse);
    ctx.fillStyle = 'rgba(250, 204, 21, 0.94)';
    ctx.beginPath();
    ctx.roundRect(-42, -14, 84, 28, 14);
    ctx.fill();
    ctx.fillStyle = '#140b29';
    ctx.font = '900 13px "Segoe UI", system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(`${mult}x CHAIN!`, 0, 1);
    ctx.restore();
  }

  _drawStar4(ctx, size) {
    ctx.beginPath();
    for (let i = 0; i < 8; i++) {
      const a = (i * Math.PI) / 4;
      const r = i % 2 === 0 ? size : size * 0.36;
      const px = Math.cos(a) * r;
      const py = Math.sin(a) * r;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.fill();
  }
}

/**
 * Helper to draw a standalone crisp preview orb into a small UI canvas (Next Orb / Evolution icon).
 */
export function renderMiniOrbCanvas(canvas, tier, locked = false) {
  if (!canvas) return;
  const ctx = canvas.getContext('2d');
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const size = Number(canvas.dataset?.cssSize)
    || parseInt(canvas.getAttribute('width'), 10)
    || canvas.clientWidth
    || 44;
  if (canvas.dataset) canvas.dataset.cssSize = String(size);
  if (canvas.style) {
    canvas.style.width = `${size}px`;
    canvas.style.height = `${size}px`;
  }
  canvas.width = Math.round(size * dpr);
  canvas.height = Math.round(size * dpr);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, size, size);

  const cx = size * 0.5;
  const cy = size * 0.5;
  const r = size * (getOrbDef(tier).hasRing ? 0.31 : 0.38);

  if (locked) {
    ctx.fillStyle = 'rgba(148, 163, 184, 0.18)';
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.35)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = 'rgba(203, 213, 225, 0.72)';
    ctx.font = `800 ${Math.round(size * 0.34)}px "Segoe UI", system-ui, sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('?', cx, cy + 1);
    return;
  }

  drawGlossyOrb(ctx, tier, cx, cy, r, {
    showFace: size >= 28,
    drawShadow: false,
    time: 0.4,
  });
}
