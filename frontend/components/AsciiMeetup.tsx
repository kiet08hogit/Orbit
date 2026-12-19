"use client";

import { useEffect, useRef, useState } from "react";
import { Check, Lock, RotateCcw } from "lucide-react";

const CODE = "481027";
const COLS = 56;
const ROWS = 22;
const GROUND = 20;
const LAMP_X = 8;
const SELLER_X = 19;
const BUYER_STOP = 33;
const WALK_MS = 2200;
const ASK_CHAR_MS = 45;
const CODE_CHAR_MS = 90;
const ASK = "what's the code?";
const SCRAMBLE = "!<>-_\\/[]{}=+*^?#%&";

const LAMP = [
  "  ____  ",
  " /____\\ ",
  " \\    / ",
  "  \\__/  ",
  ...Array<string>(10).fill("   ||   "),
  "  _||_  ",
  " /____\\ ",
];
const LAMP_TOP = GROUND - LAMP.length;
const LAMP_GLOW = { x: LAMP_X + 4, y: LAMP_TOP + 2 };

const STAND = ["  | |  ", "  | |  ", " _| |_ "];
const STEP = ["  | |  ", "  / \\  ", " /   \\ "];
const PERSON_TOP = GROUND - 8;

const WHITE = [247, 247, 244];
const WARM = [255, 196, 92];
const EMBER = [255, 138, 61];

type Phase = "waiting" | "ready" | "verified";
type Spark = { x: number; y: number; vx: number; vy: number; life: number };

const hash = (x: number, y: number, s: number) => {
  const v = Math.sin(x * 12.9898 + y * 78.233 + s * 37.719) * 43758.5453;
  return v - Math.floor(v);
};

const person = (face: string, legs: string[]) => [
  "  ___  ",
  ` (${face}) `,
  "  \\_/  ",
  " /| |\\ ",
  "/ |_| \\",
  ...legs,
];

const bubble = (text: string) => {
  const line = "-".repeat(text.length + 2);
  return [`.${line}.`, `| ${text} |`, `'${line}'`];
};

export function AsciiMeetup() {
  const wrapRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const scene = useRef({
    start: Number.POSITIVE_INFINITY,
    verifiedAt: Number.POSITIVE_INFINITY,
    typed: "",
    wrong: false,
    reduced: false,
    mouse: null as { x: number; y: number } | null,
    sparks: [] as Spark[],
    readyFired: false,
  });
  const [phase, setPhase] = useState<Phase>("waiting");
  const [value, setValue] = useState("");
  const [error, setError] = useState(false);

  useEffect(() => {
    const wrap = wrapRef.current;
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext("2d");
    if (!wrap || !canvas || !ctx) return;
    const s = scene.current;
    s.reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (s.reduced) s.start = Number.NEGATIVE_INFINITY;

    let cellW = 0;
    let cellH = 0;
    let font = "";
    const resize = () => {
      const dpr = window.devicePixelRatio || 1;
      cellW = wrap.clientWidth / COLS;
      cellH = cellW * 1.8;
      canvas.width = Math.round(wrap.clientWidth * dpr);
      canvas.height = Math.round(ROWS * cellH * dpr);
      canvas.style.height = `${ROWS * cellH}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      font = `${(cellW * 1.62).toFixed(2)}px ${getComputedStyle(wrap).fontFamily}`;
    };
    resize();
    const sizer = new ResizeObserver(resize);
    sizer.observe(wrap);

    s.readyFired = s.reduced;
    if (s.reduced) setPhase((p) => (p === "waiting" ? "ready" : p));

    let raf = 0;
    let last = performance.now();
    const frame = (now: number) => {
      const dt = Math.min(64, now - last);
      last = now;
      const t = now - s.start;
      const chars: string[][] = Array.from({ length: ROWS }, () => Array<string>(COLS).fill(" "));
      const kind: number[][] = Array.from({ length: ROWS }, () => Array<number>(COLS).fill(0));
      const put = (x: number, y: number, rows: string[], k: number, opaque = false) =>
        rows.forEach((row, dy) =>
          [...row].forEach((ch, dx) => {
            const cx = x + dx;
            const cy = y + dy;
            if (cx < 0 || cx >= COLS || cy < 0 || cy >= ROWS) return;
            if (ch === " " && !opaque) return;
            chars[cy][cx] = ch;
            kind[cy][cx] = k;
          }),
        );

      for (let y = 0; y < GROUND; y++)
        for (let x = 0; x < COLS; x++)
          if (hash(x, y, 1) < 0.035) put(x, y, [hash(x, y, 2) < 0.5 ? "." : "'"], 1);
      put(0, GROUND, [Array.from({ length: COLS }, (_, x) => "_.,-'`"[Math.floor(hash(x, 0, 3) * 6)]).join("")], 2);
      put(0, GROUND + 1, [Array.from({ length: COLS }, (_, x) => (hash(x, 1, 4) < 0.3 ? "." : " ")).join("")], 2);
      put(LAMP_X, LAMP_TOP, LAMP, 3);
      put(LAMP_X + 2, LAMP_TOP + 2, ["~~~~"], 6);

      const verified = now >= s.verifiedAt;
      const walk = Math.min(1, Math.max(0, t / WALK_MS));
      const eased = 1 - (1 - walk) ** 3;
      const buyerX = Math.round(COLS + 2 + (BUYER_STOP - COLS - 2) * eased);
      const moving = walk > 0 && walk < 1;
      const face = verified ? "^ ^" : "o o";
      put(SELLER_X, PERSON_TOP, person(face, STAND), 4);
      put(buyerX, PERSON_TOP, person(face, moving && Math.floor(now / 160) % 2 ? STEP : STAND), 4);

      const askAt = WALK_MS + 300;
      const askChars = Math.floor((t - askAt) / ASK_CHAR_MS);
      const codeAt = askAt + ASK.length * ASK_CHAR_MS + 500;
      const codeChars = Math.floor((t - codeAt) / CODE_CHAR_MS);

      let sellerText = ASK.slice(0, Math.max(0, askChars));
      if (verified) sellerText = "verified. paid!";
      else if (s.wrong) sellerText = "hmm, not it";
      else if (s.typed) sellerText = [...CODE].map((_, i) => s.typed[i] ?? "_").join(" ");
      if (sellerText) {
        put(SELLER_X - 2, PERSON_TOP - 4, bubble(sellerText), 5, true);
        put(SELLER_X + 2, PERSON_TOP - 1, ["/"], 5);
      }
      if (codeChars > 0) {
        const shown = [...CODE.slice(0, Math.min(CODE.length, codeChars))].join(" ");
        put(BUYER_STOP + 6, PERSON_TOP - 4, bubble(verified ? "ty!" : shown), 5, true);
        put(BUYER_STOP + 5, PERSON_TOP - 1, ["/"], 5);
        if (!s.readyFired && codeChars >= CODE.length) {
          s.readyFired = true;
          setPhase((p) => (p === "waiting" ? "ready" : p));
        }
      }

      ctx.clearRect(0, 0, canvas.width, canvas.height);
      ctx.font = font;
      ctx.textBaseline = "middle";
      ctx.textAlign = "center";
      const flicker = s.reduced ? 1 : 0.92 + 0.08 * Math.sin(now * 0.004) * Math.sin(now * 0.0127);
      const flash = s.reduced ? 0 : Math.max(0, 1 - (now - s.verifiedAt) / 900);
      const handX = (SELLER_X + 7 + BUYER_STOP) / 2;
      const handY = PERSON_TOP + 4;
      const m = s.reduced ? null : s.mouse;
      const slot = Math.floor(now / 90);

      for (let y = 0; y < ROWS; y++) {
        for (let x = 0; x < COLS; x++) {
          let ch = chars[y][x];
          const k = kind[y][x];
          const lx = x - LAMP_GLOW.x;
          const ly = (y - LAMP_GLOW.y) * 1.8;
          const glow = Math.exp(-(lx * lx + ly * ly) / 110) * flicker;
          const hx = x - handX;
          const hy = (y - handY) * 1.8;
          const burst = flash * Math.exp(-(hx * hx + hy * hy) / 60);
          let light = [0, 0.13 + 0.1 * hash(x, y, slot >> 3), 0.4, 0.85, 0.92, 0.95, 1][k];
          let warm = k === 6 ? 1 : Math.min(1, glow * 0.8 + burst);
          light += glow * (k === 1 || k === 2 ? 0.5 : 0.15) + burst * 0.6;

          if (m) {
            const mx = x - m.x;
            const my = (y - m.y) * 1.8;
            const near = 1 - Math.sqrt(mx * mx + my * my) / 7;
            if (near > 0) {
              const roll = hash(x, y, slot);
              if (ch !== " " && roll < near * 0.7) ch = SCRAMBLE[Math.floor(hash(y, x, slot) * SCRAMBLE.length)];
              else if (ch === " " && k === 0 && roll < near * 0.22) ch = roll < near * 0.1 ? "+" : ".";
              light = Math.max(light, 0.35) + near * 0.5;
              warm = Math.max(warm, near * 0.35);
            }
          }
          if (ch === " ") continue;
          const c = WHITE.map((v, i) => Math.round(v + (WARM[i] - v) * warm));
          ctx.fillStyle = `rgba(${c[0]},${c[1]},${c[2]},${Math.min(1, light).toFixed(3)})`;
          ctx.fillText(ch, (x + 0.5) * cellW, (y + 0.5) * cellH);
        }
      }

      if (!s.reduced) {
        if (hash(slot, 0, 9) < 0.08 && s.sparks.length < 60)
          s.sparks.push({ x: LAMP_GLOW.x + hash(slot, 1, 9) * 4 - 2, y: LAMP_GLOW.y + 1, vx: (hash(slot, 2, 9) - 0.5) * 0.002, vy: -0.0015, life: 1 });
        s.sparks = s.sparks.filter((p) => {
          p.x += p.vx * dt;
          p.y += p.vy * dt;
          p.vy += 0.00002 * dt;
          p.life -= dt / 1400;
          if (p.life <= 0) return false;
          const c = EMBER.map((v, i) => Math.round(v + (WARM[i] - v) * p.life));
          ctx.fillStyle = `rgba(${c[0]},${c[1]},${c[2]},${p.life.toFixed(3)})`;
          ctx.fillText(p.life > 0.6 ? "*" : p.life > 0.3 ? "+" : ".", p.x * cellW, p.y * cellH);
          return true;
        });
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
  }, []);

  const burst = () => {
    const s = scene.current;
    s.verifiedAt = performance.now();
    if (s.reduced) return;
    const x = (SELLER_X + 7 + BUYER_STOP) / 2 + 0.5;
    const y = PERSON_TOP + 4.5;
    for (let i = 0; i < 46; i++) {
      const a = hash(i, 3, 7) * Math.PI * 2;
      const speed = 0.004 + hash(i, 5, 7) * 0.014;
      s.sparks.push({ x, y, vx: Math.cos(a) * speed, vy: Math.sin(a) * speed * 0.6 - 0.004, life: 1 });
    }
  };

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
      burst();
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
    s.sparks = [];
    s.readyFired = s.reduced;
    if (!s.reduced) s.start = performance.now();
    setValue("");
    setError(false);
    setPhase(s.reduced ? "ready" : "waiting");
  };

  const released = phase === "verified";

  return (
    <figure
      className={`self-start rounded-xl border bg-card p-5 transition-colors duration-700 sm:p-6 ${
        released ? "border-[#3a3a3a]" : "border-border"
      }`}
    >
      <div className="flex items-center justify-between">
        <figcaption className="text-[13px] text-muted-foreground">Meetup, example</figcaption>
        <button
          type="button"
          onClick={replay}
          className={`inline-flex items-center gap-1.5 rounded-md px-1.5 py-1 text-[13px] text-muted-foreground transition-opacity hover:text-foreground focus-visible:outline-2 focus-visible:outline-foreground ${
            released ? "opacity-100" : "pointer-events-none opacity-0"
          }`}
          tabIndex={released ? 0 : -1}
          aria-hidden={!released}
        >
          <RotateCcw className="h-3.5 w-3.5" />
          Replay
        </button>
      </div>

      <div ref={wrapRef} className="mt-4 font-mono">
        <canvas
          ref={canvasRef}
          aria-hidden
          className="block w-full touch-pan-y"
          onPointerMove={(e) => {
            const r = e.currentTarget.getBoundingClientRect();
            scene.current.mouse = {
              x: ((e.clientX - r.left) / r.width) * COLS,
              y: ((e.clientY - r.top) / r.height) * ROWS,
            };
          }}
          onPointerLeave={() => {
            scene.current.mouse = null;
          }}
        />
      </div>
      <p className="sr-only" aria-live="polite">
        {phase === "waiting" && "The buyer walks up to the seller under a street lamp."}
        {phase === "ready" && `The seller asks for the code. The buyer shows ${CODE.split("").join(" ")}.`}
        {phase === "verified" && "Code verified. Payment released to the seller."}
      </p>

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
                active ? "border-foreground" : error ? "border-[#5a2a2a]" : "border-border"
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
    </figure>
  );
}
