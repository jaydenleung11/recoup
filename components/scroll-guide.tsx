"use client";

import { ArrowUp } from "lucide-react";
import { useEffect, useRef } from "react";
import "./scroll-guide.css";

const chapters = [
  ["top", "Home"],
  ["how", "How it works"],
  ["sample", "Sample audit"],
  ["pricing", "Pricing"],
  ["faq", "FAQ"],
] as const;

export function ScrollGuide({ home = false }: { home?: boolean }) {
  const guide = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const root = guide.current!;
    const links = Array.from(root.querySelectorAll("a"));
    let frame = 0,
      previous = window.scrollY,
      rising = false,
      chapter = -1;
    function update() {
      frame = 0;
      const height = document.documentElement.scrollHeight - window.innerHeight;
      const y = Math.max(0, window.scrollY);
      const progress = height > 0 ? Math.min(1, y / height) : 0;
      const bottom = progress > 0.996;
      // Ignore subpixel movement and small touch bounces.
      if (Math.abs(y - previous) > 8) {
        rising = y < previous;
        previous = y;
      }
      if (home) {
        const current = bottom
          ? links.length - 1
          : chapters.findLastIndex(([id]) => {
              const section = document.getElementById(id);
              return section && section.getBoundingClientRect().top <= window.innerHeight * 0.35;
            });
        if (current !== chapter) {
          links[chapter]?.removeAttribute("aria-current");
          links[current]?.setAttribute("aria-current", "location");
          chapter = current;
        }
      }
      root.style.setProperty("--read", String(progress));
      root.toggleAttribute("data-chapters", y > window.innerHeight * 0.48);
      const footerVisible = home && height - y < 100;
      root.toggleAttribute(
        "data-return",
        !footerVisible && (rising || bottom) && y > Math.min(420, window.innerHeight * 0.55),
      );
    }
    function schedule() {
      if (!frame) frame = requestAnimationFrame(update);
    }
    const resize = new ResizeObserver(schedule);
    resize.observe(document.body);
    window.addEventListener("scroll", schedule, { passive: true });
    window.addEventListener("resize", schedule);
    update();
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("scroll", schedule);
      window.removeEventListener("resize", schedule);
      resize.disconnect();
    };
  }, [home]);
  return (
    <div className="scroll-guide" ref={guide}>
      <div className="scroll-meter" aria-hidden="true" />
      {home && (
        <nav className="chapter-dots" aria-label="Jump to section">
          {chapters.map(([id, title]) => (
            <a key={id} href={"#" + id}>
              <span>{title}</span>
            </a>
          ))}
        </nav>
      )}
      <button
        className="return-button"
        aria-label="Scroll to top"
        onClick={() => {
          window.scrollTo({ top: 0 });
          document.querySelector<HTMLElement>(".brand")?.focus({ preventScroll: true });
        }}
      >
        <ArrowUp size={18} aria-hidden="true" />
      </button>
    </div>
  );
}
