const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');

const solver = fs.readFileSync(path.join(__dirname, '../static/js/fluid-field.js'), 'utf8');
const script = fs.readFileSync(path.join(__dirname, '../static/js/cursor-ripple.js'), 'utf8');

class Target {
  constructor() { this.listeners = new Map(); }
  addEventListener(type, fn, options) {
    if (!this.listeners.has(type)) this.listeners.set(type, []);
    this.listeners.get(type).push({ fn, options });
  }
  removeEventListener(type, fn) {
    this.listeners.set(type, (this.listeners.get(type) || []).filter(l => l.fn !== fn));
  }
  has(type) { return (this.listeners.get(type) || []).length > 0; }
  dispatch(type, event = {}) {
    for (const { fn } of [...(this.listeners.get(type) || [])]) fn(event);
  }
}

class Element extends Target {
  constructor(tag) {
    super();
    this.tagName = tag;
    this.attributes = {};
    this.children = [];
    this.style = {};
    this.hidden = false;
    this.className = '';
    this.width = 300;
    this.height = 150;
  }
  setAttribute(name, value) {
    this.attributes[name] = String(value);
    if (name === 'class') this.className = String(value);
    if (name === 'id') this.id = String(value);
  }
  getAttribute(name) { return name in this.attributes ? this.attributes[name] : null; }
  append(...nodes) { nodes.forEach(node => { node.parentNode = this; this.children.push(node); }); }
  insertBefore(node, before) {
    const index = this.children.indexOf(before);
    node.parentNode = this;
    this.children.splice(index < 0 ? this.children.length : index, 0, node);
  }
  closest() { return null; }
  all(predicate, found = []) {
    for (const child of this.children) {
      if (predicate(child)) found.push(child);
      child.all(predicate, found);
    }
    return found;
  }
}

// Just enough WebGL2 for the light layer.
function fakeGl(canvas, log) {
  const gl = {
    canvas, lost: false, heights: null,
    VERTEX_SHADER: 1, FRAGMENT_SHADER: 2, COMPILE_STATUS: 3, LINK_STATUS: 4,
    ARRAY_BUFFER: 5, STATIC_DRAW: 6, TEXTURE_2D: 7, TEXTURE_MIN_FILTER: 8,
    TEXTURE_MAG_FILTER: 9, LINEAR: 10, TEXTURE_WRAP_S: 11, TEXTURE_WRAP_T: 12,
    CLAMP_TO_EDGE: 13, TEXTURE0: 14, R16F: 15, RED: 16, FLOAT: 17,
    COLOR_BUFFER_BIT: 18, TRIANGLES: 19,
    isContextLost() { return gl.lost; }
  };
  const noop = name => (...args) => { log.push(name); return name === 'getShaderParameter' || name === 'getProgramParameter' ? true : {}; };
  for (const name of ['createShader', 'shaderSource', 'compileShader', 'getShaderParameter',
    'getShaderInfoLog', 'createProgram', 'attachShader', 'bindAttribLocation', 'linkProgram',
    'getProgramParameter', 'getProgramInfoLog', 'getUniformLocation', 'createBuffer',
    'bindBuffer', 'bufferData', 'createTexture', 'bindTexture', 'texParameteri', 'viewport',
    'useProgram', 'activeTexture', 'texImage2D', 'texSubImage2D', 'uniform1i', 'uniform2f',
    'uniform3f', 'enableVertexAttribArray', 'vertexAttribPointer', 'clearColor', 'clear',
    'drawArrays']) gl[name] = noop(name);
  for (const name of ['texImage2D', 'texSubImage2D']) {
    gl[name] = (...args) => {
      log.push(name);
      gl.heights = Float32Array.from(args.at(-1));
    };
  }
  return gl;
}

function setup({ reduced = false, fine = true, chromium = true, backdrop = true, webgl = true,
  width = 1200, height = 800, source = text => text } = {}) {
  const frames = new Map();
  let nextFrame = 1;
  const glLog = [];
  const contexts = [];
  const media = query => Object.assign(new Target(), {
    matches: query.includes('reduced-motion') ? reduced : fine
  });
  const motion = media('reduced-motion');
  const pointer = media('pointer');
  const root = new Element('html');
  root.dataset = { theme: 'light' };
  root.clientWidth = width;
  root.clientHeight = height;
  const body = new Element('body');
  const document = Object.assign(new Target(), {
    hidden: false,
    documentElement: root,
    body,
    createElement(tag) {
      const element = new Element(tag);
      if (tag === 'canvas') {
        element.getContext = kind => {
          if (!webgl || kind !== 'webgl2') return null;
          const gl = fakeGl(element, glLog);
          contexts.push(gl);
          return gl;
        };
      }
      return element;
    },
    createElementNS(ns, tag) { const element = new Element(tag); element.namespaceURI = ns; return element; }
  });
  const context = Object.assign(new Target(), {
    document,
    navigator: chromium ? { userAgentData: { brands: [{ brand: 'Chromium', version: '140' }] } } : {},
    CSS: {
      supports(property, value) {
        if (property.includes('backdrop-filter')) return backdrop && (value.startsWith('blur') || value.startsWith('url'));
        return property === 'clip-path';
      }
    },
    matchMedia: query => query.includes('reduced-motion') ? motion : pointer,
    requestAnimationFrame(fn) { const id = nextFrame++; frames.set(id, fn); return id; },
    cancelAnimationFrame(id) { frames.delete(id); },
    innerWidth: width,
    innerHeight: height,
    scrollX: 0,
    scrollY: 0,
    devicePixelRatio: 2,
    WebGL2RenderingContext: webgl ? function WebGL2RenderingContext() {} : undefined,
    Float32Array, Map, Number, Math, Object, Array, String, Error, JSON
  });
  context.window = context;
  context.globalThis = context;
  vm.createContext(context);
  vm.runInContext(solver, context);
  vm.runInContext(source(script), context);

  let clock = 1000;
  const move = (x, y, extra = {}) => {
    clock += 8;
    let prevented = false;
    context.dispatch('pointermove', {
      pointerType: 'mouse', buttons: 0, clientX: x, clientY: y, timeStamp: clock,
      target: { closest: () => null }, preventDefault() { prevented = true; }, ...extra
    });
    return prevented;
  };
  const tick = (ms = 16.7) => {
    clock += ms;
    const pending = [...frames.values()];
    frames.clear();
    pending.forEach(fn => fn(clock));
    return pending.length;
  };
  // One finger on a touch screen, sliding through `points` ([x, y] pairs).
  const slide = (points, { id = 1, target = { closest: () => null }, fingers = 1, tickEvery = 2 } = {}) => {
    points.forEach(([x, y], k) => {
      clock += 8;
      const finger = { identifier: id, clientX: x, clientY: y, target };
      const touches = Array.from({ length: fingers }, (_, n) => n ? { ...finger, identifier: id + n } : finger);
      context.dispatch('touchmove', { touches, timeStamp: clock, target });
      if (k % tickEvery) tick(8);
    });
  };
  const lift = () => context.dispatch('touchend', { touches: [], timeStamp: clock });
  const sweep = (x0, x1, y = 400, steps = 40) => {
    for (let k = 0; k <= steps; k++) {
      move(x0 + (x1 - x0) * k / steps, y);
      if (k % 2) tick(8);
    }
  };
  const settle = (limit = 900) => {
    let n = 0;
    while (frames.size && n < limit) { tick(); n++; }
    return n;
  };
  const nodes = () => body.all(() => true);
  const visible = () => body.children.filter(node => !node.hidden && node.tagName !== 'svg');
  return { context, document, body, root, motion, pointer, frames, move, slide, lift, tick, sweep, settle,
  nodes, visible, contexts, glLog, advance: ms => { clock += ms; } };
}

test('sparse slow pointer samples do not flash the surface between frames', t => {
  const page = setup();
  let previous = null, changes = 0, magnitude = 0;
  // 30px/s, integer-pixel events at 30Hz, display at 60Hz.
  for (let k = 0; k < 180; k++) {
    if (k % 2 === 0) page.move(300 + k / 2, 300);
    page.tick(k % 2 === 0 ? 1000 / 60 - 8 : 1000 / 60);
    const heights = page.contexts[0]?.heights;
    if (!heights) continue;
    if (k > 30 && previous) {
      for (let c = 0; c < heights.length; c++) {
        changes += Math.abs(heights[c] - previous[c]);
        magnitude += Math.abs(heights[c]);
      }
    }
    previous = heights;
  }
  assert.ok(magnitude > 0, 'slow motion remains visible');
  t.diagnostic(`relative surface variation: ${(changes / magnitude).toFixed(3)}`);
  assert.ok(changes / magnitude < 0.3, `relative frame variation ${changes / magnitude}`);
});

test('no listener for reduced motion or browsers without either layer', () => {
  for (const options of [{ reduced: true }, { backdrop: false, webgl: false }]) {
    const page = setup(options);
    for (const type of ['pointermove', 'touchmove', 'touchend']) {
      assert.equal(page.context.has(type), false, `${type} ${JSON.stringify(options)}`);
    }
    page.move(10, 10);
    page.move(400, 10);
    page.slide([[100, 600], [100, 500], [100, 400], [100, 300]]);
    assert.equal(page.frames.size, 0);
    assert.equal(page.nodes().length, 0);
  }
});

// A phone: no fine pointer, 390 x 844 CSS px.
const phone = (options = {}) => setup({ fine: false, width: 390, height: 844, ...options });
const column = (x, y0, y1, steps = 30) =>
  Array.from({ length: steps + 1 }, (_, k) => [x, y0 + (y1 - y0) * k / steps]);

test('touch screens listen passively, and never to touchstart', () => {
  const page = phone();
  for (const type of ['touchmove', 'touchend', 'touchcancel']) {
    const [listener] = page.context.listeners.get(type) || [];
    assert.ok(listener, type);
    assert.equal(listener.options.passive, true, type);
  }
  assert.equal(page.context.has('touchstart'), false);
});

test('a tap never stirs, so tapping into a writeup changes nothing on the page', () => {
  const page = phone();
  // A finger wobbling a few pixels before it lifts.
  page.slide([[200, 400], [203, 402], [206, 405], [204, 407]]);
  page.lift();
  page.tick();
  assert.equal(page.frames.size, 0);
  assert.equal(page.nodes().length, 0, 'no layer is even created');
});

test('a sliding finger stirs a wake drawn smaller than the mouse draws it', () => {
  const span = page => Math.min(...page.nodes()
    .filter(node => node.tagName === 'feFlood' && node.getAttribute('result') !== 'still' &&
      Number(node.getAttribute('x')) >= 0)
    .map(node => Number(node.getAttribute('width'))));
  const finger = phone();
  finger.slide(column(200, 700, 200));
  finger.tick();
  assert.equal(finger.frames.size, 1, 'the slide stirs the water');
  assert.ok(finger.visible().length > 0);
  const mouse = phone({ fine: true });
  for (const [x, y] of column(200, 700, 200)) { mouse.move(x, y); mouse.tick(8); }
  mouse.tick();
  assert.ok(span(finger) < span(mouse), `finger cells ${span(finger)}px, mouse ${span(mouse)}px`);
});

test('a finger\'s glints ease from frame to frame instead of flickering', t => {
  // Relative change of the light layer's heights per frame, over a stroke and
  // the second after it.
  const variation = (page, stroke) => {
    let previous = null, change = 0, size = 0;
    stroke(k => {
      const heights = page.contexts[0]?.heights;
      if (!heights) return;
      if (previous && k > 4) {
        for (let c = 0; c < heights.length; c++) {
          change += Math.abs(heights[c] - previous[c]);
          size += Math.abs(heights[c]);
        }
      }
      previous = heights;
    });
    return change / size;
  };
  const path = column(200, 700, 200, 40);
  const run = page => variation(page, after => {
    path.forEach(([x, y], k) => { page.slide([[x, y]]); page.tick(16.7); after(k); });
    for (let k = 0; k < 60; k++) { page.tick(16.7); after(k + path.length); }
  });
  const eased = run(phone());
  // The same stroke with the easing switched off.
  const raw = run(phone({ source: text => text.replace(/TOUCH_GLINT_TIME = [\d.]+/, 'TOUCH_GLINT_TIME = 1e-9') }));
  t.diagnostic(`per-frame change: eased ${eased.toFixed(3)}, raw ${raw.toFixed(3)}`);
  assert.ok(eased > 0, 'the glints still move');
  assert.ok(eased < raw * 0.6, `eased ${eased}, raw ${raw}`);
});

test('a finger\'s water stays on the glass while the page scrolls beneath it', () => {
  const page = phone();
  page.slide(column(200, 700, 200));
  page.lift();
  page.tick();
  // A long flick that would carry a mouse's wake right off the screen.
  page.context.scrollY = 3000;
  page.tick();
  assert.equal(page.frames.size, 1, 'the water keeps moving');
  assert.ok(page.visible().length > 0);
});

test('a phone\'s toolbars sliding away keep the water; turning the phone clears it', () => {
  const page = phone();
  page.slide(column(200, 700, 200));
  page.context.innerHeight = 900;
  page.context.dispatch('resize');
  page.tick();
  assert.equal(page.frames.size, 1, 'height change only');
  assert.ok(page.visible().length > 0);
  page.root.clientWidth = 844;
  page.context.innerWidth = 844;
  page.context.innerHeight = 390;
  page.context.dispatch('resize');
  page.tick();
  assert.equal(page.frames.size, 0);
  assert.deepEqual(page.visible(), []);
});

test('a slide that starts on a link still stirs; pinches, zoom and media controls do not', () => {
  const link = { closest: selector => selector.startsWith('a,') ? {} : null };
  const page = phone();
  page.slide(column(200, 700, 200), { target: link });
  assert.equal(page.frames.size, 1, 'dragging over a link is a scroll, not a tap');

  const media = { closest: selector => selector.includes('video') ? {} : null };
  for (const [label, options, before] of [
    ['pinch', { fingers: 2 }],
    ['media', { target: media }],
    ['zoomed', {}, page => { page.context.visualViewport = { scale: 2 }; }]
  ]) {
    const other = phone();
    if (before) before(other);
    other.slide(column(200, 700, 200), options);
    other.tick();
    assert.equal(other.frames.size, 0, label);
    assert.equal(other.nodes().length, 0, label);
  }
});

test('passive, never intercepts input, and adds only hidden decorative layers', () => {
  const page = setup();
  const listener = page.context.listeners.get('pointermove')[0];
  assert.equal(listener.options.passive, true);
  assert.equal(page.nodes().length, 0, 'nothing is created before the first stroke');
  let prevented = false;
  for (let k = 0; k < 30; k++) { prevented ||= page.move(200 + k * 20, 300); page.tick(8); }
  assert.equal(prevented, false);
  const top = page.body.children;
  assert.ok(top.length >= 2);
  for (const node of top) {
    assert.equal(node.getAttribute('aria-hidden'), 'true');
    assert.equal(node.getAttribute('tabindex'), null);
  }
  const svg = top.find(node => node.tagName === 'svg');
  assert.equal(svg.getAttribute('focusable'), 'false');
  for (const type of ['click', 'pointerdown', 'mousedown', 'keydown', 'wheel', 'touchstart',
    'selectstart', 'scroll']) {
    assert.equal(page.context.has(type) || page.document.has(type), false, type);
  }
});

test('touch and pen pointer events, pressed buttons (selection), controls and hidden tabs do not stir', () => {
  const page = setup();
  const strokes = [
    { pointerType: 'touch' },
    { pointerType: 'pen' },
    { buttons: 1 },
    { target: { closest: () => ({}) } }
  ];
  for (const extra of strokes) {
    for (let k = 0; k < 20; k++) page.move(100 + k * 30, 200, extra);
  }
  page.document.hidden = true;
  for (let k = 0; k < 20; k++) page.move(100 + k * 30, 300);
  assert.equal(page.frames.size, 0);
  assert.equal(page.nodes().length, 0);
});

test('Chromium refracts the page through a bounded, finite displacement map', () => {
  const page = setup();
  page.sweep(100, 1100, 400);
  page.tick();
  const filter = page.nodes().find(node => node.tagName === 'filter');
  assert.ok(filter);
  assert.equal(filter.id, 'cursor-wake-refraction');
  const surface = page.body.children.find(node => node.className === 'cursor-wake');
  assert.equal(surface.style.backdropFilter, 'url(#cursor-wake-refraction)');
  assert.equal(surface.hidden, false);
  const maps = filter.all(node => node.tagName === 'feDisplacementMap');
  assert.equal(maps.length, 3, 'one displacement per colour channel');
  const scales = maps.map(node => Number(node.getAttribute('scale')));
  assert.ok(scales[0] < scales[1] && scales[1] < scales[2], 'red bends least, blue most');
  assert.ok(scales.every(v => Number.isFinite(v) && v > 0 && v <= 20), `scales ${scales}`);

  // A storm across the whole viewport still uses a capped number of blocks.
  for (let k = 0; k < 12; k++) page.sweep(k % 2 ? 1150 : 50, k % 2 ? 50 : 1150, 60 + k * 60, 30);
  page.tick();
  const floods = filter.all(node => node.tagName === 'feFlood');
  assert.ok(floods.length <= 421, `${floods.length} floods`);
  for (const flood of floods) {
    for (const name of ['x', 'y', 'width', 'height']) {
      assert.ok(Number.isFinite(Number(flood.getAttribute(name))), `${name}=${flood.getAttribute(name)}`);
    }
    const rgb = flood.getAttribute('flood-color').match(/\d+/g).map(Number);
    assert.ok(rgb.length === 3 && rgb.every(c => c >= 0 && c <= 255));
  }
});

// Page-y of every refraction block that is currently softening the page.
const blurredYs = page => page.nodes().filter(node => node.tagName === 'feFlood' &&
  node.getAttribute('result') !== 'still' && Number(node.getAttribute('x')) >= 0)
  .filter(node => Number(node.getAttribute('flood-color').match(/\d+/g)[2]) >= 64)
  .map(node => Number(node.getAttribute('y')) + Number(node.getAttribute('height')) / 2);

test('other browsers get surface light only: no url() filters, no backdrop blur', () => {
  const page = setup({ chromium: false });
  page.sweep(100, 1100, 400);
  page.tick();
  assert.equal(page.nodes().some(node => node.tagName === 'filter'), false);
  assert.equal(page.nodes().some(node => /cursor-wake(?!-light)/.test(node.className)), false, 'no page layer');
  assert.equal(page.nodes().some(node => node.style.backdropFilter || node.style.clipPath), false);
  assert.ok(page.visible().some(node => node.tagName === 'canvas'), 'surface light runs');
});

test('blur clears within a second of stopping while refraction and eddies continue', () => {
  const page = setup();
  const colours = () => page.nodes().filter(node => node.tagName === 'feFlood')
    .map(node => node.getAttribute('flood-color').match(/\d+/g).map(Number));
  const peakBlur = () => Math.max(0, ...colours().map(rgb => rgb[2]));
  page.sweep(100, 1100, 400);
  page.tick();
  assert.ok(peakBlur() > 200, 'deliberate strokes keep the existing blur strength');
  for (let k = 0; k < 60; k++) page.tick(1000 / 60);
  assert.ok(peakBlur() <= 8, `blur map should be nearly clear: ${peakBlur()}/255`);
  assert.ok(colours().some(([r, g]) => Math.abs(r - 128) + Math.abs(g - 128) > 6),
    'the moving water still refracts the page');
  assert.ok(page.visible().some(node => node.tagName === 'canvas'), 'surface light continues');
  assert.ok(page.contexts[0].heights.some(h => Math.abs(h) > 0.01), 'eddy heights remain');
  page.sweep(1050, 200, 350);
  page.tick();
  assert.ok(peakBlur() > 200, 'a new stroke can disturb the page again');
});

test('other browsers without WebGL2 do not listen, since neither layer can draw', () => {
  const page = setup({ chromium: false, webgl: false });
  assert.equal(page.context.has('pointermove'), false);
  page.sweep(100, 1100, 400);
  assert.equal(page.frames.size, 0);
  assert.equal(page.nodes().length, 0);
});

test('slow continuous movement does not repeatedly release the blur between pointer samples', () => {
  const page = setup();
  page.sweep(100, 700, 400);
  for (let k = 0; k < 20; k++) {
    page.move(700 + k * 2, 400);
    page.tick(75);
  }
  const blues = page.nodes().filter(node => node.tagName === 'feFlood')
    .map(node => Number(node.getAttribute('flood-color').match(/\d+/g)[2]));
  assert.ok(Math.max(...blues) > 80, 'moving strokes are not treated as idle');
});

test('one frame at a time, and the loop stops itself once the water is still', () => {
  const page = setup();
  page.sweep(100, 1100, 400);
  assert.ok(page.frames.size <= 1);
  const frames = page.settle();
  assert.equal(page.frames.size, 0, 'no idle loop');
  assert.ok(frames < 600, `settled after ${frames} frames`);
  assert.deepEqual(page.visible(), [], 'nothing left on screen');
  // Next stroke starts it again.
  page.sweep(200, 600, 300);
  assert.equal(page.frames.size, 1);
});

test('scrolling carries the wake with the page; a jump clears it', () => {
  const page = setup();
  page.sweep(100, 1100, 400);
  page.context.scrollY = 120;
  page.tick();
  assert.equal(page.frames.size, 1, 'small scroll keeps the water moving');
  assert.ok(page.visible().length > 0);
  page.context.scrollY = 3000;
  page.tick();
  assert.equal(page.frames.size, 0);
  assert.deepEqual(page.visible(), []);
});

test('resize, hidden tabs and page hide stop immediately; blur and leaving only lift the stick', () => {
  for (const [owner, type, before] of [
    ['window', 'resize'], ['window', 'pagehide'],
    ['document', 'visibilitychange', page => { page.document.hidden = true; }]
  ]) {
    const page = setup();
    page.sweep(100, 1100, 400);
    page.tick();
    if (before) before(page);
    (owner === 'window' ? page.context : page.document).dispatch(type);
    page.tick();
    assert.equal(page.frames.size, 0, type);
    assert.deepEqual(page.visible(), [], type);
  }
  for (const [owner, type] of [['window', 'blur'], ['root', 'pointerleave']]) {
    const page = setup();
    page.sweep(100, 1100, 400);
    (owner === 'window' ? page.context : page.root).dispatch(type);
    assert.equal(page.frames.size, 1, `${type}: the wake keeps evolving`);
    assert.ok(page.settle() < 600);
    assert.equal(page.frames.size, 0);
  }
});

test('reduced motion turned on mid-wake cancels everything; turning it off restores it', () => {
  const page = setup();
  page.sweep(100, 1100, 400);
  page.motion.matches = true;
  page.motion.dispatch('change');
  assert.equal(page.context.has('pointermove'), false);
  assert.equal(page.frames.size, 0);
  assert.deepEqual(page.visible(), []);
  page.motion.matches = false;
  page.motion.dispatch('change');
  assert.equal(page.context.has('pointermove'), true);
});

test('losing the graphics context hides the light layer and leaves the page effect working', () => {
  const page = setup();
  page.sweep(100, 1100, 400);
  page.tick();
  const canvas = page.body.children.find(node => node.tagName === 'canvas');
  assert.equal(canvas.hidden, false);
  let defaulted = false;
  page.contexts[0].lost = true;
  canvas.dispatch('webglcontextlost', { preventDefault() { defaulted = true; } });
  assert.equal(defaulted, true, 'asks the browser to allow a restore');
  page.sweep(200, 900, 300);
  page.tick();
  assert.equal(canvas.hidden, true);
  assert.equal(page.body.children.find(node => node.className === 'cursor-wake').hidden, false);
  page.contexts[0].lost = false;
  canvas.dispatch('webglcontextrestored');
  page.sweep(900, 200, 350);
  page.tick();
  assert.equal(canvas.hidden, false);
});

test('without WebGL2 the page effect still runs; without backdrop-filter the light still runs', () => {
  const noGl = setup({ webgl: false });
  noGl.sweep(100, 1100, 400);
  noGl.tick();
  assert.equal(noGl.body.children.some(node => node.tagName === 'canvas'), false);
  assert.ok(noGl.visible().some(node => node.className === 'cursor-wake'));

  const noBackdrop = setup({ backdrop: false });
  noBackdrop.sweep(100, 1100, 400);
  noBackdrop.tick();
  assert.equal(noBackdrop.nodes().some(node => node.className.startsWith('cursor-wake ')), false);
  assert.ok(noBackdrop.visible().some(node => node.tagName === 'canvas'));
});

test('long frame gaps and stalled pointers do not inject runaway motion', () => {
  const page = setup();
  page.sweep(100, 600, 400);
  page.tick(4000);          // a stalled tab or long task
  page.advance(500);        // pointer resumes far away after a pause
  page.move(1150, 50);
  page.move(1150, 60);
  for (let k = 0; k < 5; k++) page.tick(16.7);
  const filter = page.nodes().find(node => node.tagName === 'filter');
  for (const flood of filter.all(node => node.tagName === 'feFlood')) {
    const rgb = flood.getAttribute('flood-color').match(/\d+/g).map(Number);
    assert.ok(rgb.every(Number.isFinite));
  }
  assert.ok(page.settle() < 600);
});

test('a new stroke softens only the water it stirs, not an earlier faded wake', () => {
  // Same second stroke with and without an earlier wake below it: the old
  // water must not add to what the new stroke softens.
  const run = withOldWake => {
    const page = setup();
    if (withOldWake) {
      page.sweep(100, 1100, 600);
      for (let k = 0; k < 40; k++) page.tick(1000 / 60);
      assert.ok(blurredYs(page).length === 0, 'the first wake has stopped softening the page');
    }
    // The cursor leaves and comes back far from the old wake.
    page.document.documentElement.dispatch('pointerleave');
    for (let k = 0; k < 10; k++) page.tick(1000 / 60);
    page.sweep(100, 400, 120, 20);
    page.tick();
    return blurredYs(page);
  };
  const alone = run(false), after = run(true);
  assert.ok(after.length > 0, 'the new stroke softens the page');
  const below = ys => ys.filter(y => y > 300).length;
  assert.ok(below(after) <= below(alone),
    `old wake relit: ${below(after)} blocks below y=300 vs ${below(alone)} for the stroke alone`);
});

test('an older wake keeps fading on its own clock while a new stroke continues elsewhere', () => {
  const page = setup();
  page.sweep(100, 1100, 600);
  for (let k = 0; k < 12; k++) page.tick(1000 / 60); // part-way through the fade
  assert.ok(Math.max(...blurredYs(page)) > 450, 'the first wake is still partly visible');
  // Keep stirring near the top: the old wake must not freeze at its level.
  for (let k = 0; k < 24; k++) { page.move(100 + (k % 30) * 12, 120); page.tick(1000 / 60); }
  const ys = blurredYs(page);
  assert.ok(ys.length > 0, 'the new stroke softens the page');
  assert.ok(Math.max(...ys) < 400, `old wake still softened (lowest y ${Math.max(...ys).toFixed(0)})`);
});
