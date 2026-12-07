export interface Particle {
  active: boolean;
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  maxLife: number;
  size: number;
  color: string;
}

export interface FloatingText {
  active: boolean;
  x: number;
  y: number;
  vy: number;
  life: number;
  maxLife: number;
  text: string;
  color: string;
}

export interface FloorSplat {
  active: boolean;
  x: number;
  y: number;
  life: number;
  maxLife: number;
  color: string;
}

export class EffectsPool {
  particles: Particle[] = Array.from({ length: 80 }, () => ({
    active: false,
    x: 0,
    y: 0,
    vx: 0,
    vy: 0,
    life: 0,
    maxLife: 0.4,
    size: 4,
    color: "#D4FF3F",
  }));

  popups: FloatingText[] = Array.from({ length: 20 }, () => ({
    active: false,
    x: 0,
    y: 0,
    vy: -65,
    life: 0,
    maxLife: 0.65,
    text: "+1",
    color: "#D4FF3F",
  }));

  splats: FloorSplat[] = Array.from({ length: 16 }, () => ({
    active: false,
    x: 0,
    y: 0,
    life: 0,
    maxLife: 0.35,
    color: "#F5F0E6",
  }));

  spawnBurst(x: number, y: number, color: string, count: number) {
    let spawned = 0;
    for (const p of this.particles) {
      if (!p.active) {
        const angle = -Math.PI * Math.random();
        const speed = 70 + Math.random() * 140;
        p.active = true;
        p.x = x;
        p.y = y;
        p.vx = Math.cos(angle) * speed;
        p.vy = Math.sin(angle) * speed - 30;
        p.life = 0.42;
        p.maxLife = 0.42;
        p.size = 3 + Math.random() * 3;
        p.color = color;
        spawned++;
        if (spawned >= count) break;
      }
    }
  }

  spawnPopup(x: number, y: number, text: string, color: string) {
    for (const pop of this.popups) {
      if (!pop.active) {
        pop.active = true;
        pop.x = x;
        pop.y = y;
        pop.vy = -68;
        pop.life = 0.65;
        pop.maxLife = 0.65;
        pop.text = text;
        pop.color = color;
        break;
      }
    }
  }

  spawnSplat(x: number, y: number, color: string) {
    for (const s of this.splats) {
      if (!s.active) {
        s.active = true;
        s.x = x;
        s.y = y;
        s.life = 0.35;
        s.maxLife = 0.35;
        s.color = color;
        break;
      }
    }
  }

  update(dt: number) {
    for (const p of this.particles) {
      if (!p.active) continue;
      p.life -= dt;
      if (p.life <= 0) {
        p.active = false;
        continue;
      }
      p.vy += 420 * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
    }

    for (const pop of this.popups) {
      if (!pop.active) continue;
      pop.life -= dt;
      if (pop.life <= 0) {
        pop.active = false;
        continue;
      }
      pop.y += pop.vy * dt;
    }

    for (const s of this.splats) {
      if (!s.active) continue;
      s.life -= dt;
      if (s.life <= 0) s.active = false;
    }
  }

  draw(ctx: CanvasRenderingContext2D) {
    for (const s of this.splats) {
      if (!s.active) continue;
      const alpha = Math.max(0, s.life / s.maxLife) * 0.5;
      ctx.fillStyle = s.color;
      ctx.globalAlpha = alpha;
      ctx.beginPath();
      ctx.ellipse(s.x, s.y, 16, 4, 0, 0, Math.PI * 2);
      ctx.fill();
    }

    for (const p of this.particles) {
      if (!p.active) continue;
      ctx.globalAlpha = Math.max(0, p.life / p.maxLife);
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.textAlign = "center";
    ctx.font = '800 18px "Unbounded", sans-serif';
    for (const pop of this.popups) {
      if (!pop.active) continue;
      ctx.globalAlpha = Math.max(0, pop.life / pop.maxLife);
      ctx.fillStyle = pop.color;
      ctx.fillText(pop.text, pop.x, pop.y);
    }

    ctx.globalAlpha = 1;
  }
}

let audioCtx: AudioContext | null = null;

export function playTone(type: "good" | "golden" | "bad", muted: boolean) {
  if (muted) return;
  try {
    if (!audioCtx) {
      audioCtx = new (window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext)();
    }
    const osc = audioCtx.createOscillator();
    const gain = audioCtx.createGain();
    osc.connect(gain);
    gain.connect(audioCtx.destination);

    const now = audioCtx.currentTime;
    if (type === "good") {
      osc.type = "triangle";
      osc.frequency.setValueAtTime(520, now);
      osc.frequency.exponentialRampToValueAtTime(780, now + 0.08);
      gain.gain.setValueAtTime(0.08, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.1);
      osc.start(now);
      osc.stop(now + 0.1);
    } else if (type === "golden") {
      osc.type = "sine";
      osc.frequency.setValueAtTime(660, now);
      osc.frequency.exponentialRampToValueAtTime(1100, now + 0.15);
      gain.gain.setValueAtTime(0.1, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.18);
      osc.start(now);
      osc.stop(now + 0.18);
    } else {
      osc.type = "sawtooth";
      osc.frequency.setValueAtTime(180, now);
      osc.frequency.exponentialRampToValueAtTime(90, now + 0.16);
      gain.gain.setValueAtTime(0.09, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.18);
      osc.start(now);
      osc.stop(now + 0.18);
    }
  } catch {
    // ignore audio errors
  }
}
