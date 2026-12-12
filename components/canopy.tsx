"use client";

import { useEffect, useRef, useState } from "react";
import { AudioLines, Flower2, MoonStar, Pause, Play, Sunset, VolumeX } from "lucide-react";
import { AuditPoints } from "@/components/demo-tour";
import { useScene } from "./appearance";
import "./canopy.css";

const scenes = [
  { name: "Blossom", icon: Flower2, color: "#ffc0d0", light: "#fb819d", notes: [523, 587, 659, 784, 880] },
  { name: "Moonlight", icon: MoonStar, color: "#a8eaff", light: "#4db6ff", notes: [392, 440, 523, 587, 659] },
  { name: "Sunset", icon: Sunset, color: "#ffd499", light: "#ff903c", notes: [440, 554, 659, 740, 880] },
];

type Mote = {
  x: number;
  y: number;
  vx: number;
  vy: number;
  spin: number;
  angle: number;
  age: number;
  life: number;
  r: number;
  star: boolean;
};
function Petals({ scene, paused }: { scene: number; paused: boolean }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const el = canvas.current!,
      surface = el.parentElement!,
      ctx = el.getContext("2d");
    if (!ctx || paused) return;
    const motion = matchMedia("(prefers-reduced-motion: reduce)");
    const { color, light } = scenes[scene];
    let w = 0,
      h = 0,
      visible = false,
      frame = 0,
      prev = 0,
      trailTime = 0,
      wind = 0;
    let pointer: { x: number; y: number } | undefined;
    const particles: Mote[] = [];
    const ripples: { x: number; y: number; age: number }[] = [];
    const glow = document.createElement("canvas");
    glow.width = glow.height = 64;
    const g = glow.getContext("2d")!,
      fade = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    fade.addColorStop(0, color + "df");
    fade.addColorStop(0.28, light + "70");
    fade.addColorStop(1, light + "00");
    g.fillStyle = fade;
    g.fillRect(0, 0, 64, 64);
    function emit(x: number, y: number, kind: "trail" | "burst" | "drift") {
      const phi = Math.random() * Math.PI * 2,
        speed = kind === "burst" ? 40 + Math.random() * 245 : 10 + Math.random() * 46;
      const drift = kind === "drift";
      const life = drift
        ? 6 + Math.random() * 5
        : kind === "burst"
          ? 1.4 + Math.random() * 1.8
          : 0.5 + Math.random() * 0.7;
      particles.push({
        x,
        y,
        vx: drift ? -10 - Math.random() * 18 : Math.cos(phi) * speed,
        vy: drift ? 18 + Math.random() * 19 : Math.sin(phi) * speed - 18,
        spin: Math.random() * 5 - 2.5,
        angle: phi,
        life,
        age: 0,
        r: (drift ? 2 : 3) + Math.random() * (kind === "burst" ? 9 : 4),
        star: Math.random() < (scene === 1 ? 0.82 : 0.26),
      });
      if (particles.length > 175) particles.shift();
    }
    const fit = () => {
      const ratio = Math.min(devicePixelRatio || 1, 1.6);
      w = el.clientWidth;
      h = el.clientHeight;
      el.width = Math.round(w * ratio);
      el.height = Math.round(h * ratio);
      ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    };
    function burst(x: number, y: number) {
      for (let i = 0; i < 42; i++) emit(x, y, "burst");
      ripples.push({ x, y, age: 0 });
      if (ripples.length > 4) ripples.shift();
    }
    const move = (e: PointerEvent) => {
      if (motion.matches || (e.target as Element).closest(".scene-dock")) return;
      const box = surface.getBoundingClientRect(),
        x = e.clientX - box.left,
        y = e.clientY - box.top;
      if (e.type === "pointerdown") burst(x, y);
      else if (e.timeStamp - trailTime > 17) {
        emit(x, y, "trail");
        if (pointer) wind = Math.max(-220, Math.min(220, (x - pointer.x) * 6));
        trailTime = e.timeStamp;
      }
      pointer = { x, y };
      surface.style.setProperty("--glow-x", x + "px");
      surface.style.setProperty("--glow-y", y + "px");
    };
    const leave = () => {
      pointer = undefined;
    };
    const tick = (now: number) => {
      const dt = Math.min((now - prev) * 0.001, 0.05);
      if (dt < 1 / 50) {
        frame = requestAnimationFrame(tick);
        return;
      }
      prev = now;
      wind *= Math.exp(-dt * 4);
      ctx.clearRect(0, 0, w, h);
      if (Math.random() < dt * (w < 580 ? 5 : 10))
        emit((0.12 + Math.random() * 0.92) * w, Math.random() * 0.54 * h, "drift");
      for (let i = particles.length - 1; i >= 0; i--) {
        const p = particles[i];
        p.age += dt;
        if (p.age > p.life || p.y > h + 20 || p.x < -24) {
          particles.splice(i, 1);
          continue;
        }
        const ambient = p.life > 4;
        if (!ambient) {
          p.vx *= Math.exp(-dt * 1.3);
          p.vy += dt * (65 - p.vy);
        }
        if (pointer && ambient) {
          const dx = p.x - pointer.x,
            dy = p.y - pointer.y;
          const push = Math.max(0, 1 - (dx * dx + dy * dy) / 18000);
          p.x += dt * push * (dx - dy) * 1.8;
          p.y += dt * push * (dy + dx) * 1.8;
        }
        p.angle += p.spin * dt;
        p.x += dt * (p.vx + wind * 0.32 + Math.sin(p.age * 2 + p.spin) * 14);
        p.y += p.vy * dt;
        const a = Math.min(1, (p.life - p.age) * 2, ambient ? p.age * 2 : 1);
        const r = p.r * (1 - (0.35 * p.age) / p.life);
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(p.angle);
        ctx.globalAlpha = a * (ambient ? 0.66 : 0.98);
        ctx.drawImage(glow, -2 * r, -2 * r, 4 * r, 4 * r);
        ctx.fillStyle = p.star ? "#fff" : color;
        ctx.beginPath();
        if (p.star) {
          for (let j = 0; j < 8; j++) {
            const len = r * (j % 2 ? 0.19 : 1) * (0.72 + 0.28 * Math.sin(now * 0.006 + p.spin));
            ctx.lineTo(len * Math.cos((j * Math.PI) / 4), len * Math.sin((j * Math.PI) / 4));
          }
        } else {
          ctx.scale(r, r * (0.25 + 0.75 * Math.abs(Math.sin(p.angle * 1.6))));
          ctx.moveTo(-1, 0);
          ctx.bezierCurveTo(-0.44, -0.8, 1, -0.9, 1, -0.18);
          ctx.lineTo(0.73, 0.02);
          ctx.lineTo(1, 0.16);
          ctx.bezierCurveTo(0.83, 0.74, -0.45, 0.8, -1, 0);
        }
        ctx.fill();
        ctx.restore();
      }
      for (let i = ripples.length - 1; i >= 0; i--) {
        const p = ripples[i];
        p.age += dt * 1.45;
        if (p.age >= 1) {
          ripples.splice(i, 1);
          continue;
        }
        ctx.save();
        ctx.beginPath();
        ctx.arc(p.x, p.y, 12 + 135 * (1 - (1 - p.age) ** 3), 0, 2 * Math.PI);
        ctx.strokeStyle = color;
        ctx.globalAlpha = (1 - p.age) ** 2 * 0.72;
        ctx.stroke();
        ctx.restore();
      }
      frame = requestAnimationFrame(tick);
    };
    const update = () => {
      cancelAnimationFrame(frame);
      if (visible && !motion.matches && !document.hidden) {
        prev = performance.now();
        frame = requestAnimationFrame(tick);
      } else ctx.clearRect(0, 0, w, h);
    };
    fit();
    if (!motion.matches)
      for (let i = 0; i < 38; i++) {
        emit(Math.random() * w, Math.random() * 0.85 * h, "drift");
        particles[i].age = Math.random() * 4;
      }
    const resize = new ResizeObserver(fit),
      observe = new IntersectionObserver(([info]) => {
        visible = info.isIntersecting;
        update();
      });
    resize.observe(surface);
    observe.observe(surface);
    surface.addEventListener("pointermove", move);
    surface.addEventListener("pointerdown", move);
    surface.addEventListener("pointerleave", leave);
    surface.addEventListener("pointerup", leave);
    motion.addEventListener("change", update);
    document.addEventListener("visibilitychange", update);
    return () => {
      cancelAnimationFrame(frame);
      resize.disconnect();
      observe.disconnect();
      surface.removeEventListener("pointermove", move);
      surface.removeEventListener("pointerdown", move);
      surface.removeEventListener("pointerleave", leave);
      surface.removeEventListener("pointerup", leave);
      motion.removeEventListener("change", update);
      document.removeEventListener("visibilitychange", update);
      ctx.clearRect(0, 0, w, h);
    };
  }, [paused, scene]);
  return <canvas className="petal-field" ref={canvas} aria-hidden="true" />;
}

export function Canopy({ open, playChallenge }: { open: (i: number) => void; playChallenge: () => void }) {
  const [scene, setScene] = useScene();
  const [paused, setPaused] = useState(false);
  const [sound, setSound] = useState(false);
  const audio = useRef<AudioContext | null>(null);
  const last = useRef(0);
  useEffect(
    () => () => {
      void audio.current?.close();
      audio.current = null;
    },
    [],
  );
  function note(index: number, palette = scene) {
    const ctx = audio.current;
    if (!ctx || performance.now() - last.current < 85) return;
    last.current = performance.now();
    const oscillator = ctx.createOscillator(),
      gain = ctx.createGain(),
      now = ctx.currentTime;
    oscillator.frequency.value = scenes[palette].notes[index % 5];
    gain.gain.setValueAtTime(0, now);
    gain.gain.linearRampToValueAtTime(0.046, now + 0.025);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 1.45);
    oscillator.connect(gain);
    gain.connect(ctx.destination);
    oscillator.start(now);
    oscillator.stop(now + 1.5);
  }
  function toggleSound() {
    if (sound) {
      void audio.current?.close();
      audio.current = null;
      setSound(false);
      return;
    }
    if (typeof AudioContext === "undefined") return;
    audio.current = new AudioContext();
    void audio.current.resume();
    setSound(true);
    note(2);
  }
  return (
    <>
      <div
        className="bloom"
        data-scene={scene}
        data-paused={paused}
        onPointerDown={(e) => {
          const box = e.currentTarget.getBoundingClientRect();
          note(Math.floor((5 * (e.clientX - box.x)) / box.width));
        }}
      >
        <div className="canopy-art" aria-hidden="true" />
        <Petals scene={scene} paused={paused} />
        <AuditPoints open={open} playChallenge={playChallenge} chime={note} />
      </div>
      <div className="scene-dock" role="group" aria-label="Tree effects">
        {scenes.map(({ name, icon: Icon, color }, i) => (
          <button
            key={name}
            title={name + " scene"}
            aria-label={name + " scene"}
            aria-pressed={scene === i}
            onClick={() => {
              setScene(i);
              note(2, i);
            }}
            style={{ "--tint": color } as React.CSSProperties}
          >
            <Icon size={17} />
            {scene === i && <span>{name}</span>}
          </button>
        ))}
        <div />
        <button
          title={sound ? "Mute chimes" : "Enable chimes"}
          aria-label={sound ? "Mute chimes" : "Enable chimes"}
          aria-pressed={sound}
          onClick={toggleSound}
        >
          {sound ? <AudioLines size={17} /> : <VolumeX size={17} />}
        </button>
        <button
          className="pause-scene"
          onClick={() => setPaused(!paused)}
          aria-label={paused ? "Play animation" : "Pause animation"}
        >
          {paused ? <Play size={14} fill="currentColor" /> : <Pause size={14} fill="currentColor" />}
        </button>
      </div>
    </>
  );
}
