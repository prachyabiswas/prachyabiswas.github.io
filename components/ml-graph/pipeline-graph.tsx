'use client';

import { X } from 'lucide-react';
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode,
} from 'react';
import { useTheme } from '@/components/theme/theme-provider';
import { copy, pipeline, type PipelineStageId } from '@/data/content';
import {
  createPipelineEngine,
  palettes,
  type PipelineEngine,
} from './engine';
import { measureLayout, type GraphLayout } from './layout';

interface Picked {
  stage: PipelineStageId;
  step: number;
}

/** The strip on small screens always shows one stage, starting with this one. */
const COMPACT_DEFAULT: Picked = { stage: 'train', step: 0 };

/**
 * Draws the interactive ML pipeline behind the hero passed as `children`.
 * Wide screens place it around the portrait; smaller ones get a strip below
 * the hero buttons. The canvas only draws: nodes and steps are real buttons.
 */
export function PipelineGraph({ children }: { children: ReactNode }) {
  const { theme } = useTheme();
  const rootRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const engineRef = useRef<PipelineEngine | null>(null);
  const [layout, setLayout] = useState<GraphLayout | null>(null);
  const [picked, setPicked] = useState<Picked | null>(null);

  const compact = layout?.compact ?? false;
  const current = picked ?? (compact ? COMPACT_DEFAULT : null);
  const stage = pipeline.find((item) => item.id === current?.stage);
  const stepIndex = current?.step ?? 0;
  const step = stage?.steps[stepIndex];

  useEffect(() => {
    const root = rootRef.current;
    const canvas = canvasRef.current;
    if (!root || !canvas) return;

    const engine = createPipelineEngine(
      canvas,
      window.matchMedia('(prefers-reduced-motion: reduce)').matches,
    );
    if (!engine) return;
    engineRef.current = engine;

    let known = '';
    const measure = () => {
      const next = measureLayout(root);
      const key = JSON.stringify(next);
      if (!next || key === known) return;
      known = key;
      engine.setLayout(next);
      setLayout(next);
    };
    const resize = new ResizeObserver(measure);
    resize.observe(root);
    document.fonts?.ready.then(measure);

    // Draw only while the graph is on screen; greet the visitor once.
    let greeting = 0;
    const visibility = new IntersectionObserver(([entry]) => {
      engine.setRunning(entry.isIntersecting);
      if (entry.isIntersecting && !greeting) {
        greeting = window.setTimeout(engine.trace, 1200);
      }
    });
    visibility.observe(canvas);

    return () => {
      window.clearTimeout(greeting);
      visibility.disconnect();
      resize.disconnect();
      engine.setRunning(false);
      engineRef.current = null;
    };
  }, []);

  useEffect(() => {
    engineRef.current?.setTheme(theme);
  }, [theme]);

  const stageId = stage?.id;
  const stepId = step?.id;
  useEffect(() => {
    engineRef.current?.setSelection(
      stageId && stepId ? { stage: stageId, stepId, stepIndex } : null,
    );
  }, [stageId, stepId, stepIndex]);

  const close = useCallback(() => {
    // Keyboard users return to the node they came from.
    if (document.activeElement?.matches('[data-graph-ui]:focus-visible')) {
      document.getElementById(`graph-${stageId}`)?.focus();
    }
    setPicked(null);
  }, [stageId]);

  // Escape or a click elsewhere closes the opened stage.
  useEffect(() => {
    if (!picked || compact) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') close();
    };
    const onPointerDown = (event: PointerEvent) => {
      if (!(event.target as Element).closest('[data-graph-ui]')) close();
    };
    document.addEventListener('keydown', onKeyDown);
    document.addEventListener('pointerdown', onPointerDown);
    return () => {
      document.removeEventListener('keydown', onKeyDown);
      document.removeEventListener('pointerdown', onPointerDown);
    };
  }, [picked, compact, close]);

  const traceFrom = (target: EventTarget) => {
    if ((target as Element).closest('[data-graph-trace]')) {
      engineRef.current?.trace();
    }
  };

  const colorOf = (id: PipelineStageId) =>
    ({ '--stage': palettes[theme].nodes[id].join(' ') }) as CSSProperties;

  return (
    <div
      ref={rootRef}
      className="relative"
      onPointerOver={(event) => traceFrom(event.target)}
      onFocus={(event) => traceFrom(event.target)}
    >
      <canvas
        ref={canvasRef}
        aria-hidden="true"
        className="pointer-events-none absolute left-0 -z-10"
      />

      {children}

      {/* Nodes, and the four steps around the opened one */}
      <div
        role="group"
        aria-label={copy.pipeline.title}
        data-nosnippet
        className="pointer-events-none absolute inset-0 z-20"
      >
        {layout &&
          pipeline.map((item) => {
            const isOpen = item.id === stageId;
            const setHover = (on: boolean) =>
              engineRef.current?.setHover(on ? item.id : null);

            return (
              <button
                key={item.id}
                id={`graph-${item.id}`}
                type="button"
                data-graph-ui
                aria-expanded={isOpen}
                aria-controls="pipeline-panel"
                onClick={() =>
                  setPicked(isOpen && !compact ? null : { stage: item.id, step: 0 })
                }
                onPointerEnter={() => setHover(true)}
                onPointerLeave={() => setHover(false)}
                onFocus={() => setHover(true)}
                onBlur={() => setHover(false)}
                className="group pointer-events-auto absolute -ml-[22px] -mt-[22px] h-11 w-11 animate-fade-up rounded-full"
                style={{
                  ...colorOf(item.id),
                  left: layout.nodes[item.id].x,
                  top: layout.nodes[item.id].y,
                }}
              >
                <span
                  className={`graph-label absolute left-1/2 top-[38px] -translate-x-1/2 whitespace-nowrap text-[11px] font-semibold text-[rgb(var(--stage))] transition duration-300 group-hover:text-foreground sm:text-xs ${
                    isOpen ? (compact ? 'translate-y-4' : 'opacity-0') : ''
                  }`}
                >
                  {item.label}
                </span>
              </button>
            );
          })}

        {layout &&
          !compact &&
          stage &&
          stage.steps.slice(0, 4).map((item, index) => (
            <span
              key={item.id}
              className="absolute -translate-x-1/2 -translate-y-1/2"
              style={{
                ...colorOf(stage.id),
                left: layout.fans[stage.id][index].x,
                top: layout.fans[stage.id][index].y,
              }}
            >
              <StepButton
                label={item.label}
                active={index === stepIndex}
                delay={index * 50}
                onPick={() => setPicked({ stage: stage.id, step: index })}
              />
            </span>
          ))}
      </div>

      {/* In the page flow on small screens, above the headline on wide ones */}
      <div className="container-page lg:pointer-events-none lg:absolute lg:inset-0 lg:z-20 lg:pt-[78px]">
        <div data-graph-anchor="strip" className="mt-8 h-44 lg:hidden" />
        <div
          id="pipeline-panel"
          aria-live="polite"
          data-nosnippet
          className="min-h-[13.6rem] sm:min-h-[11.4rem] md:min-h-[8.85rem] lg:h-full lg:min-h-0"
        >
          {stage && step ? (
            <div
              data-graph-ui
              style={colorOf(stage.id)}
              className="relative rounded-2xl border border-[rgb(var(--stage)/0.4)] bg-surface/90 px-3 py-3 shadow-card backdrop-blur sm:px-4 lg:pointer-events-auto lg:sticky lg:top-[78px] lg:w-[31rem] lg:animate-fade-up lg:py-2 xl:w-[33rem]"
            >
              <p className="flex items-center gap-2 pr-8 text-[13px] font-semibold leading-[18px] text-[rgb(var(--stage))]">
                <span className="h-2 w-2 shrink-0 rounded-full bg-current" />
                {stage.label} / {step.label}
              </p>
              {compact ? (
                <div className="mt-3 flex flex-wrap gap-1.5 sm:gap-2">
                  {stage.steps.map((item, index) => (
                    <StepButton
                      key={item.id}
                      label={item.label}
                      active={index === stepIndex}
                      onPick={() => setPicked({ stage: stage.id, step: index })}
                    />
                  ))}
                </div>
              ) : (
                <button
                  type="button"
                  data-graph-ui
                  onClick={close}
                  aria-label={copy.pipeline.close}
                  className="absolute right-2 top-2 grid h-7 w-7 place-items-center rounded-full text-muted transition hover:bg-surface-raised hover:text-foreground"
                >
                  <X size={14} aria-hidden="true" />
                </button>
              )}
              <p className="mt-3 text-[13px] leading-5 text-muted lg:mt-0 lg:text-xs lg:leading-[17px]">
                {step.detail}
              </p>
            </div>
          ) : (
            <p className="hidden items-center gap-2 pt-6 text-xs text-muted lg:inline-flex">
              <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-accent" />
              {copy.pipeline.hint}
            </p>
          )}
        </div>
      </div>
    </div>
  );
}

function StepButton({
  label,
  active,
  delay = 0,
  onPick,
}: {
  label: string;
  active: boolean;
  delay?: number;
  onPick: () => void;
}) {
  return (
    <button
      type="button"
      data-graph-ui
      aria-pressed={active}
      onClick={onPick}
      style={{ animationDelay: `${delay}ms`, animationDuration: '350ms' }}
      className={`pointer-events-auto animate-fade-up whitespace-nowrap rounded-lg border px-2 py-2.5 font-mono text-[10.5px] leading-none transition-colors duration-200 sm:px-2.5 sm:text-[11px] lg:py-1.5 ${
        active
          ? 'border-[rgb(var(--stage))] bg-[color-mix(in_srgb,rgb(var(--stage))_24%,rgb(var(--color-surface)))] font-semibold text-foreground'
          : 'border-[rgb(var(--stage)/0.45)] bg-surface text-muted hover:border-[rgb(var(--stage))] hover:text-foreground'
      }`}
    >
      {label}
    </button>
  );
}
