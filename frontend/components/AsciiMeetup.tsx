"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import Image from "next/image";
import { Check, Lock, RotateCcw } from "lucide-react";
import { useTheme } from "next-themes";

const CODE = "481027";
const ENTER_MS = 1700;
// Dim to bright. Each cell's brightness picks one glyph.
const RAMP = ".:-=+*%#@";
const GLYPHS = RAMP + "$";
const MONEY = GLYPHS.length - 1;
const TINTS = 6;

const INKS = {
  dark: { base: [247, 247, 244], warm: [255, 196, 92] },
  light: { base: [38, 37, 30], warm: [176, 112, 0] },
};

// Layout is in art units: the pixels of the 1024px wide source images.
// Each cutout is placed relative to the point where the box meets the phone.
// The hands sit at the bottom of the view, which leaves headroom for the message bubble.
const VIEW = { w: 570, h: 450, floor: 195 };
const SELLER = { src: "/handoff-seller.webp", x: -930, y: -104, w: 944, h: 208 };
const BUYER = { src: "/handoff-buyer.webp", x: -6, y: -172, w: 824, h: 364 };
const PHONE = { x: 107, y: -10 };
// The bubble's lower left corner, and the spot on the screen its tail points at.
const BUBBLE = { x: 34, y: -146, tipX: 4, tipY: -86 };
// Distance each hand keeps from the meeting point.
const GAP = { away: 460, ready: 62, wrong: 88, perDigit: 9 };
const TOUCH_MS = 350;
const WAVE_MS = 2600;

type Phase = "waiting" | "ready" | "verified";

const hash = (x: number, y: number, s: number) => {
  const v = Math.sin(x * 12.9898 + y * 78.233 + s * 37.719) * 43758.5453;
  return v - Math.floor(v);
};
const clamp = (v: number) => Math.min(1, Math.max(0, v));
const loadArt = (src: string) => {
  const img = document.createElement("img");
  img.src = src;
  return img;
};

// One row of glyphs per tint, from the base ink to warm.
function buildAtlas(size: number, family: string, { base, warm }: typeof INKS.dark) {
  const atlas = document.createElement("canvas");
  atlas.width = size * GLYPHS.length;
  atlas.height = size * TINTS;
  const ctx = atlas.getContext("2d");
  if (!ctx) return atlas;
  ctx.font = `600 ${size}px ${family}`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  for (let row = 0; row < TINTS; row++) {
    const c = base.map((v, i) => Math.round(v + (warm[i] - v) * (row / (TINTS - 1))));
    ctx.fillStyle = `rgb(${c.join(",")})`;
    [...GLYPHS].forEach((g, i) => ctx.fillText(g, (i + 0.5) * size, (row + 0.54) * size));
  }
  return atlas;
}

export function AsciiMeetup({ children }: { children?: ReactNode }) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const noteRef = useRef<HTMLDivElement>(null);
  const tailRef = useRef<SVGPathElement>(null);
  const theme = useTheme();
  // resolvedTheme ignores forcedTheme, and the landing page forces dark.
  const resolvedTheme = theme.forcedTheme ?? theme.resolvedTheme;
  const scene = useRef({
    start: Number.POSITIVE_INFINITY,
    verifiedAt: Number.POSITIVE_INFINITY,
    typed: "",
    wrong: false,
    reduced: false,
    mouse: null as { x: number; y: number } | null,
    gap: GAP.away,
    readyFired: false,
  });
  const [phase, setPhase] = useState<Phase>("waiting");
  const [value, setValue] = useState("");
  const [error, setError] = useState(false);

  useEffect(() => {
    const wrap = wrapRef.current;
    const canvas = canvasRef.current;
    const note = noteRef.current;
    const tail = tailRef.current;
    const ctx = canvas?.getContext("2d");
    const grid = document.createElement("canvas");
    const gridCtx = grid.getContext("2d", { willReadFrequently: true });
    if (!wrap || !canvas || !note || !tail || !ctx || !gridCtx) return;
    const s = scene.current;
    s.reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (s.reduced) s.start = Number.NEGATIVE_INFINITY;

    const seller = loadArt(SELLER.src);
    const buyer = loadArt(BUYER.src);
    const family = getComputedStyle(wrap).fontFamily;

    let dpr = 1;
    let scale = 1;
    let cell = 8; // device px, whole numbers keep the glyphs sharp
    let atlas = grid;
    let noteWidth = 0;
    const inks = INKS[resolvedTheme === "light" ? "light" : "dark"];
    const resize = () => {
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.max(1, Math.round(wrap.clientWidth * dpr));
      canvas.height = Math.max(1, Math.round(wrap.clientHeight * dpr));
      scale = Math.min(canvas.width / VIEW.w, canvas.height / VIEW.h);
      cell = Math.max(Math.round(4.5 * dpr), Math.round(scale * 6.4));
      grid.width = Math.ceil(canvas.width / cell);
      grid.height = Math.ceil(canvas.height / cell);
      atlas = buildAtlas(cell, family, inks);
      noteWidth = note.offsetWidth;
    };
    resize();
    const sizer = new ResizeObserver(resize);
    sizer.observe(wrap);
    // Canvas text does not redraw itself when a web font arrives.
    document.fonts.load(`600 16px ${family}`, GLYPHS).then(resize, () => {});

    s.readyFired = s.reduced;
    if (s.reduced) setPhase((p) => (p === "waiting" ? "ready" : p));

    let raf = 0;
    let last = performance.now();
    const frame = (now: number) => {
      const dt = Math.min(64, now - last);
      last = now;
      const t = now - s.start;
      const paidFor = now - s.verifiedAt - (s.reduced ? 0 : TOUCH_MS);
      const verified = now >= s.verifiedAt;
      const paid = paidFor >= 0;

      let target = GAP.away;
      if (verified) target = 0;
      else if (s.wrong) target = GAP.wrong;
      else if (t > 0) target = GAP.ready - s.typed.length * GAP.perDigit;
      s.gap = s.reduced ? target : s.gap + (target - s.gap) * (1 - Math.exp(-dt / (verified ? 110 : 380)));

      const bob = s.reduced ? 0 : Math.sin(now / 900) * 3;
      const bobBuyer = s.reduced ? 0 : Math.sin(now / 900 + 0.9) * 3;
      const cx = canvas.width / 2;
      const cy = canvas.height - VIEW.floor * scale;

      // Draw both hands at one pixel per cell, then read brightness back.
      const cols = grid.width;
      const rows = grid.height;
      const u = scale / cell;
      gridCtx.clearRect(0, 0, cols, rows);
      gridCtx.imageSmoothingQuality = "high";
      gridCtx.globalCompositeOperation = "lighter";
      const place = (img: HTMLImageElement, a: typeof SELLER, dx: number, dy: number) => {
        if (!img.complete || !img.naturalWidth) return;
        gridCtx.drawImage(img, cx / cell + (a.x + dx) * u, cy / cell + (a.y + dy) * u, a.w * u, a.h * u);
      };
      place(seller, SELLER, -s.gap, bob);
      place(buyer, BUYER, s.gap, bobBuyer);
      const px = gridCtx.getImageData(0, 0, cols, rows).data;

      const clock = s.reduced ? 0 : now;
      const slot = Math.floor(clock / 90);
      const m = s.reduced ? null : s.mouse;
      const waveT = s.reduced ? 0.3 : (paidFor % WAVE_MS) / WAVE_MS;
      const waveX = -waveT * (cx / scale + 120);
      const pulse = s.reduced ? 1 : 0.9 + 0.1 * Math.sin(now / 260);

      ctx.clearRect(0, 0, canvas.width, canvas.height);
      for (let y = 0; y < rows; y++) {
        for (let x = 0; x < cols; x++) {
          const raw = px[(y * cols + x) * 4] / 255;
          const ax = ((x + 0.5) * cell - cx) / scale;
          const ay = ((y + 0.5) * cell - cy) / scale;
          const onHand = raw > 0.05;
          // The hands carry the light and the arms fall off toward the edges.
          let light = onHand ? Math.pow(raw, 0.85) * (1.15 - 0.55 * clamp(Math.abs(ax) / 620)) : 0;
          let warm = 0;
          let glyph = -1;

          if (paid) {
            const d = Math.hypot(ax, ay);
            const rays = 0.6 + 0.4 * Math.abs(Math.sin(Math.atan2(ay, ax) * 4 + clock / 1400));
            const spark = (Math.exp(-(d * d) / 900) + Math.exp(-d / 34) * rays * 0.7) * pulse * clamp(paidFor / 200);
            const flash = s.reduced ? 0 : Math.exp(-paidFor / 260) * Math.exp(-d / 150);
            const crackle = hash(x, y, slot) < 0.3 * Math.exp(-d / 60) ? 0.35 : 0;
            light += spark + (onHand ? flash : 0) + crackle;
            warm = clamp(spark * 1.8 + flash + crackle * 2);

            // The payment runs from the phone, across the box, up the seller's arm.
            const wave = onHand && ax < 0 ? Math.exp(-(((ax - waveX) / 46) ** 2)) : 0;
            if (wave > 0.12) {
              light = Math.max(light, 0.35 + wave * 0.65);
              warm = Math.max(warm, wave);
              if (hash(x, y, 5) < wave * 1.4) glyph = MONEY;
            }
          }

          if (light > 0.07 && glyph < 0)
            glyph = Math.floor(clamp(light + (hash(x, y, 1) - 0.5) * 0.07) * (RAMP.length - 0.01));

          if (m) {
            const near = 1 - Math.hypot(ax - m.x, ay - m.y) / 62;
            if (near > 0) {
              const roll = hash(x, y, slot);
              if (glyph >= 0 && roll < near * 0.7) glyph = Math.floor(hash(y, x, slot) * RAMP.length);
              else if (glyph < 0 && roll < near * 0.2) {
                glyph = Math.floor(roll * 15);
                light = 0.2;
              }
            }
          }
          if (glyph < 0) continue;
          ctx.globalAlpha = clamp(0.22 + light * 0.85);
          const tint = Math.round(warm * (TINTS - 1));
          ctx.drawImage(atlas, glyph * cell, tint * cell, cell, cell, x * cell, y * cell, cell, cell);
        }
      }

      // The bubble follows the phone but stays inside the frame, and the tail bridges the two.
      const unit = scale / dpr;
      const phoneX = cx / dpr + (PHONE.x + s.gap) * unit;
      const phoneY = cy / dpr + (PHONE.y + bobBuyer) * unit;
      const left = Math.max(4, Math.min(canvas.width / dpr - noteWidth - 4, phoneX + BUBBLE.x * unit));
      const bottom = phoneY + BUBBLE.y * unit;
      const tipX = phoneX + BUBBLE.tipX * unit - left;
      const tipY = phoneY + BUBBLE.tipY * unit - bottom;
      const base = Math.max(18, Math.min(noteWidth - 40, tipX + 14));
      note.style.transform = `translate(${left}px, ${bottom}px) translateY(-100%)`;
      tail.setAttribute(
        "d",
        `M${base} -1.5 Q${(base + tipX) / 2 - 3} ${tipY * 0.5} ${tipX} ${tipY} Q${(base + tipX) / 2 + 12} ${tipY * 0.6} ${base + 18} -1.5`,
      );

      if (!s.readyFired && t > ENTER_MS) {
        s.readyFired = true;
        setPhase((p) => (p === "waiting" ? "ready" : p));
      }

      raf = requestAnimationFrame(frame);
    };

    const visibility = new IntersectionObserver(
      ([entry]) => {
        cancelAnimationFrame(raf);
        if (!entry.isIntersecting) return;
        if (s.start === Number.POSITIVE_INFINITY && entry.intersectionRatio >= 0.4) s.start = performance.now();
        last = performance.now();
        raf = requestAnimationFrame(frame);
      },
      { threshold: [0, 0.4] },
    );
    visibility.observe(wrap);

    return () => {
      cancelAnimationFrame(raf);
      visibility.disconnect();
      sizer.disconnect();
    };
  }, [resolvedTheme]);

  const onType = (raw: string) => {
    const digits = raw.replace(/\D/g, "").slice(0, CODE.length);
    const s = scene.current;
    s.wrong = false;
    setError(false);
    setValue(digits);
    s.typed = digits;
    if (digits.length < CODE.length) return;
    if (digits === CODE) {
      setPhase("verified");
      s.verifiedAt = performance.now();
    } else {
      s.wrong = true;
      setError(true);
      setValue("");
      s.typed = "";
    }
  };

  const replay = () => {
    const s = scene.current;
    s.verifiedAt = Number.POSITIVE_INFINITY;
    s.typed = "";
    s.wrong = false;
    s.gap = GAP.away;
    s.readyFired = s.reduced;
    if (!s.reduced) s.start = performance.now();
    setValue("");
    setError(false);
    setPhase(s.reduced ? "ready" : "waiting");
  };

  const released = phase === "verified";

  return (
    <figure>
      <div
        ref={wrapRef}
        className="relative h-[320px] font-[family-name:var(--font-mono)] sm:h-[410px] lg:h-[490px]"
      >
        <canvas
          ref={canvasRef}
          aria-hidden
          className="block h-full w-full touch-pan-y [mask-image:linear-gradient(to_right,transparent,black_12%,black_88%,transparent)]"
          onPointerMove={(e) => {
            const r = e.currentTarget.getBoundingClientRect();
            const scale = Math.min(r.width / VIEW.w, r.height / VIEW.h);
            scene.current.mouse = {
              x: (e.clientX - r.left - r.width / 2) / scale,
              y: (e.clientY - r.bottom) / scale + VIEW.floor,
            };
          }}
          onPointerLeave={() => {
            scene.current.mouse = null;
          }}
        />
        <div ref={noteRef} aria-hidden className="pointer-events-none absolute left-0 top-0 w-[176px] font-sans sm:w-[236px]">
          <div
            className={`relative origin-bottom-left rounded-2xl border border-border bg-popover p-2.5 text-popover-foreground shadow-[0_18px_40px_-16px_rgba(0,0,0,0.35)] transition-[opacity,scale] duration-500 ease-[cubic-bezier(0.2,1.4,0.4,1)] motion-reduce:transition-none sm:p-3.5 dark:border-[#3a3a3a] dark:bg-[#1c1c1c] dark:shadow-none ${
              phase === "waiting" ? "scale-50 opacity-0" : "scale-100 opacity-100"
            }`}
          >
            <div className="flex items-center gap-1.5 text-[11px] sm:text-[12px]">
              <span className="flex h-[18px] w-[18px] items-center justify-center overflow-hidden rounded-[5px] bg-black">
                <Image src="/Orbit_logo_transparent.png" alt="" width={18} height={18} />
              </span>
              <span className="font-medium">Orbit</span>
              <span className="ml-auto text-muted-foreground">now</span>
            </div>
            <div className="mt-1.5 grid">
              <div
                className={`col-start-1 row-start-1 transition-opacity duration-300 motion-reduce:transition-none ${
                  released ? "opacity-0" : "opacity-100"
                }`}
              >
                <p className="text-[11px] text-muted-foreground sm:text-[13px]">Your meetup code</p>
                <p className="font-[family-name:var(--font-mono)] text-[21px] font-semibold leading-tight tracking-[0.04em] sm:text-[28px]">
                  {CODE.slice(0, 3)} {CODE.slice(3)}
                </p>
              </div>
              <div
                className={`col-start-1 row-start-1 transition-opacity duration-300 motion-reduce:transition-none ${
                  released ? "opacity-100 delay-300" : "opacity-0"
                }`}
              >
                <p className="text-[11px] text-muted-foreground sm:text-[13px]">Code verified</p>
                <p className="mt-0.5 flex items-center gap-1.5 text-[15px] font-semibold leading-tight sm:text-[20px]">
                  Payment released
                  <Check className="h-4 w-4 sm:h-5 sm:w-5" strokeWidth={2.5} />
                </p>
              </div>
            </div>
            <svg className="absolute -left-px top-full h-px w-px overflow-visible">
              <path ref={tailRef} className="fill-popover stroke-border dark:fill-[#1c1c1c] dark:stroke-[#3a3a3a]" strokeLinejoin="round" />
            </svg>
          </div>
        </div>
      </div>
      <p className="sr-only" aria-live="polite">
        {phase === "waiting" && "The seller holds out a parcel. The buyer holds out a phone."}
        {phase === "ready" && `The buyer's phone shows the code ${CODE.split("").join(" ")}.`}
        {phase === "verified" && "Code verified. Payment released to the seller."}
      </p>

      <div className="mt-6 grid gap-10 md:mt-8 lg:grid-cols-[1fr_minmax(0,28rem)] lg:gap-20">
        <div className="order-last lg:order-first">{children}</div>
        <div
          className={`w-full max-w-[28rem] self-start rounded-xl border bg-card p-5 transition-colors duration-700 sm:p-6 ${
            released ? "border-foreground/25" : "border-border"
          }`}
        >
          <div className="flex items-center justify-between">
            <figcaption className="text-[13px] text-muted-foreground">Meetup, example</figcaption>
            <button
              type="button"
              onClick={replay}
              className={`inline-flex items-center gap-1.5 -my-3 min-h-11 rounded-md px-1.5 text-[13px] text-muted-foreground transition-opacity hover:text-foreground focus-visible:outline-2 focus-visible:outline-foreground ${
                released ? "opacity-100" : "pointer-events-none opacity-0"
              }`}
              tabIndex={released ? 0 : -1}
              aria-hidden={!released}
            >
              <RotateCcw className="h-3.5 w-3.5" />
              Replay
            </button>
          </div>

          <label htmlFor="meetup-code" className="mt-5 block text-[13px] text-muted-foreground">
            {phase === "waiting"
              ? "Waiting for the buyer..."
              : released
                ? "Verified. The buyer can head home."
                : "You're the seller. Type the buyer's code."}
          </label>
          <div className="relative mt-3 grid grid-cols-6 gap-2">
            {[...CODE].map((_, i) => {
              const active = phase === "ready" && i === value.length;
              return (
                <span
                  key={i}
                  className={`relative flex aspect-[4/5] items-center justify-center rounded-lg border bg-background font-mono text-[22px] font-medium tabular-nums transition-colors duration-200 sm:text-[26px] ${
                    active ? "border-foreground" : error ? "border-destructive/60" : "border-border"
                  }`}
                >
                  {released ? CODE[i] : value[i]}
                  {active && (
                    <span className="absolute bottom-[22%] h-[2px] w-[34%] animate-pulse rounded-full bg-foreground" />
                  )}
                </span>
              );
            })}
            <input
              id="meetup-code"
              value={released ? CODE : value}
              onChange={(e) => onType(e.target.value)}
              disabled={phase !== "ready"}
              inputMode="numeric"
              autoComplete="one-time-code"
              maxLength={CODE.length}
              className="absolute inset-0 h-full w-full cursor-text opacity-0 disabled:cursor-default"
            />
          </div>
          <p className="mt-2 h-4 text-[12px] text-muted-foreground" aria-live="polite">
            {error && "That's not the buyer's code. Try again."}
          </p>

          <div className="mt-3 flex items-center justify-between border-t border-border pt-4 text-[14px]">
            <span className="text-muted-foreground">Payment</span>
            <span className="grid" aria-live="polite">
              <span
                className={`col-start-1 row-start-1 inline-flex items-center justify-end gap-1.5 font-medium transition-[opacity,transform] duration-300 ease-out ${
                  released ? "-translate-y-1 opacity-0" : "translate-y-0 opacity-100"
                }`}
                aria-hidden={released}
              >
                <Lock className="h-3.5 w-3.5" />
                Held until entered
              </span>
              <span
                className={`col-start-1 row-start-1 inline-flex items-center justify-end gap-1.5 font-medium transition-[opacity,transform] duration-300 ease-out ${
                  released ? "translate-y-0 opacity-100" : "translate-y-1 opacity-0"
                }`}
                aria-hidden={!released}
              >
                <Check className="h-3.5 w-3.5" />
                Released to seller
              </span>
            </span>
          </div>
        </div>
      </div>
    </figure>
  );
}
