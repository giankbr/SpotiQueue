'use client';

import { useEffect, useRef } from 'react';

/**
 * Animated ASCII background — a slow-flowing field of glyphs on a canvas,
 * ported from virgian.tech. Cheap: a sparse ramp (mostly blank) redrawn at a
 * throttled frame rate, masked and dimmed by CSS. Static frame when the viewer
 * prefers reduced motion.
 */
const RAMP = ' ·.:-=+*'; // index 0 = blank

export default function AsciiField() {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = ref.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;

    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)');
    const FONT = 14;
    const CELL_W = 9;
    const CELL_H = 16;
    let cols = 0;
    let rows = 0;
    let dpr = 1;
    let raf = 0;
    let last = 0;
    let color = 'hsl(0 0% 50%)';

    const readColor = () => {
      const c = getComputedStyle(document.documentElement).getPropertyValue('--foreground').trim();
      if (c) color = `hsl(${c})`;
    };

    const resize = () => {
      const w = window.innerWidth;
      const h = window.innerHeight;
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
      canvas.style.width = `${w}px`;
      canvas.style.height = `${h}px`;
      cols = Math.ceil(w / CELL_W) + 1;
      rows = Math.ceil(h / CELL_H) + 1;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.font = `${FONT}px "Geist Mono", ui-monospace, monospace`;
      ctx.textBaseline = 'top';
    };

    const frame = (t: number) => {
      const w = window.innerWidth;
      const h = window.innerHeight;
      ctx.clearRect(0, 0, w, h);
      ctx.fillStyle = color;
      const k = t * 0.00035;
      for (let y = 0; y < rows; y++) {
        for (let x = 0; x < cols; x++) {
          const v =
            0.5 +
            0.26 * Math.sin(x * 0.14 + k * 1.6) * Math.cos(y * 0.22 - k) +
            0.2 * Math.sin((x + y * 1.5) * 0.08 + k * 2.1) +
            0.12 * Math.sin(x * 0.4 - y * 0.3 - k * 1.3);
          const tt = Math.max(0, v - 0.52) / 0.48;
          const i = Math.min(RAMP.length - 1, Math.floor(tt * RAMP.length));
          if (i <= 0) continue;
          ctx.fillText(RAMP[i], x * CELL_W, y * CELL_H);
        }
      }
    };

    const loop = (now: number) => {
      if (now - last > 70) {
        last = now;
        frame(now);
      }
      raf = requestAnimationFrame(loop);
    };

    readColor();
    resize();

    if (reduce.matches) {
      frame(0);
    } else {
      raf = requestAnimationFrame(loop);
    }

    const onResize = () => {
      resize();
      if (reduce.matches) frame(0);
    };
    const themeObs = new MutationObserver(() => {
      readColor();
      if (reduce.matches) frame(0);
    });
    const onVisibility = () => {
      if (document.hidden) {
        if (raf) {
          cancelAnimationFrame(raf);
          raf = 0;
        }
      } else if (!raf && !reduce.matches) {
        raf = requestAnimationFrame(loop);
      }
    };

    window.addEventListener('resize', onResize);
    document.addEventListener('visibilitychange', onVisibility);
    themeObs.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });

    return () => {
      if (raf) cancelAnimationFrame(raf);
      window.removeEventListener('resize', onResize);
      document.removeEventListener('visibilitychange', onVisibility);
      themeObs.disconnect();
    };
  }, []);

  return <canvas ref={ref} className="ascii-field" aria-hidden />;
}
