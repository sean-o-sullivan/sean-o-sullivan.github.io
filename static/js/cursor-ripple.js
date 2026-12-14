// Shared fluid wake for the homepage and portfolio pages.
//
// The mouse, or a finger sliding across a touch screen, is a moving obstacle
// in a low-resolution incompressible flow with a free surface
// (fluid-field.js). The water is shown in two independent layers:
//
// 1. The page beneath. Chromium can run an SVG filter as a backdrop-filter,
//    so the real rendered page is displaced by a map built from the field
//    (feFlood blocks -> feGaussianBlur -> feDisplacementMap). No capture,
//    no readback and no bitmap encoding: the map is a few hundred filter
//    attributes. Safari ignores SVG backdrop filters and Firefox parses but
//    does not draw them, so those browsers get no page layer (a blur clipped
//    to the field read as a smudged disc, not refraction).
// 2. Surface light. A WebGL2 canvas draws small specular glints, split into
//    a spectrum, wherever the slope of the solver's free surface (dimples in
//    eddy cores, a bump ahead of the stick, and the waves they radiate)
//    would mirror a light into view. Without WebGL2 this layer is absent.
//
// On a touch screen a tap never stirs: a finger has to slide clearly before
// the water moves, so tapping into a writeup changes nothing on the page.
// The finger's water stays on the glass while the page scrolls beneath it,
// and its wake is a scale model of the mouse's: the solver sees the stroke
// at its true speed over a larger area, and the result is drawn smaller, to
// suit a phone. A mouse's water rides on the page, at full size.
//
// Everything is pointer-transparent and aria-hidden. The loop stops as soon
// as the water is still.
(() => {
  'use strict';

  const Field = globalThis.FluidField;
  if (!Field || typeof matchMedia !== 'function' || typeof document === 'undefined') return;

  const NS = 'http://www.w3.org/2000/svg';
  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
  const supports = (property, value) => {
    try { return CSS.supports(property, value); } catch (error) { return false; }
  };
  const backdrop = supports('backdrop-filter', 'blur(1px)') ||
    supports('-webkit-backdrop-filter', 'blur(1px)');
  const brands = (typeof navigator !== 'undefined' && navigator.userAgentData &&
    navigator.userAgentData.brands) || [];
  // Firefox reports url() as supported in backdrop-filter but renders
  // nothing, so feature detection alone cannot be trusted here.
  const refracts = backdrop && brands.some(b => b.brand === 'Chromium') &&
    supports('backdrop-filter', 'url(#a)');

  const LIFTED = 'a, button, input, select, textarea, label, summary, video, audio, iframe, ' +
    '[contenteditable], .image-lightbox';
  const STROKE_GAP = 110;       // ms without movement lifts the stick
  const MAX_POINTS = 64;        // pointer samples consumed per frame
  const MAX_FLOODS = 420;       // displacement blocks per frame
  const DISPLACE_MAX = 7;       // px
  // Dispersion of the page (Chromium): red bends least, blue most.
  const SPECTRUM = [0.8, 1, 1.2];
  const FLOW_DRAG = 0.075;      // content offset (px) per (px/s)^0.6 of current
  const REFRACTION = 2.25;      // px offset per unit surface slope
  const FLOW_RESPONSE = 0.045;   // s; keep slow, pixel-quantised movement continuous
  const BLUR_RELEASE = 0.24;     // s; clear the text before the current settles
  // Touch screens.
  const TOUCH_SLOP = 10;        // px a finger slides before it stirs; a tap moves less
  const TOUCH_GAP = 250;        // ms; touch samples thin out while the page scrolls
  const TOUCH_SPAN = 650;       // px; a short screen side this long draws at full size
  const TOUCH_UNIT_MIN = 0.55;  // smallest drawing scale (CSS px per solver px)
  // A finger's glints follow the surface through this time constant, so on a
  // phone they glide instead of flickering. The water itself is the mouse's.
  const TOUCH_GLINT_TIME = 0.1; // s
  const TOUCH_LIFTED = 'input, select, textarea, video, audio, iframe, [contenteditable], ' +
    '.image-lightbox';

  const clamp = (value, min, max) => value < min ? min : value > max ? max : value;
  const smooth = t => t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t);

  let enabled = false;
  let field = null;
  let size = { w: 0, h: 0 };    // viewport, CSS px
  let mode = 'mouse';           // input of the current water: 'mouse' or 'touch'
  let unit = 1;                 // CSS px per solver px (1 for the mouse)
  let touch = null;             // the finger being followed
  let raf = 0;
  let lastNow = 0;
  let blurIdle = 0;
  let scroll = { x: 0, y: 0 };
  let last = null;              // last pointer sample in the current stroke
  const pending = [];
  let layers = null;            // created on first stroke

  const theme = () => document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light';
  // A phone's visible height changes as its toolbars slide away; a fixed
  // layer follows the visible height, so touch water does too.
  const viewport = () => ({
    w: Math.max(1, document.documentElement.clientWidth || window.innerWidth || 1),
    h: Math.max(1, (mode === 'touch' && window.innerHeight) ||
      document.documentElement.clientHeight || window.innerHeight || 1)
  });
  const unitFor = view => mode === 'touch' ?
    clamp(Math.min(view.w, view.h) / TOUCH_SPAN, TOUCH_UNIT_MIN, 1) : 1;

  // Page offsets on the solver grid, shared by layers. The surface height
  // itself (px) is the solver's free surface: dimples in eddy cores, a bump
  // ahead of the stick, and the waves they radiate.
  let surface = null;
  const shape = (f, dt) => {
    const { nx, ny, h, out } = f;
    const cells = nx * ny;
    if (!surface || surface.offset.length !== cells * 3) {
      surface = {
        height: out.surface,
        offset: new Float32Array(cells * 3),
        lit: new Float32Array(cells),
        calm: new Float32Array(cells).fill(Infinity),
        owner: new Int32Array(cells).fill(-1)
      };
    }
    surface.height = out.surface;
    const { height, offset } = surface;
    const elapsed = clamp(dt, 1 / 240, 1 / 30);
    const flowBlend = 1 - Math.exp(-elapsed / FLOW_RESPONSE);
    const edgeStill = mode === 'touch' ? 4 : 0;   // cells
    const u = out.u, v = out.v, curl = out.curl;
    const inv = 0.5 / h;
    for (let j = 0; j < ny; j++) {
      const jm = j > 0 ? j - 1 : 0, jp = j < ny - 1 ? j + 1 : ny - 1;
      for (let i = 0; i < nx; i++) {
        const im = i > 0 ? i - 1 : 0, ip = i < nx - 1 ? i + 1 : nx - 1;
        const c = j * nx + i;
        // Refraction through the surface slope, plus a drag term so the page
        // appears carried a little by the current.
        const gx = (height[j * nx + ip] - height[j * nx + im]) * inv;
        const gy = (height[jp * nx + i] - height[jm * nx + i]) * inv;
        // Sub-linear in speed so a slow stroke is still visible and a fast
        // sweep does not tear the text apart. Current in CSS px/s.
        const cu = u[c] * unit, cv = v[c] * unit;
        const speed = Math.sqrt(cu * cu + cv * cv);
        // Below ~10 px/s the water is treated as still (no far-field drift).
        const drag = speed > 1e-3 ?
          FLOW_DRAG * Math.pow(speed, 0.6) / speed * smooth((speed - 6) / 30) : 0;
        // Refraction scales with the drawing, like the waves that cause it.
        let dx = drag * cu + REFRACTION * unit * gx;
        let dy = drag * cv + REFRACTION * unit * gy;
        const m = Math.sqrt(dx * dx + dy * dy);
        if (m > 1e-6) {
          const k = DISPLACE_MAX * Math.tanh(m / DISPLACE_MAX) / m;
          dx *= k; dy *= k;
        }
        // Fade at the viewport edge so nothing is sampled from outside it. A
        // finger's wake reaches the edge of a narrow screen often, so its
        // outermost block is kept still (otherwise the blurred map still
        // bends the edge pixels and they show a thin coloured line).
        const edge = smooth((Math.min(i + 0.5, nx - i - 0.5, j + 0.5, ny - j - 0.5) - edgeStill) / 2);
        offset[c * 3] += flowBlend * (dx * edge - offset[c * 3]);
        offset[c * 3 + 1] += flowBlend * (dy * edge - offset[c * 3 + 1]);
        // Softening hides whole-pixel steps in the displaced image and adds
        // a little turbidity where the water is rotating.
        const soft = Math.max(smooth(m / 0.9), smooth((Math.abs(curl[c]) - 4) / 26)) * edge;
        offset[c * 3 + 2] += flowBlend * (soft - offset[c * 3 + 2]);
      }
    }
    return surface;
  };

  // Per-cell visibility of the soft blur. Each cell belongs to the stroke
  // that last lit it, and each stroke fades on its own clock, so a new
  // stroke never relights or freezes an older wake that is still moving.
  // Water that has been still for a while joins the current stroke; so does
  // water the stick passes near. (Eddy cores pass through zero
  // displacement, hence the calm time and the turbidity test.)
  const STILL = 0.3;            // px of displacement treated as still water
  const CALM = 0.3;             // s still before water counts as fresh
  const NEAR = 3;               // cells around the stick that a stroke relights
  let clock = 0;                // s, advanced per frame
  let stroke = 0;               // current stroke id
  const strokeLast = new Map(); // stroke id -> clock at its last pointer sample
  const strokeGain = id => {
    const last = strokeLast.get(id);
    if (last === undefined) return 0;
    return Math.exp(-Math.max(0, clock - last - STROKE_GAP / 1000) / BLUR_RELEASE);
  };
  const latch = (f, water, strokes, dt) => {
    const { nx, ny, h } = f;
    const { offset: d, lit, calm, owner } = water;
    for (let c = 0; c < lit.length; c++) {
      const m = Math.sqrt(d[c * 3] * d[c * 3] + d[c * 3 + 1] * d[c * 3 + 1]);
      // Still means neither displaced nor rotating (the soft channel also
      // carries turbidity from eddy cores, which barely move the page).
      calm[c] = m < STILL && d[c * 3 + 2] < 0.05 ? calm[c] + dt : 0;
      if (calm[c] >= CALM) owner[c] = stroke;
    }
    for (const s of strokes) {
      for (let e = 0; e < 4; e += 2) {
        const ci = Math.floor(s[e] / h), cj = Math.floor(s[e + 1] / h);
        for (let j = Math.max(0, cj - NEAR); j <= Math.min(ny - 1, cj + NEAR); j++) {
          for (let i = Math.max(0, ci - NEAR); i <= Math.min(nx - 1, ci + NEAR); i++) {
            if ((i - ci) * (i - ci) + (j - cj) * (j - cj) <= NEAR * NEAR) owner[j * nx + i] = stroke;
          }
        }
      }
    }
    const gains = new Map();
    for (let c = 0; c < lit.length; c++) {
      const id = owner[c];
      let g = gains.get(id);
      if (g === undefined) { g = strokeGain(id); gains.set(id, g); }
      lit[c] = g;
    }
    // Forget strokes that have fully faded.
    for (const [id, last] of strokeLast) {
      if (id !== stroke && clock - last > STROKE_GAP / 1000 + 8 * BLUR_RELEASE) strokeLast.delete(id);
    }
  };

  // --- Layer 1a: SVG displacement of the page (Chromium) -------------------
  const createRefraction = () => {
    const svg = document.createElementNS(NS, 'svg');
    svg.setAttribute('class', 'cursor-wake__defs');
    svg.setAttribute('aria-hidden', 'true');
    svg.setAttribute('focusable', 'false');
    svg.setAttribute('width', '0');
    svg.setAttribute('height', '0');
    const filter = document.createElementNS(NS, 'filter');
    filter.setAttribute('id', 'cursor-wake-refraction');
    filter.setAttribute('filterUnits', 'userSpaceOnUse');
    filter.setAttribute('primitiveUnits', 'userSpaceOnUse');
    filter.setAttribute('color-interpolation-filters', 'sRGB');
    const el = (name, attrs, parent = filter) => {
      const node = document.createElementNS(NS, name);
      for (const key in attrs) node.setAttribute(key, attrs[key]);
      parent.append(node);
      return node;
    };
    el('feFlood', { 'flood-color': 'rgb(128,128,0)', result: 'still' });
    const floods = [];
    const firstNode = document.createElementNS(NS, 'feMergeNode');
    firstNode.setAttribute('in', 'still');
    const merge = document.createElementNS(NS, 'feMerge');
    merge.setAttribute('result', 'blocks');
    merge.append(firstNode);
    // Blocks are inserted before the merge as the pool grows.
    filter.append(merge);
    const smoothMap = el('feGaussianBlur', { in: 'blocks', stdDeviation: '20', result: 'map' });
    // Displace the page once per colour channel at its own strength, keep
    // that channel from each, and add them back together. Where the map is
    // neutral all three agree; where the water bends, edges split into colour.
    const ISOLATE = [
      '1 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 1 0',
      '0 0 0 0 0  0 1 0 0 0  0 0 0 0 0  0 0 0 1 0',
      '0 0 0 0 0  0 0 0 0 0  0 0 1 0 0  0 0 0 1 0'
    ];
    SPECTRUM.forEach((k, c) => {
      el('feDisplacementMap', {
        in: 'SourceGraphic', in2: 'map', scale: String(DISPLACE_MAX * 2 * k),
        xChannelSelector: 'R', yChannelSelector: 'G', result: `moved${c}`
      });
      el('feColorMatrix', { in: `moved${c}`, type: 'matrix', values: ISOLATE[c], result: `channel${c}` });
    });
    el('feComposite', {
      in: 'channel0', in2: 'channel1', operator: 'arithmetic', k1: '0', k2: '1', k3: '1', k4: '0',
      result: 'channels01'
    });
    el('feComposite', {
      in: 'channels01', in2: 'channel2', operator: 'arithmetic', k1: '0', k2: '1', k3: '1', k4: '0',
      result: 'moved'
    });
    el('feGaussianBlur', { in: 'moved', stdDeviation: '0.55', result: 'soft' });
    el('feColorMatrix', {
      in: 'map', type: 'matrix', result: 'agitation',
      values: '0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0.75 0 0'
    });
    el('feComposite', { in: 'soft', in2: 'agitation', operator: 'in', result: 'softened' });
    const out = el('feMerge', {});
    el('feMergeNode', { in: 'moved' }, out);
    el('feMergeNode', { in: 'softened' }, out);
    svg.append(filter);

    const surface = document.createElement('div');
    surface.className = 'cursor-wake';
    surface.setAttribute('aria-hidden', 'true');
    surface.hidden = true;
    surface.style.backdropFilter = 'url(#cursor-wake-refraction)';

    const grow = count => {
      while (floods.length < count) {
        const k = floods.length;
        const node = document.createElementNS(NS, 'feFlood');
        node.setAttribute('result', `b${k}`);
        node.setAttribute('x', '-64');
        node.setAttribute('y', '-64');
        node.setAttribute('width', '1');
        node.setAttribute('height', '1');
        node.setAttribute('flood-color', 'rgb(128,128,0)');
        filter.insertBefore(node, merge);
        const mergeNode = document.createElementNS(NS, 'feMergeNode');
        mergeNode.setAttribute('in', `b${k}`);
        merge.append(mergeNode);
        floods.push({ node, key: '', colour: '' });
      }
    };

    const blocks = [];
    let region = '';

    return {
      nodes: [svg, surface],
      draw(f, water) {
        const { nx, ny } = f;
        const h = f.h * unit;   // cell, CSS px
        const { w: vw, h: vh } = size;
        const key = `${vw}x${vh}x${h}`;
        if (key !== region) {
          region = key;
          filter.setAttribute('x', '0');
          filter.setAttribute('y', '0');
          filter.setAttribute('width', String(vw));
          filter.setAttribute('height', String(vh));
          smoothMap.setAttribute('stdDeviation', (h * 0.9).toFixed(1));
        }
        const { offset: d, lit } = water;
        const bx = Math.ceil(nx / 2), by = Math.ceil(ny / 2);
        const scale = 127 / DISPLACE_MAX;
        blocks.length = 0;
        for (let j = 0; j < by; j++) {
          for (let i = 0; i < bx; i++) {
            let sx = 0, sy = 0, sb = 0, n = 0;
            for (let dj = 0; dj < 2; dj++) {
              const cj = 2 * j + dj;
              if (cj >= ny) continue;
              for (let di = 0; di < 2; di++) {
                const ci = 2 * i + di;
                if (ci >= nx) continue;
                const c = (cj * nx + ci) * 3;
                sx += d[c]; sy += d[c + 1]; sb += d[c + 2] * lit[cj * nx + ci]; n++;
              }
            }
            const r = Math.round(clamp(128 + sx / n * scale, 0, 255));
            const g = Math.round(clamp(128 + sy / n * scale, 0, 255));
            const b = Math.round(clamp(sb / n * 255, 0, 255));
            if (Math.abs(r - 128) < 3 && Math.abs(g - 128) < 3 && b < 8) continue;
            blocks.push([i, j, r, g, b, Math.abs(r - 128) + Math.abs(g - 128) + b * 0.25]);
          }
        }
        if (blocks.length > MAX_FLOODS) {
          blocks.sort((a, b) => b[5] - a[5]);
          blocks.length = MAX_FLOODS;
        }
        grow(Math.min(MAX_FLOODS, Math.ceil(blocks.length / 32) * 32));
        const span = 2 * h;
        for (let k = 0; k < floods.length; k++) {
          const slot = floods[k];
          let keyNext, colour;
          if (k < blocks.length) {
            const [i, j, r, g, b] = blocks[k];
            keyNext = `${i},${j}`;
            colour = `rgb(${r},${g},${b})`;
            if (slot.key !== keyNext) {
              slot.node.setAttribute('x', (i * span).toFixed(1));
              slot.node.setAttribute('y', (j * span).toFixed(1));
              slot.node.setAttribute('width', span.toFixed(1));
              slot.node.setAttribute('height', span.toFixed(1));
            }
          } else {
            keyNext = 'off';
            colour = 'rgb(128,128,0)';
            if (slot.key !== keyNext) {
              slot.node.setAttribute('x', '-64');
              slot.node.setAttribute('y', '-64');
              slot.node.setAttribute('width', '1');
              slot.node.setAttribute('height', '1');
            }
          }
          slot.key = keyNext;
          if (slot.colour !== colour) {
            slot.colour = colour;
            slot.node.setAttribute('flood-color', colour);
          }
        }
        surface.hidden = blocks.length === 0;
      },
      hide() {
        surface.hidden = true;
      }
    };
  };

  // --- Layer 2: surface light (WebGL2) -------------------------------------
  const VERTEX = `#version 300 es
in vec2 corner;
out vec2 vPos;
void main() {
  vPos = corner * 0.5 + 0.5;
  gl_Position = vec4(corner, 0.0, 1.0);
}`;
  const FRAGMENT = `#version 300 es
precision highp float;
uniform sampler2D field;  // surface height (px)
uniform vec2 grid;        // cells
uniform vec2 extent;      // grid size in CSS px
uniform vec2 view;        // canvas size in CSS px
uniform vec3 glint;       // slope that reflects the light into view, width
uniform vec2 gain;        // highlight, shadow alpha
in vec2 vPos;
out vec4 colour;

// Cubic B-spline reconstruction from four bilinear taps.
float spline(vec2 p) {
  vec2 t = p - 0.5;
  vec2 i = floor(t);
  vec2 f = t - i;
  vec2 f2 = f * f, f3 = f2 * f;
  vec2 w0 = (1.0 - 3.0 * f + 3.0 * f2 - f3) / 6.0;
  vec2 w1 = (4.0 - 6.0 * f2 + 3.0 * f3) / 6.0;
  vec2 w2 = (1.0 + 3.0 * f + 3.0 * f2 - 3.0 * f3) / 6.0;
  vec2 w3 = f3 / 6.0;
  vec2 g0 = w0 + w1, g1 = w2 + w3;
  vec2 h0 = (i - 0.5 + w1 / g0) / grid;
  vec2 h1 = (i + 1.5 + w3 / g1) / grid;
  return g0.y * (g0.x * texture(field, h0).r + g1.x * texture(field, vec2(h1.x, h0.y)).r) +
         g1.y * (g0.x * texture(field, vec2(h0.x, h1.y)).r + g1.x * texture(field, h1).r);
}

// Fully saturated hue, t in [0, 1).
vec3 hue(float t) {
  return clamp(abs(mod(t * 6.0 + vec3(0.0, 4.0, 2.0), 6.0) - 3.0) - 1.0, 0.0, 1.0);
}

void main() {
  vec2 px = vec2(vPos.x, 1.0 - vPos.y) * view;
  vec2 p = px / extent * grid;
  float e = 0.5;
  float hx = spline(p + vec2(e, 0.0)) - spline(p - vec2(e, 0.0));
  float hy = spline(p + vec2(0.0, e)) - spline(p - vec2(0.0, e));
  // Surface slope (height in px over distance in px).
  vec2 slope = vec2(hx, hy) / (2.0 * e * extent.x / grid.x);
  // Specular reflection of a small, high light: only where the slope is
  // close to the one that mirrors it into view. Flat water shows nothing.
  float w2 = glint.z * glint.z;
  vec2 a = slope + glint.xy;
  float s = gain.y * exp(-dot(a, a) / w2);
  // Dispersion: seven wavelengths, each mirroring the light at its own
  // slope, so a glint spreads into a smooth rainbow. Normalised so where
  // every wavelength overlaps the glint is white.
  vec3 sum = vec3(0.0), norm = vec3(0.0);
  for (int i = 0; i < 7; i++) {
    float t = float(i) / 6.0;
    vec3 c = hue(t * 0.78);
    vec2 d = slope - glint.xy * mix(0.55, 1.45, t);
    sum += c * exp(-dot(d, d) / w2);
    norm += c;
  }
  vec3 g = gain.x * sum / norm;
  // Nothing beyond the solved water (a phone's view can outgrow it briefly).
  float inside = step(px.x, extent.x) * step(px.y, extent.y);
  // Premultiplied: colour never exceeds alpha.
  colour = inside * vec4(g, max(g.r, max(g.g, g.b)) + s);
}`;

  const createLight = () => {
    const canvas = document.createElement('canvas');
    canvas.className = 'cursor-wake-light';
    canvas.setAttribute('aria-hidden', 'true');
    canvas.hidden = true;
    let gl = null;
    try {
      gl = canvas.getContext('webgl2', {
        alpha: true, premultipliedAlpha: true, antialias: false, depth: false,
        stencil: false, preserveDrawingBuffer: false, powerPreference: 'low-power'
      });
    } catch (error) {
      gl = null;
    }
    if (!gl) return null;

    let program, texture, buffer, uniforms, data, texSize = '';
    let fresh = true;             // no glints shown since the layer was hidden
    let lost = false;

    const compile = () => {
      const shader = (type, source) => {
        const s = gl.createShader(type);
        gl.shaderSource(s, source);
        gl.compileShader(s);
        if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s));
        return s;
      };
      program = gl.createProgram();
      gl.attachShader(program, shader(gl.VERTEX_SHADER, VERTEX));
      gl.attachShader(program, shader(gl.FRAGMENT_SHADER, FRAGMENT));
      gl.bindAttribLocation(program, 0, 'corner');
      gl.linkProgram(program);
      if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(program));
      uniforms = {};
      for (const name of ['field', 'grid', 'extent', 'view', 'glint', 'gain']) {
        uniforms[name] = gl.getUniformLocation(program, name);
      }
      buffer = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
      texture = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, texture);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      texSize = '';
    };

    try { compile(); } catch (error) { return null; }

    const light = {
      nodes: [canvas],
      draw(f, water, dt) {
        if (lost || gl.isContextLost()) { canvas.hidden = true; return; }
        const { nx, ny } = f;
        const h = f.h * unit;   // cell, CSS px
        const scale = Math.min(globalThis.devicePixelRatio || 1, 1.5);
        const cw = Math.max(1, Math.round(size.w * scale));
        const ch = Math.max(1, Math.round(size.h * scale));
        if (canvas.width !== cw || canvas.height !== ch) { canvas.width = cw; canvas.height = ch; }
        const cells = nx * ny;
        if (!data || data.length !== cells) { data = new Float32Array(cells); fresh = true; }
        // Surface height in CSS px, so half-float storage cannot overflow. A
        // glint is a narrow window on the slope, so quick ripples make it
        // blink; on a phone the heights it sees are eased over TOUCH_GLINT_TIME.
        const ease = mode === 'touch' && !fresh ?
          1 - Math.exp(-clamp(dt, 1 / 240, 1 / 30) / TOUCH_GLINT_TIME) : 1;
        for (let c = 0; c < cells; c++) data[c] += ease * (water.height[c] * unit - data[c]);
        fresh = false;
        gl.viewport(0, 0, cw, ch);
        gl.useProgram(program);
        gl.activeTexture(gl.TEXTURE0);
        gl.bindTexture(gl.TEXTURE_2D, texture);
        const key = `${nx}x${ny}`;
        if (texSize !== key) {
          texSize = key;
          gl.texImage2D(gl.TEXTURE_2D, 0, gl.R16F, nx, ny, 0, gl.RED, gl.FLOAT, data);
        } else {
          gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, nx, ny, gl.RED, gl.FLOAT, data);
        }
        gl.uniform1i(uniforms.field, 0);
        gl.uniform2f(uniforms.grid, nx, ny);
        gl.uniform2f(uniforms.extent, nx * h, ny * h);
        gl.uniform2f(uniforms.view, size.w, size.h);
        gl.uniform3f(uniforms.glint, 0.05, 0.07, 0.02);
        if (theme() === 'dark') gl.uniform2f(uniforms.gain, 0.3, 0);
        else gl.uniform2f(uniforms.gain, 0.3, 0.045);
        gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
        gl.enableVertexAttribArray(0);
        gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
        gl.clearColor(0, 0, 0, 0);
        gl.clear(gl.COLOR_BUFFER_BIT);
        gl.drawArrays(gl.TRIANGLES, 0, 3);
        canvas.hidden = false;
      },
      hide() {
        canvas.hidden = true;
        fresh = true;
      }
    };

    canvas.addEventListener('webglcontextlost', event => {
      event.preventDefault();
      lost = true;
      canvas.hidden = true;
    });
    canvas.addEventListener('webglcontextrestored', () => {
      try { compile(); lost = false; } catch (error) { lost = true; }
    });
    return light;
  };

  const ensureLayers = () => {
    if (layers) return layers;
    const content = refracts ? createRefraction() : null;
    const light = createLight();
    layers = { content, light };
    for (const layer of [content, light]) {
      if (layer) layer.nodes.forEach(node => document.body.append(node));
    }
    return layers;
  };

  const hideLayers = () => {
    if (!layers) return;
    if (layers.content) layers.content.hide();
    if (layers.light) layers.light.hide();
  };

  const stop = () => {
    if (raf) cancelAnimationFrame(raf);
    raf = 0;
    lastNow = 0;
  };

  // Still water: no field, no loop, nothing drawn.
  const reset = () => {
    stop();
    pending.length = 0;
    last = null;
    blurIdle = 0;
    surface = null;
    if (field) field.clear();
    hideLayers();
  };

  const endStroke = () => { last = null; };

  const frame = now => {
    raf = 0;
    if (!enabled || document.hidden || !field) { reset(); return; }
    const dt = lastNow ? (now - lastNow) / 1000 : 1 / 60;
    lastNow = now;
    const sx = globalThis.scrollX || 0, sy = globalThis.scrollY || 0;
    // A mouse's water rides on the page. A finger's stays on the glass while
    // the page scrolls beneath it.
    if (mode === 'mouse') {
      field.translate((sx - scroll.x) / unit, (sy - scroll.y) / unit);
      if (sx !== scroll.x || sy !== scroll.y) surface = null;
    }
    scroll = { x: sx, y: sy };
    clock += Math.max(0, dt);
    if (pending.length) {
      // A stroke that has started to fade is finished; new samples start another.
      if (blurIdle > STROKE_GAP / 1000) stroke++;
      strokeLast.set(stroke, clock);
    }
    blurIdle = pending.length ? 0 : blurIdle + Math.max(0, dt);
    for (const s of pending) field.stir(s[0], s[1], s[2], s[3], s[4]);
    const strokes = pending.splice(0);
    const moving = field.step(dt);
    if (moving) {
      const { content, light } = ensureLayers();
      const water = shape(field, dt);
      latch(field, water, strokes, Math.max(0, dt));
      if (content) content.draw(field, water);
      if (light) light.draw(field, water, dt);
      raf = requestAnimationFrame(frame);
    } else {
      hideLayers();
      surface = null;
      lastNow = 0;
    }
  };

  const wake = () => {
    if (!raf) raf = requestAnimationFrame(frame);
  };

  // Measured when enabled and after each resize, never per pointer event.
  let measured = null;
  const ensureField = () => {
    const next = measured || (measured = viewport());
    if (!field || next.w !== size.w || next.h !== size.h) {
      size = next;
      unit = unitFor(size);
      field = Field.create(size.w / unit, size.h / unit);
      scroll = { x: globalThis.scrollX || 0, y: globalThis.scrollY || 0 };
    }
    return field;
  };

  // Mouse and finger water behave differently (on the page or on the glass,
  // full size or small), so switching input starts from still water.
  const setMode = next => {
    if (next === mode) return;
    reset();
    mode = next;
    field = null;
    measured = null;
  };

  // One sample of the stick (CSS px in the viewport) into the current stroke.
  // On a smaller drawing scale the path is longer in solver px but keeps its
  // speed, so the wake is drawn smaller, not made stronger.
  const sample = (x, y, t, gap) => {
    if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(t)) return;
    const p = { x: x / unit, y: y / unit, t };
    if (!last || p.t - last.t > gap || p.t < last.t) {
      if (!last || p.t - last.t > gap) field.lift();
      last = p;
      return;
    }
    const dx = p.x - last.x, dy = p.y - last.y;
    if (dx * dx + dy * dy < 0.25 || p.t === last.t) return;
    if (pending.length >= MAX_POINTS) pending.shift();
    pending.push([last.x, last.y, p.x, p.y, (p.t - last.t) / 1000 / unit]);
    last = p;
  };

  const move = event => {
    if (event.pointerType !== 'mouse' || document.hidden) return;
    const target = event.target;
    if (event.buttons !== 0 || (target && target.closest && target.closest(LIFTED))) {
      endStroke();
      return;
    }
    const samples = typeof event.getCoalescedEvents === 'function' ? event.getCoalescedEvents() : [];
    const points = samples.length ? samples : [event];
    setMode('mouse');
    ensureField();
    for (let k = Math.max(0, points.length - MAX_POINTS); k < points.length; k++) {
      const e = points[k];
      sample(e.clientX, e.clientY, e.timeStamp, STROKE_GAP);
    }
    if (pending.length) wake();
  };

  const endTouch = () => {
    touch = null;
    endStroke();
  };

  // A finger is followed only once it has slid clearly from where it was
  // first seen, so a tap (and the click it becomes) never changes the page.
  // One finger only; pinches, a zoomed page and media controls are left alone.
  const touchMove = event => {
    const zoomed = globalThis.visualViewport && globalThis.visualViewport.scale > 1.01;
    if (document.hidden || zoomed || !event.touches || event.touches.length !== 1) {
      endTouch();
      return;
    }
    const finger = event.touches[0];
    if (!touch || touch.id !== finger.identifier) {
      endStroke();
      const target = finger.target || event.target;
      touch = {
        id: finger.identifier, x: finger.clientX, y: finger.clientY, sliding: false,
        live: !(target && target.closest && target.closest(TOUCH_LIFTED))
      };
      return;
    }
    if (!touch.live) return;
    if (!touch.sliding) {
      const dx = finger.clientX - touch.x, dy = finger.clientY - touch.y;
      if (dx * dx + dy * dy < TOUCH_SLOP * TOUCH_SLOP) return;
      touch.sliding = true;
    }
    setMode('touch');
    ensureField();
    sample(finger.clientX, finger.clientY, event.timeStamp, TOUCH_GAP);
    if (pending.length) wake();
  };

  const onResize = () => {
    // A phone resizes as its toolbars slide away mid-scroll; keep the water
    // unless the width changed.
    if (field && mode === 'touch') {
      const next = viewport();
      if (next.w === size.w) {
        size = next;
        measured = next;
        return;
      }
    }
    reset();
    field = null;
    measured = null;
  };

  const onVisibility = () => {
    if (document.hidden) reset();
  };

  const TOUCH_EVENTS = [['touchmove', touchMove], ['touchend', endTouch], ['touchcancel', endTouch]];
  const sync = () => {
    const next = !reducedMotion.matches && (refracts || !!globalThis.WebGL2RenderingContext);
    if (next === enabled) return;
    enabled = next;
    if (enabled) {
      window.addEventListener('pointermove', move, { passive: true });
      for (const [type, handler] of TOUCH_EVENTS) window.addEventListener(type, handler, { passive: true });
    } else {
      window.removeEventListener('pointermove', move);
      for (const [type, handler] of TOUCH_EVENTS) window.removeEventListener(type, handler);
      touch = null;
      reset();
    }
  };

  const listen = (target, type, handler) => {
    if (target.addEventListener) target.addEventListener(type, handler);
    else if (target.addListener) target.addListener(handler);
  };
  listen(reducedMotion, 'change', sync);
  window.addEventListener('resize', onResize);
  window.addEventListener('blur', endStroke);
  window.addEventListener('pagehide', reset);
  document.addEventListener('visibilitychange', onVisibility);
  document.documentElement.addEventListener('pointerleave', endStroke);
  sync();
})();
