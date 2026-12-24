'use client';

import { useEffect } from 'react';

/** Long enough for the light to cross once before it goes back. */
const LIT_MS = 1050;

/**
 * Touch screens have no hover, so this lights the card or photo under the
 * finger for a moment. The effect itself is `.lift` and `.shine` in globals.css.
 */
export function TouchLight() {
  useEffect(() => {
    let lit: Element | null = null;
    let timer = 0;

    const clear = () => {
      window.clearTimeout(timer);
      lit?.classList.remove('is-lit');
      lit = null;
    };

    const onPointerDown = (event: PointerEvent) => {
      if (event.pointerType === 'mouse') return;
      clear();
      const target = event.target as Element;
      lit = target.closest('.lift') ?? target.closest('.shine, .shine-soft');
      lit?.classList.add('is-lit');
      timer = window.setTimeout(clear, LIT_MS);
    };

    document.addEventListener('pointerdown', onPointerDown, { passive: true });
    return () => {
      clear();
      document.removeEventListener('pointerdown', onPointerDown);
    };
  }, []);

  return null;
}
