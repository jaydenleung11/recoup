"use client";

import type { MotionValue } from "framer-motion";
import { useEffect, useRef } from "react";
import { usePrefersReducedMotion } from "./use-reduced-motion";

const TAU = 2 * Math.PI;

// Project a family of gently displaced latitude rings. Their back halves stay
// translucent, so the visible contour changes as the sphere turns.
function drawSignal(ctx: CanvasRenderingContext2D, size: number, time: number, progress: number) {
  const half = size / 2;
  const small = size < 120;
  const count = small ? 19 : 32;
  const steps = small ? 28 : 48;
  const dotRadius = Math.max(0.58, size / (small ? 150 : 260));
  const phase = time * 0.55 + progress * TAU;
  const tilt = 0.3 * Math.cos(phase * 0.62);
  const roll = -0.34 + 0.28 * Math.sin(phase * 0.54);
  const cos = Math.cos(tilt);
  const sin = Math.sin(tilt);

  ctx.clearRect(0, 0, size, size);
  ctx.save();
  ctx.translate(half, half);
  ctx.rotate(roll);
  ctx.globalCompositeOperation = "lighter";
  ctx.lineJoin = "round";
  const silk = ctx.createLinearGradient(-half, -half * 0.15, half, half * 0.15);
  silk.addColorStop(0, "#ffc88e");
  silk.addColorStop(0.21, "#eadeda");
  silk.addColorStop(0.47, "#ef8bcd");
  silk.addColorStop(0.75, "#fc89c1");
  silk.addColorStop(1, "#fff3ea");
  ctx.strokeStyle = silk;
  ctx.fillStyle = silk;

  for (let side = 0; side < 2; side++) {
    const dots = new Path2D();
    const wires = new Path2D();
    for (let ring = 0; ring < count; ring++) {
      const lat = ((ring + 0.5) / count - 0.5) * Math.PI;
      const curve = Math.cos(lat);
      const breathing = 0.905 + 0.021 * Math.sin(phase + lat * 4);

      for (let i = 0; i <= steps; i++) {
        const angle = (i / steps + side - 0.5) * Math.PI;
        const wave =
          0.195 * Math.sin(2 * angle + lat * 3.6 + phase) + 0.135 * Math.sin(3 * angle - lat * 2.5 - phase * 1.25);
        const depth = Math.cos(angle);
        const latitude = lat + wave * curve * curve * (0.5 + 0.5 * depth * depth);
        const radius = half * (breathing + 0.016 * Math.cos(3 * angle + lat * 2 - phase) * curve);
        const slice = radius * Math.cos(latitude);
        const x = slice * Math.sin(angle);
        const y = radius * Math.sin(latitude) * cos - slice * depth * sin;
        if (i === 0) wires.moveTo(x, y);
        else wires.lineTo(x, y);
        if (i % 2 === ring % 2 && i < steps) {
          const pulse = 1 + 0.38 * Math.sin(5 * angle + 7 * lat - time);
          const r = dotRadius * pulse;
          dots.rect(x - r, y - r, 2 * r, 2 * r);
        }
      }
    }
    // A faint, wider pass on the near wires keeps a soft edge without a blur filter.
    if (!side) {
      ctx.lineWidth = size / 48;
      ctx.globalAlpha = 0.12;
      ctx.stroke(wires);
    }
    ctx.lineWidth = Math.max(0.7, size / (small ? 160 : 325));
    ctx.globalAlpha = side ? 0.17 : 0.54;
    ctx.stroke(wires);
    ctx.globalAlpha = side ? 0.33 : 0.94;
    ctx.fill(dots);
  }
  ctx.restore();
}

export function AgentSignal({ progress }: { progress: MotionValue<number> }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const reduced = usePrefersReducedMotion();

  useEffect(() => {
    const element = canvas.current;
    const ctx = element?.getContext("2d");
    if (!element || !ctx) return;

    let inView = false;
    let frame = 0;
    let size = 0;
    let last = 0;
    let time = 0;

    const tick = (now: number) => {
      if (!last || now - last > 1000 / 32) {
        if (last) time += Math.min(now - last, 64) / 1000;
        last = now;
        drawSignal(ctx, size, time, progress.get());
      }
      frame = requestAnimationFrame(tick);
    };

    const sync = () => {
      cancelAnimationFrame(frame);
      last = 0;
      if (!inView || document.hidden || !size) return;
      if (reduced) drawSignal(ctx, size, 0, 0);
      else frame = requestAnimationFrame(tick);
    };

    const resize = new ResizeObserver(([entry]) => {
      const { width, height } = entry.contentRect;
      size = Math.min(420, Math.round(Math.min(width, height) * Math.min(window.devicePixelRatio, 2)));
      element.width = element.height = size;
      sync();
    });
    const visibility = new IntersectionObserver(([entry]) => {
      inView = entry.isIntersecting;
      sync();
    });
    resize.observe(element);
    visibility.observe(element);
    document.addEventListener("visibilitychange", sync);
    return () => {
      cancelAnimationFrame(frame);
      resize.disconnect();
      visibility.disconnect();
      document.removeEventListener("visibilitychange", sync);
    };
  }, [progress, reduced]);

  return (
    <canvas
      ref={canvas}
      className="pointer-events-none absolute inset-0 h-full w-full object-contain"
      aria-hidden="true"
    />
  );
}
