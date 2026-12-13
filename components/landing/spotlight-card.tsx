"use client";
// A card with a soft light that follows the cursor. Pure CSS after the pointer sets two variables.
import type { CSSProperties, PointerEvent, ReactNode } from "react";
import { cn } from "@/lib/utils";

type Props = { children: ReactNode; className?: string; style?: CSSProperties; tint?: string };

export function SpotlightCard({ children, className, style, tint = "oklch(0.94 0.005 90 / 0.09)" }: Props) {
  function onPointerMove(event: PointerEvent<HTMLElement>) {
    if (event.pointerType === "touch") return;
    const box = event.currentTarget.getBoundingClientRect();
    event.currentTarget.style.setProperty("--mx", `${event.clientX - box.left}px`);
    event.currentTarget.style.setProperty("--my", `${event.clientY - box.top}px`);
  }

  return (
    <article onPointerMove={onPointerMove} className={cn("group/spot relative isolate", className)} style={style}>
      <span
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 -z-10 opacity-0 transition-opacity duration-300 group-hover/spot:opacity-100"
        style={{
          background: `radial-gradient(380px circle at var(--mx, 50%) var(--my, 50%), ${tint}, transparent 65%)`,
        }}
      />
      {children}
    </article>
  );
}
