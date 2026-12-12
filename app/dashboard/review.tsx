"use client";
import { useRef, useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import type { Finding } from "@/lib/contracts";
import { Overlay, Evidence } from "@/components/evidence";

export function Review({
  initial,
  items,
  hidden,
  toggle,
  close,
}: {
  initial: Finding;
  items: Finding[];
  hidden: string[];
  toggle: (f: Finding) => void;
  close: () => void;
}) {
  const [index, setIndex] = useState(() => items.findIndex((f) => f.id === initial.id));
  const [direction, setDirection] = useState(0);
  const start = useRef<{ x: number; y: number } | null>(null);
  const panel = useRef<HTMLDivElement>(null);
  const current = items[index];
  function move(next: number) {
    if (next === index || !items[next]) return;
    setIndex(next);
    setDirection(Math.sign(next - index));
    panel.current?.closest("dialog")?.scrollTo({ top: 0, behavior: "instant" });
  }
  return (
    <Overlay label="Charge evidence" close={close} onNavigate={(delta) => move(index + delta)}>
      <div
        ref={panel}
        className="stack"
        onTouchStart={(event) => {
          const first = event.touches[0];
          start.current = event.touches.length === 1 ? { x: first.clientX, y: first.clientY } : null;
        }}
        onTouchEnd={(event) => {
          if (!start.current) return;
          const last = event.changedTouches[0],
            dx = last.clientX - start.current.x,
            dy = last.clientY - start.current.y;
          start.current = null;
          if (Math.abs(dx) > 64 && Math.abs(dx) > Math.abs(dy) * 2) move(index + (dx < 0 ? 1 : -1));
        }}
      >
        {items.length > 1 && (
          <div className="review-nav">
            <button
              className="chip"
              aria-label="Previous charge"
              onClick={() => move(index - 1)}
              disabled={index === 0}
            >
              <ChevronLeft size={18} />
            </button>
            <span aria-live="polite">
              {index + 1} of {items.length}
            </span>
            <div>
              {items.map((item, i) => (
                <button
                  aria-label={"View charge " + (i + 1)}
                  key={item.id}
                  aria-current={index === i}
                  onClick={() => move(i)}
                />
              ))}
            </div>
            <button
              className="chip"
              aria-label="Next charge"
              onClick={() => move(index + 1)}
              disabled={index === items.length - 1}
            >
              <ChevronRight size={18} />
            </button>
          </div>
        )}
        <div className="review-frame">
          <div key={current.id} data-direction={direction}>
            <Evidence finding={current} dismissed={hidden.includes(current.id)} toggle={() => toggle(current)} />
          </div>
        </div>
      </div>
    </Overlay>
  );
}
