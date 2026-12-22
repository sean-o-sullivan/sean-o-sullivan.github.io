// A wind for the homepage's opening.
//
// "Blustery days" blows. With the pointer on the words, or after a tap on
// them, a gust crosses the opening from left to right: the letters lean as it
// passes, and then it reaches the photograph, where the branches, the grass
// and the river move. Now and then a light breeze stirs the photograph and
// those two words by themselves.
//
// The photograph is the original. A WebGL canvas over it redraws its pixels a
// few pixels away from where they were, following a small map of what can move
// (red: leaves and grass, green: water, blue: lights). With no wind the canvas
// is hidden and the plain image shows. The letters are copies laid exactly
// over the real text, which stays in place for reading, selecting and
// clicking, and they are removed once they are still.
//
// Nothing here runs under reduced motion, and the loop stops with the wind.
(() => {
  'use strict';

  const copy = document.querySelector('.home-opening__copy');
  const words = document.querySelector('.blustery');
  const figure = document.querySelector('.home-opening__photograph');
  if (!copy || !words || !figure || typeof matchMedia !== 'function') return;

  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
  const { PI, sin, exp, sqrt, abs, min, max, random } = Math;

  const FRONT = 900;            // px/s; how fast a gust crosses the page
  const STEP = 1 / 120;         // s; fixed step for every spring
  const HISTORY = 24;           // samples of the wind the photograph can look back on
  const HISTORY_STEP = 6;       // steps between them, so 1.2 s in all
  const GUST = 1;               // strength under the pointer
  const GUST_HOLD = 1.1;        // s; the least a gust blows for
  const TAP_HOLD = 3;           // s
  const BREEZE = 0.42;          // strength of the wind that comes by itself
  const BREEZE_HOLD = 2;        // s
  const FIRST_BREEZE = [3.5, 5.5];   // s after the photograph is in view
  const NEXT_BREEZE = [22, 48];      // s between breezes
  const MOST_PIXELS = 1.6e6;    // drawn per frame; a phone at 3x needs 0.8e6
  const LEAN = 24;              // degrees a letter slants in a full gust
  // Boughs, branches and twigs: natural frequency (Hz) and damping.
  const BRANCHES = [[0.42, 0.2], [0.85, 0.17], [1.7, 0.14]];
  const MAPS = {
    light: '/images/home-willow-wind.webp?v=1',
    dark: '/images/home-night-wind.webp?v=1'
  };

  const between = ([a, b]) => a + random() * (b - a);

  // --- The wind ------------------------------------------------------------

  let clock = 0;                // s of wind simulated
  let strength = 0;             // what the wind is trying to reach
  let blowUntil = 0;
  let held = false;             // the pointer is on the words
  let power = 0;                // the wind at the left edge of the opening
  const branches = BRANCHES.map(() => ({ x: 0, v: 0 }));
  const past = new Float32Array(HISTORY * 4);   // newest first
  const powers = new Float32Array(256);         // one per step, for the letters
  let head = 0;

  // Irregular but smooth, about 0.55 to 1.1: a gust is never one even push.
  const bluster = t => 0.82 + 0.16 * sin(t * 1.9 + 0.4) + 0.1 * sin(t * 4.7 + 2) +
    0.06 * sin(t * 9.1);

  const spring = (s, f, damping, force) => {
    const w = 2 * PI * f;
    s.v += (w * w * (force - s.x) - 2 * damping * w * s.v) * STEP;
    s.x += s.v * STEP;
  };

  const stepWind = () => {
    clock += STEP;
    const blowing = held || clock < blowUntil;
    const goal = blowing ? strength * bluster(clock) : 0;
    power += (goal - power) * (1 - exp(-STEP / (goal > power ? 0.22 : 0.75)));
    if (!blowing && power < 0.0015) power = 0;
    branches.forEach((s, i) => spring(s, ...BRANCHES[i], power));
    head = (head + 1) & 255;
    powers[head] = power;
  };
  const powerAgo = seconds => powers[(head - min(255, Math.round(seconds / STEP))) & 255];

  // --- The letters ---------------------------------------------------------

  let letters = [];
  let layer = null;
  let loose = null;             // the element whose letters are out

  const settleLetters = () => {
    layer?.remove();
    loose?.classList.remove('is-loose');
    layer = loose = null;
    letters = [];
  };

  const loosen = element => {
    if (loose === element) return;
    const moving = new Map(letters.map(l => [l.key, l]));
    settleLetters();
    const frame = copy.getBoundingClientRect();
    const range = document.createRange();
    const walker = document.createTreeWalker(copy, NodeFilter.SHOW_TEXT);
    layer = document.createElement('div');
    layer.className = 'home-opening__letters';
    layer.setAttribute('aria-hidden', 'true');
    let key = 0;
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      const included = element.contains(node);
      const style = included ? getComputedStyle(node.parentElement) : null;
      for (let i = 0; i < node.data.length; i++) {
        key++;
        const char = node.data[i];
        if (!included || !char.trim()) continue;
        range.setStart(node, i);
        range.setEnd(node, i + 1);
        const box = range.getBoundingClientRect();
        if (!box.width) continue;
        const span = document.createElement('span');
        span.textContent = char;
        span.style.cssText = `left:${box.left - frame.left}px;top:${box.top - frame.top}px;` +
          `height:${box.height}px;line-height:${box.height}px;color:${style.color}`;
        if (style.textDecorationLine !== 'none') {
          span.style.textDecoration = style.textDecoration;
          span.style.textUnderlineOffset = style.textUnderlineOffset;
        }
        layer.append(span);
        const old = moving.get(key);
        letters.push({
          key, span,
          lag: max(0, box.left - frame.left) / FRONT + random() * 0.03,
          f: 2 + random() * 0.7,
          damping: 0.17 + random() * 0.05,
          // A thin letter weighs less than a wide one.
          give: (1.14 - min(0.4, box.width / 36)) * (0.92 + random() * 0.16),
          // Where the letter stands in the swirls that follow the front.
          phase: -(box.left - frame.left) * 0.021 + (box.top - frame.top) * 0.013,
          x: old ? old.x : 0, v: old ? old.v : 0, drawn: 0
        });
      }
    }
    copy.prepend(layer);         // first, so the last paragraph keeps its margin
    element.classList.add('is-loose');
    loose = element;
  };

  const stepLetters = () => {
    for (const l of letters) {
      const p = powerAgo(l.lag);
      spring(l, l.f, l.damping, p * l.give * (0.76 + 0.4 * sin(clock * 5.6 + l.phase)));
    }
  };
  const drawLetters = () => {
    let moving = false;
    for (const l of letters) {
      if (abs(l.x) > 0.006 || abs(l.v) > 0.05) moving = true;
      if (abs(l.x - l.drawn) < 0.002) continue;
      l.drawn = l.x;
      // Mostly a slant, with the letter's foot on its line, like grass.
      l.span.style.transform = `translateX(${(l.x * 1.2).toFixed(2)}px) ` +
        `rotate(${(l.x * LEAN * 0.24).toFixed(2)}deg) skewX(${(-l.x * LEAN).toFixed(2)}deg)`;
    }
    return moving;
  };

  // --- The photograph ------------------------------------------------------

  const VERTEX = `#version 300 es
  in vec2 corner; out vec2 uv;
  void main() { uv = vec2(corner.x, 1. - corner.y); gl_Position = vec4(corner * 2. - 1., 0., 1.); }`;

  const FRAGMENT = `#version 300 es
  precision highp float;
  in vec2 uv; out vec4 colour;
  uniform sampler2D photo, map;
  uniform vec4 past[${HISTORY}];    // boughs, branches, twigs, wind; newest first
  uniform vec2 size;                // of the photograph, px
  uniform float time, reach;        // reach: s of delay across the photograph

  float hash(vec2 p) {
    p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y);
  }
  float noise(vec2 p) {
    vec2 i = floor(p), f = fract(p); f = f * f * f * (f * (f * 6. - 15.) + 10.);
    return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x),
               mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
  }
  vec4 wind(float ago) {
    float s = clamp(ago / ${(HISTORY_STEP * STEP).toFixed(4)}, 0., ${HISTORY - 1}.001);
    int i = int(s);
    return mix(past[i], past[min(i + 1, ${HISTORY - 1})], fract(s));
  }
  // A bicubic that sharpens slightly, so a moving leaf stays as crisp as a
  // still one; with no movement it returns the photograph's own pixels.
  vec3 sharp(vec2 at) {
    const float k = -.9;
    vec2 p = at * size - .5, i = floor(p), f = p - i, f2 = f * f, f3 = f2 * f;
    vec2 a = k * (f3 - 2. * f2 + f), b = (k + 2.) * f3 - (k + 3.) * f2 + 1.;
    vec2 c = -(k + 2.) * f3 + (2. * k + 3.) * f2 - k * f, d = k * (f2 - f3);
    vec2 bc = b + c;
    vec2 p0 = (i - .5) / size, p1 = (i + .5 + c / bc) / size, p2 = (i + 2.5) / size;
    vec3 sum = texture(photo, vec2(p1.x, p1.y)).rgb * bc.x * bc.y;
    sum += texture(photo, vec2(p0.x, p1.y)).rgb * a.x * bc.y;
    sum += texture(photo, vec2(p2.x, p1.y)).rgb * d.x * bc.y;
    sum += texture(photo, vec2(p1.x, p0.y)).rgb * bc.x * a.y;
    sum += texture(photo, vec2(p1.x, p2.y)).rgb * bc.x * d.y;
    float total = bc.x * bc.y + (a.x + d.x) * bc.y + bc.x * (a.y + d.y);
    return clamp(sum / total, 0., 1.);
  }

  void main() {
    vec3 m = texture(map, uv).rgb;
    float shape = size.x / size.y;
    float grain = noise(uv * vec2(5., 3.) + 7.);          // each bough keeps its own habits
    vec4 w = wind(uv.x * reach + grain * .16);
    float blow = w.w;

    float sway = w.x * .5 + w.y * mix(.1, .55, grain) + w.z * mix(.34, .04, grain);
    vec2 leaf = uv * vec2(30., 30. / shape);
    vec2 flutter = vec2(noise(leaf + vec2(-time * 2.6, time * .7)),
                        noise(leaf + vec2(time * .9, -time * 2.2) + 31.)) - .5;
    vec2 broad = vec2(noise(uv * 6. + vec2(-time * 1.1, 3.)), noise(uv * 6. + vec2(9., time * .9))) - .5;
    vec2 move = m.r * (vec2(sway, -.2 * abs(sway)) * .0165 + (flutter * .0085 + broad * .012) * blow);

    // Water: long low ripples running downwind, finer towards the far bank.
    float far = mix(170., 70., smoothstep(.3, .95, uv.y));
    float roll = sin(uv.y * far - time * 3.1 + 5. * noise(uv * vec2(7., 16.) + vec2(-time * .5, 0.)));
    move += m.g * blow * vec2(roll * .0022, roll * .0016);
    move.y *= shape;

    vec3 c = sharp(uv - move);
    // Sun on the river, and lamps seen through leaves: both come and go.
    float lit = m.b * min(1., blow * 1.6);
    float glint = noise(uv * vec2(38., 120.) + vec2(-time * 2.2, time * 1.6)) +
                  noise(uv * vec2(90., 210.) + vec2(-time * 3.1, -time * 2.4)) - 1.;
    float lamp = smoothstep(.3, .75, noise(uv * vec2(34., 26.) + vec2(-time * 2.4, 0.))) - .62;
    c *= 1. + lit * mix(lamp * .85, glint * .34, step(.02, m.g));
    colour = vec4(c, 1.);
  }`;

  let photo = null;             // { canvas, gl, ... } once it has been needed
  let photoFailed = false;

  const theme = () => document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light';
  const maps = {};
  const loadMap = name => maps[name] ||= new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = reject;
    image.src = MAPS[name];
  }).then(image => { maps[name].image = image; return image; }).catch(() => null);

  const makePhoto = () => {
    const canvas = document.createElement('canvas');
    canvas.className = 'home-opening__wind';
    canvas.setAttribute('aria-hidden', 'true');
    const gl = canvas.getContext('webgl2', { alpha: true, antialias: false, depth: false });
    if (!gl) return null;
    const program = gl.createProgram();
    for (const [type, source] of [[gl.VERTEX_SHADER, VERTEX], [gl.FRAGMENT_SHADER, FRAGMENT]]) {
      const shader = gl.createShader(type);
      gl.shaderSource(shader, source);
      gl.compileShader(shader);
      gl.attachShader(program, shader);
    }
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return null;
    gl.useProgram(program);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([0, 0, 1, 0, 0, 1, 1, 1]), gl.STATIC_DRAW);
    const corner = gl.getAttribLocation(program, 'corner');
    gl.enableVertexAttribArray(corner);
    gl.vertexAttribPointer(corner, 2, gl.FLOAT, false, 0, 0);
    const at = name => gl.getUniformLocation(program, name);
    gl.uniform1i(at('photo'), 0);
    gl.uniform1i(at('map'), 1);
    canvas.addEventListener('webglcontextlost', () => { photoFailed = true; canvas.remove(); });
    return { canvas, gl, shown: '', textures: [gl.createTexture(), gl.createTexture()],
      past: at('past'), size: at('size'), time: at('time'), reach: at('reach') };
  };

  const setTexture = (unit, source) => {
    const { gl, textures } = photo;
    gl.activeTexture(gl.TEXTURE0 + unit);
    gl.bindTexture(gl.TEXTURE_2D, textures[unit]);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, source);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.MIRRORED_REPEAT);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.MIRRORED_REPEAT);
  };

  // The photograph on show, at the size it is on the screen. False until it
  // and its map have arrived.
  const readyPhoto = () => {
    if (photoFailed) return false;
    const name = theme();
    const image = figure.querySelector(`img[data-theme-photo="${name}"]`);
    const map = maps[name]?.image;
    if (!map) { loadMap(name); return false; }
    if (!image?.complete || !image.naturalWidth) return false;
    if (!photo && !(photo = makePhoto())) { photoFailed = true; return false; }
    // The canvas covers the same screen pixels as the photograph, or it would
    // be resampled and look soft beside it.
    const ratio = window.devicePixelRatio || 1;
    const box = image.getBoundingClientRect(), frame = figure.getBoundingClientRect();
    const snap = value => Math.round(value * ratio);
    const left = snap(box.left + window.scrollX), top = snap(box.top + window.scrollY);
    const across = snap(box.right + window.scrollX) - left;
    const down = snap(box.bottom + window.scrollY) - top;
    if (!across || !down) return false;
    const less = min(1, sqrt(MOST_PIXELS / (across * down)));
    const width = Math.round(across * less), height = Math.round(down * less);
    const shown = `${name} ${image.currentSrc} ${left} ${top} ${across} ${down}`;
    if (photo.shown !== shown) {
      const { canvas, gl } = photo;
      canvas.width = width;
      canvas.height = height;
      canvas.style.left = `${left / ratio - frame.left - window.scrollX}px`;
      canvas.style.top = `${top / ratio - frame.top - window.scrollY}px`;
      canvas.style.width = `${across / ratio}px`;
      canvas.style.height = `${down / ratio}px`;
      gl.viewport(0, 0, width, height);
      // Let the browser shrink the photograph, as it does for the page.
      const shrunk = document.createElement('canvas');
      shrunk.width = width;
      shrunk.height = height;
      const context = shrunk.getContext('2d');
      context.imageSmoothingQuality = 'high';
      context.drawImage(image, 0, 0, width, height);
      setTexture(0, shrunk);
      setTexture(1, map);
      gl.uniform2f(photo.size, width, height);
      gl.uniform1f(photo.reach, min(0.5, box.width / FRONT));
      photo.shown = shown;
      if (!canvas.isConnected) figure.append(canvas);
    }
    return true;
  };

  let photoLag = 0;             // s for a gust to get from the words to the photograph
  const drawPhoto = () => {
    let most = 0;
    for (const value of past) most = max(most, abs(value));
    const moving = most > 0.004;
    if (!moving || !inView || !readyPhoto()) {
      if (photo) photo.canvas.style.visibility = 'hidden';
      return moving;
    }
    const { gl, canvas } = photo;
    gl.uniform4fv(photo.past, past);
    gl.uniform1f(photo.time, clock % 1000);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    canvas.style.visibility = 'visible';
    canvas.style.opacity = min(1, most / 0.03).toFixed(3);
    return moving;
  };

  // What reaches the photograph left the words photoLag ago.
  const delay = [];
  const stepPast = () => {
    delay.push([branches[0].x, branches[1].x, branches[2].x, power]);
    if (delay.length > max(1, Math.round(photoLag / (STEP * HISTORY_STEP)))) {
      past.copyWithin(4, 0, past.length - 4);
      past.set(delay.shift(), 0);
      while (delay.length > Math.round(photoLag / (STEP * HISTORY_STEP)) + 1) delay.shift();
    }
  };

  // --- Running it ----------------------------------------------------------

  let frame = 0, last = 0, owed = 0, count = 0;
  let inView = false;

  const calm = () => {
    cancelAnimationFrame(frame);
    frame = 0;
    held = false;
    power = blowUntil = strength = owed = 0;
    for (const s of branches) s.x = s.v = 0;
    past.fill(0);
    powers.fill(0);
    delay.length = 0;
    settleLetters();
    if (photo) photo.canvas.style.visibility = 'hidden';
  };

  const tick = now => {
    owed = min(0.1, owed + (last ? (now - last) / 1000 : STEP));
    last = now;
    while (owed >= STEP) {
      owed -= STEP;
      stepWind();
      stepLetters();
      if (++count % HISTORY_STEP === 0) stepPast();
    }
    const lettersMove = drawLetters();
    const photoMoves = drawPhoto();
    const blowing = held || clock < blowUntil || power > 0;
    if (loose && !blowing && !lettersMove) settleLetters();
    if (blowing || lettersMove || photoMoves || delay.some(d => d[3] > 0.002)) {
      frame = requestAnimationFrame(tick);
    } else {
      calm();
      last = 0;
      planBreeze(NEXT_BREEZE);
    }
  };

  const blow = (element, force, seconds) => {
    if (reducedMotion.matches || document.hidden) return;
    clearTimeout(breezeTimer);
    const from = copy.getBoundingClientRect(), to = figure.getBoundingClientRect();
    // Beside the words, or under them on a phone.
    photoLag = min(0.7, (to.left >= from.right ? to.left - from.left : from.width * 0.4) / FRONT);
    strength = max(force, clock < blowUntil || held ? strength : 0);
    blowUntil = max(blowUntil, clock + seconds);
    if (!loose || element === copy) loosen(element);
    readyPhoto();
    if (!frame) { last = 0; frame = requestAnimationFrame(tick); }
  };

  let breezeTimer = 0;
  const planBreeze = wait => {
    clearTimeout(breezeTimer);
    if (!inView || reducedMotion.matches || document.hidden) return;
    breezeTimer = setTimeout(() => {
      if (!readyPhoto() && !photoFailed) planBreeze([1, 1]);
      else blow(words, BREEZE, BREEZE_HOLD);
    }, between(wait) * 1000);
  };

  words.addEventListener('pointerenter', event => {
    if (event.pointerType === 'touch') return;
    held = !reducedMotion.matches;
    blow(copy, GUST, GUST_HOLD);
  });
  words.addEventListener('pointerleave', () => { held = false; });
  words.addEventListener('click', () => blow(copy, GUST, TAP_HOLD));

  new IntersectionObserver(([entry]) => {
    inView = entry.isIntersecting;
    if (inView && !frame) planBreeze(FIRST_BREEZE);
    if (!inView) clearTimeout(breezeTimer);
  }, { threshold: 0.35 }).observe(figure);

  document.addEventListener('visibilitychange', () => {
    if (document.hidden) { clearTimeout(breezeTimer); calm(); last = 0; }
    else planBreeze(FIRST_BREEZE);
  });
  // The letters are placed for one layout and one theme.
  let width = window.innerWidth;
  window.addEventListener('resize', () => {
    if (window.innerWidth === width) return;    // a phone's toolbars sliding away
    width = window.innerWidth;
    calm();
    planBreeze(FIRST_BREEZE);
  });
  new MutationObserver(() => { calm(); planBreeze(FIRST_BREEZE); })
    .observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
  reducedMotion.addEventListener?.('change', () => { calm(); planBreeze(FIRST_BREEZE); });
})();
