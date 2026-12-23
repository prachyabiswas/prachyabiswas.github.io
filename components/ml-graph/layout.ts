import type { PipelineStageId } from '@/data/content';

export interface Point {
  x: number;
  y: number;
}

export interface Edge {
  from: PipelineStageId;
  to: PipelineStageId;
  /** Cubic Bezier: start, two controls, end. */
  curve: [Point, Point, Point, Point];
  /** The dashed line that closes the loop from Deploy back to Data Ingest. */
  feedback?: boolean;
}

export interface GraphLayout {
  /** Compact is the in-flow strip under the hero on phones and tablets. */
  compact: boolean;
  canvas: { top: number; width: number; height: number };
  nodes: Record<PipelineStageId, Point>;
  /** Label centres of the four steps around each opened node (wide only). */
  fans: Record<PipelineStageId, Point[]>;
  edges: Edge[];
}

interface Box {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

/** Bottom edge of the fixed navbar, and the top padding of the next section. */
const NAV_BOTTOM = 70;
const NEXT_SECTION_GAP = 96;
/** The drifting code column ends here; the graph stays to the right of it. */
export const CODE_COLUMN_WIDTH = 345;

const clamp = (value: number, min: number, max: number) =>
  Math.min(max, Math.max(min, value));

/** Box of `element` inside `root`, without the entrance offset of <Reveal>. */
function boxIn(root: HTMLElement, element: Element): Box {
  const rect = element.getBoundingClientRect();
  const reveal = element.closest<HTMLElement>('.reveal');
  const base = (reveal ?? root).getBoundingClientRect();
  let x = -base.left;
  let y = -base.top;

  for (
    let node: HTMLElement | null = reveal;
    node && node !== root;
    node = node.offsetParent as HTMLElement | null
  ) {
    x += node.offsetLeft;
    y += node.offsetTop;
  }

  return {
    left: rect.left + x,
    top: rect.top + y,
    right: rect.right + x,
    bottom: rect.bottom + y,
  };
}

/**
 * Wide screens: the pipeline loops around the portrait and uses only free
 * space, so no line or label runs behind the text or over the code column.
 */
function wideLayout(root: HTMLElement): GraphLayout | null {
  const find = (name: string) => {
    const element = root.querySelector(`[data-graph-anchor="${name}"]`);
    return element ? boxIn(root, element) : null;
  };
  const text = find('text');
  const button = find('last-button');
  const photo = find('photo');
  if (!text || !button || !photo) return null;

  const width = root.clientWidth;
  const height = root.clientHeight + NEXT_SECTION_GAP;

  const ingest = {
    x: Math.max(text.left + 168, CODE_COLUMN_WIDTH + 65),
    y: button.bottom + 45,
  };
  const preprocess = {
    x: (button.right + photo.left) / 2,
    y: photo.bottom - 24,
  };
  const train = { x: (text.right + photo.left) / 2, y: photo.top + 138 };
  const test = { x: photo.left + 104, y: (NAV_BOTTOM + photo.top) / 2 - 12 };
  const margin = width - photo.right;
  const deploy = {
    x: photo.left + 238 - clamp(64 - margin, 0, 64),
    y: photo.bottom + 60,
  };
  // The line to Deploy peaks halfway into the right margin, 90px at most.
  const peak = photo.right + clamp(margin * 0.5, 4, 90);
  const side = (peak * 8 - test.x - deploy.x) / 6;

  const run = preprocess.x - ingest.x;
  const way = deploy.x - ingest.x;

  const around = (node: Point, offsets: [number, number][]) =>
    offsets.map(([dx, dy]) => ({ x: node.x + dx, y: node.y + dy }));

  return {
    compact: false,
    canvas: { top: 0, width, height },
    nodes: { ingest, preprocess, train, test, deploy },
    fans: {
      ingest: around(ingest, [
        [122, -22],
        [242, -22],
        [112, 28],
        [212, 28],
      ]),
      preprocess: around(preprocess, [
        [-92, -60],
        [94, -60],
        [-92, 84],
        [96, 84],
      ]),
      train: around(train, [
        [-46, -98],
        [6, -67],
        [-10, 82],
        [-24, 113],
      ]),
      test: around(test, [
        [-128, -21],
        [156, -21],
        [-128, 25],
        [140, 25],
      ]),
      deploy: around(deploy, [
        [-112, -24],
        [132, -24],
        [-92, 24],
        [106, 24],
      ]),
    },
    edges: [
      {
        from: 'ingest',
        to: 'preprocess',
        curve: [
          ingest,
          { x: ingest.x + run * 0.5, y: ingest.y + 8 },
          { x: preprocess.x - run * 0.15, y: ingest.y - 10 },
          preprocess,
        ],
      },
      {
        from: 'preprocess',
        to: 'train',
        curve: [
          preprocess,
          { x: preprocess.x + 52, y: preprocess.y - 60 },
          { x: train.x + 14, y: train.y + 100 },
          train,
        ],
      },
      {
        from: 'train',
        to: 'test',
        curve: [
          train,
          { x: train.x - 8, y: train.y - 104 },
          { x: photo.left - 34, y: test.y + 2 },
          test,
        ],
      },
      {
        from: 'test',
        to: 'deploy',
        curve: [
          test,
          { x: side, y: test.y - 96 },
          { x: side, y: deploy.y + 56 },
          deploy,
        ],
      },
      {
        from: 'deploy',
        to: 'ingest',
        feedback: true,
        curve: [
          deploy,
          { x: deploy.x - way * 0.3, y: deploy.y + 52 },
          { x: ingest.x + way * 0.32, y: ingest.y + 50 },
          ingest,
        ],
      },
    ],
  };
}

/** Phones and tablets: a zigzag strip of its own, below the hero buttons. */
function compactLayout(root: HTMLElement): GraphLayout | null {
  const strip = root.querySelector('[data-graph-anchor="strip"]');
  if (!strip) return null;

  const box = boxIn(root, strip);
  const width = box.right - box.left;
  const height = box.bottom - box.top;
  const at = (x: number, y: number): Point => ({
    x: box.left + width * x,
    y: box.top + height * y,
  });

  const nodes = {
    ingest: at(0.1, 0.24),
    preprocess: at(0.3, 0.62),
    train: at(0.5, 0.24),
    test: at(0.7, 0.62),
    deploy: at(0.9, 0.24),
  };
  const link = (from: PipelineStageId, to: PipelineStageId): Edge => {
    const a = nodes[from];
    const b = nodes[to];
    const middle = (a.x + b.x) / 2;
    return {
      from,
      to,
      curve: [a, { x: middle, y: a.y }, { x: middle, y: b.y }, b],
    };
  };

  return {
    compact: true,
    // A little taller than the strip, so ripples are not cut off.
    canvas: { top: box.top - 28, width: root.clientWidth, height: height + 56 },
    nodes,
    fans: { ingest: [], preprocess: [], train: [], test: [], deploy: [] },
    edges: [
      link('ingest', 'preprocess'),
      link('preprocess', 'train'),
      link('train', 'test'),
      link('test', 'deploy'),
      {
        from: 'deploy',
        to: 'ingest',
        feedback: true,
        curve: [nodes.deploy, at(0.94, 1.12), at(0.06, 1.12), nodes.ingest],
      },
    ],
  };
}

export function measureLayout(root: HTMLElement): GraphLayout | null {
  const wide = window.matchMedia('(min-width: 1024px)').matches;
  return wide ? wideLayout(root) : compactLayout(root);
}
