"use client";
import { useEffect, useRef } from "react";
import { formatMoney } from "@/lib/api";

function display(value: number, money: boolean) {
  return money ? formatMoney({ cents: value, currency: "USD" }).replace(/\.00$/, "") : String(value);
}
export function MotionNumber({ value, money = false }: { value: number; money?: boolean }) {
  const ref = useRef<HTMLSpanElement>(null);
  const current = useRef(0);
  const final = display(value, money);
  useEffect(() => {
    const node = ref.current;
    if (!node) return;
    const start = current.current;
    const motion = window.matchMedia("(prefers-reduced-motion: reduce)");
    let frame = 0;
    const width = money && start % 100 === 0 && value % 100 === 0 ? 100 : 1;
    const begin = performance.now();
    const step = (time: number) => {
      const t = motion.matches || start === value ? 1 : Math.min(1, Math.max(0, (time - begin) / 650));
      current.current =
        t === 1 ? value : Math.round((start + (value - start) * (1 - Math.pow(1 - t, 4))) / width) * width;
      node.textContent = display(current.current, money);
      if (t < 1) frame = requestAnimationFrame(step);
    };
    step(begin);
    return () => cancelAnimationFrame(frame);
  }, [value, money]);
  return (
    <>
      <span aria-hidden="true" ref={ref} style={{ fontVariantNumeric: "tabular-nums" }}>
        {final}
      </span>
      <span className="sr-only">{final}</span>
    </>
  );
}
