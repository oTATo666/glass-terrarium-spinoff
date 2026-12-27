/**
 * 零 GC 确定性 VFX 对象池（纯视觉层）
 * - 固定预分配数组，战斗中无频繁堆分配
 * - 内置确定性 xorshift32 PRNG，绝不使用 Math.random / Date.now / performance.now
 * - 渲染阶段零 shadowBlur / 零 ctx.filter，保持 60fps 流畅
 */

export interface VfxParticle {
  active: boolean;
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  life: number;
  maxLife: number;
  gravity: number;
  drag: number;
  color: string;
  shape: 0 | 1 | 2; // 0: 圆点, 1: 菱形/星芒, 2: 碎片条
  angle: number;
  spin: number;
}

export interface VfxRing {
  active: boolean;
  x: number;
  y: number;
  radius: number;
  maxRadius: number;
  lineWidth: number;
  life: number;
  maxLife: number;
  color: string;
  isDouble: boolean;
}

export interface VfxSlash {
  active: boolean;
  x: number;
  y: number;
  facingDir: number;
  radius: number;
  startAngle: number;
  endAngle: number;
  lineWidth: number;
  life: number;
  maxLife: number;
  color: string;
  isRanged: boolean;
}

const PARTICLE_POOL_SIZE = 160;
const RING_POOL_SIZE = 28;
const SLASH_POOL_SIZE = 24;

export class VfxPool {
  private readonly particles: VfxParticle[] = [];
  private readonly rings: VfxRing[] = [];
  private readonly slashes: VfxSlash[] = [];
  private particleCursor = 0;
  private ringCursor = 0;
  private slashCursor = 0;
  private rngState = 0x5f3759df;

  public constructor() {
    for (let i = 0; i < PARTICLE_POOL_SIZE; i += 1) {
      this.particles.push({
        active: false,
        x: 0,
        y: 0,
        vx: 0,
        vy: 0,
        size: 3,
        life: 0,
        maxLife: 1,
        gravity: 0,
        drag: 0.94,
        color: '#ffffff',
        shape: 0,
        angle: 0,
        spin: 0,
      });
    }
    for (let i = 0; i < RING_POOL_SIZE; i += 1) {
      this.rings.push({
        active: false,
        x: 0,
        y: 0,
        radius: 4,
        maxRadius: 48,
        lineWidth: 2,
        life: 0,
        maxLife: 1,
        color: '#62e6d8',
        isDouble: false,
      });
    }
    for (let i = 0; i < SLASH_POOL_SIZE; i += 1) {
      this.slashes.push({
        active: false,
        x: 0,
        y: 0,
        facingDir: 1,
        radius: 26,
        startAngle: -0.9,
        endAngle: 0.9,
        lineWidth: 4,
        life: 0,
        maxLife: 1,
        color: '#f5d98a',
        isRanged: false,
      });
    }
  }

  public reset(seed = 0x5f3759df): void {
    this.rngState = seed === 0 ? 0x5f3759df : seed | 0;
    for (let i = 0; i < this.particles.length; i += 1) {
      this.particles[i].active = false;
    }
    for (let i = 0; i < this.rings.length; i += 1) {
      this.rings[i].active = false;
    }
    for (let i = 0; i < this.slashes.length; i += 1) {
      this.slashes[i].active = false;
    }
    this.particleCursor = 0;
    this.ringCursor = 0;
    this.slashCursor = 0;
  }

  private nextRand(): number {
    let x = this.rngState | 0;
    x ^= x << 13;
    x ^= x >>> 17;
    x ^= x << 5;
    this.rngState = x;
    return ((x >>> 0) & 0x00ffffff) / 0x01000000;
  }

  private allocParticle(): VfxParticle {
    const p = this.particles[this.particleCursor];
    this.particleCursor = (this.particleCursor + 1) % PARTICLE_POOL_SIZE;
    p.active = true;
    return p;
  }

  private allocRing(): VfxRing {
    const r = this.rings[this.ringCursor];
    this.ringCursor = (this.ringCursor + 1) % RING_POOL_SIZE;
    r.active = true;
    return r;
  }

  private allocSlash(): VfxSlash {
    const s = this.slashes[this.slashCursor];
    this.slashCursor = (this.slashCursor + 1) % SLASH_POOL_SIZE;
    s.active = true;
    return s;
  }

  public spawnHitSparks(
    x: number,
    y: number,
    color = '#ffd27a',
    count = 8,
    isCrit = false,
  ): void {
    const total = isCrit ? Math.min(18, count + 6) : Math.min(14, count);
    for (let i = 0; i < total; i += 1) {
      const p = this.allocParticle();
      const angle = this.nextRand() * Math.PI * 2;
      const speed = (isCrit ? 2.8 : 1.9) + this.nextRand() * (isCrit ? 4.8 : 3.2);
      p.x = x;
      p.y = y;
      p.vx = Math.cos(angle) * speed;
      p.vy = Math.sin(angle) * speed - (isCrit ? 1.1 : 0.4);
      p.size = isCrit ? 2.8 + this.nextRand() * 3.8 : 2 + this.nextRand() * 2.5;
      p.maxLife = isCrit ? 22 + this.nextRand() * 14 : 14 + this.nextRand() * 10;
      p.life = p.maxLife;
      p.gravity = 0.09;
      p.drag = 0.92;
      p.color = i % 3 === 0 ? '#ffffff' : color;
      p.shape = i % 2 === 0 ? 1 : 2;
      p.angle = angle;
      p.spin = (this.nextRand() - 0.5) * 0.35;
    }
    if (isCrit) {
      const r = this.allocRing();
      r.x = x;
      r.y = y;
      r.radius = 6;
      r.maxRadius = 46;
      r.lineWidth = 3.2;
      r.maxLife = 16;
      r.life = 16;
      r.color = color;
      r.isDouble = true;
    }
  }

  public spawnAttackSlash(
    x: number,
    y: number,
    facingDir: number,
    color = '#f5d98a',
    isRanged = false,
  ): void {
    const dir = facingDir < 0 ? -1 : 1;
    const s = this.allocSlash();
    s.x = x;
    s.y = y;
    s.facingDir = dir;
    s.radius = isRanged ? 22 : 29;
    s.startAngle = isRanged ? -0.55 : -1.05;
    s.endAngle = isRanged ? 0.55 : 0.95;
    s.lineWidth = isRanged ? 3.2 : 5.2;
    s.maxLife = isRanged ? 10 : 12;
    s.life = s.maxLife;
    s.color = color;
    s.isRanged = isRanged;
  }

  public spawnDropBurst(x: number, y: number, isPlayer: boolean): void {
    const primary = isPlayer ? '#62e6d8' : '#ff4d6d';
    const secondary = isPlayer ? '#f5d98a' : '#c06bff';

    const r = this.allocRing();
    r.x = x;
    r.y = y;
    r.radius = 8;
    r.maxRadius = isPlayer ? 58 : 54;
    r.lineWidth = 3.5;
    r.maxLife = 22;
    r.life = 22;
    r.color = primary;
    r.isDouble = true;

    for (let i = 0; i < 12; i += 1) {
      const p = this.allocParticle();
      const angle = (i / 12) * Math.PI * 2 + (this.nextRand() - 0.5) * 0.25;
      const speed = 1.6 + this.nextRand() * 2.8;
      p.x = x + Math.cos(angle) * 6;
      p.y = y + Math.sin(angle) * 4;
      p.vx = Math.cos(angle) * speed;
      p.vy = Math.sin(angle) * speed * 0.55 - 1.5;
      p.size = 2.4 + this.nextRand() * 2.8;
      p.maxLife = 20 + this.nextRand() * 14;
      p.life = p.maxLife;
      p.gravity = 0.05;
      p.drag = 0.93;
      p.color = i % 3 === 0 ? secondary : primary;
      p.shape = i % 2 === 0 ? 1 : 0;
      p.angle = angle;
      p.spin = (this.nextRand() - 0.5) * 0.2;
    }
  }

  public spawnDeathBurst(x: number, y: number, isPlayer: boolean): void {
    const mainColor = isPlayer ? '#62e6d8' : '#ff5278';
    const accent = isPlayer ? '#ffe299' : '#c978ff';

    const r = this.allocRing();
    r.x = x;
    r.y = y;
    r.radius = 6;
    r.maxRadius = 42;
    r.lineWidth = 2.6;
    r.maxLife = 18;
    r.life = 18;
    r.color = mainColor;
    r.isDouble = false;

    for (let i = 0; i < 14; i += 1) {
      const p = this.allocParticle();
      const angle = this.nextRand() * Math.PI * 2;
      const speed = 1.4 + this.nextRand() * 3.8;
      p.x = x;
      p.y = y;
      p.vx = Math.cos(angle) * speed;
      p.vy = Math.sin(angle) * speed - 1.1;
      p.size = 2.2 + this.nextRand() * 3.4;
      p.maxLife = 22 + this.nextRand() * 16;
      p.life = p.maxLife;
      p.gravity = 0.11;
      p.drag = 0.93;
      p.color = i % 4 === 0 ? '#ffffff' : i % 2 === 0 ? mainColor : accent;
      p.shape = i % 3 === 0 ? 1 : 2;
      p.angle = angle;
      p.spin = (this.nextRand() - 0.5) * 0.3;
    }
  }

  public spawnGlassBurst(x: number, y: number): void {
    const r = this.allocRing();
    r.x = x;
    r.y = y;
    r.radius = 10;
    r.maxRadius = 92;
    r.lineWidth = 4;
    r.maxLife = 26;
    r.life = 26;
    r.color = '#b8fff9';
    r.isDouble = true;

    for (let i = 0; i < 20; i += 1) {
      const p = this.allocParticle();
      const angle = this.nextRand() * Math.PI * 2;
      const speed = 2.4 + this.nextRand() * 5.2;
      p.x = x;
      p.y = y;
      p.vx = Math.cos(angle) * speed;
      p.vy = Math.sin(angle) * speed - 1.8;
      p.size = 3.2 + this.nextRand() * 4.2;
      p.maxLife = 26 + this.nextRand() * 20;
      p.life = p.maxLife;
      p.gravity = 0.15;
      p.drag = 0.95;
      p.color = i % 3 === 0 ? '#ffffff' : i % 2 === 0 ? '#8ef5ec' : '#ffd98a';
      p.shape = 1;
      p.angle = angle;
      p.spin = (this.nextRand() - 0.5) * 0.42;
    }
  }

  public spawnCounterShockwave(x: number, y: number, color = '#ffe082'): void {
    const r = this.allocRing();
    r.x = x;
    r.y = y;
    r.radius = 14;
    r.maxRadius = 175;
    r.lineWidth = 5;
    r.maxLife = 28;
    r.life = 28;
    r.color = color;
    r.isDouble = true;

    for (let i = 0; i < 16; i += 1) {
      const p = this.allocParticle();
      const angle = (i / 16) * Math.PI * 2;
      const speed = 3.2 + this.nextRand() * 2.6;
      p.x = x;
      p.y = y;
      p.vx = Math.cos(angle) * speed;
      p.vy = Math.sin(angle) * speed;
      p.size = 3 + this.nextRand() * 3;
      p.maxLife = 24 + this.nextRand() * 12;
      p.life = p.maxLife;
      p.gravity = 0.02;
      p.drag = 0.94;
      p.color = i % 2 === 0 ? '#ffffff' : color;
      p.shape = 1;
      p.angle = angle;
      p.spin = 0.18;
    }
  }

  public spawnMuzzleBlast(
    x: number,
    y: number,
    isLive: boolean,
    isSawedOff = false,
  ): void {
    if (isLive) {
      const r1 = this.allocRing();
      r1.x = x;
      r1.y = y;
      r1.radius = 12;
      r1.maxRadius = isSawedOff ? 185 : 135;
      r1.lineWidth = isSawedOff ? 7 : 5;
      r1.maxLife = 24;
      r1.life = 24;
      r1.color = '#ff2e55';
      r1.isDouble = true;

      const r2 = this.allocRing();
      r2.x = x;
      r2.y = y;
      r2.radius = 6;
      r2.maxRadius = isSawedOff ? 130 : 92;
      r2.lineWidth = 4;
      r2.maxLife = 18;
      r2.life = 18;
      r2.color = '#ffd166';
      r2.isDouble = false;

      const count = isSawedOff ? 26 : 18;
      for (let i = 0; i < count; i += 1) {
        const p = this.allocParticle();
        const angle = this.nextRand() * Math.PI * 2;
        const speed = (isSawedOff ? 3.8 : 2.8) + this.nextRand() * (isSawedOff ? 7.2 : 5.4);
        p.x = x;
        p.y = y;
        p.vx = Math.cos(angle) * speed;
        p.vy = Math.sin(angle) * speed - 1.2;
        p.size = (isSawedOff ? 3.8 : 2.8) + this.nextRand() * 4.2;
        p.maxLife = 22 + this.nextRand() * 18;
        p.life = p.maxLife;
        p.gravity = 0.14;
        p.drag = 0.93;
        p.color = i % 4 === 0 ? '#ffffff' : i % 2 === 0 ? '#ffd166' : '#ff2e55';
        p.shape = i % 2 === 0 ? 1 : 2;
        p.angle = angle;
        p.spin = (this.nextRand() - 0.5) * 0.45;
      }
      return;
    }

    // 空包弹：清脆青银烟环 + 漂浮烟尘
    const r = this.allocRing();
    r.x = x;
    r.y = y;
    r.radius = 8;
    r.maxRadius = 82;
    r.lineWidth = 3;
    r.maxLife = 22;
    r.life = 22;
    r.color = '#a8f0ea';
    r.isDouble = false;

    for (let i = 0; i < 8; i += 1) {
      const p = this.allocParticle();
      const angle = (i / 8) * Math.PI * 2 + (this.nextRand() - 0.5) * 0.4;
      const speed = 1.1 + this.nextRand() * 2.1;
      p.x = x;
      p.y = y;
      p.vx = Math.cos(angle) * speed;
      p.vy = Math.sin(angle) * speed - 0.8;
      p.size = 3.2 + this.nextRand() * 2.8;
      p.maxLife = 24 + this.nextRand() * 12;
      p.life = p.maxLife;
      p.gravity = -0.02;
      p.drag = 0.92;
      p.color = i % 2 === 0 ? '#d8e8f8' : '#7ee8df';
      p.shape = 0;
      p.angle = angle;
      p.spin = 0;
    }
  }

  public step(dtNorm = 1): void {
    const dt = dtNorm < 0.05 ? 0.05 : dtNorm > 3 ? 3 : dtNorm;

    for (let i = 0; i < this.particles.length; i += 1) {
      const p = this.particles[i];
      if (!p.active) continue;
      p.life -= dt;
      if (p.life <= 0) {
        p.active = false;
        continue;
      }
      const dragPow = Math.pow(p.drag, dt);
      p.vx *= dragPow;
      p.vy = p.vy * dragPow + p.gravity * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.angle += p.spin * dt;
    }

    for (let i = 0; i < this.rings.length; i += 1) {
      const r = this.rings[i];
      if (!r.active) continue;
      r.life -= dt;
      if (r.life <= 0) {
        r.active = false;
        continue;
      }
      const progress = 1 - r.life / r.maxLife;
      const easeOut = 1 - (1 - progress) * (1 - progress);
      r.radius = 6 + (r.maxRadius - 6) * easeOut;
    }

    for (let i = 0; i < this.slashes.length; i += 1) {
      const s = this.slashes[i];
      if (!s.active) continue;
      s.life -= dt;
      if (s.life <= 0) {
        s.active = false;
      }
    }
  }

  public render(ctx: CanvasRenderingContext2D): void {
    // 1) 扩散光环（扁平透视贴合战场地面）
    for (let i = 0; i < this.rings.length; i += 1) {
      const r = this.rings[i];
      if (!r.active) continue;
      const alpha = Math.max(0, r.life / r.maxLife);
      ctx.save();
      ctx.globalAlpha = alpha * 0.85;
      ctx.strokeStyle = r.color;
      ctx.lineWidth = r.lineWidth * (0.45 + alpha * 0.65);
      ctx.beginPath();
      ctx.ellipse(r.x, r.y, r.radius, r.radius * 0.44, 0, 0, Math.PI * 2);
      ctx.stroke();
      if (r.isDouble) {
        ctx.globalAlpha = alpha * 0.48;
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = Math.max(1, r.lineWidth * 0.45);
        ctx.beginPath();
        ctx.ellipse(r.x, r.y, r.radius * 0.72, r.radius * 0.31, 0, 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.restore();
    }

    // 2) 攻击弧光斩击
    for (let i = 0; i < this.slashes.length; i += 1) {
      const s = this.slashes[i];
      if (!s.active) continue;
      const ratio = Math.max(0, s.life / s.maxLife);
      const progress = 1 - ratio;
      ctx.save();
      ctx.translate(s.x, s.y);
      if (s.facingDir < 0) ctx.scale(-1, 1);
      ctx.globalAlpha = ratio * 0.92;
      ctx.strokeStyle = s.color;
      ctx.lineWidth = s.lineWidth * (0.4 + ratio * 0.7);
      ctx.lineCap = 'round';
      const expand = s.radius * (0.85 + progress * 0.38);
      if (s.isRanged) {
        ctx.beginPath();
        ctx.moveTo(4, -6);
        ctx.lineTo(expand + 16, 0);
        ctx.lineTo(4, 6);
        ctx.stroke();
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.moveTo(10, 0);
        ctx.lineTo(expand + 20, 0);
        ctx.stroke();
      } else {
        ctx.beginPath();
        ctx.arc(0, 0, expand, s.startAngle + progress * 0.2, s.endAngle + progress * 0.2);
        ctx.stroke();
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = Math.max(1.2, s.lineWidth * 0.38 * ratio);
        ctx.beginPath();
        ctx.arc(0, 0, expand - 2.5, s.startAngle + progress * 0.25, s.endAngle + progress * 0.15);
        ctx.stroke();
      }
      ctx.restore();
    }

    // 3) 碎片/星芒粒子（按形状轻量绘制，无 shadowBlur）
    for (let i = 0; i < this.particles.length; i += 1) {
      const p = this.particles[i];
      if (!p.active) continue;
      const alpha = Math.max(0, p.life / p.maxLife);
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.fillStyle = p.color;
      if (p.shape === 0) {
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.size * (0.5 + alpha * 0.5), 0, Math.PI * 2);
        ctx.fill();
      } else if (p.shape === 1) {
        ctx.translate(p.x, p.y);
        ctx.rotate(p.angle);
        const sz = p.size * (0.65 + alpha * 0.5);
        ctx.beginPath();
        ctx.moveTo(0, -sz);
        ctx.lineTo(sz * 0.58, 0);
        ctx.lineTo(0, sz);
        ctx.lineTo(-sz * 0.58, 0);
        ctx.closePath();
        ctx.fill();
      } else {
        ctx.translate(p.x, p.y);
        ctx.rotate(p.angle);
        const len = p.size * 2.1;
        const thick = Math.max(1.4, p.size * 0.45);
        ctx.fillRect(-len * 0.5, -thick * 0.5, len, thick);
      }
      ctx.restore();
    }
  }
}
