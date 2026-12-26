/**
 * Lightweight 2D celebration particle burst renderer ported from neon-drift's src/engine/particles.ts.
 * Runs an on-demand requestAnimationFrame loop only while particles are active to save mobile battery.
 */
const CELEBRATION_COLORS = ['#FF9F43', '#FFD166', '#4ECDC4', '#FF6B6B', '#6C5CE7', '#55EFC4'];

export class ParticleSystem {
  constructor(canvas = null, maxParticles = 160) {
    this.canvas = canvas;
    this.ctx = canvas ? canvas.getContext('2d') : null;
    this.particles = [];
    this.maxParticles = maxParticles;
    this.rafId = 0;
    this.lastTs = 0;
    this.resizeBound = () => this.resize();

    if (this.canvas && typeof window !== 'undefined') {
      this.resize();
      window.addEventListener('resize', this.resizeBound);
    }
  }

  resize() {
    if (!this.canvas || typeof window === 'undefined') return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.canvas.width = Math.floor(window.innerWidth * dpr);
    this.canvas.height = Math.floor(window.innerHeight * dpr);
    if (this.ctx) {
      this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    }
  }

  clear() {
    this.particles = [];
    if (this.ctx && this.canvas) {
      this.ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
    }
    if (this.rafId) {
      cancelAnimationFrame(this.rafId);
      this.rafId = 0;
    }
  }

  emitCelebration(x, y, count = 28) {
    for (let i = 0; i < count; i++) {
      if (this.particles.length >= this.maxParticles) {
        this.particles.shift();
      }
      const angle = Math.random() * Math.PI * 2;
      const speed = 90 + Math.random() * 240;
      const maxLife = 0.65 + Math.random() * 0.55;
      this.particles.push({
        x,
        y,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed - 90,
        life: maxLife,
        maxLife,
        size: 5 + Math.random() * 6,
        color: CELEBRATION_COLORS[i % CELEBRATION_COLORS.length],
        shape: i % 2 === 0 ? 'star' : 'circle',
        rotation: Math.random() * Math.PI * 2,
        vRot: (Math.random() - 0.5) * 8,
      });
    }
    this.startLoop();
  }

  startLoop() {
    if (this.rafId || !this.ctx || typeof requestAnimationFrame !== 'function') return;
    this.lastTs = performance.now();
    const tick = (now) => {
      const dt = Math.min(0.05, Math.max(0.001, (now - this.lastTs) / 1000));
      this.lastTs = now;
      this.update(dt);
      this.render();
      if (this.particles.length > 0) {
        this.rafId = requestAnimationFrame(tick);
      } else {
        this.rafId = 0;
      }
    };
    this.rafId = requestAnimationFrame(tick);
  }

  update(dt) {
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.life -= dt;
      if (p.life <= 0) {
        this.particles.splice(i, 1);
        continue;
      }
      p.vy += 320 * dt; // gentle gravity
      p.vx *= Math.pow(0.96, dt * 60);
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.rotation += p.vRot * dt;
    }
  }

  drawStar(ctx, x, y, r, rot) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(rot);
    ctx.beginPath();
    for (let i = 0; i < 5; i++) {
      const a = (i * 2 * Math.PI) / 5 - Math.PI / 2;
      const b = a + Math.PI / 5;
      ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r);
      ctx.lineTo(Math.cos(b) * r * 0.45, Math.sin(b) * r * 0.45);
    }
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  render() {
    if (!this.ctx || !this.canvas) return;
    const width = window.innerWidth;
    const height = window.innerHeight;
    this.ctx.clearRect(0, 0, width, height);

    this.ctx.save();
    for (const p of this.particles) {
      const alpha = Math.max(0, p.life / p.maxLife);
      this.ctx.globalAlpha = alpha;
      this.ctx.fillStyle = p.color;
      if (p.shape === 'star') {
        this.drawStar(this.ctx, p.x, p.y, p.size * (0.5 + 0.5 * alpha), p.rotation);
      } else {
        this.ctx.beginPath();
        this.ctx.arc(p.x, p.y, p.size * 0.65 * (0.5 + 0.5 * alpha), 0, Math.PI * 2);
        this.ctx.fill();
      }
    }
    this.ctx.restore();
  }

  getParticleCount() {
    return this.particles.length;
  }
}
