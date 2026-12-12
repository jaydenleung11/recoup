"use client";

import { useSyncExternalStore, useEffect, type MouseEvent } from "react";
import { Check } from "lucide-react";
import "./appearance.css";

const themes = [
  ["Blossom", "#ffc0d0"],
  ["Moonlight", "#a8eaff"],
  ["Sunset", "#ffd499"],
] as const;
let scene = 0;
function subscribe(listener: () => void) {
  window.addEventListener("recoup-palette", listener);
  return () => window.removeEventListener("recoup-palette", listener);
}
function apply(next: number) {
  scene = next;
  document.documentElement.dataset.sky = String(scene);
  window.dispatchEvent(new Event("recoup-palette"));
}
export function useScene() {
  const current = useSyncExternalStore(
    subscribe,
    () => scene,
    () => 0,
  );
  return [
    current,
    (index: number) => {
      apply(index);
      try {
        localStorage.setItem("recoup:palette", String(index));
      } catch {}
    },
  ] as const;
}

export function useEffects() {
  useEffect(() => {
    try {
      const k = Number(localStorage.getItem("recoup:palette"));
      if (themes[k]) apply(k);
    } catch {}
    const motion = matchMedia("(prefers-reduced-motion: reduce)");
    const track = (event: PointerEvent) => {
      if (event.pointerType !== "mouse" || motion.matches || !(event.target instanceof Element)) return;
      const spot = event.target.closest<HTMLElement>(".workpage .panel, .pricegrid .panel,.statement");
      if (!spot) return;
      const bounds = spot.getBoundingClientRect();
      spot.style.setProperty("--spot-x", event.clientX - bounds.left + "px");
      spot.style.setProperty("--spot-y", event.clientY - bounds.top + "px");
    };
    const tap = (event: PointerEvent) => {
      if (motion.matches || !(event.target instanceof Element)) return;
      const control = event.target.closest<HTMLElement>("a.btn,button.btn,.appbar nav a,.seg button,.chip");
      if (!control) return;
      const box = control.getBoundingClientRect();
      const spark = document.createElement("span");
      spark.className = "tap-wave";
      spark.setAttribute("aria-hidden", "true");
      spark.style.left = event.clientX - box.left + "px";
      spark.style.top = event.clientY - box.top + "px";
      control.appendChild(spark);
      setTimeout(() => spark.remove(), 560);
    };
    document.addEventListener("pointermove", track, { passive: true });
    document.addEventListener("pointerdown", tap, { passive: true });
    return () => {
      document.removeEventListener("pointermove", track);
      document.removeEventListener("pointerdown", tap);
    };
  }, []);
}
export function Appearance() {
  const [active, choose] = useScene();
  function change(index: number, e: MouseEvent) {
    if (index === active) return;
    if (!document.startViewTransition || matchMedia("(prefers-reduced-motion: reduce)").matches) {
      choose(index);
      return;
    }
    const root = document.documentElement;
    root.style.setProperty("--origin-x", e.clientX + "px");
    root.style.setProperty("--origin-y", e.clientY + "px");
    document.startViewTransition(() => choose(index));
  }
  return (
    <section className="panel stack">
      <h2>Color theme</h2>
      <div className="theme-picks">
        {themes.map(([name, color], i) => (
          <button
            key={name}
            aria-pressed={i === active}
            style={{ "--choice": color } as React.CSSProperties}
            onClick={(e) => change(i, e)}
          >
            <span />
            {name}
            {i === active && <Check size={18} />}
          </button>
        ))}
      </div>
      <p className="muted text-sm">Your choice applies across Recoup on this browser.</p>
    </section>
  );
}
