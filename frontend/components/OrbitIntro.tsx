"use client";

import { useEffect, useRef, type CSSProperties } from "react";

const FLY_MS = 720;
const FADE_MS = 420;

// The facets of /Orbit_logo_transparent.png in an 800 unit box, clockwise from the top.
const RING: [string, string][] = [
  ["401,156 401,239 547,341", "#9c9b9b"],
  ["401,156 612,283 547,341", "#f0f0f0"],
  ["612,283 547,341 612,496", "#dedddd"],
  ["571,401 552,460 612,496", "#706f6f"],
  ["612,496 552,460 402,637", "#b6b5b5"],
  ["552,460 402,562 402,637", "#ebebeb"],
  ["402,562 250,460 402,637", "#f6f6f6"],
  ["190,496 250,460 402,637", "#d3d2d2"],
  ["232,401 250,460 190,496", "#696868"],
  ["190,283 254,341 190,496", "#e7e6e6"],
  ["401,156 190,283 254,341", "#fafafa"],
  ["401,156 254,341 401,239", "#dedddd"],
];
const ARROW: [string, string][] = [
  ["483,303 265,394 371,417", "#fbfbfb"],
  ["265,394 371,417 422,530", "#a5a4a3"],
  ["483,303 371,417 422,530", "#bfbebe"],
];

// Each facet starts further out along the line from the centre of the mark.
function facetStyle(points: string, index: number) {
  const corners = points.split(" ").map((p) => p.split(",").map(Number));
  const x = corners.reduce((sum, c) => sum + c[0], 0) / 3 - 401;
  const y = corners.reduce((sum, c) => sum + c[1], 0) / 3 - 397;
  return {
    "--x": `${Math.round(x * 0.9)}px`,
    "--y": `${Math.round(y * 0.9)}px`,
    animationDelay: `${120 + index * 45}ms`,
  } as CSSProperties;
}

export default function OrbitIntro() {
  const rootRef = useRef<HTMLDivElement>(null);
  const markRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const html = document.documentElement;
    const root = rootRef.current;
    const mark = markRef.current;
    if (!root || !mark || html.dataset.intro === undefined) return;

    let live = true;
    const end = () => {
      if (live && root.isConnected) delete html.dataset.intro;
    };
    const skip = () => {
      root.animate({ opacity: [1, 0] }, { duration: 200, fill: "forwards" }).finished.then(end, end);
    };
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && skip();
    root.addEventListener("click", skip);
    window.addEventListener("keydown", onKey);
    const failsafe = window.setTimeout(end, 7000);

    // Once the mark is built, it flies into its place in the header.
    Promise.all(mark.getAnimations({ subtree: true }).map((a) => a.finished)).then(() => {
      if (!live) return;
      const target = document.querySelector(".orbit-nav-mark")?.getBoundingClientRect();
      if (!target?.width) return skip();
      const from = mark.getBoundingClientRect();
      const dx = target.x + target.width / 2 - (from.x + from.width / 2);
      const dy = target.y + target.height / 2 - (from.y + from.height / 2);
      root.style.pointerEvents = "none";
      root.firstElementChild?.animate(
        { opacity: [1, 0] },
        { duration: FADE_MS, delay: FLY_MS - FADE_MS - 80, easing: "ease-out", fill: "both" },
      );
      mark
        .animate(
          { transform: ["none", `translate(${dx}px, ${dy}px) scale(${target.width / from.width})`] },
          { duration: FLY_MS, easing: "cubic-bezier(0.7, 0, 0.15, 1)", fill: "forwards" },
        )
        .finished.then(end, end);
    }, end);

    return () => {
      live = false;
      window.clearTimeout(failsafe);
      root.removeEventListener("click", skip);
      window.removeEventListener("keydown", onKey);
      window.setTimeout(() => {
        if (!document.querySelector(".orbit-intro")) delete html.dataset.intro;
      }, 0);
    };
  }, []);

  return (
    <div ref={rootRef} aria-hidden className="orbit-intro fixed inset-0 z-[100] place-items-center overflow-hidden">
      <div className="absolute inset-0 bg-background" />
      <div ref={markRef} className="relative size-[340px] sm:size-[440px]">
        <svg viewBox="0 0 800 800" className="size-full overflow-visible invert dark:invert-0">
          <defs>
            <linearGradient id="orbit-trail" gradientUnits="userSpaceOnUse" x1="96" y1="451" x2="401" y2="87">
              <stop offset="0" stopColor="#fff" stopOpacity="0" />
              <stop offset="1" stopColor="#fff" stopOpacity="0.9" />
            </linearGradient>
          </defs>
          {RING.map(([points, fill], i) => (
            <polygon key={points} points={points} fill={fill} stroke={fill} className="orbit-facet" style={facetStyle(points, i)} />
          ))}
          <g className="orbit-spin">
            <path d="M96 451 A310 310 0 0 1 401 87" fill="none" stroke="url(#orbit-trail)" strokeWidth="5" className="orbit-trail" />
            <g className="orbit-land">
              {ARROW.map(([points, fill]) => (
                <polygon key={points} points={points} fill={fill} stroke={fill} />
              ))}
            </g>
          </g>
        </svg>
      </div>
    </div>
  );
}
