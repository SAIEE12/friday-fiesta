import { EffectsPool, playTone } from "./effects";
import { createSpriteCache, ItemKind, SpriteMap } from "./sprites";

export interface SnackItem {
  active: boolean;
  x: number;
  y: number;
  vy: number;
  rot: number;
  vRot: number;
  wobblePhase: number;
  kind: ItemKind;
  points: number;
  isBad: boolean;
}

interface BgShape {
  x: number;
  y: number;
  size: number;
  speed: number;
  isCircle: boolean;
}

export interface GameStats {
  score: number;
  timeLeft: number;
  streak: number;
  comboActive: boolean;
  bestCombo: number;
  catches: number;
  misses: number;
  badFlash: boolean;
  goldenFlash: boolean;
}

export interface EngineCallbacks {
  onStats: (stats: GameStats) => void;
  onShake: () => void;
  onEnd: (finalStats: GameStats) => void;
}

export const ROUND_SECONDS = 30;
const FIXED_DT = 1 / 60;

export class SnackCatchEngine {
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private sprites: SpriteMap;
  private effects = new EffectsPool();
  private callbacks: EngineCallbacks;

  private W = 360;
  private H = 480;
  private dpr = 1;

  private basketX = 180;
  private prevBasketX = 180;
  private targetBasketX = 180;
  private basketW = 84;
  private basketTilt = 0;
  private cachedRect: DOMRect | null = null;
  private squashTimer = 0;
  private basketBadFlash = 0;
  private goldenScreenFlash = 0;

  private pool: SnackItem[] = Array.from({ length: 32 }, () => ({
    active: false,
    x: 0,
    y: 0,
    vy: 0,
    rot: 0,
    vRot: 0,
    wobblePhase: 0,
    kind: "samosa",
    points: 1,
    isBad: false,
  }));

  private bgShapes: BgShape[] = Array.from({ length: 7 }, (_, i) => ({
    x: ((i * 73 + 30) % 320) + 20,
    y: ((i * 97 + 40) % 440) + 20,
    size: 28 + (i % 3) * 16,
    speed: 14 + (i % 4) * 5,
    isCircle: i % 2 === 0,
  }));

  private score = 0;
  private elapsed = 0;
  private spawnTimer = 0;
  private streak = 0;
  private bestCombo = 0;
  private catches = 0;
  private misses = 0;
  private muted = true;
  private paused = false;
  private running = false;
  private rafId = 0;
  private lastTime = 0;
  private accumulator = 0;
  private keys = { left: false, right: false };

  constructor(canvas: HTMLCanvasElement, callbacks: EngineCallbacks, muted: boolean) {
    this.canvas = canvas;
    this.ctx = canvas.getContext("2d")!;
    this.callbacks = callbacks;
    this.muted = muted;
    this.dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.sprites = createSpriteCache(this.dpr);
    this.resize();
  }

  setMuted(muted: boolean) {
    this.muted = muted;
  }

  setPaused(paused: boolean) {
    this.paused = paused;
    if (!paused) {
      this.lastTime = performance.now();
    }
  }

  resize() {
    const rect = this.canvas.getBoundingClientRect();
    if (rect.width === 0 || rect.height === 0) return;
    this.cachedRect = rect;
    this.W = rect.width;
    this.H = rect.height;
    this.dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.canvas.width = Math.round(this.W * this.dpr);
    this.canvas.height = Math.round(this.H * this.dpr);
    this.sprites = createSpriteCache(this.dpr);
    this.basketX = Math.max(this.basketW / 2, Math.min(this.W - this.basketW / 2, this.basketX));
    this.prevBasketX = this.basketX;
    this.targetBasketX = this.basketX;
  }

  private clientToGameX(clientX: number): number {
    const rect = this.cachedRect || this.canvas.getBoundingClientRect();
    const scaleX = this.canvas.width / rect.width / this.dpr;
    const rawX = (clientX - rect.left) * scaleX;
    return Math.max(this.basketW / 2, Math.min(this.W - this.basketW / 2, rawX));
  }

  snapToPointerX(clientX: number) {
    const x = this.clientToGameX(clientX);
    this.targetBasketX = x;
    this.basketX = x;
    this.prevBasketX = x;
  }

  setPointerX(clientX: number) {
    this.targetBasketX = this.clientToGameX(clientX);
  }

  setKey(dir: "left" | "right", down: boolean) {
    this.keys[dir] = down;
  }

  start() {
    this.score = 0;
    this.elapsed = 0;
    this.spawnTimer = 0;
    this.streak = 0;
    this.bestCombo = 0;
    this.catches = 0;
    this.misses = 0;
    this.basketX = this.W / 2;
    this.prevBasketX = this.W / 2;
    this.targetBasketX = this.W / 2;
    this.basketTilt = 0;
    for (const it of this.pool) it.active = false;
    this.running = true;
    this.paused = false;
    this.lastTime = performance.now();
    this.accumulator = 0;
    this.emitStats(false, false);
    this.rafId = requestAnimationFrame(this.loop);
  }

  stop() {
    this.running = false;
    cancelAnimationFrame(this.rafId);
  }

  private emitStats(badFlash: boolean, goldenFlash: boolean) {
    this.callbacks.onStats({
      score: this.score,
      timeLeft: Math.max(0, Math.ceil(ROUND_SECONDS - this.elapsed)),
      streak: this.streak,
      comboActive: this.streak >= 5,
      bestCombo: this.bestCombo,
      catches: this.catches,
      misses: this.misses,
      badFlash,
      goldenFlash,
    });
  }

  private spawnItem() {
    const slot = this.pool.find((i) => !i.active);
    if (!slot) return;

    const r = Math.random();
    let kind: ItemKind = "samosa";
    let points = 1;
    let isBad = false;

    if (r < 0.06) {
      kind = "golden";
      points = 5;
    } else if (r < 0.25) {
      kind = Math.random() < 0.5 ? "burnt" : "chilli";
      points = -3;
      isBad = true;
    } else {
      const goods: ItemKind[] = ["samosa", "pizza", "burger", "chai"];
      kind = goods[Math.floor(Math.random() * goods.length)];
      points = 1;
    }

    const speedBoost = 1 + this.elapsed * 0.036;
    slot.active = true;
    slot.x = 32 + Math.random() * (this.W - 64);
    slot.y = -32;
    slot.vy = (165 + Math.random() * 80) * speedBoost;
    slot.rot = (Math.random() - 0.5) * 0.4;
    slot.vRot = (Math.random() - 0.5) * 1.4;
    slot.wobblePhase = Math.random() * Math.PI * 2;
    slot.kind = kind;
    slot.points = points;
    slot.isBad = isBad;
  }

  private step(dt: number) {
    if (this.keys.left) this.targetBasketX -= 420 * dt;
    if (this.keys.right) this.targetBasketX += 420 * dt;
    this.targetBasketX = Math.max(
      this.basketW / 2,
      Math.min(this.W - this.basketW / 2, this.targetBasketX)
    );

    this.prevBasketX = this.basketX;
    const smoothFactor = 1 - Math.exp(-32 * dt);
    this.basketX += (this.targetBasketX - this.basketX) * smoothFactor;
    this.basketX = Math.max(this.basketW / 2, Math.min(this.W - this.basketW / 2, this.basketX));

    const targetTilt = Math.max(-0.14, Math.min(0.14, (this.basketX - this.prevBasketX) * 0.035));
    this.basketTilt += (targetTilt - this.basketTilt) * (1 - Math.exp(-18 * dt));

    if (this.squashTimer > 0) this.squashTimer = Math.max(0, this.squashTimer - dt);
    if (this.basketBadFlash > 0) this.basketBadFlash = Math.max(0, this.basketBadFlash - dt);
    if (this.goldenScreenFlash > 0)
      this.goldenScreenFlash = Math.max(0, this.goldenScreenFlash - dt);

    for (const s of this.bgShapes) {
      s.y -= s.speed * dt;
      if (s.y < -s.size) {
        s.y = this.H + s.size;
      }
    }

    this.elapsed += dt;
    if (this.elapsed >= ROUND_SECONDS) {
      this.running = false;
      this.callbacks.onEnd({
        score: this.score,
        timeLeft: 0,
        streak: this.streak,
        comboActive: this.streak >= 5,
        bestCombo: this.bestCombo,
        catches: this.catches,
        misses: this.misses,
        badFlash: false,
        goldenFlash: false,
      });
      return;
    }

    this.spawnTimer += dt;
    const interval = Math.max(0.26, 0.7 - this.elapsed * 0.012);
    if (this.spawnTimer >= interval) {
      this.spawnTimer = 0;
      this.spawnItem();
    }

    const floorY = this.H - 18;
    const catchY = this.H - 38;
    const hitHalfW = this.basketW * 0.62;

    for (const it of this.pool) {
      if (!it.active) continue;
      it.y += it.vy * dt;
      it.rot += it.vRot * dt;
      it.wobblePhase += 4 * dt;
      const drawX = it.x + Math.sin(it.wobblePhase) * 6;

      if (it.y + 14 >= catchY && it.y - 14 <= catchY + 22 && Math.abs(drawX - this.basketX) <= hitHalfW) {
        it.active = false;
        this.squashTimer = 0.12;

        if (it.isBad) {
          this.score += it.points;
          this.streak = 0;
          this.basketBadFlash = 0.15;
          this.effects.spawnPopup(drawX, catchY - 14, "-3", "#FF6B4A");
          this.effects.spawnBurst(drawX, catchY, "#FF6B4A", 8);
          playTone("bad", this.muted);
          if (navigator.vibrate) navigator.vibrate(30);
          this.callbacks.onShake();
          this.emitStats(true, false);
        } else {
          this.streak += 1;
          if (this.streak > this.bestCombo) this.bestCombo = this.streak;
          this.catches += 1;
          const mult = this.streak >= 5 ? 2 : 1;
          const pts = it.points * mult;
          this.score += pts;

          if (it.kind === "golden") {
            this.goldenScreenFlash = 0.16;
            this.effects.spawnPopup(drawX, catchY - 16, `+${pts}`, "#F5F0E6");
            this.effects.spawnBurst(drawX, catchY, "#D4FF3F", 14);
            playTone("golden", this.muted);
            this.emitStats(false, true);
          } else {
            this.effects.spawnPopup(drawX, catchY - 14, `+${pts}`, "#D4FF3F");
            this.effects.spawnBurst(drawX, catchY, "#D4FF3F", 6);
            playTone("good", this.muted);
            this.emitStats(false, false);
          }
        }
        continue;
      }

      if (it.y >= floorY) {
        it.active = false;
        if (!it.isBad) {
          this.misses += 1;
          this.streak = 0;
          this.effects.spawnSplat(drawX, floorY, "#F5F0E6");
          this.emitStats(false, false);
        }
      }
    }

    this.effects.update(dt);
  }

  private draw(alpha: number) {
    const ctx = this.ctx;
    const drawBasketX = this.prevBasketX + (this.basketX - this.prevBasketX) * alpha;
    ctx.save();
    ctx.scale(this.dpr, this.dpr);

    // Flat ink background
    ctx.fillStyle = "#0E0E10";
    ctx.fillRect(0, 0, this.W, this.H);

    // Subtle bento horizontal lane bands at 4% opacity
    ctx.fillStyle = "rgba(245, 240, 230, 0.04)";
    const bandH = this.H / 6;
    for (let i = 0; i < 6; i += 2) {
      ctx.fillRect(0, i * bandH, this.W, bandH);
    }

    // Parallax faint outline shapes
    ctx.strokeStyle = "#1A1A1F";
    ctx.lineWidth = 2;
    for (const s of this.bgShapes) {
      ctx.beginPath();
      if (s.isCircle) {
        ctx.arc(s.x, s.y, s.size / 2, 0, Math.PI * 2);
      } else {
        ctx.roundRect(s.x - s.size / 2, s.y - s.size / 2, s.size, s.size, 8);
      }
      ctx.stroke();
    }

    // Thin lime floor line
    ctx.strokeStyle = "rgba(212, 255, 63, 0.35)";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(16, this.H - 16);
    ctx.lineTo(this.W - 16, this.H - 16);
    ctx.stroke();

    // Falling sprites
    for (const it of this.pool) {
      if (!it.active) continue;
      const drawX = it.x + Math.sin(it.wobblePhase) * 6;
      const sprite = this.sprites[it.kind];
      ctx.save();
      ctx.translate(drawX, it.y);
      ctx.rotate(it.rot);
      ctx.drawImage(sprite, -28, -28, 56, 56);
      ctx.restore();
    }

    // Basket shadow ellipse
    ctx.fillStyle = "rgba(0, 0, 0, 0.45)";
    ctx.beginPath();
    ctx.ellipse(drawBasketX, this.H - 16, this.basketW * 0.46, 5, 0, 0, Math.PI * 2);
    ctx.fill();

    // Cream bowl catcher with lime band + squash & tilt
    const squashProgress = this.squashTimer / 0.12;
    const scaleY = this.squashTimer > 0 ? 1 - 0.15 * Math.sin(squashProgress * Math.PI) : 1;
    const scaleX = 1 / scaleY;

    ctx.save();
    ctx.translate(drawBasketX, this.H - 32);
    ctx.rotate(this.basketTilt);
    ctx.scale(scaleX, scaleY);

    // Bowl body
    ctx.fillStyle = this.basketBadFlash > 0 ? "#FF6B4A" : "#F5F0E6";
    ctx.beginPath();
    ctx.moveTo(-this.basketW / 2, -8);
    ctx.lineTo(this.basketW / 2, -8);
    ctx.quadraticCurveTo(this.basketW * 0.42, 16, 0, 16);
    ctx.quadraticCurveTo(-this.basketW * 0.42, 16, -this.basketW / 2, -8);
    ctx.closePath();
    ctx.fill();

    // Lime band
    ctx.fillStyle = "#D4FF3F";
    ctx.beginPath();
    ctx.roundRect(-this.basketW * 0.46, -4, this.basketW * 0.92, 6, 3);
    ctx.fill();

    // Visible rim
    ctx.strokeStyle = "#0E0E10";
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.moveTo(-this.basketW / 2, -8);
    ctx.lineTo(this.basketW / 2, -8);
    ctx.stroke();

    ctx.restore();

    // Effects
    this.effects.draw(ctx);

    // Golden screen flash (8% lime)
    if (this.goldenScreenFlash > 0) {
      ctx.fillStyle = "rgba(212, 255, 63, 0.08)";
      ctx.fillRect(0, 0, this.W, this.H);
    }

    ctx.restore();
  }

  private loop = (now: number) => {
    if (!this.running) return;
    const frameDt = Math.min(0.05, (now - this.lastTime) / 1000);
    this.lastTime = now;

    if (!this.paused) {
      this.accumulator += frameDt;
      while (this.accumulator >= FIXED_DT) {
        this.step(FIXED_DT);
        this.accumulator -= FIXED_DT;
      }
      this.draw(this.accumulator / FIXED_DT);
    }

    if (this.running) {
      this.rafId = requestAnimationFrame(this.loop);
    }
  };
}
