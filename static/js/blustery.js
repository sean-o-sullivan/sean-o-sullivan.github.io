// A wind for the homepage's opening.
//
// "Blustery days" blows. With the pointer on the words, or after a tap on
// them, the words stir, and then gusts cross the opening from left to right:
// first the text, then the photograph. The lines move like cloth held at the
// margin, the letters lean like grass, and the full stops and commas blow away
// until it is calm again. Now and then a light breeze stirs the photograph and
// those two words by themselves.
//
// The photograph is the original. A WebGL canvas over it redraws its pixels
// where the wind has moved them, following a small map of what can move (red:
// leaves and grass, blue: water) and of the light that stays where it is
// behind them (green: the sun on the river, the lamps at night). With no wind
// that is the photograph again, pixel for pixel; the canvas is hidden and the
// plain image shows.
//
// The letters are copies laid exactly over the real text, which stays in place
// for reading, selecting and clicking. They are removed once they are still.
//
// Nothing here runs under reduced motion, and the loop stops with the wind.
(() => {
  'use strict';

  const copy = document.querySelector('.home-opening__copy');
  const words = document.querySelector('.blustery');
  const figure = document.querySelector('.home-opening__photograph');
  if (!copy || !words || !figure || typeof matchMedia !== 'function') return;

  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
  const { PI, sin, cos, exp, sqrt, abs, min, max, floor, atan, random } = Math;

  const ACROSS = 760;           // px/s; how fast a gust crosses a wide page
  const DOWN = 430;             // px/s; and a phone, with the photograph under the text
  const SLANT = 0.4;            // how much later it comes further down the page
  const WAVE = 125;             // px between the patches of wind behind its front
  const RUN = 0.66;             // their speed, against the front's
  const STEP = 1 / 120;         // s; fixed step for every spring
  const HISTORY = 40;           // samples of the wind the photograph can look back on
  const HISTORY_STEP = 6;       // steps between them, so 2 s in all
  const GUST = 1;               // strength under the pointer
  const GUST_HOLD = 1.1;        // s; the least a gust blows for
  const TAP_HOLD = 3.4;         // s
  const BREEZE = 0.42;          // strength of the wind that comes by itself
  const BREEZE_HOLD = 2;        // s
  const FIRST_BREEZE = [3.5, 5.5];   // s after the photograph is in view
  const NEXT_BREEZE = [22, 48];      // s between breezes
  const MOST_PIXELS = 1.6e6;    // drawn per frame; a phone at 3x needs 0.8e6
  const LEAN = 25;              // degrees a letter slants in a full gust
  const BILLOW = 9;             // px a line rises or falls at its loose end
  const PALE = 0.35;            // how much lighter a letter is when it leans most
  // Boughs, branches and twigs: natural frequency (Hz) and damping.
  const BRANCHES = [[0.42, 0.2], [0.85, 0.17], [1.7, 0.14]];
  const MAPS = {
    light: '/images/home-willow-wind.webp?v=2',
    dark: '/images/home-night-wind.webp?v=2'
  };

  const between = ([a, b]) => a + random() * (b - a);

  // --- The wind ------------------------------------------------------------

  let clock = 90 * random();    // s; where it starts decides how the wind will go
  let began = 0;                // when this wind got up
  let strength = 0;             // what the wind is trying to reach
  let blowUntil = 0;
  let held = false;             // the pointer is on the words
  let power = 0;                // the wind at the top left of the opening
  let stir = 0;                 // the first breath, on the words themselves
  let front = ACROSS;           // px/s
  const branches = BRANCHES.map(() => ({ x: 0, v: 0 }));
  const past = new Float32Array(HISTORY * 4);   // newest first
  const powers = new Float32Array(256);         // one per step, for the letters
  let head = 0;

  const blowing = () => held || clock < blowUntil;

  // A gust every second and a quarter or so, no two alike. After a tap they
  // weaken; under the pointer they keep coming.
  const bluster = t => (0.61 + 0.4 * cos(5 * (t - 0.4) + 0.7 * sin(t * 0.8 + began)) +
    0.08 * sin(t * 2.7 + began)) * (held ? 1 : 1 - 0.1 * min(4, t));

  const spring = (s, f, damping, force) => {
    const w = 2 * PI * f;
    s.v += (w * w * (force - s.x) - 2 * damping * w * s.v) * STEP;
    s.x += s.v * STEP;
  };

  const stepWind = () => {
    clock += STEP;
    const goal = blowing() ? strength * bluster(clock - began) : 0;
    power += (goal - power) * (1 - exp(-STEP / (goal > power ? 0.16 : 0.6)));
    if (!goal && power < 0.0015) power = 0;
    stir *= 1 - STEP / 0.3;
    branches.forEach((s, i) => spring(s, ...BRANCHES[i], power));
    head = (head + 1) & 255;
    powers[head] = power;
  };
  const powerAgo = seconds => powers[(head - min(255, Math.round(seconds / STEP))) & 255];

  // Smooth random hills, 0 to 1, about one unit across.
  const heights = Float32Array.from({ length: 1024 }, random);
  const noise = (x, y) => {
    const i = floor(x), j = floor(y);
    let u = x - i, v = y - j;
    u *= u * (3 - 2 * u);
    v *= v * (3 - 2 * v);
    const n = i * 73 + j * 151;
    const a = heights[n & 1023], b = heights[(n + 73) & 1023];
    const c = heights[(n + 151) & 1023], d = heights[(n + 224) & 1023];
    return a + (b - a) * u + (c - a + (a - b - c + d) * u) * v;
  };

  // --- The letters ---------------------------------------------------------

  let letters = [];
  let layer = null;
  let loose = null;             // the element whose letters are out
  let margin = 0, room = 0;     // px from the text to the page's left edge, and to
                                // whatever is on its right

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
    const near = words.getBoundingClientRect();
    const beside = figure.getBoundingClientRect();
    margin = frame.left;
    room = (beside.left >= frame.right ? beside.left : document.documentElement.clientWidth) -
      frame.left - 22;
    const nearX = (near.left + near.right) / 2 - frame.left;
    const nearY = (near.top + near.bottom) / 2 - frame.top;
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
        const x = box.left - frame.left, y = box.top - frame.top;
        const span = document.createElement('span');
        span.textContent = char;
        span.style.cssText = `left:${x}px;top:${y}px;` +
          `height:${box.height}px;line-height:${box.height}px;color:${style.color}`;
        if (style.textDecorationLine !== 'none') {
          span.style.textDecoration = style.textDecoration;
          span.style.textUnderlineOffset = style.textUnderlineOffset;
        }
        layer.append(span);
        const old = moving.get(key);
        letters.push({
          key, span, left: x, top: y,
          ink: style.color.replace(/^rgb\((.*)\)$/, 'rgba($1, '),
          lag: max(0, x + SLANT * y) / front,
          f: 2.3 + random() * 0.4,
          damping: 0.2 + random() * 0.04,
          // A thin letter weighs less than a wide one, and these two nothing.
          give: (1.14 - min(0.4, box.width / 36)) * (0.94 + random() * 0.12),
          light: element === copy && '.,'.includes(char),
          // Each line is held at the margin and loose at its end.
          slack: 0.25 + 0.75 * min(1, x / frame.width),
          near: exp(-(((x - nearX) / 70) ** 2) - ((y - nearY) / 26) ** 2),
          x: old ? old.x : 0, v: old ? old.v : 0,
          force: 0, rise: 0, turn: 0, push: 0, pale: 0, flight: null, still: true
        });
      }
    }
    copy.prepend(layer);         // first, so the last paragraph keeps its margin
    element.classList.add('is-loose');
    loose = element;
  };

  // Once a frame: the wind where each letter stands. Patches of it run behind
  // the front, as waves run over a field of wheat.
  const feelWind = () => {
    const drift = front * RUN * clock;
    for (const l of letters) {
      const p = powerAgo(l.lag);
      const across = (l.left - drift) / WAVE, down = (l.top + l.left * 0.3) / WAVE + clock * 0.35;
      const patch = noise(across, down);
      const next = noise(across + 0.1, down);
      const eddy = noise((l.left - drift * 1.3) / 40, l.top / 30 + clock * 0.9) - 0.5;
      l.force = p * l.give * (0.36 + 1.05 * patch + 0.4 * eddy) + stir * l.near;
      l.rise = p * l.slack * (2 * patch - 1);
      l.turn = p * l.slack * 2 * (next - patch) / (0.1 * WAVE);
      l.push = p * l.slack * patch;
      l.pale = min(1, p) * max(0, patch - 0.25) * 1.33;
    }
  };

  // A full stop or a comma is carried off to the right by a good gust. Once
  // the wind has dropped it comes back in from the left, to its own place.
  const carry = l => {
    let f = l.flight;
    if (!f) {
      if (l.x < 0.95 || !(held || clock < blowUntil - 0.8)) return;
      f = l.flight = { going: 'off', x: 0, y: 0, vx: 60, vy: -50 - 50 * random(), lane: 99 * random(), wait: 0 };
    }
    if (f.going === 'off') {
      f.vx += (front * 0.85 - f.vx) * 2.6 * STEP;
      f.vy += (900 * (noise(clock * 2.6, f.lane) - 0.5) - 1.5 * f.vy) * STEP;
      if (l.left + f.x > room) Object.assign(f, { going: 'nowhere', x: 0, y: 0, vx: 0, vy: 0 });
    } else if (f.going === 'nowhere') {
      if (blowing()) f.wait = clock + 0.3 + 0.9 * random();
      else if (clock > f.wait) Object.assign(f, { going: 'home', x: -(l.left + margin + 6), y: 60 * random() - 36 });
    } else {
      const w = 2 * PI * 0.55;
      f.vx -= (w * w * f.x + 2 * w * f.vx) * STEP;
      f.vy -= (w * w * f.y + 1.7 * w * f.vy) * STEP;
      f.vy += 260 * (noise(clock * 2.2, f.lane) - 0.5) * min(1, abs(f.x) / 60) * STEP;
      if (abs(f.x) < 0.15 && abs(f.y) < 0.15 && abs(f.vx) < 1) l.flight = null;
    }
    f.x += f.vx * STEP;
    f.y += f.vy * STEP;
  };

  const stepLetters = () => {
    for (const l of letters) {
      spring(l, l.f, l.damping, l.force);
      if (l.light) carry(l);
    }
  };

  const drawLetters = () => {
    let moving = false;
    for (const l of letters) {
      const { style } = l.span;
      if (l.flight) {
        const { going, x, y } = l.flight;
        const seen = going === 'nowhere' ? 0
          : max(0, min(1, (room - l.left - x) / 30, (l.left + margin + x) / 20));
        style.transform = `translate(${x.toFixed(2)}px,${y.toFixed(2)}px) ` +
          `rotate(${(x * 2.2).toFixed(1)}deg) scale(${(1 + 0.3 * min(1, abs(x) / 40)).toFixed(2)})`;
        style.color = `${l.ink}${seen.toFixed(2)})`;
        moving = true;
        continue;
      }
      const still = abs(l.x) < 0.006 && abs(l.v) < 0.05 && abs(l.rise) < 0.004;
      if (!still) moving = true;
      if (still && l.still) continue;
      l.still = still;
      // A slant with the letter's foot on its line, like grass, and the line
      // itself rising and falling.
      style.transform =
        `translate(${(l.x * 1.2 + l.push * 5).toFixed(2)}px,${(-l.rise * BILLOW).toFixed(2)}px) ` +
        `rotate(${(l.x * LEAN * 0.2 - atan(l.turn * BILLOW) * 180 / PI).toFixed(2)}deg) ` +
        `skewX(${(-l.x * LEAN).toFixed(2)}deg) scale(${(1 + l.rise * 0.07).toFixed(3)})`;
      style.color = `${l.ink}${(1 - l.pale * PALE).toFixed(2)})`;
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
  uniform sampler2D photo, map, plate;   // plate: the photograph, very soft
  uniform vec4 past[${HISTORY}];    // boughs, branches, twigs, wind; newest first
  uniform vec2 size, place, extent; // canvas pixels; px from the words, px across
  uniform float time, since, front;

  float hash(vec2 p) {                 // whole numbers, so it never wears out
    uvec2 q = uvec2(ivec2(p));
    uint n = q.x * 374761393u + q.y * 668265263u;
    n = (n ^ (n >> 13)) * 1274126177u;
    return float((n ^ (n >> 16)) & 65535u) / 65535.;
  }
  float noise(vec2 p) {
    vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f);
    return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x),
               mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
  }
  vec4 wind(float ago) {
    float s = clamp((ago - since) / ${(HISTORY_STEP * STEP).toFixed(4)}, 0., ${HISTORY - 1}.);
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

  const vec3 LUMA = vec3(.3, .59, .11);
  const float DIM = .03;            // keeps the darkest parts from dividing by nothing

  void main() {
    vec3 m = texture(map, uv).rgb;
    vec2 shape = vec2(1., size.x / size.y);
    vec2 at = place + uv * extent;                        // px, as for the letters
    vec4 w = wind((at.x + ${SLANT.toFixed(2)} * at.y) / front + .12 * noise(uv * vec2(5., 3.)));
    float blow = w.w;

    // Patches of it run over the leaves behind the front, as over the letters.
    float drift = front * ${RUN.toFixed(2)} * time;
    float gust = blow * (.35 + 1.1 * noise(vec2(at.x - drift, at.y + at.x * .3) / ${WAVE.toFixed(1)} + vec2(0., time * .35)));

    // How far a leaf has gone: its bough, its branch and its twig, then its own
    // flutter. Smooth enough that a leaf is moved and hardly stretched.
    float grain = noise(uv * vec2(7., 5.) + 7.);
    float sway = w.x * .55 + w.y * mix(.2, .6, grain) + w.z * mix(.3, .06, grain) + (gust - blow * .8) * .5;
    vec2 leaf = uv * 13. / shape;
    vec2 flutter = vec2(noise(leaf + vec2(-time * 3.4, time * .9)),
                        noise(leaf + vec2(time * 1.1, -time * 2.9) + 31.)) - .5;
    vec2 tremble = vec2(noise(leaf * 2.1 + vec2(-time * 6.4, time * 1.9) + 11.),
                        noise(leaf * 2.1 + vec2(time * 2.3, -time * 5.7) + 47.)) - .5;
    vec2 going = vec2(sway, -.22 * abs(sway)) * .042 + (flutter * .016 + tremble * .006) * gust;

    // Water: long low ripples running downwind, finer towards the far bank.
    float water = m.b;
    float fine = mix(170., 70., smoothstep(.3, .95, uv.y));
    float roll = sin(uv.y * fine - time * 3.6 + 5. * noise(uv * vec2(7., 16.) + vec2(-time * .7, 0.)));
    vec2 ripple = water * (1. - .85 * m.r) * gust * vec2(roll * .005, roll * .0034);

    vec2 one = uv - (m.r * going + ripple) * shape;
    vec3 c = sharp(one);
    vec3 a = (c + DIM) / (texture(plate, one).rgb + DIM);
    float la = dot(a, LUMA);        // above 1, brighter than what is around it

    // In front of a light the dark leaves move and the light stays. What is
    // darker than its surroundings is a leaf, what is brighter is light, and
    // where a gap has moved over an old leaf, the old leaf is still there.
    if (m.g > .004) {
      vec2 two = uv - ripple * shape;
      vec3 light = texture(plate, two).rgb + DIM, b = (sharp(two) + DIM) / light;
      float gap = smoothstep(1.15, 1.6, la);
      vec3 through = light * exp2(log2(a) * (1. - smoothstep(.85, 1.15, la)) +
        log2(b) * mix(smoothstep(.85, 1.15, dot(b, LUMA)), 1., gap)) - DIM;
      c = mix(c, through, m.g * smoothstep(.45, .85, la));
    }

    // The leaves turn in the wind: one shows its pale side, another its edge.
    float turning = noise(uv * 82. / shape + vec2(-time * 11., time * 3.)) +
                    noise(uv * 37. / shape + vec2(-time * 5., -time * 1.8) + 5.) - 1.;
    float shown = m.r * (1. - m.g) * (1. - water) * gust * turning * smoothstep(.8, 1.5, la);
    c = mix(c, vec3(dot(c, LUMA)) * vec3(1.03, 1.07, .97), clamp(shown * .6, 0., .5)) * (1. + shown * 1.1);
    // And each glint on the river comes and goes.
    float glint = noise(uv * vec2(90., 210.) / shape + vec2(-time * 8., time * 5.)) +
                  noise(uv * vec2(150., 330.) / shape + vec2(time * 6., -time * 9.)) - 1.;
    c += water * min(1., gust * 1.4) * clamp(glint * 3., -1., 1.) * max(c - texture(plate, uv).rgb, 0.);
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

  const UNIFORMS = ['past', 'size', 'place', 'extent', 'time', 'since', 'front'];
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
    ['photo', 'map', 'plate'].forEach((name, unit) => gl.uniform1i(gl.getUniformLocation(program, name), unit));
    canvas.addEventListener('webglcontextlost', () => { photoFailed = true; canvas.remove(); });
    return { canvas, gl, shown: '', textures: [0, 1, 2].map(() => gl.createTexture()),
      at: Object.fromEntries(UNIFORMS.map(name => [name, gl.getUniformLocation(program, name)])) };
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

  const shrink = (source, width, height) => {
    const small = document.createElement('canvas');
    small.width = width;
    small.height = height;
    const context = small.getContext('2d');
    context.imageSmoothingQuality = 'high';
    context.drawImage(source, 0, 0, width, height);
    return small;
  };
  // The photograph's light without its leaves: small, and blurred twice.
  const soften = source => {
    const [w, h] = [64, 48];
    const small = shrink(shrink(source, w * 4, h * 4), w, h);
    const context = small.getContext('2d');
    const picture = context.getImageData(0, 0, w, h), { data } = picture;
    const blur = (step, count, stride, lines) => {
      for (let line = 0; line < lines; line++) for (let c = 0; c < 3; c++) {
        const values = Array.from({ length: count }, (_, i) => data[line * stride + i * step + c]);
        const value = i => values[max(0, min(count - 1, i))];
        for (let i = 0; i < count; i++) {
          data[line * stride + i * step + c] =
            (value(i - 2) + 4 * value(i - 1) + 6 * value(i) + 4 * value(i + 1) + value(i + 2)) / 16;
        }
      }
    };
    blur(4, w, w * 4, h);
    blur(w * 4, h, 4, w);
    context.putImageData(picture, 0, 0);
    return small;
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
      const { canvas, gl, at } = photo;
      canvas.width = width;
      canvas.height = height;
      canvas.style.left = `${left / ratio - frame.left - window.scrollX}px`;
      canvas.style.top = `${top / ratio - frame.top - window.scrollY}px`;
      canvas.style.width = `${across / ratio}px`;
      canvas.style.height = `${down / ratio}px`;
      gl.viewport(0, 0, width, height);
      // Let the browser shrink the photograph, as it does for the page.
      const shrunk = shrink(image, width, height);
      setTexture(0, shrunk);
      setTexture(1, map);
      setTexture(2, soften(shrunk));
      const text = copy.getBoundingClientRect();
      gl.uniform2f(at.size, width, height);
      gl.uniform2f(at.place, box.left - text.left, box.top - text.top);
      gl.uniform2f(at.extent, box.width, box.height);
      photo.shown = shown;
      if (!canvas.isConnected) figure.append(canvas);
    }
    return true;
  };

  const drawPhoto = () => {
    let most = 0;
    for (const value of past) most = max(most, abs(value));
    const moving = most > 0.004;
    if (!moving || !inView || !readyPhoto()) {
      if (photo) photo.canvas.style.visibility = 'hidden';
      return moving;
    }
    const { gl, canvas, at } = photo;
    gl.uniform4fv(at.past, past);
    gl.uniform1f(at.time, clock);
    gl.uniform1f(at.since, (count % HISTORY_STEP) * STEP);
    gl.uniform1f(at.front, front);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    canvas.style.visibility = 'visible';
    canvas.style.opacity = min(1, most / 0.03).toFixed(3);
    return moving;
  };

  const stepPast = () => {
    past.copyWithin(4, 0, past.length - 4);
    past.set([branches[0].x, branches[1].x, branches[2].x, power], 0);
  };

  // --- Running it ----------------------------------------------------------

  let frame = 0, last = 0, owed = 0, count = 0;
  let inView = false;

  const calm = () => {
    cancelAnimationFrame(frame);
    frame = 0;
    held = false;
    power = blowUntil = strength = stir = owed = 0;
    clock = 90 * random();
    for (const s of branches) s.x = s.v = 0;
    past.fill(0);
    powers.fill(0);
    settleLetters();
    if (photo) photo.canvas.style.visibility = 'hidden';
  };

  const tick = now => {
    owed = min(0.1, owed + (last ? (now - last) / 1000 : STEP));
    last = now;
    feelWind();
    while (owed >= STEP) {
      owed -= STEP;
      stepWind();
      stepLetters();
      if (++count % HISTORY_STEP === 0) stepPast();
    }
    const lettersMove = drawLetters();
    const photoMoves = drawPhoto();
    const windy = blowing() || power > 0;
    if (loose && !windy && !lettersMove && powerAgo(1.8) < 0.002) settleLetters();
    if (windy || loose || photoMoves) {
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
    front = to.left >= from.right ? ACROSS : DOWN;
    if (!blowing()) { began = clock; strength = 0; }
    strength = max(force, strength);
    blowUntil = max(blowUntil, clock + seconds);
    if (element === copy) stir = 0.8;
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

  // The light behind the opening bends with this wind (mane.js).
  window.PortfolioWind = {
    past,
    front: () => front,
    since: () => (count % HISTORY_STEP) * STEP,
    blowing: () => Boolean(frame)
  };

  words.addEventListener('pointerenter', event => {
    if (event.pointerType === 'touch') return;
    blow(copy, GUST, GUST_HOLD);
    held = !reducedMotion.matches;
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
