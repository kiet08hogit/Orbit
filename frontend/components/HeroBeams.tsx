"use client";

import { useEffect, useRef } from "react";
import { useTheme } from "next-themes";

const VERT = `attribute vec2 p; void main() { gl_Position = vec4(p, 0.0, 1.0); }`;

// A dome of light cut into fine vertical streaks. Its lower edge fades into the section below.
const FRAG = `precision highp float;
uniform vec2 size;
uniform float time;
uniform float ratio;
uniform vec3 ink;
uniform float floorLight;

float hash(float n) { return fract(sin(n * 127.1) * 43758.5453); }
float noise(float x) {
  float i = floor(x), f = fract(x);
  return mix(hash(i), hash(i + 1.0), f * f * (3.0 - 2.0 * f));
}

void main() {
  vec2 css = gl_FragCoord.xy / ratio;
  vec2 area = size / ratio;
  float narrow = step(area.x, 767.0);
  float H = area.y;
  // The light starts below the copy, peaks, then fades out before the section ends.
  float fade = H * mix(0.24, 0.14, narrow);
  float start = H * mix(0.36, 0.5, narrow);
  float reach = max(H - start - fade, 80.0);

  // 0 where the light starts, 1 where it is brightest.
  float t = clamp(1.0 - (css.y - fade) / reach, 0.0, 1.0);
  float d = (css.x / area.x - 0.5) / mix(0.08, mix(0.22, 0.34, narrow), smoothstep(0.1, 1.0, t));
  float dome = pow(smoothstep(0.0, 1.0, t), 1.25) * exp(-d * d);

  float s = time * 0.08;
  float streaks = noise(css.x / 26.0 + s) * 0.36
    + noise(css.x / 8.0 - s * 1.5 + 40.0) * 0.34
    + noise(css.x / 2.6 + s * 1.1 + 90.0) * 0.30;
  float light = dome * mix(0.7, 1.18, smoothstep(0.3, 0.72, streaks));
  // Sides stay charcoal rather than black, as in the reference.
  light += 0.2 * t * t * mix(0.9, 1.1, streaks) * (1.0 - dome);
  // Rolls off softly near white.
  light = light < 0.8 ? light : 0.8 + 0.2 * (1.0 - exp(-(light - 0.8) / 0.2));

  float low = clamp(css.y / fade, 0.0, 1.0);
  low = low * low * low * (low * (low * 6.0 - 15.0) + 10.0);
  light = mix(floorLight, light, low);
  light += (hash(dot(gl_FragCoord.xy, vec2(1.0, 0.618))) - 0.5) / 200.0 * step(0.002, light) * step(light, 0.998);
  light = clamp(light, 0.0, 1.0);
  gl_FragColor = vec4(ink * light, light);
}`;

export function HeroBeams() {
  const ref = useRef<HTMLCanvasElement>(null);
  const theme = useTheme();
  // resolvedTheme ignores forcedTheme, and the landing page forces dark.
  const light = (theme.forcedTheme ?? theme.resolvedTheme) === "light";

  useEffect(() => {
    const canvas = ref.current;
    const gl = canvas?.getContext("webgl", { antialias: false });
    if (!canvas || !gl) return;

    const program = gl.createProgram();
    for (const [type, source] of [[gl.VERTEX_SHADER, VERT], [gl.FRAGMENT_SHADER, FRAG]] as const) {
      const shader = gl.createShader(type);
      if (!shader) return;
      gl.shaderSource(shader, source);
      gl.compileShader(shader);
      gl.attachShader(program, shader);
    }
    gl.bindAttribLocation(program, 0, "p");
    gl.linkProgram(program);
    gl.useProgram(program);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    const size = gl.getUniformLocation(program, "size");
    const time = gl.getUniformLocation(program, "time");
    const ratio = gl.getUniformLocation(program, "ratio");

    // Dark mode fades back to black. Light mode darkens into the #14120b section below.
    const ink = light ? [20 / 255, 18 / 255, 11 / 255] : [0.94, 0.955, 1];
    gl.uniform3fv(gl.getUniformLocation(program, "ink"), ink);
    gl.uniform1f(gl.getUniformLocation(program, "floorLight"), light ? 1 : 0);

    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    let raf = 0;
    const draw = (now: number) => {
      gl.uniform1f(time, reduced ? 0 : now / 1000);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    };
    const loop = (now: number) => {
      draw(now);
      raf = requestAnimationFrame(loop);
    };

    const resize = new ResizeObserver(() => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.round(canvas.clientWidth * dpr);
      canvas.height = Math.round(canvas.clientHeight * dpr);
      gl.viewport(0, 0, canvas.width, canvas.height);
      gl.uniform2f(size, canvas.width, canvas.height);
      gl.uniform1f(ratio, dpr);
      draw(performance.now());
    });
    resize.observe(canvas);

    const visible = new IntersectionObserver(([entry]) => {
      cancelAnimationFrame(raf);
      if (entry.isIntersecting && !reduced) raf = requestAnimationFrame(loop);
    });
    visible.observe(canvas);

    return () => {
      cancelAnimationFrame(raf);
      resize.disconnect();
      visible.disconnect();
    };
  }, [light]);

  return <canvas ref={ref} aria-hidden className="pointer-events-none absolute inset-0 size-full" />;
}
