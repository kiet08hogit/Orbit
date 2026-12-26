import React, { useEffect, useRef, useState } from 'react';
import { Dimensions, StyleSheet, View, type ViewInstance } from 'react-native';
import { WebView } from 'react-native-webview';
import { BUYER_SRC, LOGO_SRC, SELLER_SRC } from '@/components/handoffAssets';

type SceneState = {
  typed: string;
  verified: boolean;
  wrong: boolean;
  waiting: boolean;
  reduced: boolean;
  active: boolean;
  runId: number;
  onVisibleChange?: (visible: boolean) => void;
};

function page(reduced: boolean) {
  return `<!DOCTYPE html>
<html>
<head>
<meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=1">
<style>
html,body{margin:0;padding:0;width:100%;height:100%;background:#000;overflow:hidden;font-family:ui-sans-serif,system-ui,sans-serif}
.stage{position:relative;width:100%;height:100%;font-family:ui-monospace,SFMono-Regular,Menlo,monospace}
canvas{display:block;width:100%;height:100%;-webkit-mask-image:linear-gradient(to right,transparent,#000 12%,#000 88%,transparent);mask-image:linear-gradient(to right,transparent,#000 12%,#000 88%,transparent)}
.note{pointer-events:none;position:absolute;left:0;top:0;width:176px;opacity:0;transform:scale(.5);transform-origin:bottom left;transition:opacity .5s,transform .5s}
.note.show{opacity:1;transform:scale(1)}
.card{position:relative;border-radius:16px;border:1px solid #3a3a3a;background:#1c1c1c;padding:10px;color:#f7f7f4}
.head{display:flex;align-items:center;gap:6px;font-size:11px}
.logo{width:18px;height:18px;border-radius:5px;background:#000;overflow:hidden}
.logo img{width:18px;height:18px;display:block}
.now{margin-left:auto;color:#a09c92}
.meta{margin:6px 0 0;font-size:11px;color:#a09c92}
.code{margin:0;font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:21px;font-weight:600;letter-spacing:.04em}
.paid{margin:2px 0 0;font-size:15px;font-weight:600}
.tail{position:absolute;left:-1px;top:100%;width:1px;height:1px;overflow:visible}
</style>
</head>
<body>
<div class="stage" id="wrap">
  <canvas id="c"></canvas>
  <div class="note" id="note">
    <div class="card">
      <div class="head"><span class="logo"><img src="${LOGO_SRC}" alt=""></span><span>Orbit</span><span class="now">now</span></div>
      <p class="meta" id="meta">Your meetup code</p>
      <p class="code" id="code">481 027</p>
      <p class="paid" id="paid" hidden>Payment released</p>
      <svg class="tail"><path id="tail" fill="#1c1c1c" stroke="#3a3a3a" stroke-linejoin="round"></path></svg>
    </div>
  </div>
</div>
<script>
const CODE = "481027";
const ENTER_MS = 1700;
const RAMP = ".:-=+*%#@";
const GLYPHS = RAMP + "$";
const MONEY = GLYPHS.length - 1;
const TINTS = 6;
const VIEW = { w: 570, h: 450, floor: 195 };
const SELLER = { x: -930, y: -104, w: 944, h: 208 };
const BUYER = { x: -6, y: -172, w: 824, h: 364 };
const PHONE = { x: 107, y: -10 };
const BUBBLE = { x: 34, y: -146, tipX: 4, tipY: -86 };
const GAP = { away: 460, ready: 62, wrong: 88, perDigit: 9 };
const TOUCH_MS = 350;
const WAVE_MS = 2600;
const hash = (x, y, s) => { const v = Math.sin(x * 12.9898 + y * 78.233 + s * 37.719) * 43758.5453; return v - Math.floor(v); };
const clamp = (v) => Math.min(1, Math.max(0, v));
const wrap = document.getElementById("wrap");
const canvas = document.getElementById("c");
const note = document.getElementById("note");
const tail = document.getElementById("tail");
const meta = document.getElementById("meta");
const code = document.getElementById("code");
const paidEl = document.getElementById("paid");
const ctx = canvas.getContext("2d");
const grid = document.createElement("canvas");
const gridCtx = grid.getContext("2d", { willReadFrequently: true });
const scene = { start: ${reduced ? 'Number.NEGATIVE_INFINITY' : 'Number.POSITIVE_INFINITY'}, verifiedAt: Infinity, typed: "", wrong: false, reduced: ${reduced ? 'true' : 'false'}, active: false, gap: GAP.away, runId: 0 };
const seller = new Image(); seller.src = ${JSON.stringify(SELLER_SRC)};
const buyer = new Image(); buyer.src = ${JSON.stringify(BUYER_SRC)};
let dpr = 1, scale = 1, cell = 8, atlas = grid, noteWidth = 176;
function buildAtlas(size) {
  const a = document.createElement("canvas");
  a.width = size * GLYPHS.length; a.height = size * TINTS;
  const c = a.getContext("2d");
  c.font = "600 " + size + "px ui-monospace, Menlo, monospace";
  c.textAlign = "center"; c.textBaseline = "middle";
  for (let row = 0; row < TINTS; row++) {
    const t = row / (TINTS - 1);
    const rgb = [247, 247, 244].map((v, i) => Math.round(v + ([255, 196, 92][i] - v) * t));
    c.fillStyle = "rgb(" + rgb.join(",") + ")";
    [...GLYPHS].forEach((g, i) => c.fillText(g, (i + 0.5) * size, (row + 0.54) * size));
  }
  return a;
}
function resize() {
  dpr = Math.min(window.devicePixelRatio || 1, 2);
  canvas.width = Math.max(1, Math.round(wrap.clientWidth * dpr));
  canvas.height = Math.max(1, Math.round(wrap.clientHeight * dpr));
  scale = Math.min(canvas.width / VIEW.w, canvas.height / VIEW.h);
  cell = Math.max(Math.round(4.5 * dpr), Math.round(scale * 6.4));
  grid.width = Math.ceil(canvas.width / cell);
  grid.height = Math.ceil(canvas.height / cell);
  atlas = buildAtlas(cell);
  noteWidth = note.offsetWidth || 176;
}
resize();
window.addEventListener("resize", resize);
window.orbitSet = (next) => {
  scene.typed = next.typed || "";
  scene.wrong = !!next.wrong;
  scene.reduced = !!next.reduced;
  scene.active = !!next.active;
  if (typeof next.runId === "number" && next.runId !== scene.runId) {
    scene.runId = next.runId;
    scene.gap = GAP.away;
    scene.start = Number.POSITIVE_INFINITY;
    scene.verifiedAt = Infinity;
    scene.typed = "";
    scene.wrong = false;
    note.classList.remove("show");
  }
  if (scene.reduced) scene.start = Number.NEGATIVE_INFINITY;
  else if (next.active && running && scene.start === Number.POSITIVE_INFINITY) scene.start = performance.now();
  if (next.verified) {
    if (scene.verifiedAt === Infinity) scene.verifiedAt = performance.now();
    note.classList.add("show");
    meta.textContent = "Code verified";
    code.hidden = true;
    paidEl.hidden = false;
  } else {
    scene.verifiedAt = Infinity;
    meta.textContent = "Your meetup code";
    code.hidden = false;
    paidEl.hidden = true;
    if (next.waiting) note.classList.remove("show");
    else note.classList.add("show");
  }
};
let last = performance.now();
function frame(now) {
  const dt = Math.min(64, now - last); last = now;
  const t = now - scene.start;
  const paidFor = now - scene.verifiedAt - (scene.reduced ? 0 : TOUCH_MS);
  const verified = now >= scene.verifiedAt;
  const paid = paidFor >= 0;
  let target = GAP.away;
  if (verified) target = 0;
  else if (scene.wrong) target = GAP.wrong;
  else if (t > 0) target = GAP.ready - scene.typed.length * GAP.perDigit;
  scene.gap = scene.reduced ? target : scene.gap + (target - scene.gap) * (1 - Math.exp(-dt / (verified ? 110 : 380)));
  const bob = scene.reduced ? 0 : Math.sin(now / 900) * 3;
  const bobBuyer = scene.reduced ? 0 : Math.sin(now / 900 + 0.9) * 3;
  const cx = canvas.width / 2;
  const cy = canvas.height - VIEW.floor * scale;
  const cols = grid.width, rows = grid.height, u = scale / cell;
  gridCtx.clearRect(0, 0, cols, rows);
  gridCtx.imageSmoothingQuality = "high";
  gridCtx.globalCompositeOperation = "lighter";
  const place = (img, a, dx, dy) => {
    if (!img.complete || !img.naturalWidth) return;
    gridCtx.drawImage(img, cx / cell + (a.x + dx) * u, cy / cell + (a.y + dy) * u, a.w * u, a.h * u);
  };
  place(seller, SELLER, -scene.gap, bob);
  place(buyer, BUYER, scene.gap, bobBuyer);
  const px = gridCtx.getImageData(0, 0, cols, rows).data;
  const clock = scene.reduced ? 0 : now;
  const slot = Math.floor(clock / 90);
  const waveT = scene.reduced ? 0.3 : (paidFor % WAVE_MS) / WAVE_MS;
  const waveX = -waveT * (cx / scale + 120);
  const pulse = scene.reduced ? 1 : 0.9 + 0.1 * Math.sin(now / 260);
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  for (let y = 0; y < rows; y++) {
    for (let x = 0; x < cols; x++) {
      const raw = px[(y * cols + x) * 4] / 255;
      const ax = ((x + 0.5) * cell - cx) / scale;
      const ay = ((y + 0.5) * cell - cy) / scale;
      const onHand = raw > 0.05;
      let light = onHand ? Math.pow(raw, 0.85) * (1.15 - 0.55 * clamp(Math.abs(ax) / 620)) : 0;
      let warm = 0, glyph = -1;
      if (paid) {
        const d = Math.hypot(ax, ay);
        const rays = 0.6 + 0.4 * Math.abs(Math.sin(Math.atan2(ay, ax) * 4 + clock / 1400));
        const spark = (Math.exp(-(d * d) / 900) + Math.exp(-d / 34) * rays * 0.7) * pulse * clamp(paidFor / 200);
        const flash = scene.reduced ? 0 : Math.exp(-paidFor / 260) * Math.exp(-d / 150);
        const crackle = hash(x, y, slot) < 0.3 * Math.exp(-d / 60) ? 0.35 : 0;
        light += spark + (onHand ? flash : 0) + crackle;
        warm = clamp(spark * 1.8 + flash + crackle * 2);
        const wave = onHand && ax < 0 ? Math.exp(-(((ax - waveX) / 46) ** 2)) : 0;
        if (wave > 0.12) {
          light = Math.max(light, 0.35 + wave * 0.65);
          warm = Math.max(warm, wave);
          if (hash(x, y, 5) < wave * 1.4) glyph = MONEY;
        }
      }
      if (light > 0.07 && glyph < 0) glyph = Math.floor(clamp(light + (hash(x, y, 1) - 0.5) * 0.07) * (RAMP.length - 0.01));
      if (glyph < 0) continue;
      ctx.globalAlpha = clamp(0.22 + light * 0.85);
      const tint = Math.round(warm * (TINTS - 1));
      ctx.drawImage(atlas, glyph * cell, tint * cell, cell, cell, x * cell, y * cell, cell, cell);
    }
  }
  const unit = scale / dpr;
  const phoneX = cx / dpr + (PHONE.x + scene.gap) * unit;
  const phoneY = cy / dpr + (PHONE.y + bobBuyer) * unit;
  const left = Math.max(4, Math.min(canvas.width / dpr - noteWidth - 4, phoneX + BUBBLE.x * unit));
  const bottom = phoneY + BUBBLE.y * unit;
  const tipX = phoneX + BUBBLE.tipX * unit - left;
  const tipY = phoneY + BUBBLE.tipY * unit - bottom;
  const base = Math.max(18, Math.min(noteWidth - 40, tipX + 14));
  note.style.transform = (note.classList.contains("show") ? "scale(1) " : "scale(.5) ") + "translate(" + left + "px, " + bottom + "px) translateY(-100%)";
  tail.setAttribute("d", "M" + base + " -1.5 Q" + ((base + tipX) / 2 - 3) + " " + (tipY * 0.5) + " " + tipX + " " + tipY + " Q" + ((base + tipX) / 2 + 12) + " " + (tipY * 0.6) + " " + (base + 18) + " -1.5");
  if (!scene.reduced && t > ENTER_MS) note.classList.add("show");
  if (running) raf = requestAnimationFrame(frame);
}
let raf = 0;
let running = false;
let pausedAt = 0;
window.orbitPlay = (on) => {
  if (on) {
    if (running) return;
    const now = performance.now();
    if (pausedAt) {
      if (scene.start < pausedAt && scene.start > Number.NEGATIVE_INFINITY) scene.start += now - pausedAt;
      if (scene.verifiedAt < pausedAt) scene.verifiedAt += now - pausedAt;
      pausedAt = 0;
    }
    running = true;
    if (scene.active && !scene.reduced && scene.start === Number.POSITIVE_INFINITY) scene.start = now;
    last = now;
    raf = requestAnimationFrame(frame);
  } else {
    running = false;
    cancelAnimationFrame(raf);
    if (!pausedAt) pausedAt = performance.now();
  }
};
frame(performance.now());
</script>
</body>
</html>`;
}

export function HandoffScene({ typed, verified, wrong, waiting, reduced, active, runId, onVisibleChange }: SceneState) {
  const wrapRef = useRef<ViewInstance>(null);
  const ref = useRef<React.ComponentRef<typeof WebView>>(null);
  const [visible, setVisible] = useState(false);
  const visibleRef = useRef(false);
  const state = useRef({ typed, verified, wrong, waiting, reduced, active, runId });
  state.current = { typed, verified, wrong, waiting, reduced, active, runId };
  visibleRef.current = visible;

  const push = () => {
    ref.current?.injectJavaScript(
      `window.orbitSet && window.orbitSet(${JSON.stringify(state.current)}); window.orbitPlay && window.orbitPlay(${visibleRef.current}); true;`,
    );
  };

  useEffect(() => {
    let cancelled = false;
    const check = () => {
      wrapRef.current?.measureInWindow((_x, y, _width, height) => {
        if (cancelled || height <= 0) return;
        const windowHeight = Dimensions.get('window').height;
        const shown = Math.min(y + height, windowHeight) - Math.max(y, 0);
        setVisible(shown > 0);
      });
    };
    check();
    const poll = setInterval(check, 160);
    return () => {
      cancelled = true;
      clearInterval(poll);
    };
  }, []);

  useEffect(() => {
    onVisibleChange?.(visible);
  }, [visible, onVisibleChange]);

  useEffect(() => {
    push();
  }, [typed, verified, wrong, waiting, reduced, active, runId, visible]);

  return (
    <View ref={wrapRef} collapsable={false} pointerEvents="none" style={styles.wrap}>
      <WebView
        ref={ref}
        originWhitelist={['*']}
        source={{ html: page(reduced) }}
        style={styles.web}
        containerStyle={styles.web}
        scrollEnabled={false}
        pointerEvents="none"
        setSupportMultipleWindows={false}
        onLoadEnd={push}
        androidLayerType="hardware"
      />
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { height: 320, backgroundColor: '#000000', overflow: 'hidden' },
  web: { flex: 1, backgroundColor: '#000000' },
});
