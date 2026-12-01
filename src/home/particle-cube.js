// Hero: a large, dim elimograph Rubik's cube in the background (same 3×3 geometry as src/cube.js) and the name in
// front of it, both built from particles — dots, small diamonds, crosses and digits. The cube spins slowly and now
// and then twists a layer; its stickers carry a faint tint of the palette's face colours.
// Cursor (or finger): every particle has a screen offset with its own velocity — a spring pulls it home, damping
// slows it, so particles swing and settle with inertia. The cursor pushes mostly while it moves and drags particles
// a little along its path; the name reacts strongly, the background cube only slightly. A click sends a wave
// through the letters. Two draw calls; positions are static on the GPU, only the 2D offsets are updated on the CPU.
import * as THREE from 'three';
import { mulberry32 } from '../cube.js';

const GAP = 1.035; // distance between cubie centres, as in cube.js
const TILE = 0.84; // tile size, as in cube.js
const OFF = 0.4815; // tile offset from the cubie centre
const HALF_PI = Math.PI / 2;
const FACES = [[0, 1], [0, -1], [1, 1], [1, -1], [2, 1], [2, -1]]; // axis index, sign
const GLYPH = { dot: 0, diamond: 1, cross: 2, plus: 3, digit0: 4 }; // 4..13 = digits 0..9

const easeInOut = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
const easeOutExpo = (t) => (t >= 1 ? 1 : 1 - Math.pow(2, -10 * t));

// ---------- glyph atlas: 4×4 cells, white on transparent ----------
function makeAtlas() {
  const C = 64, c = document.createElement('canvas');
  c.width = c.height = C * 4;
  const g = c.getContext('2d');
  g.fillStyle = g.strokeStyle = '#fff';
  g.lineCap = 'square';
  const cell = (i, fn) => { g.save(); g.translate((i % 4) * C + C / 2, Math.floor(i / 4) * C + C / 2); fn(); g.restore(); };
  cell(GLYPH.dot, () => { g.beginPath(); g.arc(0, 0, C * 0.3, 0, Math.PI * 2); g.fill(); });
  cell(GLYPH.diamond, () => { const r = C * 0.36; g.beginPath(); g.moveTo(0, -r); g.lineTo(r, 0); g.lineTo(0, r); g.lineTo(-r, 0); g.closePath(); g.fill(); });
  cell(GLYPH.cross, () => { const r = C * 0.28; g.lineWidth = C * 0.11; g.beginPath(); g.moveTo(-r, -r); g.lineTo(r, r); g.moveTo(r, -r); g.lineTo(-r, r); g.stroke(); });
  cell(GLYPH.plus, () => { const r = C * 0.34; g.lineWidth = C * 0.1; g.beginPath(); g.moveTo(-r, 0); g.lineTo(r, 0); g.moveTo(0, -r); g.lineTo(0, r); g.stroke(); });
  g.font = `500 ${Math.round(C * 0.78)}px Mono, ui-monospace, monospace`;
  g.textAlign = 'center'; g.textBaseline = 'middle';
  for (let d = 0; d < 10; d++) cell(GLYPH.digit0 + d, () => g.fillText(String(d), 0, C * 0.04));
  const tex = new THREE.CanvasTexture(c);
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.flipY = false;
  return tex;
}

const vert = /* glsl */ `
  uniform float uTime, uPR, uIntro, uAxis, uLayer, uAngle;
  uniform vec2 uRes;
  uniform vec3 uFg; uniform float uFace, uDim, uExc;
  attribute vec3 aNormal, aScatter, aColor;
  attribute vec2 aOffset;   // screen-space push, CSS px
  attribute float aGlyph, aSize, aSeed, aTint, aFlick;
  varying float vGlyph, vAlpha, vTint, vExc;
  varying vec3 vCol;
  // rotate v about the twist axis (same sense as the CPU bake)
  vec3 rot(vec3 v, float c, float s) {
    if (uAxis < .5) return vec3(v.x, v.y * c - v.z * s, v.y * s + v.z * c);
    if (uAxis < 1.5) return vec3(v.x * c + v.z * s, v.y, -v.x * s + v.z * c);
    return vec3(v.x * c - v.y * s, v.x * s + v.y * c, v.z);
  }
  void main() {
    vec3 p0 = position, n = aNormal;
    if (uAngle != 0.) {
      float k = uAxis < .5 ? p0.x : uAxis < 1.5 ? p0.y : p0.z;
      if (abs(floor(k / ${GAP.toFixed(3)} + .5) - uLayer) < .1) {
        float c = cos(uAngle), s = sin(uAngle);
        p0 = rot(p0, c, s); n = rot(n, c, s);
      }
    }
    vec3 p = mix(aScatter, p0, uIntro);
    vec4 mv = modelViewMatrix * vec4(p, 1.);
    vec3 nv = normalize(normalMatrix * n);
    float facing = dot(nv, normalize(-mv.xyz));
    gl_Position = projectionMatrix * mv;
    gl_Position.xy += vec2(aOffset.x, -aOffset.y) * 2. / uRes * gl_Position.w;
    vExc = clamp(length(aOffset) / uExc, 0., 1.) * .7;
    // back of the cube is barely there, so the front reads as a clean 3×3
    float a = mix(.08, 1., smoothstep(-.05, .45, facing));
    a *= .84 + .16 * sin(uTime * (1.3 + aSeed * 2.) + aSeed * 40.);
    vCol = mix(uFg, aColor, uFace);
    vAlpha = mix(a * uDim, .9, vExc) * mix(.35, 1., uIntro);
    vTint = aTint;
    float g = aGlyph;
    if (aFlick > 0.) g = 4. + mod(g - 4. + floor(uTime * aFlick + aSeed * 10.), 10.);
    vGlyph = g;
    gl_PointSize = aSize * uPR * (1. + vExc * .3);
  }`;
// the name: particles live in screen space (CSS px of the hero), fly in from scattered spots, left to right
const nameVert = /* glsl */ `
  uniform float uTime, uPR, uExc, uT;
  uniform vec2 uRes; uniform vec3 uFg;
  attribute vec2 aOffset, aFrom;
  attribute float aGlyph, aSize, aSeed, aDelay, aFlick;
  varying float vGlyph, vAlpha, vTint, vExc;
  varying vec3 vCol;
  void main() {
    float t = clamp((uT - aDelay) / 1.4, 0., 1.);
    float e = t >= 1. ? 1. : 1. - pow(2., -10. * t);
    vec2 p = mix(aFrom, position.xy, e) + aOffset;
    gl_Position = vec4(p.x / uRes.x * 2. - 1., 1. - p.y / uRes.y * 2., 0., 1.);
    vExc = clamp(length(aOffset) / uExc, 0., 1.);
    float a = .92 + .08 * sin(uTime * (1.1 + aSeed * 1.6) + aSeed * 40.);
    vAlpha = mix(a, 1., vExc) * smoothstep(0., .3, t);
    vTint = (1. - e) * .9; // arrive in the accent, settle into white
    vCol = uFg;
    float g = aGlyph;
    if (aFlick > 0.) g = 4. + mod(g - 4. + floor(uTime * aFlick + aSeed * 10.), 10.);
    vGlyph = g;
    gl_PointSize = aSize * uPR * (1. + vExc * .4);
  }`;
const frag = /* glsl */ `
  uniform sampler2D uAtlas; uniform vec3 uAcc;
  varying float vGlyph, vAlpha, vTint, vExc;
  varying vec3 vCol;
  void main() {
    vec2 cell = vec2(mod(vGlyph, 4.), floor(vGlyph / 4.));
    float m = texture2D(uAtlas, (cell + gl_PointCoord) / 4.).a;
    if (m < .02) discard;
    vec3 col = mix(vCol, uAcc, max(vTint, vExc));
    gl_FragColor = vec4(col, m * vAlpha);
    #include <colorspace_fragment>
  }`;

const DEF_FACES = ['#FF4D8D', '#FF9F43', '#E4EAFF', '#A8F03C', '#2EC5FF', '#8B6CFF']; // ink: +x −x +y −y +z −z

// Physics per layer, in 60 fps frames: R — cursor zone (px), force — push at the centre (px/frame²),
// drag — how much of the cursor's own motion is passed on, spring — pull home, damp — velocity kept per frame.
const PHYS_NAME = { R: 90, force: 2.6, drag: 0.12, spring: 0.05, damp: 0.84 };
const PHYS_CUBE = { R: 130, force: 0.55, drag: 0.035, spring: 0.035, damp: 0.87 };

// cursor force on a particle at (dx, dy) from the pointer; `drive` is 0.3 at rest → 1 when the cursor moves
function cursorForce(dx, dy, d2, P, drive, pvx, pvy, out) {
  const d = Math.sqrt(d2) || 0.001, f = 1 - d / P.R, ff = f * f, s = P.force * ff * drive;
  out[0] = (dx / d) * s + pvx * ff * P.drag; out[1] = (dy / d) * s + pvy * ff * P.drag;
}
// one spring-damper step of particle i's offset; returns true while it is still away from home
function settle(off, vel, i2, fx, fy, P, k, dk) {
  let ox = off[i2], oy = off[i2 + 1], vx = vel[i2], vy = vel[i2 + 1];
  vx = (vx + (fx - ox * P.spring) * k) * dk; vy = (vy + (fy - oy * P.spring) * k) * dk;
  ox += vx * k; oy += vy * k;
  if (fx === 0 && fy === 0 && Math.abs(vx) + Math.abs(vy) < 0.01 && Math.abs(ox) + Math.abs(oy) < 0.05) ox = oy = vx = vy = 0;
  off[i2] = ox; off[i2 + 1] = oy; vel[i2] = vx; vel[i2 + 1] = vy;
  return ox !== 0 || oy !== 0;
}

export function createParticleCube(host, {
  fg = '#EEF0FF', acc = '#2EC5FF', bg = '#000000', faces = DEF_FACES, faceMix = 0.3,
  reducedMotion = false, isTouch = false,
  nameEl = null, // element whose text is redrawn in particles (the HTML text itself is made transparent by CSS)
  fit = null, // (w, h) => ({ top, bottom }): band of the hero the cube's silhouette fills, in px (may overflow)
  widthFill = 0.9, // share of the width the silhouette may take (>1 = wider than the screen), or (w, h) => share
  dim = 0.5, // cube brightness: it is a background
} = {}) {
  const canvas = document.createElement('canvas');
  canvas.className = 'pcube';
  canvas.setAttribute('aria-hidden', 'true');
  host.prepend(canvas);
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, alpha: false, powerPreference: 'default' });
  const maxPR = Math.min(window.devicePixelRatio || 1, 1.5);
  let pr = maxPR;
  renderer.setPixelRatio(pr);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.setClearColor(bg, 1);
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(26, 1, 0.1, 200);
  const root = new THREE.Group(); // pitch
  const spin = new THREE.Group(); // yaw
  scene.add(root); root.add(spin);

  // ---------- particles ----------
  const rand = mulberry32(2026);
  const rimStep = isTouch ? 0.092 : 0.066; // spacing of dots along each tile's outline
  const inner = isTouch ? 34 : 58; // scattered glyphs inside each tile
  const rimSize = isTouch ? 3.3 : 3.5;
  const P = [], N = [], S = [], G = [], Z = [], SEED = [], T = [], F = [], COL = [];
  const faceCol = faces.map((hex) => new THREE.Color(hex)); // linear, like the uniforms
  let sticker = faceCol[0];
  const push = (pos, nrm, glyph, size, tint = 0, flick = 0) => {
    P.push(...pos); N.push(...nrm); G.push(glyph); Z.push(size); SEED.push(rand()); T.push(tint); F.push(flick);
    COL.push(sticker.r, sticker.g, sticker.b);
    // intro: every particle starts further out along its own direction and flies in
    const k = 2.2 + rand() * 2.4, j = () => (rand() - 0.5) * 1.6;
    S.push(pos[0] * k + j(), pos[1] * k + j(), pos[2] * k + j());
  };
  const h = TILE / 2;
  for (let x = -1; x <= 1; x++) for (let y = -1; y <= 1; y++) for (let z = -1; z <= 1; z++) {
    const c = [x, y, z];
    FACES.forEach(([ax, s], fi) => {
      if (c[ax] !== s) return;
      sticker = faceCol[fi];
      const u = (ax + 1) % 3, v = (ax + 2) % 3; // in-plane axes
      const nrm = [0, 0, 0]; nrm[ax] = s;
      const at = (a, b, lift = 0) => { const p = [c[0] * GAP, c[1] * GAP, c[2] * GAP]; p[ax] += s * (OFF + lift); p[u] += a; p[v] += b; return p; };
      // outline
      const per = Math.round(TILE / rimStep);
      for (let i = 0; i < per; i++) {
        const t = -h + (i + 0.5) * (TILE / per);
        push(at(t, -h), nrm, GLYPH.dot, rimSize); push(at(t, h), nrm, GLYPH.dot, rimSize);
        push(at(-h, t), nrm, GLYPH.dot, rimSize); push(at(h, t), nrm, GLYPH.dot, rimSize);
      }
      // corners
      for (const [a, b] of [[-h, -h], [h, -h], [-h, h], [h, h]]) push(at(a, b), nrm, GLYPH.plus, 7);
      // inside: mostly dots, some diamonds, crosses and digits
      for (let i = 0; i < inner; i++) {
        const a = (rand() - 0.5) * (TILE - 0.12), b = (rand() - 0.5) * (TILE - 0.12), r = rand();
        const tint = rand() < 0.07 ? 1 : 0;
        if (r < 0.6) push(at(a, b), nrm, GLYPH.dot, 2.3 + rand() * 1.6, tint);
        else if (r < 0.74) push(at(a, b), nrm, GLYPH.diamond, 4.5 + rand() * 1.5, tint);
        else if (r < 0.87) push(at(a, b), nrm, GLYPH.cross, 4.5 + rand() * 1.5, tint);
        else push(at(a, b), nrm, GLYPH.digit0 + Math.floor(rand() * 10), 8 + rand() * 2, tint, rand() < 0.35 ? 0.6 + rand() * 1.8 : 0);
      }
    });
  }
  const count = G.length;
  // shuffle so that any prefix (drawRange) is an even subset of the cube
  const order = [...Array(count).keys()];
  const orand = mulberry32(7);
  for (let i = count - 1; i > 0; i--) { const j = Math.floor(orand() * (i + 1)); [order[i], order[j]] = [order[j], order[i]]; }
  const pick = (src, w) => { const out = new Float32Array(count * w); order.forEach((o, i) => { for (let k = 0; k < w; k++) out[i * w + k] = src[o * w + k]; }); return out; };
  const pos = pick(P, 3), nor = pick(N, 3), sca = pick(S, 3);
  const off = new Float32Array(count * 2), vel = new Float32Array(count * 2);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('aNormal', new THREE.BufferAttribute(nor, 3));
  geo.setAttribute('aScatter', new THREE.BufferAttribute(sca, 3));
  geo.setAttribute('aColor', new THREE.BufferAttribute(pick(COL, 3), 3));
  geo.setAttribute('aGlyph', new THREE.BufferAttribute(pick(G, 1), 1));
  geo.setAttribute('aSize', new THREE.BufferAttribute(pick(Z, 1), 1));
  geo.setAttribute('aSeed', new THREE.BufferAttribute(pick(SEED, 1), 1));
  geo.setAttribute('aTint', new THREE.BufferAttribute(pick(T, 1), 1));
  geo.setAttribute('aFlick', new THREE.BufferAttribute(pick(F, 1), 1));
  const offAttr = new THREE.BufferAttribute(off, 2).setUsage(THREE.DynamicDrawUsage);
  geo.setAttribute('aOffset', offAttr);
  geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 12);

  const uniforms = {
    uAtlas: { value: makeAtlas() }, uFg: { value: new THREE.Color(fg) }, uAcc: { value: new THREE.Color(acc) }, uFace: { value: faceMix },
    uTime: { value: 0 }, uPR: { value: pr }, uIntro: { value: reducedMotion ? 1 : 0 }, uDim: { value: dim }, uExc: { value: 70 },
    uRes: { value: new THREE.Vector2(1, 1) }, uAxis: { value: 0 }, uLayer: { value: 0 }, uAngle: { value: 0 },
  };
  const mat = new THREE.ShaderMaterial({ vertexShader: vert, fragmentShader: frag, uniforms, transparent: true, depthWrite: false, depthTest: false });
  const points = new THREE.Points(geo, mat);
  points.frustumCulled = false;
  spin.add(points);

  // ---------- state ----------
  const st = {
    yaw: -0.72, pitch: 0.42, time: 0, intro: reducedMotion ? 1 : 0, w: 1, h: 1, visible: true, running: false,
    cx: -1e5, cy: -1e5, active: false, fresh: true, // pointer in canvas px
    lx: 0, ly: 0, pvx: 0, pvy: 0, drive: 0.3, ripples: [], // pointer velocity (px/frame), click waves
    twist: null, nextTwist: 3.2, drawCount: count,
  };
  const trand = mulberry32(11);

  // ---------- layer twists: animated in the shader, then the exact 90° is baked into the buffers ----------
  // For every axis the shader rotates the plane (a, b) = ((axis+1)%3, (axis+2)%3): a' = a c - b s, b' = a s + b c.
  // At ±90° that is an exact swap, so positions never drift however many twists happen.
  function bake(axis, layer, q) {
    const a = (axis + 1) % 3, b = (axis + 2) % 3;
    for (let i = 0; i < count; i++) {
      if (Math.abs(Math.round(pos[i * 3 + axis] / GAP) - layer) > 0.1) continue;
      for (const buf of [nor, pos]) {
        const A = buf[i * 3 + a], B = buf[i * 3 + b];
        if (q > 0) { buf[i * 3 + a] = -B; buf[i * 3 + b] = A; } else { buf[i * 3 + a] = B; buf[i * 3 + b] = -A; }
      }
    }
    geo.attributes.position.needsUpdate = true;
    geo.attributes.aNormal.needsUpdate = true;
  }

  // CPU copy of the shader twist, for the pointer test
  const tw = { axis: 0, layer: 0, c: 1, s: 0, on: false };
  function twisted(i, out) {
    let x = pos[i * 3], y = pos[i * 3 + 1], z = pos[i * 3 + 2];
    if (tw.on) {
      const v = [x, y, z];
      if (Math.abs(Math.round(v[tw.axis] / GAP) - tw.layer) < 0.1) {
        const a = (tw.axis + 1) % 3, b = (tw.axis + 2) % 3, A = v[a], B = v[b];
        v[a] = A * tw.c - B * tw.s; v[b] = A * tw.s + B * tw.c;
      }
      [x, y, z] = v;
    }
    if (st.intro < 1) {
      const t = st.intro;
      x = sca[i * 3] + (x - sca[i * 3]) * t; y = sca[i * 3 + 1] + (y - sca[i * 3 + 1]) * t; z = sca[i * 3 + 2] + (z - sca[i * 3 + 2]) * t;
    }
    out[0] = x; out[1] = y; out[2] = z;
  }

  // ---------- pointer / touch (page keeps scrolling: listeners are passive, nothing is prevented) ----------
  const setPoint = (x, y) => { const r = canvas.getBoundingClientRect(); st.cx = x - r.left; st.cy = y - r.top; if (!st.active) st.fresh = true; st.active = true; };
  const clear = () => { st.active = false; };
  host.addEventListener('pointermove', (e) => { if (e.pointerType === 'mouse' || e.pointerType === 'pen') setPoint(e.clientX, e.clientY); }, { passive: true });
  host.addEventListener('pointerleave', (e) => { if (e.pointerType === 'mouse' || e.pointerType === 'pen') clear(); });
  host.addEventListener('touchstart', (e) => { const t = e.touches[0]; if (t) setPoint(t.clientX, t.clientY); }, { passive: true });
  host.addEventListener('touchmove', (e) => { const t = e.touches[0]; if (t) setPoint(t.clientX, t.clientY); }, { passive: true });
  host.addEventListener('touchend', (e) => { if (!e.touches.length) clear(); }, { passive: true });
  host.addEventListener('touchcancel', clear, { passive: true });
  // a click (or a tap that did not scroll) sends a wave through the letters
  host.addEventListener('click', (e) => {
    if (reducedMotion || e.target.closest('a, button')) return;
    const r = canvas.getBoundingClientRect();
    st.ripples.push({ x: e.clientX - r.left, y: e.clientY - r.top, t: 0 });
  });

  // ---------- size ----------
  function resize() {
    const w = Math.max(1, host.clientWidth), hh = Math.max(1, host.clientHeight);
    st.w = w; st.h = hh;
    renderer.setSize(w, hh, false);
    camera.aspect = w / hh;
    // fit: the cube's silhouette is ~5.6 units across; it goes into the free band under the name
    const box = fit ? fit(w, hh) : { top: 0, bottom: hh };
    const avail = Math.max(160, box.bottom - box.top);
    const need = 5.1, tan = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
    const wf = typeof widthFill === "function" ? widthFill(w, hh) : widthFill;
    const visH = Math.max((need * hh) / avail, need / wf / camera.aspect);
    camera.position.set(0, 0, visH / (2 * tan));
    camera.setViewOffset(w, hh, 0, -((box.top + box.bottom) / 2 - hh / 2), w, hh); // shift the picture down to the band
    camera.updateProjectionMatrix();
    uniforms.uRes.value.set(w, hh);
    if (nameEl) { clearTimeout(st.nameT); st.nameT = setTimeout(buildName, name ? 120 : 0); }
  }

  // ---------- the name in particles ----------
  // The HTML heading keeps its layout (transparent text); every character is redrawn on a 2D canvas at the exact
  // spot the browser put it, then sampled on a staggered grid.
  let name = null;
  const nameU = { uAtlas: uniforms.uAtlas, uFg: uniforms.uFg, uAcc: uniforms.uAcc, uTime: uniforms.uTime, uPR: uniforms.uPR, uRes: uniforms.uRes, uExc: { value: 34 }, uT: { value: reducedMotion ? 99 : 0 } };
  const nameMat = new THREE.ShaderMaterial({ vertexShader: nameVert, fragmentShader: frag, uniforms: nameU, transparent: true, depthWrite: false, depthTest: false });
  function buildName() {
    const span = nameEl.querySelector('span') || nameEl;
    const node = [...span.childNodes].find((n) => n.nodeType === 3);
    const txt = node ? node.textContent : '';
    if (!txt.trim()) return;
    const hr = host.getBoundingClientRect(), br = span.getBoundingClientRect(), cs = getComputedStyle(span);
    const fs = parseFloat(cs.fontSize), pad = Math.ceil(fs * 0.2);
    const W = Math.ceil(br.width + pad * 2), H = Math.ceil(br.height + pad * 2);
    const c = document.createElement('canvas'); c.width = W; c.height = H;
    const g = c.getContext('2d', { willReadFrequently: true });
    g.font = `${cs.fontWeight} ${fs}px ${cs.fontFamily}`; g.fillStyle = '#fff'; g.textBaseline = 'alphabetic';
    const m = g.measureText('Hg'), fA = m.fontBoundingBoxAscent, fD = m.fontBoundingBoxDescent;
    const range = document.createRange();
    for (let i = 0; i < txt.length; i++) {
      if (!txt[i].trim()) continue;
      range.setStart(node, i); range.setEnd(node, i + 1);
      const r = range.getBoundingClientRect();
      g.fillText(txt[i], r.left - br.left + pad, r.top + (r.height - fA - fD) / 2 + fA - br.top + pad);
    }
    const data = g.getImageData(0, 0, W, H).data;
    const ox = br.left - hr.left - pad, oy = br.top - hr.top - pad;
    let step = Math.min(5, Math.max(2.6, fs / 40)), pts;
    for (;;) { // staggered grid; coarser if it would be too many
      pts = [];
      const rowH = step * 0.866;
      for (let y = step / 2, row = 0; y < H; y += rowH, row++)
        for (let x = (row % 2 ? step : step / 2); x < W; x += step) if (data[((y | 0) * W + (x | 0)) * 4 + 3] > 140) pts.push(x, y);
      if (pts.length / 2 <= (isTouch ? 3200 : 6500)) break;
      step *= 1.12;
    }
    const n = pts.length / 2, rnd = mulberry32(404);
    const pos = new Float32Array(n * 3), from = new Float32Array(n * 2), gl = new Float32Array(n), sz = new Float32Array(n);
    const seed = new Float32Array(n), del = new Float32Array(n), fl = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      const x = ox + pts[i * 2], y = oy + pts[i * 2 + 1], r = rnd();
      pos[i * 3] = x; pos[i * 3 + 1] = y;
      const a = rnd() * Math.PI * 2, d = 80 + rnd() * 360;
      from[i * 2] = x + Math.cos(a) * d; from[i * 2 + 1] = y + Math.sin(a) * d * 0.7;
      // a clean dot matrix (dots ~0.75 of the step, no overlap); a few cells hold the cube's other glyphs
      if (r < 0.95) { gl[i] = GLYPH.dot; sz[i] = step * 1.25; }
      else if (r < 0.967) { gl[i] = GLYPH.plus; sz[i] = step * 1.2; }
      else if (r < 0.984) { gl[i] = GLYPH.cross; sz[i] = step * 1.15; }
      else { gl[i] = GLYPH.digit0 + Math.floor(rnd() * 10); sz[i] = step * 1.6; fl[i] = rnd() < 0.4 ? 0.6 + rnd() * 1.6 : 0; }
      seed[i] = rnd(); del[i] = 0.15 + (pts[i * 2] / W) * 0.45 + rnd() * 0.25;
    }
    const geo2 = new THREE.BufferGeometry();
    geo2.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo2.setAttribute('aFrom', new THREE.BufferAttribute(from, 2));
    geo2.setAttribute('aGlyph', new THREE.BufferAttribute(gl, 1));
    geo2.setAttribute('aSize', new THREE.BufferAttribute(sz, 1));
    geo2.setAttribute('aSeed', new THREE.BufferAttribute(seed, 1));
    geo2.setAttribute('aDelay', new THREE.BufferAttribute(del, 1));
    geo2.setAttribute('aFlick', new THREE.BufferAttribute(fl, 1));
    const off2 = new Float32Array(n * 2), attr = new THREE.BufferAttribute(off2, 2).setUsage(THREE.DynamicDrawUsage);
    geo2.setAttribute('aOffset', attr);
    geo2.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e5);
    if (name) { scene.remove(name.points); name.points.geometry.dispose(); }
    const pts3 = new THREE.Points(geo2, nameMat);
    pts3.frustumCulled = false; pts3.renderOrder = 1;
    scene.add(pts3);
    name = { points: pts3, n, pos, off: off2, vel: new Float32Array(n * 2), attr, moving: false, box: [ox, oy, ox + W, oy + H] };
  }
  function stepName(dt, k) {
    nameU.uT.value += dt;
    const { n, pos, off, vel, box } = name, P = PHYS_NAME, cx = st.cx, cy = st.cy, R2 = P.R * P.R;
    const act = st.active && cx > box[0] - P.R && cx < box[2] + P.R && cy > box[1] - P.R && cy < box[3] + P.R;
    for (const r of st.ripples) r.t += dt;
    st.ripples = st.ripples.filter((r) => r.t < 1.3);
    const waves = st.ripples.length > 0;
    if (!act && !waves && !name.moving) return;
    const dkN = Math.pow(P.damp, k);
    let moving = false;
    for (let i = 0; i < n; i++) {
      const i2 = i * 2, px = pos[i * 3], py = pos[i * 3 + 1];
      let fx = 0, fy = 0;
      if (act) {
        const dx = px - cx, dy = py - cy, d2 = dx * dx + dy * dy;
        if (d2 < R2) { cursorForce(dx, dy, d2, P, st.drive, st.pvx, st.pvy, tgt); fx = tgt[0]; fy = tgt[1]; }
      }
      if (waves) for (const r of st.ripples) { // a ring 700 px/s wide 36 px, fading out
        const dx = px - r.x, dy = py - r.y, d = Math.sqrt(dx * dx + dy * dy) || 1, band = Math.abs(d - r.t * 700);
        if (band < 36) { const s = 5 * (1 - band / 36) * (1 - r.t / 1.3); fx += (dx / d) * s; fy += (dy / d) * s; }
      }
      if (fx === 0 && fy === 0 && off[i2] === 0 && off[i2 + 1] === 0 && vel[i2] === 0 && vel[i2 + 1] === 0) continue;
      if (settle(off, vel, i2, fx, fy, P, k, dkN) || fx !== 0 || fy !== 0) moving = true;
    }
    if (moving || name.moving) name.attr.needsUpdate = true;
    name.moving = moving || waves;
  }

  // ---------- adaptive quality: fewer particles / pixels if frames are slow ----------
  const perf = { acc: 0, n: 0, cool: 0 };
  function adapt(dt) {
    perf.acc += dt; perf.n++;
    if (perf.n < 45) return;
    const avg = perf.acc / perf.n; perf.acc = 0; perf.n = 0;
    if (perf.cool-- > 0) return;
    if (avg > 1 / 50) {
      if (pr > 1) { pr = Math.max(1, pr - 0.25); renderer.setPixelRatio(pr); uniforms.uPR.value = pr; resize(); }
      else if (st.drawCount > count * 0.45) { st.drawCount = Math.floor(st.drawCount * 0.8); geo.setDrawRange(0, st.drawCount); }
      perf.cool = 2;
    }
  }

  // ---------- frame ----------
  const M = new THREE.Matrix4(), tmp = [0, 0, 0], tgt = [0, 0];
  let last = performance.now(), raf = 0;
  function frame(now) {
    const dt = Math.min(0.05, (now - last) / 1000); last = now;
    st.time += dt;
    uniforms.uTime.value = st.time;
    if (st.intro < 1) { st.intro = Math.min(1, st.time / 1.6); uniforms.uIntro.value = easeOutExpo(st.intro); }

    // slow spin + a gentle breathing tilt
    if (!reducedMotion) st.yaw += dt * 0.16;
    spin.rotation.y = st.yaw;
    root.rotation.x = st.pitch + (reducedMotion ? 0 : Math.sin(st.time * 0.23) * 0.06);

    // idle layer twist every few seconds
    if (!reducedMotion) {
      if (!st.twist && st.time > st.nextTwist) {
        st.twist = { axis: Math.floor(trand() * 3), layer: Math.floor(trand() * 3) - 1, q: trand() < 0.5 ? -1 : 1, t: 0, dur: 1.15 };
        uniforms.uAxis.value = st.twist.axis; uniforms.uLayer.value = st.twist.layer;
      }
      if (st.twist) {
        const T = st.twist; T.t = Math.min(1, T.t + dt / T.dur);
        const ang = easeInOut(T.t) * HALF_PI * T.q;
        Object.assign(tw, { on: true, axis: T.axis, layer: T.layer, c: Math.cos(ang), s: Math.sin(ang) });
        uniforms.uAngle.value = ang;
        if (T.t >= 1) {
          bake(T.axis, T.layer, T.q);
          uniforms.uAngle.value = 0; tw.on = false; st.twist = null; st.nextTwist = st.time + 3.6 + trand() * 2.4;
        }
      }
    }

    // pointer velocity (px per 60 fps frame) and how hard it drives the push: soft while resting, full when moving
    const k = Math.min(3, dt * 60);
    if (st.active) {
      if (st.fresh) { st.lx = st.cx; st.ly = st.cy; st.fresh = false; }
      const ivx = (st.cx - st.lx) / Math.max(k, 0.5), ivy = (st.cy - st.ly) / Math.max(k, 0.5);
      st.pvx += (ivx - st.pvx) * 0.35; st.pvy += (ivy - st.pvy) * 0.35;
      st.lx = st.cx; st.ly = st.cy;
    } else { st.pvx *= 0.8; st.pvy *= 0.8; }
    st.drive = 0.3 + 0.7 * Math.min(1, Math.hypot(st.pvx, st.pvy) / 10);

    // cube: project each particle near the pointer, then one spring-damper step for everything that is away from home
    scene.updateMatrixWorld();
    M.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse).multiply(points.matrixWorld);
    const e = M.elements, hw = st.w / 2, hh = st.h / 2, n = st.drawCount, P = PHYS_CUBE;
    const cx = st.cx, cy = st.cy, act = st.active, R2 = P.R * P.R, dkC = Math.pow(P.damp, k);
    let moving = false;
    if (act || st.wasMoving) {
      for (let i = 0; i < n; i++) {
        const i2 = i * 2;
        let fx = 0, fy = 0;
        if (act) {
          twisted(i, tmp);
          const x = tmp[0], y = tmp[1], z = tmp[2];
          const w = e[3] * x + e[7] * y + e[11] * z + e[15];
          const sx = ((e[0] * x + e[4] * y + e[8] * z + e[12]) / w + 1) * hw;
          const sy = (1 - (e[1] * x + e[5] * y + e[9] * z + e[13]) / w) * hh;
          const dx = sx - cx, dy = sy - cy, d2 = dx * dx + dy * dy;
          if (d2 < R2) { cursorForce(dx, dy, d2, P, st.drive, st.pvx, st.pvy, tgt); fx = tgt[0]; fy = tgt[1]; }
        }
        if (fx === 0 && fy === 0 && off[i2] === 0 && off[i2 + 1] === 0 && vel[i2] === 0 && vel[i2 + 1] === 0) continue;
        if (settle(off, vel, i2, fx, fy, P, k, dkC) || fx !== 0 || fy !== 0) moving = true;
      }
    }
    if (moving || st.wasMoving) offAttr.needsUpdate = true;
    st.wasMoving = moving;
    if (name) stepName(dt, k);

    renderer.render(scene, camera);
    adapt(dt);
  }
  const loop = (t) => { frame(t); raf = requestAnimationFrame(loop); };
  const start = () => { if (st.running) return; st.running = true; last = performance.now(); raf = requestAnimationFrame(loop); };
  const stop = () => { st.running = false; cancelAnimationFrame(raf); };
  const sync = () => (st.visible && !document.hidden ? start() : stop());
  new IntersectionObserver(([en]) => { st.visible = en.isIntersecting; sync(); }, { threshold: 0 }).observe(host);
  document.addEventListener('visibilitychange', sync);
  new ResizeObserver(resize).observe(host);
  resize();
  sync();

  return {
    canvas, count,
    get nameCount() { return name ? name.n : 0; },
    get drawCount() { return st.drawCount; },
    get pixelRatio() { return pr; },
    poke(x, y) { setPoint(x, y); }, release: clear,
  };
}
