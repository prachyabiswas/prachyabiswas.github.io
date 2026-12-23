'use client';

import { useEffect, useRef } from 'react';
import { CODE_COLUMN_WIDTH } from './layout';

const LINK_DISTANCE = 125;
const POINTER_DISTANCE = 115;
/** The dots move slowly, so about 20 redraws a second look smooth. */
const PAUSE_MS = 36;

interface Dot {
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
}

/**
 * Faint drifting network behind the whole home page, on wide screens only.
 * The canvas starts where the code column ends, so the code stays as it is.
 */
export function NetworkBackdrop() {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    const g = canvas?.getContext('2d');
    if (!canvas || !g) return;

    const wide = window.matchMedia('(min-width: 1024px)');
    const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const pointer = { x: -999, y: -999 };
    let dots: Dot[] = [];
    let width = 0;
    let height = 0;
    let frame = 0;
    let pause = 0;
    let last = 0;

    const move = (dot: Dot, dt: number) => {
      dot.x += dot.vx * dt;
      dot.y += dot.vy * dt;
      if (dot.x < 0) dot.vx = Math.abs(dot.vx);
      if (dot.x > width) dot.vx = -Math.abs(dot.vx);
      if (dot.y < 0) dot.vy = Math.abs(dot.vy);
      if (dot.y > height) dot.vy = -Math.abs(dot.vy);

      // Dots step aside for the pointer.
      const dx = dot.x - pointer.x;
      const dy = dot.y - pointer.y;
      const distance = Math.hypot(dx, dy);
      if (distance > 1 && distance < POINTER_DISTANCE) {
        dot.x += (dx / distance) * 28 * dt;
        dot.y += (dy / distance) * 28 * dt;
      }
    };

    const draw = () => {
      g.clearRect(0, 0, width, height);
      g.fillStyle = 'rgba(150,120,250,0.42)';
      dots.forEach((dot, index) => {
        g.beginPath();
        g.arc(dot.x, dot.y, dot.radius, 0, Math.PI * 2);
        g.fill();

        for (let i = index + 1; i < dots.length; i++) {
          const other = dots[i];
          const distance = Math.hypot(dot.x - other.x, dot.y - other.y);
          if (distance > LINK_DISTANCE) continue;
          g.beginPath();
          g.moveTo(dot.x, dot.y);
          g.lineTo(other.x, other.y);
          g.strokeStyle = `rgba(139,92,246,${(1 - distance / LINK_DISTANCE) * 0.22})`;
          g.stroke();
        }
      });
    };

    const loop = (now: number) => {
      const dt = Math.min((now - last) / 1000, 0.1);
      last = now;
      dots.forEach((dot) => move(dot, dt));
      draw();
      pause = window.setTimeout(() => {
        frame = requestAnimationFrame(loop);
      }, PAUSE_MS);
    };

    const stop = () => {
      window.clearTimeout(pause);
      cancelAnimationFrame(frame);
    };

    const setUp = () => {
      stop();
      if (!wide.matches) return;

      const newWidth = canvas.clientWidth !== width;
      width = canvas.width = canvas.clientWidth;
      height = canvas.height = canvas.clientHeight;
      if (newWidth) {
        const count = Math.min(80, Math.round((width * height) / 16000));
        dots = Array.from({ length: count }, () => ({
          // The square root leans the network towards the right-hand side.
          x: Math.sqrt(Math.random()) * width,
          y: Math.random() * height,
          vx: (Math.random() - 0.5) * 20,
          vy: (Math.random() - 0.5) * 20,
          radius: 0.8 + Math.random() * 1.2,
        }));
      }

      if (still) draw();
      else frame = requestAnimationFrame(loop);
    };

    const onPointerMove = (event: PointerEvent) => {
      pointer.x = event.clientX - CODE_COLUMN_WIDTH;
      pointer.y = event.clientY;
    };

    setUp();
    window.addEventListener('resize', setUp);
    window.addEventListener('pointermove', onPointerMove, { passive: true });
    return () => {
      stop();
      window.removeEventListener('resize', setUp);
      window.removeEventListener('pointermove', onPointerMove);
    };
  }, []);

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className="pointer-events-none fixed top-0 -z-10 hidden h-full lg:block"
      style={{
        left: CODE_COLUMN_WIDTH,
        width: `calc(100% - ${CODE_COLUMN_WIDTH}px)`,
      }}
    />
  );
}
