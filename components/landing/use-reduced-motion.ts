"use client";

import { useSyncExternalStore } from "react";

const QUERY = "(prefers-reduced-motion: reduce)";
const CHANGED = "recoup:motion";

function subscribe(onChange: () => void) {
  const media = window.matchMedia(QUERY);
  media.addEventListener("change", onChange);
  window.addEventListener(CHANGED, onChange);
  return () => {
    media.removeEventListener("change", onChange);
    window.removeEventListener(CHANGED, onChange);
  };
}

const systemReduced = () => window.matchMedia(QUERY).matches;
const reduced = () => systemReduced() || document.documentElement.dataset.motion === "off";
const serverSnapshot = () => false;

export function usePrefersReducedMotion() {
  return useSyncExternalStore(subscribe, reduced, serverSnapshot);
}

export function useSystemReducedMotion() {
  return useSyncExternalStore(subscribe, systemReduced, serverSnapshot);
}

/** Keep the visible content in place when collapsing the sticky simulation. */
export function toggleMotion() {
  const scene = document.getElementById("agent");
  const before = scene?.getBoundingClientRect();
  const root = document.documentElement;
  if (root.dataset.motion === "off") delete root.dataset.motion;
  else root.dataset.motion = "off";
  window.dispatchEvent(new Event(CHANGED));
  if (scene && before && before.top < 0) {
    const after = scene.getBoundingClientRect();
    const offset = before.bottom <= innerHeight ? after.height - before.height : -before.top;
    window.scrollBy({ top: offset, behavior: "instant" });
  }
}
