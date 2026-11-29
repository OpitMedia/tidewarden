// Particle sprays: quarried stone, foam, bubbles, bell-fire and drifting motes.
export class Particles {
  constructor(max = 900) {
    this.max = max;
    this.list = [];
  }

  spawn(x, y, z, vx, vy, vz, life, color, size, gravity = 12, drag = 0.92) {
    if (this.list.length >= this.max) this.list.shift();
    this.list.push({
      x, y, z, vx, vy, vz, life, maxLife: life,
      r: color[0], g: color[1], b: color[2], size, gravity, drag,
    });
  }

  burst(x, y, z, color, count = 14, power = 3.2) {
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2;
      const s = Math.random() * power;
      this.spawn(
        x + 0.5 + (Math.random() - 0.5) * 0.7,
        y + 0.5 + (Math.random() - 0.5) * 0.7,
        z + 0.5 + (Math.random() - 0.5) * 0.7,
        Math.cos(a) * s, Math.random() * power * 0.8 + 0.6, Math.sin(a) * s,
        0.5 + Math.random() * 0.7, color, 0.045 + Math.random() * 0.05,
      );
    }
  }

  splash(x, y, z, count = 18) {
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2;
      const s = Math.random() * 2.4;
      this.spawn(x, y + 0.15, z, Math.cos(a) * s, 2.4 + Math.random() * 4.2, Math.sin(a) * s,
        0.6 + Math.random() * 0.6, [0.86, 0.97, 0.97], 0.05 + Math.random() * 0.06, 16);
    }
  }

  bubble(x, y, z) {
    this.spawn(x + (Math.random() - 0.5) * 0.8, y + (Math.random() - 0.5) * 0.5, z + (Math.random() - 0.5) * 0.8,
      (Math.random() - 0.5) * 0.3, 0.9 + Math.random() * 0.9, (Math.random() - 0.5) * 0.3,
      1.6 + Math.random() * 1.2, [0.72, 0.96, 1.0], 0.035 + Math.random() * 0.03, -0.4, 0.98);
  }

  bellFire(x, y, z) {
    for (let i = 0; i < 40; i++) {
      const a = Math.random() * Math.PI * 2;
      const s = Math.random() * 1.6;
      this.spawn(x, y + 0.5, z, Math.cos(a) * s, 1.4 + Math.random() * 3.6, Math.sin(a) * s,
        1.2 + Math.random() * 1.4, [1.0, 0.78 + Math.random() * 0.16, 0.4], 0.05 + Math.random() * 0.05, 4, 0.95);
    }
  }

  mote(x, y, z) {
    this.spawn(x, y, z, (Math.random() - 0.5) * 0.16, 0.05 + Math.random() * 0.12, (Math.random() - 0.5) * 0.16,
      4 + Math.random() * 4, [0.86, 0.94, 0.82], 0.018 + Math.random() * 0.02, -0.05, 0.99);
  }

  update(dt, waterLevel) {
    const out = [];
    for (const p of this.list) {
      p.life -= dt;
      if (p.life <= 0) continue;
      p.vy -= p.gravity * dt;
      const d = Math.pow(p.drag, dt * 60);
      p.vx *= d;
      p.vz *= d;
      if (p.gravity > 0) p.vy *= d;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;
      if (p.y < waterLevel && p.gravity > 0 && p.vy < -1) p.vy *= 0.72;
      out.push(p);
    }
    this.list = out;
  }
}
