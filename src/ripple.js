// Stopwatch "Ripple": a ring that spreads from a centre dot once a second and fades,
// with film-like grain and sparkles in it, after the ripple Android 12 introduced (a
// sparkle and turbulence-noise ripple shader). Written from scratch as a small WebGL
// fragment shader; a plain 2D ring is drawn where WebGL is unavailable.
//
// Everything is a function of the stopwatch's elapsed time, so a paused stopwatch
// shows a still frame and a resumed one carries on exactly.

const VERT = `attribute vec2 p; void main() { gl_Position = vec4(p, 0.0, 1.0); }`;

const FRAG = `
precision mediump float;
uniform vec2 u_res;
uniform float u_t;      // seconds elapsed (stopwatch)
uniform float u_dpr;
uniform vec3 u_color;
uniform float u_live;   // 0 before the first start: only the dot

float hash(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }

float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), u.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x), u.y);
}

void main() {
  vec2 uv = (gl_FragCoord.xy - 0.5 * u_res) / (0.5 * min(u_res.x, u_res.y));
  float d = length(uv);
  float phase = fract(u_t);
  float a = 0.0;
  float ringMask = 0.0;
  // This second's ripple and the tail of the last one.
  for (int i = 0; i < 2; i++) {
    float age = phase + float(i);          // 0..2 s
    float k = clamp(age / 1.5, 0.0, 1.0);
    float r = 0.18 + 0.8 * (1.0 - pow(1.0 - k, 3.0));
    // Turbulence wobbles the ring's edge a little.
    float wob = (noise(uv * 3.0 + u_t * 0.7) - 0.5) * 0.06;
    float w = 0.05 + 0.18 * k;
    float ring = smoothstep(w, 0.0, abs(d - r + wob));
    float glow = smoothstep(r, 0.0, d) * 0.22;
    float fade = (1.0 - k) * (1.0 - k);
    a += (ring * 0.85 + glow) * fade;
    ringMask += ring * fade;
  }
  // Grain: per CSS pixel, re-rolled about 24 times a second.
  vec2 cell = floor(gl_FragCoord.xy / u_dpr);
  float frame = floor(u_t * 24.0);
  float grain = mix(0.5, 1.2, hash(cell + frame));
  float sparkle = step(0.93, hash(cell * 1.31 + frame + 7.0)) * ringMask;
  a = a * grain + sparkle * 0.8;
  a *= u_live;
  // The centre dot, always there.
  float dot = smoothstep(0.17, 0.13, d);
  float alpha = clamp(max(a * 0.75, dot), 0.0, 1.0);
  gl_FragColor = vec4(u_color * alpha, alpha);
}`;

function parseColor(str) {
  const m = str.match(/[\d.]+/g);
  if (!m) return [0, 0, 0];
  return m.slice(0, 3).map((v) => Number(v) / 255);
}

/** @param {HTMLCanvasElement} canvas  sized by CSS; its CSS `color` is the ripple's colour */
export function createRipple(canvas) {
  let gl = null;
  let prog = null;
  let uni = {};
  let failed = false;

  function initGL() {
    if (gl || failed) return gl;
    try {
      gl = canvas.getContext('webgl', { premultipliedAlpha: true, antialias: false, alpha: true });
    } catch {
      gl = null;
    }
    if (!gl) {
      failed = true;
      return null;
    }
    const sh = (type, src) => {
      const s = gl.createShader(type);
      gl.shaderSource(s, src);
      gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s));
      return s;
    };
    try {
      prog = gl.createProgram();
      gl.attachShader(prog, sh(gl.VERTEX_SHADER, VERT));
      gl.attachShader(prog, sh(gl.FRAGMENT_SHADER, FRAG));
      gl.linkProgram(prog);
      gl.useProgram(prog);
      const buf = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, buf);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
      const loc = gl.getAttribLocation(prog, 'p');
      gl.enableVertexAttribArray(loc);
      gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
      for (const n of ['u_res', 'u_t', 'u_dpr', 'u_color', 'u_live']) uni[n] = gl.getUniformLocation(prog, n);
    } catch {
      failed = true;
      gl = null;
    }
    canvas.addEventListener('webglcontextlost', (e) => {
      e.preventDefault();
      gl = null;
      failed = true; // the 2D fallback from now on
    });
    return gl;
  }

  function size() {
    const win = canvas.ownerDocument.defaultView || window;
    const dpr = Math.min(3, win.devicePixelRatio || 1);
    const w = Math.round(canvas.clientWidth * dpr);
    const hgt = Math.round(canvas.clientHeight * dpr);
    if (w && (canvas.width !== w || canvas.height !== hgt)) {
      canvas.width = w;
      canvas.height = hgt;
    }
    return { dpr, w, h: hgt, win };
  }

  function draw2d(ms, live, color, { dpr, w, h }) {
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.clearRect(0, 0, w, h);
    const [r, g, b] = color.map((c) => Math.round(c * 255));
    const cx = w / 2;
    const cy = h / 2;
    const R = Math.min(w, h) / 2;
    if (live) {
      const k = Math.min(1, ((ms / 1000) % 1) / 1.5);
      const rad = R * (0.18 + 0.8 * (1 - (1 - k) ** 3));
      ctx.strokeStyle = `rgba(${r},${g},${b},${(1 - k) ** 2})`;
      ctx.lineWidth = (2 + 6 * k) * dpr;
      ctx.beginPath();
      ctx.arc(cx, cy, rad, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.fillStyle = `rgb(${r},${g},${b})`;
    ctx.beginPath();
    ctx.arc(cx, cy, R * 0.15, 0, Math.PI * 2);
    ctx.fill();
  }

  /** Draws the frame for `ms` of elapsed stopwatch time. */
  function draw(ms) {
    const dims = size();
    if (!dims.w) return;
    const color = parseColor(dims.win.getComputedStyle(canvas).color);
    const live = ms > 0 ? 1 : 0;
    const g = initGL();
    if (!g) return draw2d(ms, live, color, dims);
    g.viewport(0, 0, dims.w, dims.h);
    g.clearColor(0, 0, 0, 0);
    g.clear(g.COLOR_BUFFER_BIT);
    g.uniform2f(uni.u_res, dims.w, dims.h);
    g.uniform1f(uni.u_t, (ms / 1000) % 3600);
    g.uniform1f(uni.u_dpr, dims.dpr);
    g.uniform3f(uni.u_color, ...color);
    g.uniform1f(uni.u_live, live);
    g.drawArrays(g.TRIANGLE_STRIP, 0, 4);
  }

  return { draw, usesWebGL: () => !!gl };
}
