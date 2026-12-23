import type { Theme } from '@/components/theme/theme-provider';
import type { PipelineStageId } from '@/data/content';
import type { Edge, GraphLayout, Point } from './layout';
import { rgba, visualFor, type Ink, type Rgb } from './visuals';

export interface GraphSelection {
  stage: PipelineStageId;
  stepId: string;
  stepIndex: number;
}

export interface PipelineEngine {
  setLayout(layout: GraphLayout): void;
  setTheme(theme: Theme): void;
  setSelection(selection: GraphSelection | null): void;
  setHover(stage: PipelineStageId | null): void;
  /** Sends one bright pulse through every stage, first to last. */
  trace(): void;
  setRunning(running: boolean): void;
}

interface Palette {
  nodes: Record<PipelineStageId, Rgb>;
  text: Rgb;
  /** Core of the moving packets. */
  spark: Rgb;
  good: Rgb;
  warn: Rgb;
  bad: Rgb;
}

/** Stage colours for both themes, shared by the canvas and the labels. */
export const palettes: Record<Theme, Palette> = {
  dark: {
    nodes: {
      ingest: [56, 189, 248],
      preprocess: [34, 211, 238],
      train: [167, 139, 250],
      test: [244, 114, 182],
      deploy: [52, 211, 153],
    },
    text: [226, 232, 240],
    spark: [240, 249, 255],
    good: [52, 211, 153],
    warn: [251, 191, 36],
    bad: [248, 113, 113],
  },
  light: {
    nodes: {
      ingest: [2, 132, 199],
      preprocess: [8, 145, 178],
      train: [124, 58, 237],
      test: [219, 39, 119],
      deploy: [5, 150, 105],
    },
    text: [51, 65, 85],
    spark: [255, 255, 255],
    good: [5, 150, 105],
    warn: [217, 119, 6],
    bad: [220, 38, 38],
  },
};

const stages: PipelineStageId[] = [
  'ingest',
  'preprocess',
  'train',
  'test',
  'deploy',
];

const TAU = Math.PI * 2;
/** Distance between the stored points of a line, in pixels. */
const STEP = 5;

interface Track {
  edge: Edge;
  path: Path2D;
  stroke: CanvasGradient;
  /** Evenly spaced points, so packets keep a constant speed. */
  points: Point[];
}

interface Ripple extends Point {
  radius: number;
  alpha: number;
  color: Rgb;
}

interface Spark extends Point {
  vx: number;
  vy: number;
  life: number;
  size: number;
  color: Rgb;
}

function evenPoints([a, b, c, d]: Edge['curve']): Point[] {
  const at = (t: number): Point => {
    const m = 1 - t;
    const [i, j, k, l] = [m * m * m, 3 * m * m * t, 3 * m * t * t, t * t * t];
    return {
      x: i * a.x + j * b.x + k * c.x + l * d.x,
      y: i * a.y + j * b.y + k * c.y + l * d.y,
    };
  };

  const points = [a];
  let previous = a;
  let sinceLast = 0;
  for (let i = 1; i <= 600; i++) {
    const point = at(i / 600);
    sinceLast += Math.hypot(point.x - previous.x, point.y - previous.y);
    previous = point;
    if (sinceLast >= STEP) {
      points.push(point);
      sinceLast = 0;
    }
  }
  points.push(d);
  return points;
}

export function createPipelineEngine(
  canvas: HTMLCanvasElement,
  stillImage: boolean,
): PipelineEngine | null {
  const context = canvas.getContext('2d');
  if (!context) return null;
  const g = context;

  let layout: GraphLayout | null = null;
  let palette = palettes.dark;
  let dark = true;
  let tracks: Track[] = [];
  let selection: GraphSelection | null = null;
  let hover: PipelineStageId | null = null;
  let frame = 0;
  let last = 0;
  let time = 0;
  /** Fades the small drawing in after another step is picked. */
  let swap = 1;

  /** How far each stage is opened, 0 to 1, and the step it last showed. */
  const open = new Map(stages.map((stage) => [stage, 0]));
  const shownStep = new Map<PipelineStageId, string>();
  let ripples: Ripple[] = [];
  let sparks: Spark[] = [];
  let traces: { track: number; distance: number }[] = [];

  const glows = new Map<string, HTMLCanvasElement>();
  function glow(color: Rgb, x: number, y: number, radius: number, alpha: number) {
    const key = color.join();
    let sprite = glows.get(key);
    if (!sprite) {
      sprite = document.createElement('canvas');
      sprite.width = sprite.height = 64;
      const s = sprite.getContext('2d');
      if (!s) return;
      const fill = s.createRadialGradient(32, 32, 0, 32, 32, 32);
      fill.addColorStop(0, rgba(color, 0.9));
      fill.addColorStop(0.3, rgba(color, 0.35));
      fill.addColorStop(1, rgba(color, 0));
      s.fillStyle = fill;
      s.fillRect(0, 0, 64, 64);
      glows.set(key, sprite);
    }
    g.globalAlpha = alpha;
    g.drawImage(sprite, x - radius, y - radius, radius * 2, radius * 2);
    g.globalAlpha = 1;
  }

  function dot(x: number, y: number, radius: number, color: string) {
    g.beginPath();
    g.arc(x, y, radius, 0, TAU);
    g.fillStyle = color;
    g.fill();
  }

  function buildTracks() {
    if (!layout) return;
    tracks = layout.edges.map((edge) => {
      const [a, b, c, d] = edge.curve;
      const path = new Path2D();
      path.moveTo(a.x, a.y);
      path.bezierCurveTo(b.x, b.y, c.x, c.y, d.x, d.y);
      const stroke = g.createLinearGradient(a.x, a.y, d.x, d.y);
      stroke.addColorStop(0, rgba(palette.nodes[edge.from], 1));
      stroke.addColorStop(1, rgba(palette.nodes[edge.to], 1));
      return { edge, path, stroke, points: evenPoints(edge.curve) };
    });
  }

  function burst(stage: PipelineStageId, count: number) {
    if (!layout || stillImage) return;
    const { x, y } = layout.nodes[stage];
    const color = palette.nodes[stage];
    ripples.push({ x, y, radius: 10, alpha: 0.7, color });
    for (let i = 0; i < count; i++) {
      const angle = (i / count) * TAU + Math.random() * 0.3;
      const speed = 60 + Math.random() * 130;
      sparks.push({
        x,
        y,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        life: 1,
        size: 1.2 + Math.random() * 1.6,
        color,
      });
    }
  }

  function update(dt: number) {
    time += dt;
    swap = Math.min(1, swap + dt * 4.5);
    const ease = stillImage ? 1 : 1 - Math.exp(-dt * 9);
    stages.forEach((stage) => {
      const now = open.get(stage) ?? 0;
      const target = selection?.stage === stage ? 1 : 0;
      open.set(stage, now + (target - now) * ease);
    });

    ripples.forEach((ripple) => {
      ripple.radius += dt * (layout?.compact ? 90 : 190);
      ripple.alpha *= Math.exp(-dt * 4);
    });
    ripples = ripples.filter((ripple) => ripple.alpha > 0.02);

    sparks.forEach((spark) => {
      spark.x += spark.vx * dt;
      spark.y += spark.vy * dt;
      spark.vx *= Math.exp(-dt * 2.4);
      spark.vy *= Math.exp(-dt * 2.4);
      spark.life -= dt * 1.1;
    });
    // A finished spark must go before drawing: a negative radius throws.
    sparks = sparks.filter((spark) => spark.life > 0);

    traces.forEach((trace) => {
      trace.distance += dt * (layout?.compact ? 230 : 560);
      if (trace.distance >= (tracks[trace.track].points.length - 1) * STEP) {
        burst(tracks[trace.track].edge.to, 10);
        trace.track += 1;
        trace.distance = 0;
      }
    });
    traces = traces.filter(
      (trace) => tracks[trace.track] && !tracks[trace.track].edge.feedback,
    );
  }

  /** A moving dot with a tail, `distance` pixels along a line. */
  function comet(track: Track, distance: number, size: number, tail: number) {
    const color = palette.nodes[track.edge.to];
    const position = distance / STEP;
    for (let i = tail; i >= 0; i--) {
      const index = position - i;
      if (index < 0) continue;
      const a = track.points[Math.min(Math.floor(index), track.points.length - 1)];
      const b = track.points[Math.min(Math.ceil(index), track.points.length - 1)];
      const mix = index % 1;
      const x = a.x + (b.x - a.x) * mix;
      const y = a.y + (b.y - a.y) * mix;
      const strength = 1 - i / (tail + 1);
      if (i > 0) {
        dot(x, y, size * (0.35 + 0.5 * strength), rgba(color, strength * 0.55));
      } else {
        glow(color, x, y, size * 5, dark ? 0.75 : 0.5);
        dot(x, y, size, rgba(dark ? palette.spark : color, 0.95));
      }
    }
  }

  function drawLines(current: GraphLayout) {
    tracks.forEach((track) => {
      const { from, to, feedback } = track.edge;
      const lit = selection?.stage === from || selection?.stage === to;
      const base = feedback ? 0.3 : dark ? 0.5 : 0.6;
      g.strokeStyle = track.stroke;
      g.setLineDash(feedback ? [3, 7] : []);
      if (!feedback) {
        g.globalAlpha = lit ? 0.16 : 0.08;
        g.lineWidth = 6;
        g.stroke(track.path);
      }
      g.globalAlpha = lit ? base + 0.3 : base;
      g.lineWidth = lit ? 1.7 : 1.3;
      g.stroke(track.path);
      g.globalAlpha = 1;
      g.setLineDash([]);

      const length = (track.points.length - 1) * STEP;
      const speed = feedback ? 38 : current.compact ? 34 : 62;
      const count = feedback ? 2 : Math.max(1, Math.round(length / 150));
      for (let i = 0; i < count; i++) {
        const distance = (time * speed + ((i + 0.35) * length) / count) % length;
        comet(track, distance, feedback ? 1.2 : 1.9, feedback ? 0 : 6);
      }
    });
    traces.forEach((trace) =>
      comet(tracks[trace.track], trace.distance, 3.6, 16),
    );
  }

  function drawStage(current: GraphLayout, stage: PipelineStageId, order: number) {
    const color = palette.nodes[stage];
    const p = open.get(stage) ?? 0;
    const hovered = hover === stage && p < 0.5;
    const node = current.nodes[stage];
    const calm = 1 - p;
    const x = node.x + Math.sin(time * 0.7 + order * 1.3) * 3 * calm;
    const y = node.y + Math.cos(time * 0.6 + order * 1.3) * 3 * calm;

    // Small neighbours above the node, so it reads as part of a network.
    const reach = current.compact ? 25 : 58;
    g.lineWidth = 0.9;
    for (let i = 0; i < 6 && calm > 0.05; i++) {
      const angle =
        -TAU * 0.54 + i * 0.75 + Math.sin(time * 0.25 + i * 2 + order) * 0.22;
      const distance =
        reach * (0.62 + 0.38 * Math.sin(i * 2.7 + order) ** 2) +
        Math.sin(time * 0.5 + i * 1.9) * 4;
      const sx = x + Math.cos(angle) * distance;
      const sy = y + Math.sin(angle) * distance;
      g.beginPath();
      g.moveTo(x, y);
      g.lineTo(sx, sy);
      g.strokeStyle = rgba(color, 0.2 * calm);
      g.stroke();
      dot(sx, sy, 1.1 + (i % 3) * 0.35, rgba(color, 0.6 * calm));
    }

    if (p > 0.02) {
      current.fans[stage].forEach((label, i) => {
        const picked = selection?.stage === stage && selection.stepIndex === i;
        const lx = x + (label.x - x) * p;
        const ly = y + (label.y - y) * p;
        g.beginPath();
        g.moveTo(x, y);
        g.lineTo(lx, ly);
        g.strokeStyle = rgba(color, (picked ? 0.95 : 0.4) * p);
        g.lineWidth = picked ? 1.7 : 1;
        g.stroke();
        const u = (time * (picked ? 1 : 0.6) + i * 0.27) % 1;
        dot(
          x + (lx - x) * u,
          y + (ly - y) * u,
          picked ? 2.4 : 1.6,
          rgba(dark ? palette.spark : color, 0.9 * p),
        );
      });

      const step = shownStep.get(stage);
      if (step) {
        const ink: Ink = {
          node: color,
          alt: stage === 'train' ? palette.nodes.ingest : palette.nodes.train,
          text: palette.text,
          good: palette.good,
          warn: palette.warn,
          bad: palette.bad,
        };
        const size = (current.compact ? 0.62 : 1) * (0.7 + 0.3 * p);
        g.save();
        g.translate(x, y);
        g.scale(size, size);
        g.globalAlpha = p * swap;
        g.lineWidth = 1.3;
        visualFor(stage, step)(g, time, ink);
        g.restore();
      }
    }

    const swell = Math.sin(time * 2 + order) * 2;
    glow(color, x, y, 30 + swell + p * 12 + (hovered ? 10 : 0), dark ? 0.55 : 0.4);
    const radius = 9 + p * 2 + (hovered ? 2 : 0);
    g.beginPath();
    g.arc(x, y, radius, 0, TAU);
    g.fillStyle = dark ? 'rgba(8,9,14,0.85)' : 'rgba(255,255,255,0.9)';
    g.fill();
    g.strokeStyle = rgba(color, 0.95);
    g.lineWidth = p > 0.5 || hovered ? 2 : 1.5;
    g.stroke();
    dot(x, y, 4 + p, rgba(p > 0.5 && dark ? palette.spark : color, 1));

    // Two arcs circling the node.
    g.lineWidth = 1.1;
    g.strokeStyle = rgba(color, 0.55);
    for (let i = 0; i < 2; i++) {
      const start = time * 0.8 + order + i * Math.PI;
      g.beginPath();
      g.arc(x, y, radius + 5, start, start + 1.1);
      g.stroke();
    }
  }

  function draw() {
    if (!layout) return;
    const current = layout;
    g.clearRect(0, current.canvas.top, current.canvas.width, current.canvas.height);
    drawLines(current);
    ripples.forEach((ripple) => {
      g.beginPath();
      g.arc(ripple.x, ripple.y, ripple.radius, 0, TAU);
      g.strokeStyle = rgba(ripple.color, ripple.alpha);
      g.lineWidth = 1.5;
      g.stroke();
    });
    sparks.forEach((spark) =>
      dot(spark.x, spark.y, spark.size * spark.life, rgba(spark.color, spark.life)),
    );
    stages.forEach((stage, order) => drawStage(current, stage, order));
  }

  /** Without a running loop, changes have to be drawn right away. */
  function refresh() {
    if (frame) return;
    update(0);
    draw();
  }

  function loop(now: number) {
    frame = requestAnimationFrame(loop);
    // Fast displays do not need more than about 60 redraws a second.
    if (now - last < 12) return;
    update(Math.min((now - last) / 1000, 0.05));
    last = now;
    draw();
  }

  return {
    setLayout(next) {
      layout = next;
      const { top, width, height } = next.canvas;
      const ratio = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.round(width * ratio);
      canvas.height = Math.round(height * ratio);
      canvas.style.top = `${top}px`;
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;
      g.setTransform(ratio, 0, 0, ratio, 0, -top * ratio);
      traces = [];
      buildTracks();
      // Resizing clears the canvas, so draw now instead of flashing empty.
      update(0);
      draw();
    },
    setTheme(theme) {
      palette = palettes[theme];
      dark = theme === 'dark';
      buildTracks();
      refresh();
    },
    setSelection(next) {
      if (next) {
        if (next.stage !== selection?.stage) burst(next.stage, 22);
        shownStep.set(next.stage, next.stepId);
        swap = stillImage ? 1 : 0;
      }
      selection = next;
      refresh();
    },
    setHover(stage) {
      hover = stage;
      refresh();
    },
    trace() {
      if (stillImage || traces.length > 0) return;
      traces.push({ track: 0, distance: 0 });
      burst('ingest', 10);
    },
    setRunning(running) {
      cancelAnimationFrame(frame);
      frame = 0;
      if (stillImage) {
        if (running) refresh();
      } else if (running) {
        last = performance.now();
        frame = requestAnimationFrame(loop);
      }
    },
  };
}
