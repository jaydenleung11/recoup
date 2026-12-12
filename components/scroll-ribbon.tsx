"use client";

import { useEffect, useRef } from "react";
import { useScene } from "./appearance";

// The folds are a function of the section's position. Reversing a swipe retraces the same curve.
export function ScrollRibbon() {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [scene] = useScene();
  useEffect(() => {
    const el = canvas.current!;
    const ctx = el.getContext("2d");
    if (!ctx) return;
    const motion = window.matchMedia("(prefers-reduced-motion: reduce)");
    let frame = 0;
    const draw = () => {
      frame = 0;
      const { top, bottom, width, height } = el.getBoundingClientRect();
      if (!width || !height || bottom < 0 || top > innerHeight) return;
      const ratio = Math.min(2, window.devicePixelRatio || 1);
      const w = Math.round(width * ratio),
        h = Math.round(height * ratio);
      if (el.width !== w || el.height !== h) {
        el.width = w;
        el.height = h;
      }
      ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
      ctx.clearRect(0, 0, width, height);
      const progress = motion.matches ? 0.5 : Math.max(0, Math.min(1, 1 - (top + height / 2) / innerHeight));
      const light = 1.07 - 1.14 * progress;
      const phase = (progress - 0.5) * 3.4;
      const accent = getComputedStyle(el).color;
      const y = (x: number, t: number) =>
        height *
        (0.51 +
          0.117 * Math.sin(7.2 * x - 1.4 + phase) +
          0.052 * Math.cos(x * 11 - 1.6 * phase) +
          0.136 * t * Math.cos(x * 7 - 1.2 - phase * 0.63) +
          0.047 * t * t * Math.sin(12 * x + phase));
      const strands = width < 600 ? 10 : 16;
      const resolution = Math.min(220, Math.ceil(width / 5));
      const line = ctx.createLinearGradient(0, 0, width, 0);
      line.addColorStop(0, accent);
      line.addColorStop(Math.max(0, light - 0.14), accent);
      line.addColorStop(Math.max(0, Math.min(1, light)), "#fff9f5");
      line.addColorStop(Math.min(1, light + 0.14), accent);
      line.addColorStop(1, accent);
      ctx.strokeStyle = line;
      for (let i = -strands; i <= strands; i++) {
        const t = i / strands;
        ctx.lineWidth = i === 0 ? 1.15 : 0.75;
        ctx.globalAlpha = i === 0 ? 0.85 : 0.09 + 0.28 * (1 - Math.abs(t));
        ctx.beginPath();
        for (let n = 0; n <= resolution; n++) {
          const x = n / resolution;
          ctx.lineTo(x * width, y(x, t));
        }
        ctx.stroke();
      }
      const x = light * width,
        cy = y(light, 0),
        radius = Math.min(140, width * 0.15, cy, height - cy);
      const glow = ctx.createRadialGradient(x, cy, 0, x, cy, radius);
      glow.addColorStop(0, "white");
      glow.addColorStop(0.09, accent);
      glow.addColorStop(1, "transparent");
      ctx.globalAlpha = 0.23;
      ctx.fillStyle = glow;
      ctx.fillRect(x - radius, cy - radius, radius * 2, radius * 2);
      ctx.globalAlpha = 1;
      ctx.fillStyle = "white";
      ctx.shadowColor = accent;
      ctx.shadowBlur = 11;
      ctx.beginPath();
      ctx.arc(x, cy, 3, 0, Math.PI * 2);
      ctx.fill();
      ctx.shadowBlur = 0;
    };
    function queue() {
      if (!frame) frame = requestAnimationFrame(draw);
    }
    const resize = new ResizeObserver(queue);
    resize.observe(el);
    window.addEventListener("scroll", queue, { passive: true });
    window.addEventListener("resize", queue);
    motion.addEventListener("change", queue);
    queue();
    return () => {
      resize.disconnect();
      cancelAnimationFrame(frame);
      window.removeEventListener("scroll", queue);
      window.removeEventListener("resize", queue);
      motion.removeEventListener("change", queue);
    };
  }, [scene]);
  return (
    <div className="scroll-ribbon" aria-hidden="true">
      <canvas ref={canvas} />
    </div>
  );
}
