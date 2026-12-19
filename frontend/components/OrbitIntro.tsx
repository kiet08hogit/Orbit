"use client";

import { useEffect, useState } from "react";
import { GlassIconReveal } from "@/components/ui/liquid-glass-logo-reveal";

const SEEN_KEY = "orbit-intro-seen";
const REVEAL_MS = 3600;
const FADE_MS = 500;

const shouldPlay = () => {
  if (sessionStorage.getItem(SEEN_KEY)) return false;
  if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return false;

  const nav = performance.getEntriesByType("navigation")[0] as
    | PerformanceNavigationTiming
    | undefined;
  if (nav) {
    try {
      if (new URL(nav.name).pathname !== "/") {
        sessionStorage.setItem(SEEN_KEY, "1");
        return false;
      }
    } catch {}
  }

  return true;
};

export default function OrbitIntro() {
  const [play, setPlay] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const [gone, setGone] = useState(false);

  useEffect(() => {
    if (shouldPlay()) setPlay(true);
  }, []);

  useEffect(() => {
    if (!play || leaving) return;
    const dismiss = () => setLeaving(true);
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && dismiss();
    const timer = window.setTimeout(dismiss, REVEAL_MS);
    window.addEventListener("keydown", onKey);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener("keydown", onKey);
    };
  }, [play, leaving]);

  useEffect(() => {
    if (!leaving) return;
    const timer = window.setTimeout(() => setGone(true), FADE_MS);
    try {
      sessionStorage.setItem(SEEN_KEY, "1");
    } catch {}
    return () => window.clearTimeout(timer);
  }, [leaving]);

  if (!play || gone) return null;

  return (
    <div
      className={`fixed inset-0 z-[100] bg-black transition-opacity duration-500 ${
        leaving ? "pointer-events-none opacity-0" : "opacity-100"
      }`}
      onClick={() => setLeaving(true)}
    >
      <GlassIconReveal
        logo="/Orbit_logo_transparent.png"
        label="Orbit"
        look="dark"
        background="#000000"
        logoColor="#ffffff"
        plateColor="#111111"
        loop={false}
        className="h-full w-full"
      />
      <span className="absolute bottom-8 left-1/2 -translate-x-1/2 font-mono text-xs text-[#c8c4ba]">
        Click or press Esc to skip
      </span>
    </div>
  );
}
