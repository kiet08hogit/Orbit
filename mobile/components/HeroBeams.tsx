import React, { useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, Dimensions, StyleSheet, View, type ViewInstance } from 'react-native';
import { WebView } from 'react-native-webview';

const VERT = 'attribute vec2 p; void main() { gl_Position = vec4(p, 0.0, 1.0); }';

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
  float fade = H * mix(0.24, 0.14, narrow);
  float start = H * mix(0.36, 0.5, narrow);
  float reach = max(H - start - fade, 80.0);

  float t = clamp(1.0 - (css.y - fade) / reach, 0.0, 1.0);
  float d = (css.x / area.x - 0.5) / mix(0.08, mix(0.22, 0.34, narrow), smoothstep(0.1, 1.0, t));
  float dome = pow(smoothstep(0.0, 1.0, t), 1.25) * exp(-d * d);

  float s = time * 0.08;
  float streaks = noise(css.x / 26.0 + s) * 0.36
    + noise(css.x / 8.0 - s * 1.5 + 40.0) * 0.34
    + noise(css.x / 2.6 + s * 1.1 + 90.0) * 0.30;
  float light = dome * mix(0.7, 1.18, smoothstep(0.3, 0.72, streaks));
  light += 0.2 * t * t * mix(0.9, 1.1, streaks) * (1.0 - dome);
  light = light < 0.8 ? light : 0.8 + 0.2 * (1.0 - exp(-(light - 0.8) / 0.2));

  float low = clamp(css.y / fade, 0.0, 1.0);
  low = low * low * low * (low * (low * 6.0 - 15.0) + 10.0);
  light = mix(floorLight, light, low);
  light += (hash(dot(gl_FragCoord.xy, vec2(1.0, 0.618))) - 0.5) / 200.0 * step(0.002, light) * step(light, 0.998);
  light = clamp(light, 0.0, 1.0);
  gl_FragColor = vec4(ink * light, light);
}`;

function page(reduced: boolean) {
  return `<!DOCTYPE html>
<html>
<head>
<meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=1">
<style>
html,body,canvas{margin:0;padding:0;width:100%;height:100%;background:#000;overflow:hidden}
canvas{display:block}
</style>
</head>
<body>
<canvas id="c"></canvas>
<script>
const VERT = ${JSON.stringify(VERT)};
const FRAG = ${JSON.stringify(FRAG)};
const reduced = ${reduced ? 'true' : 'false'};
const canvas = document.getElementById('c');
const gl = canvas.getContext('webgl', { antialias: false });
if (gl) {
  const program = gl.createProgram();
  for (const [type, source] of [[gl.VERTEX_SHADER, VERT], [gl.FRAGMENT_SHADER, FRAG]]) {
    const shader = gl.createShader(type);
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    gl.attachShader(program, shader);
  }
  gl.bindAttribLocation(program, 0, 'p');
  gl.linkProgram(program);
  gl.useProgram(program);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
  const size = gl.getUniformLocation(program, 'size');
  const time = gl.getUniformLocation(program, 'time');
  const ratio = gl.getUniformLocation(program, 'ratio');
  gl.uniform3fv(gl.getUniformLocation(program, 'ink'), [0.94, 0.955, 1]);
  gl.uniform1f(gl.getUniformLocation(program, 'floorLight'), 0);
  const draw = (now) => {
    gl.uniform1f(time, reduced ? 0 : now / 1000);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  };
  let raf = 0;
  let playing = false;
  const loop = (now) => {
    if (!playing) return;
    draw(now);
    raf = requestAnimationFrame(loop);
  };
  window.orbitPlay = (on) => {
    if (reduced) {
      draw(performance.now());
      return;
    }
    if (on) {
      if (playing) return;
      playing = true;
      raf = requestAnimationFrame(loop);
    } else {
      playing = false;
      cancelAnimationFrame(raf);
    }
  };
  const resize = () => {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.round(canvas.clientWidth * dpr);
    canvas.height = Math.round(canvas.clientHeight * dpr);
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.uniform2f(size, canvas.width, canvas.height);
    gl.uniform1f(ratio, dpr);
    draw(performance.now());
  };
  resize();
  window.addEventListener('resize', resize);
}
</script>
</body>
</html>`;
}

/** Same dark hero light as the web landing: a dome cut into fine vertical streaks. */
export function HeroBeams() {
  const wrapRef = useRef<ViewInstance>(null);
  const ref = useRef<React.ComponentRef<typeof WebView>>(null);
  const [reduced, setReduced] = useState(false);
  const [visible, setVisible] = useState(false);
  const visibleRef = useRef(false);
  visibleRef.current = visible;

  const play = () => {
    ref.current?.injectJavaScript(
      `window.orbitPlay && window.orbitPlay(${visibleRef.current}); true;`,
    );
  };

  useEffect(() => {
    AccessibilityInfo.isReduceMotionEnabled().then(setReduced);
  }, []);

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
    play();
  }, [visible, reduced]);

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
        onLoadEnd={play}
        androidLayerType="hardware"
      />
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    ...StyleSheet.absoluteFill,
    overflow: 'hidden',
    backgroundColor: '#000000',
  },
  web: {
    flex: 1,
    backgroundColor: '#000000',
  },
});
