"use client";

import { useEffect, useRef, useState } from "react";
import { Check, Copy, Download, LockKeyhole, Share2 } from "lucide-react";
import "./share-card.css";

type Summary = { headline: string; label: string; details: string };
const styles = {
  Bloom: ["#130a10", "#fff4f8", "#ffc0d0"],
  Apricot: ["#ffeece", "#361e33", "#9f315a"],
  Aurora: ["#071527", "#ecfaff", "#8cf3df"],
} as const;
type Style = keyof typeof styles;

async function paint(canvas: HTMLCanvasElement, style: Style, { headline, label, details }: Summary) {
  const c = canvas.getContext("2d");
  if (!c) throw Error();
  const [paper, ink, accent] = styles[style];
  const tree = new Image();
  if (style === "Bloom") tree.src = "/recoup-bloom.webp";
  await Promise.allSettled([
    document.fonts.load("450 40px Newsreader"),
    document.fonts.load("500 40px Manrope"),
    document.fonts.load("600 30px Manrope"),
    ...(style === "Bloom" ? [tree.decode()] : []),
  ]);
  c.fillStyle = paper;
  c.fillRect(0, 0, 1280, 720);
  if (style === "Bloom" && tree.naturalWidth) {
    c.drawImage(tree, 490, -22, 864, 778);
  } else if (style === "Apricot") {
    const sun = c.createLinearGradient(0, 56, 0, 660);
    sun.addColorStop(0, "#ffbf58");
    sun.addColorStop(0.6, "#fb796f");
    sun.addColorStop(1, "#ab295e");
    c.fillStyle = sun;
    c.beginPath();
    c.arc(1000, 365, 276, 0, Math.PI * 2);
    c.fill();
    c.strokeStyle = paper;
    for (let i = 0; i < 22; i++) {
      c.lineWidth = 2 + i * 0.9;
      c.beginPath();
      c.moveTo(652, 365 + 16 * i);
      c.lineTo(1280, 365 + 16 * i);
      c.stroke();
    }
  } else {
    for (let i = 0; i < 100; i++) {
      c.strokeStyle = i % 3 === 0 ? "#8cf3dfa0" : "#9384edbd";
      c.lineWidth = 1.5;
      c.beginPath();
      c.moveTo(420, 500 + 2 * i);
      c.bezierCurveTo(700 + i * 3, 590 - i * 7, 725 + i * 3, -210 + i * 9, 1350, 155 + i * 4);
      c.stroke();
    }
  }
  const fade = c.createLinearGradient(0, 0, 1280, 0);
  fade.addColorStop(0, paper);
  fade.addColorStop(0.39, paper);
  fade.addColorStop(0.75, paper + "00");
  c.fillStyle = fade;
  c.fillRect(0, 0, 1280, 720);
  const footer = c.createLinearGradient(0, 478, 0, 720);
  footer.addColorStop(0, paper + "00");
  footer.addColorStop(0.58, paper + "ef");
  footer.addColorStop(1, paper);
  c.fillStyle = footer;
  c.fillRect(0, 478, 1280, 242);
  c.fillStyle = accent;
  c.save();
  c.translate(70, 57);
  c.scale(1.5, 1.5);
  c.fill(
    new Path2D(
      "M2 12 18 3l16 9-16 9zM2 18.5l4.1-2.3L18 22.9l11.9-6.7 4.1 2.3-16 9zM2 25l4.1-2.3L18 29.4l11.9-6.7L34 25l-16 9z",
    ),
  );
  c.restore();
  const text = (value: string, size: number, top: number, width: number, color: string = ink, caps = false) => {
    const amount = value.startsWith("$");
    const font = caps || amount ? "Manrope, sans-serif" : "Newsreader, Georgia, serif";
    c.font = (caps ? "600 " : amount ? "500 " : "450 ") + size + "px " + font;
    c.letterSpacing = (caps ? 2 : -size * (amount ? 0.04 : 0.022)) + "px";
    c.fillStyle = color;
    c.fillText(value, 72, top, width);
  };
  c.translate(65, 0);
  text("Recoup", 52, 101, 300);
  c.translate(-65, 0);
  text(label.toUpperCase(), 31, 224, 610, accent, true);
  const [first, second] =
    headline === "No excess charges" ? ["No excess", "charges"] : headline.split(/ (?=flagged for review)/);
  const amount = first.startsWith("$");
  text(first, amount ? 184 : 129, 405, 655, accent);
  if (second) text(second, amount ? 66 : 104, 510, 650);
  c.fillStyle = ink + "55";
  c.fillRect(72, 587, 1136, 2);
  text(details || "Monthly rent check", 40, 660, 1124);
  return new Promise<File>((resolve, reject) =>
    canvas.toBlob((blob) => (blob ? resolve(new File([blob], "recoup-audit.png", { type: "image/png" })) : reject())),
  );
}

export function ShareCard(props: Summary) {
  const [style, setStyle] = useState<Style>("Bloom");
  return (
    <div className="share-studio">
      <div role="group" aria-label="Card style" className="share-themes">
        {(Object.keys(styles) as Style[]).map((name) => (
          <button key={name} aria-pressed={style === name} onClick={() => setStyle(name)}>
            <span style={{ background: styles[name][2] }} />
            {name}
          </button>
        ))}
      </div>
      <Preview key={style} style={style} {...props} />
    </div>
  );
}

function Preview({ style, headline, label, details }: Summary & { style: Style }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [file, setFile] = useState<File>();
  const [status, setStatus] = useState("");
  const [manual, setManual] = useState(false);
  const summary = ["Recoup", label, headline, details].join("\n");
  useEffect(() => {
    let active = true;
    paint(canvas.current!, style, { headline, label, details }).then(
      (f) => {
        if (active) setFile(f);
      },
      () => {
        if (active) setStatus("Couldn’t create the image. You can still copy the summary.");
      },
    );
    return () => {
      active = false;
    };
  }, [style, headline, label, details]);
  function save() {
    if (!file) return;
    const link = document.createElement("a");
    link.href = URL.createObjectURL(file);
    link.download = file.name;
    link.click();
    window.setTimeout(() => URL.revokeObjectURL(link.href), 30000);
  }
  async function copy() {
    try {
      await navigator.clipboard.writeText(summary);
      setStatus("Summary copied");
    } catch {
      setManual(true);
      setStatus("Select the text below to copy it manually.");
    }
  }
  async function share() {
    if (!file) return;
    try {
      await navigator.share({ title: "Recoup", files: [file] });
    } catch (error) {
      if (!(error instanceof Error && error.name === "AbortError"))
        setStatus("Sharing is unavailable. Save the image to share it manually.");
    }
  }
  return (
    <>
      <div
        className="share-preview"
        onPointerMove={(e) => {
          if (e.pointerType !== "mouse") return;
          const rect = e.currentTarget.getBoundingClientRect();
          e.currentTarget.style.setProperty("--rx", 3 - (6 * (e.clientY - rect.top)) / rect.height + "deg");
          e.currentTarget.style.setProperty("--ry", (8 * (e.clientX - rect.left)) / rect.width - 4 + "deg");
        }}
        onPointerLeave={(e) => {
          e.currentTarget.style.removeProperty("--rx");
          e.currentTarget.style.removeProperty("--ry");
        }}
      >
        <canvas role="img" aria-label={summary} width={1280} height={720} ref={canvas} />
      </div>
      <div className="share-actions">
        <button className="btn" onClick={save} disabled={!file}>
          <Download size={16} /> Save image
        </button>
        <button className="btn secondary" onClick={copy}>
          {status === "Summary copied" ? <Check size={16} /> : <Copy size={16} />} Copy summary
        </button>
        {file && navigator.canShare?.({ files: [file] }) && (
          <button className="btn secondary" onClick={share}>
            <Share2 size={16} /> Share
          </button>
        )}
      </div>
      <p className="muted" role="status">
        {status || (
          <>
            <LockKeyhole size={14} /> Only the summary shown here is shared.
          </>
        )}
      </p>
      {manual && (
        <textarea
          className="field"
          aria-label="Summary to copy"
          readOnly
          rows={4}
          value={summary}
          onFocus={(e) => e.currentTarget.select()}
        />
      )}
    </>
  );
}
