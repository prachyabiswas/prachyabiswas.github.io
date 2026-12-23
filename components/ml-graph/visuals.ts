import type { PipelineStageId } from '@/data/content';

export type Rgb = readonly [number, number, number];

export const rgba = ([r, g, b]: Rgb, alpha: number) =>
  `rgba(${r},${g},${b},${Math.min(1, Math.max(0, alpha))})`;

export interface Ink {
  /** Colour of the opened stage. */
  node: Rgb;
  /** Second colour, for contrast inside a drawing. */
  alt: Rgb;
  text: Rgb;
  good: Rgb;
  warn: Rgb;
  bad: Rgb;
}

/**
 * A small looping drawing behind an opened node. It is centred on 0,0, stays
 * within about 56 x 46 pixels each way, and `t` is time in seconds.
 */
type Visual = (g: CanvasRenderingContext2D, t: number, ink: Ink) => void;

const TAU = Math.PI * 2;

function dot(
  g: CanvasRenderingContext2D,
  x: number,
  y: number,
  radius: number,
  color: string | CanvasGradient,
) {
  g.beginPath();
  g.arc(x, y, radius, 0, TAU);
  g.fillStyle = color;
  g.fill();
}

function ring(g: CanvasRenderingContext2D, radius: number, color: string) {
  g.beginPath();
  g.arc(0, 0, radius, 0, TAU);
  g.strokeStyle = color;
  g.stroke();
}

/** Strokes y = f(x) from `from` to `to`. */
function curve(
  g: CanvasRenderingContext2D,
  from: number,
  to: number,
  f: (x: number) => number,
  color: string,
) {
  g.beginPath();
  for (let x = from; x <= to; x += 2) g.lineTo(x, f(x));
  g.strokeStyle = color;
  g.stroke();
}

function line(
  g: CanvasRenderingContext2D,
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  color: string,
) {
  g.beginPath();
  g.moveTo(x1, y1);
  g.lineTo(x2, y2);
  g.strokeStyle = color;
  g.stroke();
}

/** 0 to 1 and back, easing at both ends. */
const swing = (t: number) => 0.5 - 0.5 * Math.cos(t);
const smooth = (value: number) => {
  const v = Math.min(1, Math.max(0, value));
  return v * v * (3 - 2 * v);
};

/** Image pixels flowing through as a tensor. */
const pixels: Visual = (g, t, ink) => {
  for (let column = -5; column <= 5; column++) {
    for (let row = -3; row <= 3; row++) {
      const wave = swing(column * 0.7 - t * 2.4 + row * 1.3);
      g.fillStyle = rgba(ink.node, 0.07 + 0.5 * wave * wave);
      g.fillRect(column * 10 - 4, row * 10 - 4, 8, 8);
    }
  }
};

/** Turning DNA helix with its bases. */
const helix: Visual = (g, t, ink) => {
  g.font = '600 8px ui-monospace, Menlo, Consolas, monospace';
  g.textAlign = 'center';
  for (let i = -5; i <= 5; i++) {
    const x = i * 11;
    const y = Math.sin(t * 1.8 + i * 0.6) * 26;
    line(g, x, y, x, -y, rgba(ink.node, 0.35));
    dot(g, x, y, 2.5, rgba(ink.node, 0.95));
    dot(g, x, -y, 2.5, rgba(ink.alt, 0.95));
    if (i % 2 !== 0) {
      g.fillStyle = rgba(ink.text, 0.75);
      g.fillText('ATGCTA'[(i + 5) / 2], x, -30 - Math.abs(y) * 0.25);
    }
  }
};

/** Scrolling series with a widening forecast. */
const series: Visual = (g, t, ink) => {
  const f = (x: number) =>
    Math.sin((x + t * 26) * 0.085) * 15 + Math.sin((x + t * 26) * 0.21) * 7;
  g.beginPath();
  for (let x = 14; x <= 56; x += 3) g.lineTo(x, f(x) - (x - 14) * 0.42);
  for (let x = 56; x >= 14; x -= 3) g.lineTo(x, f(x) + (x - 14) * 0.42);
  g.fillStyle = rgba(ink.alt, 0.2);
  g.fill();
  curve(g, -56, 14, f, rgba(ink.node, 0.95));
  g.setLineDash([3, 4]);
  curve(g, 14, 56, f, rgba(ink.alt, 0.95));
  g.setLineDash([]);
};

/** In microgravity a flame is a sphere, fed by oxygen from every side. */
const flame: Visual = (g, t, ink) => {
  const radius = 27 + Math.sin(t * 1.7) * 3;
  const glow = g.createRadialGradient(0, 0, 6, 0, 0, radius + 10);
  glow.addColorStop(0, rgba(ink.node, 0.15));
  glow.addColorStop(0.7, rgba(ink.node, 0.42));
  glow.addColorStop(1, rgba(ink.node, 0));
  dot(g, 0, 0, radius + 10, glow);
  ring(g, radius, rgba(ink.node, 0.75));
  for (let i = 0; i < 12; i++) {
    const fall = (t * 0.32 + i * 0.29) % 1;
    const angle = (i * TAU) / 12 + i;
    const distance = 58 - fall * (58 - radius);
    dot(
      g,
      Math.cos(angle) * distance,
      Math.sin(angle) * distance,
      1.7,
      rgba(ink.text, 0.8 * swing(fall * TAU)),
    );
  }
};

/** One image, cropped, flipped and rotated. */
const augment: Visual = (g, t, ink) => {
  for (let k = 0; k < 3; k++) {
    g.save();
    g.rotate(Math.sin(t * 1.2 + k * 2.1) * 0.42);
    g.strokeStyle = rgba(ink.node, 0.75 - k * 0.2);
    const half = 24 + k * 12;
    g.strokeRect(-half, -half * 0.72, half * 2, half * 1.44);
    g.restore();
  }
};

/** A sequence passing by, already cut into tokens. */
const tokens: Visual = (g, t, ink) => {
  const widths = [13, 20, 9, 16, 24, 11, 18, 14];
  const total = widths.reduce((sum, width) => sum + width + 4, 0);
  for (let row = -1; row <= 1; row++) {
    let x = -((t * (row ? 16 : 24)) % total) - 58 + row * 9;
    for (let i = 0; x < 58; i++) {
      const width = widths[i % widths.length];
      const fade = 1 - Math.min(1, Math.abs(x + width / 2) / 58);
      g.fillStyle = rgba(i % 3 === 0 ? ink.alt : ink.node, 0.32 * fade);
      g.strokeStyle = rgba(i % 3 === 0 ? ink.alt : ink.node, 1.3 * fade);
      g.fillRect(x, row * 25 - 7, width, 14);
      g.strokeRect(x, row * 25 - 7, width, 14);
      x += width + 4;
    }
  }
};

/** A scan line drops the red duplicates and lines the rest up in a grid. */
const dedup: Visual = (g, t, ink) => {
  const cycle = (t % 4.4) / 4.4;
  const scan = -62 + Math.min(1, cycle / 0.62) * 124;
  const fade = 1 - smooth((cycle - 0.92) / 0.08);
  for (let i = 0; i < 45; i++) {
    const homeX = ((i % 9) - 4) * 12.5;
    const homeY = (Math.floor(i / 9) - 2) * 17;
    const done = smooth((scan - homeX) / 16);
    const x = homeX + Math.sin(i * 12.9) * 8 * (1 - done);
    const y = homeY + Math.cos(i * 7.3) * 9 * (1 - done);
    const duplicate = i % 7 === 3;
    dot(
      g,
      x,
      y,
      duplicate ? 2.6 : 2.1,
      rgba(duplicate ? ink.bad : ink.node, fade * (duplicate ? 1 - done : 0.85)),
    );
  }
  if (cycle < 0.62) line(g, scan, -44, scan, 44, rgba(ink.node, 0.9));
};

/** Three features on different scales become comparable. */
const scaling: Visual = (g, t, ink) => {
  const k = smooth(swing(t * 0.9) * 1.6 - 0.3);
  const colors = [ink.node, ink.alt, ink.good];
  [-34, 2, 36].forEach((start, i) => {
    const centre = start * (1 - k);
    const spread = [6, 19, 10][i] * (1 - k) + 14 * k;
    const height = [50, 20, 34][i] * (1 - k) + (38 - i * 4) * k;
    curve(
      g,
      -58,
      58,
      (x) => 26 - height * Math.exp(-(((x - centre) / spread) ** 2) / 2),
      rgba(colors[i], 0.9),
    );
  });
  line(g, -58, 27, 58, 27, rgba(ink.text, 0.3));
};

/** Signals moving through a small network; the node is its middle neuron. */
const network: Visual = (g, t, ink) => {
  const layers = [
    [-30, 0, 30],
    [-40, -20, 0, 20, 40],
    [-18, 18],
  ];
  const x = [-50, 0, 50];
  for (let layer = 0; layer < 2; layer++) {
    layers[layer].forEach((y1, a) =>
      layers[layer + 1].forEach((y2, b) => {
        const wave = swing(t * 3 - layer * 1.6 + a * 0.9 + b * 0.5);
        line(g, x[layer], y1, x[layer + 1], y2, rgba(ink.node, 0.12 + 0.4 * wave));
        const u = (t * 0.7 + a * 0.31 + b * 0.17 + layer * 0.5) % 1;
        dot(
          g,
          x[layer] + (x[layer + 1] - x[layer]) * u,
          y1 + (y2 - y1) * u,
          1.2,
          rgba(ink.text, 0.7 * wave),
        );
      }),
    );
  }
  layers.forEach((ys, layer) =>
    ys.forEach((y) => dot(g, x[layer], y, 3.2, rgba(ink.node, 0.95))),
  );
};

/** Long-range links along a sequence, as a genomic language model reads it. */
const attention: Visual = (g, t, ink) => {
  const at = (i: number) => (i - 5) * 11;
  for (let i = 0; i <= 10; i++) {
    dot(g, at(i), 26, 2.6, rgba(i % 3 ? ink.node : ink.alt, 0.95));
  }
  for (let i = 0; i < 8; i++) {
    const from = (i * 3) % 11;
    const to = (i * 5 + 4) % 11;
    if (from === to) continue;
    const middle = (at(from) + at(to)) / 2;
    g.beginPath();
    g.moveTo(at(from), 23);
    g.quadraticCurveTo(middle, 23 - Math.abs(at(from) - at(to)), at(to), 23);
    g.strokeStyle = rgba(ink.node, 0.12 + 0.7 * swing(t * 1.5 + i * 0.9) ** 2);
    g.stroke();
  }
};

/** Gaussian process: certain at the data points, unsure between them. */
const uncertainty: Visual = (g, t, ink) => {
  const seen = [-44, -26, 2, 16];
  const mean = (x: number) => Math.sin(x * 0.065) * 15;
  const band = (x: number) =>
    2 + 21 * smooth(Math.min(...seen.map((s) => Math.abs(x - s))) / 30);
  g.beginPath();
  for (let x = -58; x <= 58; x += 2) g.lineTo(x, mean(x) - band(x));
  for (let x = 58; x >= -58; x -= 2) g.lineTo(x, mean(x) + band(x));
  g.fillStyle = rgba(ink.node, 0.2);
  g.fill();
  for (let k = 0; k < 3; k++) {
    const sway = (x: number) => Math.sin(t * 1.1 + k * 2.1 + x * 0.05) * 0.8;
    curve(g, -58, 58, (x) => mean(x) + band(x) * sway(x), rgba(ink.alt, 0.35));
  }
  curve(g, -58, 58, mean, rgba(ink.node, 0.95));
  seen.forEach((x) => dot(g, x, mean(x), 2.8, rgba(ink.text, 0.95)));
};

/** Training and validation loss going down. */
const loss: Visual = (g, t, ink) => {
  const reach = Math.min(1, ((t * 0.32) % 1) * 1.35);
  const end = -52 + reach * 106;
  const wobble = (x: number) => Math.sin(x * 0.55) * 1.8;
  const training = (x: number) => 32 - 66 * Math.exp(-(x + 52) / 26) + wobble(x);
  const validation = (x: number) =>
    23 - 56 * Math.exp(-(x + 52) / 30) + wobble(x * 0.8 + 9);
  line(g, -56, -42, -56, 38, rgba(ink.text, 0.35));
  line(g, -56, 38, 58, 38, rgba(ink.text, 0.35));
  curve(g, -52, end, validation, rgba(ink.alt, 0.9));
  curve(g, -52, end, training, rgba(ink.good, 0.95));
  dot(g, end, training(end), 2.6, rgba(ink.good, 1));
};

/** Reliability diagram: bars settle on the diagonal once calibrated. */
const reliability: Visual = (g, t, ink) => {
  const k = smooth(swing(t * 1.1) * 1.5 - 0.25);
  for (let i = 0; i < 8; i++) {
    const x = -52 + i * 13;
    const target = ((i + 0.5) / 8) * 78;
    const height = target * (0.55 + 0.08 * Math.sin(i * 2.3)) * (1 - k) + target * k;
    g.fillStyle = rgba(ink.node, 0.42);
    g.fillRect(x, 40 - height, 11, height);
  }
  g.setLineDash([3, 4]);
  line(g, -52, 40, 52, -38, rgba(ink.text, 0.7));
  g.setLineDash([]);
};

/** Items reach the model, then split into accept, review and reject. */
const gate: Visual = (g, t, ink) => {
  const lanes: [Rgb, number][] = [
    [ink.good, -30],
    [ink.warn, 0],
    [ink.bad, 30],
  ];
  lanes.forEach(([color, y]) => line(g, 12, 0, 58, y, rgba(color, 0.35)));
  line(g, -58, 0, -12, 0, rgba(ink.text, 0.25));
  for (let i = 0; i < 16; i++) {
    const u = (t * 0.3 + i / 16) % 1;
    const [color, y] = lanes[i % 8 < 5 ? 0 : i % 8 < 7 ? 1 : 2];
    const out = smooth((u - 0.5) * 2);
    dot(
      g,
      -58 + u * 116,
      u > 0.6 ? y * ((-58 + u * 116 - 12) / 46) : 0,
      2.4,
      out > 0.2 ? rgba(color, 1.1 - u * 0.5) : rgba(ink.text, 0.7),
    );
  }
};

/** Known items stay inside the boundary, unknown ones are kept out. */
const outliers: Visual = (g, t, ink) => {
  g.setLineDash([4, 4]);
  ring(g, 33 + Math.sin(t * 1.5) * 1.5, rgba(ink.node, 0.8));
  g.setLineDash([]);
  for (let i = 0; i < 26; i++) {
    const known = i < 16;
    const angle = i * 2.4 + t * (known ? 0.35 : -0.25);
    const distance = known ? 16 + ((i * 7) % 12) : 42 + ((i * 5) % 14);
    dot(
      g,
      Math.cos(angle) * distance,
      Math.sin(angle) * distance * (known ? 1 : 0.86),
      known ? 2 : 2.5,
      rgba(known ? ink.good : ink.bad, known ? 0.85 : 0.6 + 0.4 * swing(t * 3 + i)),
    );
  }
};

/** One spoke per kind of image damage; accuracy barely moves. */
const robustness: Visual = (g, t, ink) => {
  const tip = (i: number, radius: number): [number, number] => [
    Math.cos((i * TAU) / 9 - TAU / 4) * radius,
    Math.sin((i * TAU) / 9 - TAU / 4) * radius,
  ];
  ring(g, 44, rgba(ink.text, 0.25));
  g.beginPath();
  for (let i = 0; i < 9; i++) g.lineTo(...tip(i, 41 - 5 * swing(t * 2 + i * 1.9)));
  g.closePath();
  g.fillStyle = rgba(ink.node, 0.18);
  g.fill();
  g.strokeStyle = rgba(ink.node, 0.95);
  g.stroke();
  for (let i = 0; i < 9; i++) {
    line(g, ...tip(i, 14), ...tip(i, 44), rgba(ink.text, 0.18));
    dot(g, ...tip(i, 41 - 5 * swing(t * 2 + i * 1.9)), 2.3, rgba(ink.node, 1));
  }
};

/** Model packets circling out to where they are served. */
const orbit: Visual = (g, t, ink) => {
  ring(g, 26, rgba(ink.node, 0.35));
  ring(g, 43, rgba(ink.node, 0.25));
  for (let i = 0; i < 9; i++) {
    const outer = i < 6;
    const angle = t * (outer ? 0.7 : -1) + (i * TAU) / (outer ? 6 : 3);
    const radius = outer ? 43 : 26;
    const size = outer ? 8 : 6;
    const x = Math.cos(angle) * radius - size / 2;
    const y = Math.sin(angle) * radius - size / 2;
    g.fillStyle = rgba(ink.node, 0.25);
    g.strokeStyle = rgba(ink.node, 0.95);
    g.fillRect(x, y, size, size);
    g.strokeRect(x, y, size, size);
  }
};

/** Quantisation: 132.6 MB of weights shrink to 49.4 MB. */
const shrink: Visual = (g, t, ink) => {
  const k = smooth(swing(t * 1.2) * 1.6 - 0.3);
  const full = 42;
  const half = full * (1 - k) + full * Math.sqrt(49.4 / 132.6) * k;
  g.setLineDash([3, 4]);
  g.strokeStyle = rgba(ink.text, 0.4);
  g.strokeRect(-full, -full, full * 2, full * 2);
  g.setLineDash([]);
  g.strokeStyle = rgba(ink.node, 0.35);
  for (let i = 1; i < 5; i++) {
    const at = -half + (half * 2 * i) / 5;
    line(g, at, -half, at, half, rgba(ink.node, 0.35));
    line(g, -half, at, half, at, rgba(ink.node, 0.35));
  }
  g.fillStyle = rgba(ink.node, 0.16);
  g.fillRect(-half, -half, half * 2, half * 2);
  g.strokeStyle = rgba(ink.node, 0.95);
  g.strokeRect(-half, -half, half * 2, half * 2);
};

/** Drawing for each step id in `pipeline` (data/content.ts). */
const byStep: Record<string, Visual> = {
  vision: pixels,
  genomic: helix,
  timeseries: series,
  nasa: flame,
  augment,
  tokenize: tokens,
  dedup,
  scaling,
  cnn_vit: network,
  glm: attention,
  gp_lstm: uncertainty,
  loss,
  ece: reliability,
  selective: gate,
  ablation: outliers,
  robust: robustness,
  onnx: shrink,
};

/** Used for a step without a drawing of its own. */
const byStage: Record<PipelineStageId, Visual> = {
  ingest: pixels,
  preprocess: augment,
  train: network,
  test: gate,
  deploy: orbit,
};

export const visualFor = (stage: PipelineStageId, step: string): Visual =>
  byStep[step] ?? byStage[stage];
