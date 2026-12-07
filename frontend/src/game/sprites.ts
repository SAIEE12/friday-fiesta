export type ItemKind =
  | "samosa"
  | "pizza"
  | "burger"
  | "chai"
  | "golden"
  | "burnt"
  | "chilli";

export interface ItemMeta {
  kind: ItemKind;
  label: string;
  points: number;
  isBad: boolean;
}

export const ITEM_META: Record<ItemKind, ItemMeta> = {
  samosa: { kind: "samosa", label: "Samosa", points: 1, isBad: false },
  pizza: { kind: "pizza", label: "Pizza", points: 1, isBad: false },
  burger: { kind: "burger", label: "Burger", points: 1, isBad: false },
  chai: { kind: "chai", label: "Chai Cup", points: 1, isBad: false },
  golden: { kind: "golden", label: "Golden Samosa", points: 5, isBad: false },
  burnt: { kind: "burnt", label: "Burnt Toast", points: -3, isBad: true },
  chilli: { kind: "chilli", label: "Chilli Bomb", points: -3, isBad: true },
};

const SPRITE_SIZE = 56;

function drawSamosa(ctx: CanvasRenderingContext2D, golden: boolean) {
  const fill = golden ? "#D4FF3F" : "#E59A3C";
  const edge = golden ? "#8AA300" : "#9E5B16";
  const outline = golden ? "#F5F0E6" : "#F5F0E6";

  ctx.lineJoin = "round";
  ctx.lineWidth = 3;
  ctx.strokeStyle = outline;
  ctx.fillStyle = fill;

  ctx.beginPath();
  ctx.moveTo(0, -20);
  ctx.lineTo(20, 16);
  ctx.lineTo(-20, 16);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Crimped bottom edge
  ctx.strokeStyle = edge;
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(-16, 12);
  ctx.lineTo(-8, 15);
  ctx.lineTo(0, 12);
  ctx.lineTo(8, 15);
  ctx.lineTo(16, 12);
  ctx.stroke();

  // Highlight
  ctx.fillStyle = "#F5F0E6";
  ctx.beginPath();
  ctx.ellipse(-4, -3, 3, 6, -0.3, 0, Math.PI * 2);
  ctx.fill();
}

function drawPizza(ctx: CanvasRenderingContext2D) {
  ctx.lineJoin = "round";
  // Cheese triangle
  ctx.fillStyle = "#FFD13B";
  ctx.strokeStyle = "#F5F0E6";
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(0, 20);
  ctx.lineTo(-18, -14);
  ctx.lineTo(18, -14);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Crust arc
  ctx.fillStyle = "#D9822B";
  ctx.beginPath();
  ctx.roundRect(-20, -20, 40, 9, 4);
  ctx.fill();
  ctx.stroke();

  // 3 pepperoni dots
  ctx.fillStyle = "#FF6B4A";
  for (const [dx, dy] of [
    [-5, -4],
    [6, -2],
    [0, 7],
  ]) {
    ctx.beginPath();
    ctx.arc(dx, dy, 3.5, 0, Math.PI * 2);
    ctx.fill();
  }
}

function drawBurger(ctx: CanvasRenderingContext2D) {
  ctx.strokeStyle = "#F5F0E6";
  ctx.lineWidth = 2.5;

  // Top bun
  ctx.fillStyle = "#E59A3C";
  ctx.beginPath();
  ctx.arc(0, -4, 18, Math.PI, 0);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Lettuce wave
  ctx.fillStyle = "#D4FF3F";
  ctx.beginPath();
  ctx.roundRect(-20, -3, 40, 6, 3);
  ctx.fill();

  // Patty
  ctx.fillStyle = "#6B3A24";
  ctx.beginPath();
  ctx.roundRect(-19, 3, 38, 7, 3);
  ctx.fill();

  // Bottom bun
  ctx.fillStyle = "#E59A3C";
  ctx.beginPath();
  ctx.roundRect(-18, 10, 36, 7, 4);
  ctx.fill();
  ctx.stroke();
}

function drawChai(ctx: CanvasRenderingContext2D) {
  ctx.strokeStyle = "#F5F0E6";
  ctx.lineWidth = 2.5;

  // Kulhad cup
  ctx.fillStyle = "#C96A3B";
  ctx.beginPath();
  ctx.moveTo(-14, -6);
  ctx.lineTo(14, -6);
  ctx.lineTo(10, 18);
  ctx.lineTo(-10, 18);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Tea surface
  ctx.fillStyle = "#F5F0E6";
  ctx.beginPath();
  ctx.ellipse(0, -6, 14, 4, 0, 0, Math.PI * 2);
  ctx.fill();

  // 2 steam curls
  ctx.strokeStyle = "#D4FF3F";
  ctx.lineWidth = 2.5;
  ctx.lineCap = "round";
  for (const sx of [-5, 5]) {
    ctx.beginPath();
    ctx.moveTo(sx, -12);
    ctx.quadraticCurveTo(sx - 4, -17, sx, -22);
    ctx.stroke();
  }
}

function drawBurnt(ctx: CanvasRenderingContext2D) {
  ctx.strokeStyle = "#FF6B4A";
  ctx.lineWidth = 2.5;

  // Dark charred toast
  ctx.fillStyle = "#262223";
  ctx.beginPath();
  ctx.roundRect(-16, -14, 32, 30, 6);
  ctx.fill();
  ctx.stroke();

  // Charred inner patch
  ctx.fillStyle = "#0E0E10";
  ctx.beginPath();
  ctx.roundRect(-10, -7, 20, 18, 4);
  ctx.fill();

  // Smoke wisp
  ctx.strokeStyle = "#FF6B4A";
  ctx.lineWidth = 2;
  ctx.lineCap = "round";
  ctx.beginPath();
  ctx.moveTo(0, -17);
  ctx.quadraticCurveTo(5, -21, -1, -25);
  ctx.stroke();
}

function drawChilli(ctx: CanvasRenderingContext2D) {
  ctx.strokeStyle = "#F5F0E6";
  ctx.lineWidth = 2.5;

  // Red chilli body
  ctx.fillStyle = "#B3261E";
  ctx.beginPath();
  ctx.moveTo(-6, -12);
  ctx.quadraticCurveTo(16, -8, 12, 18);
  ctx.quadraticCurveTo(-8, 14, -6, -12);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Lit fuse spark
  ctx.strokeStyle = "#D4FF3F";
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.moveTo(-6, -12);
  ctx.lineTo(-10, -19);
  ctx.stroke();

  ctx.fillStyle = "#FF6B4A";
  ctx.beginPath();
  ctx.arc(-11, -21, 4, 0, Math.PI * 2);
  ctx.fill();
}

export type SpriteMap = Record<ItemKind, HTMLCanvasElement>;

export function createSpriteCache(dpr: number): SpriteMap {
  const kinds: ItemKind[] = [
    "samosa",
    "pizza",
    "burger",
    "chai",
    "golden",
    "burnt",
    "chilli",
  ];
  const cache = {} as SpriteMap;

  for (const kind of kinds) {
    const c = document.createElement("canvas");
    c.width = SPRITE_SIZE * dpr;
    c.height = SPRITE_SIZE * dpr;
    const ctx = c.getContext("2d")!;
    ctx.scale(dpr, dpr);
    ctx.translate(SPRITE_SIZE / 2, SPRITE_SIZE / 2);

    if (kind === "samosa") drawSamosa(ctx, false);
    else if (kind === "golden") drawSamosa(ctx, true);
    else if (kind === "pizza") drawPizza(ctx);
    else if (kind === "burger") drawBurger(ctx);
    else if (kind === "chai") drawChai(ctx);
    else if (kind === "burnt") drawBurnt(ctx);
    else if (kind === "chilli") drawChilli(ctx);

    cache[kind] = c;
  }

  return cache;
}
