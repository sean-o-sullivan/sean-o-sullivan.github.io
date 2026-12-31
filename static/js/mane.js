// The light behind the homepage: one picture from the top of the page to its
// foot. A crest under the opening, and the mane the wind draws off it; rays
// going down behind the timeline; and a second crest under the last line. By day
// it is ink on the paper of the page, and by night the northern lights.
//
// The mane is a field of strands in a wind that is worked out (air.js). Each
// strand has a length and a thickness of its own, and moves as a tapering stem of
// that size would: that sets how stiff it is, how slowly it sways and how far the
// wind lays it over. The opening's photograph stands in the same wind. The air
// divides over it, comes off its edges and rolls up behind it, and takes the
// warmth of the ground along. The strands in front of it stand in air of their
// own.
//
// The wind of "blustery days" (blustery.js), a pointer or a finger passed
// through, and the page itself as it is scrolled all move the same air. At the
// foot, where the last line is about breathing, the light breathes.
//
// It never repeats. The colours, the swell and the gusts are worked out from the
// time in UTC, so everyone sees the same weather, and each day grows its own
// strands. At midnight the light sinks, and the next day's comes up.
//
// The stars behind it by night are the real ones, where they stand over Limerick
// at that moment (sky.js): to the south over the opening, and to the north at the
// foot. They stay when the light sinks, and pass behind the words.
//
// It is one WebGL2 canvas, a little taller than the window, that follows it down
// the page. It lies over the photograph and under everything else. Behind words
// it is softer and paler, so they stay easy to read. It scrolls with the page
// because Safari on an iPhone draws nothing fixed under its toolbar. The header
// has no ground of its own: it shows this same light, and what is scrolled under
// it fades into that. The picture rests when the tab is hidden and keeps still
// under reduced motion. Without WebGL2 the ground is plain.
(() => {
  'use strict';

  const page = document.querySelector('.home-record');
  const words = document.querySelector('.home-opening__copy');
  const figure = document.querySelector('.home-opening__photograph');
  const lastWords = document.querySelector('.experience-list');
  const ending = document.querySelector('.home-footer p');
  if (!page || !words || !figure || !lastWords || !ending || !window.Air || typeof matchMedia !== 'function') return;

  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
  const { PI, abs, atan, ceil, cos, exp, floor, imul, log, max, min, round, sin, sqrt } = Math;
  const clamp = (value, low, high) => max(low, min(high, value));

  const COLOUR = .6;            // how much of it there is
  const WIND = .4;              // and how much it moves
  const DAY = 86400;            // s
  const RISE = 2.6;             // s for the light to come up
  const BREATH = 10;            // s; in for four, out for six
  const DEEP_FRAME = 1 / 20;    // s between pictures, where there are only rays, or
                                // once nobody has touched the page for a while
  const IDLE = 45;              // s
  const CALM_FRAME = 1 / 30;    // by a crest
  const LIVELY_FRAME = 1 / 60;  // and when something is happening
  const MOST_PIXELS = 3e6;      // drawn per picture
  const SHARPEST = 1.5;         // canvas pixels per CSS px; the grain wants no more
  const SPARE = 200;            // px drawn above and below the window
  const TOO_SLOW = .09;         // s; a dozen pictures like this and it is drawn smaller,
  const HELD_BACK = .7;         // but not when it is the browser that waits this long
  const CORNER = 24;            // px; the photograph's, as in home.css
  const MARGIN = .15;           // of the page's width, that the field goes on past each side
  const HISTORY = 40;           // samples of the wind, as in blustery.js
  const TEXTS = 40;             // the most lines of text there can be before the stars
  const RADIAN = 487;           // px it takes up in the sky, so 8.5 for a degree
  const LOOK = 2 * atan(72 / RADIAN);     // rad; how far up we look, which is 144 px over the horizon
  const BAR = 56, FADE = 36;    // px; the header, and what fades out under it, as in home.css

  // The wind and the strands.
  const BREEZE = 300 * sqrt(WIND);                // px/s, well above the strands
  const SHIVER = .5;            // how uneven its smallest gusts are
  const MEASURE = 270;          // px; the strand all the others are compared with:
  const THICK = 5;              // px; its thickness,
  const YIELD = 3.2;            // how far the breeze would bend it if it did not give way,
  const SWAY = .5;              // Hz; how fast it sways left to itself,
  const DAMPING = .07;          // and how soon it stops, besides the air's own part in that
  const POLLEN = 9;             // grains a second off each 1000 px of the field, in the breeze
  // How a stem that tapers to a point bends: its two slowest modes, as the angle
  // and the reach they give at five places along it. (The second sways 2.425
  // times as fast.)
  const ALONG = [.1, .3, .5, .7, .9];
  const ANGLE = [[.0990, .3727, .7869, 1.4015, 2.2947], [-.0741, -.1841, -.0336, .9534, 4.0271]];
  const OUT = [[.0048, .0500, .1632, .3781, .7423], [-.0037, -.0313, -.0607, .0096, .4571]];
  const MASS = [.00519, .00060], SECOND = 2.425;
  const FLAT = 1.7;             // rad; laid right over, its tip hanging a little

  // By day one ink, from faint to the black of the words, on the page's paper. By
  // night three families of light, from faint to strongest: two that stand side by
  // side, and one the strands turn to as they rise.
  const INK = ['#f2f0ee', '#d6d4d1', '#a19e9a', '#494745', '#0a0908'];
  const PAPER = ['#fbf7f4'], WASH = ['#f6f3f0'];
  const OCEAN = ['#0b1c52', '#1546ae', '#2f93ea', '#9bebf2', '#f2fffa'];
  const AURORA = ['#05302f', '#0c6d5a', '#25c48c', '#a8f7cc', '#f4ffe9'];
  const TIPS = ['#260f58', '#5a2bbc', '#a64be4', '#eaa8ff', '#fff0ff'];
  // The night's sky from the horizon up, and the four tints of its deep.
  const EVENING = ['#0d4c66', '#102e70', '#1c1a59', '#120f33'];
  const DEEP_NIGHT = ['#0b2a63', '#20145e', '#08393f', '#3a1254'];

  const glsl = colours => colours.map(hex =>
    `vec3(${[1, 3, 5].map(i => (parseInt(hex.slice(i, i + 2), 16) / 255).toFixed(4))})`).join(', ');

  const LINE = 512;             // samples along each crest
  const LEVELS = 8;             // the rays, from sharp to blurred
  const ROWS = 2 * (1 + LEVELS);
  const PARTS = 18;             // straight pieces in a strand

  const SHARED = `#version 300 es
  precision highp float;
  precision highp int;
  precision highp sampler2D;
  uniform vec2 size;                // px of the page the canvas covers now
  uniform float top, ratio;         // where that starts; canvas pixels per px
  uniform float time, night, much;
  uniform int today;
  // One of each for the opening and for the foot of the page.
  uniform vec4 words[2];            // left, top, right, bottom
  uniform vec4 stand[2];            // the crest, how high its sky, how tall its field,
                                    // and how far up its strands the light goes
  uniform sampler2D lines;          // along each crest: its swell, then its rays
  uniform vec4 photo;               // left, top, right, bottom

  float hash(ivec2 p) {             // whole numbers, so it never wears out
    uvec2 q = uvec2(p + today);
    uint n = q.x * 374761393u + q.y * 668265263u;
    n = (n ^ (n >> 13)) * 1274126177u;
    return float((n ^ (n >> 16)) & 65535u) / 65535.;
  }
  float noise(vec2 p) {
    vec2 i = floor(p), f = p - i;
    f = f * f * f * (f * (f * 6. - 15.) + 10.);
    ivec2 q = ivec2(i);
    return mix(mix(hash(q), hash(q + ivec2(1, 0)), f.x),
               mix(hash(q + ivec2(0, 1)), hash(q + ivec2(1, 1)), f.x), f.y);
  }
  float line(float x, int k, float row) {
    return textureLod(lines, vec2((x / size.x + ${MARGIN}) / ${(1 + 2 * MARGIN).toFixed(2)},
      (float(k * ${1 + LEVELS}) + row + .5) / ${ROWS}.), 0.).r;
  }
  float edgeAt(float x, int k) { return stand[k].x + line(x, k, 0.); }
  // How far this is into the words, and so how soft and how pale.
  float calmAt(vec2 at, int k) {
    vec2 far = max(max(words[k].xy - at, at - words[k].zw), 0.);
    return 1. - smoothstep(0., 1., length(far / vec2(120., 70.)));
  }
  // How far in from the photograph's edge this is.
  float insideAt(vec2 at) {
    vec2 q = abs(at - .5 * (photo.xy + photo.zw)) - .5 * (photo.zw - photo.xy) + ${CORNER}.;
    return ${CORNER}. - length(max(q, 0.)) - min(max(q.x, q.y), 0.);
  }`;

  // --- One strand ----------------------------------------------------------

  const STRAND = `${SHARED}
  in vec2 part;                     // how far along it, and which side of it
  in vec4 stem;                     // its foot, length, thickness and light
  in vec4 pose;                     // how it leans and arches in still air; its colour
  in vec2 sway;                     // how far the wind has bent each of its modes
  uniform int field;                // behind the photograph, before it, or at the foot
  out vec3 across;
  flat out vec4 which;
  void main() {
    int k = field / 2, steps = int(part.x * ${PARTS}. + .5);
    vec2 p = vec2(stem.x, edgeAt(stem.x, k) + 1.), way = vec2(0., -1.);
    float behind = 0.;              // px of it that are behind words so far
    for (int i = 0; i <= steps; i++) {
      float s = (float(min(i, ${PARTS - 1})) + .5) / ${PARTS}.;
      float rest = pose.x + pose.y * (1. - exp(-pose.z * s));
      float more = s * (sway.x * (.881 + s * (1.007 + s * (.525 + s * .462)))
                      + sway.y * (-1.402 + s * (5.610 + s * (-14.568 + s * 17.357))));
      float room = more > 0. ? max(.2, ${FLAT} - rest) : ${FLAT} + rest, turn = rest + more / sqrt(1. + more * more / (room * room));
      way = vec2(sin(turn), -cos(turn));
      if (i < steps) {
        p += way * stem.y / ${PARTS}.;
        behind += calmAt(p, k) * stem.y / ${PARTS}.;
      }
    }
    // It carries its light up from the crest, and loses it on the way.
    float patches = mix(.45, 1.4, smoothstep(.15, .85, noise(vec2(stem.x / 210. + 3.1, time * .06))))
      * mix(.75, 1.25, noise(vec2(stem.x / 58., time * .11 + 9.)));
    float shine = stem.w * exp(-1.9 * part.x / max(stand[k].w * patches, .02));
    // On a wide page a strand goes out as it gets behind words, some sooner than
    // others, so that no straight edge shows.
    if (photo.x > words[0].z) shine *= exp(-behind / (90. * pow(hash(ivec2(gl_InstanceID, 77)) + .15, 1.5) + 8.));
    // Behind words it is out of focus. No strand is thinner than a pixel.
    float wide = stem.z * (1. - .92 * part.x) * (1. + 2.4 * calmAt(p, k)), least = 1.3 / ratio;
    shine *= stem.z * (1. - .92 * part.x) / max(wide, least);
    wide = max(wide, least);
    p += vec2(-way.y, way.x) * part.y * wide;
    across = vec3(part.y, 0., shine);
    which = field == 1 ? vec4(0., 0., 1. - pose.w, pose.w) : vec4(1. - pose.w, pose.w, 0., 0.);
    gl_Position = vec4(p.x / size.x * 2. - 1., 1. - (p.y - top) / size.y * 2., 0., 1.);
  }`;

  const SOFT = `#version 300 es
  precision highp float;
  in vec3 across;                   // how far from its middle, and how bright that is
  flat in vec4 which;
  out vec4 light;
  void main() {
    float in_ = max(0., 1. - dot(across.xy, across.xy));
    light = which * across.z * in_ * in_;
  }`;

  // A grain of pollen on the air.
  const MOTE = `${SHARED}
  in vec2 corner;
  in vec4 mote;                     // where it is, its size and its light
  uniform int field;
  out vec3 across;
  flat out vec4 which;
  void main() {
    float least = 1.4 / ratio, wide = max(mote.z, least);
    across = vec3(corner * 2. - 1., mote.w * (1. - calmAt(mote.xy, field / 2)) * mote.z / wide);
    which = field == 1 ? vec4(0., 0., .35, .65) : vec4(.35, .65, 0., 0.);
    vec2 p = mote.xy + across.xy * wide;
    gl_Position = vec4(p.x / size.x * 2. - 1., 1. - (p.y - top) / size.y * 2., 0., 1.);
  }`;

  // --- The whole picture ---------------------------------------------------

  const VERTEX = `#version 300 es
  in vec2 corner; void main() { gl_Position = vec4(corner * 2. - 1., 0., 1.); }`;

  const FRAGMENT = `${SHARED}
  out vec4 colour;
  uniform float bottom, split;      // the page's end; where one crest's part gives way to the other's
  uniform float risen;              // how far up the light of the whole page is
  uniform vec2 rise, most;          // and of each crest; the deepest it goes behind words
  uniform float bar;                // where the header ends, if it is out
  uniform vec4 room[2];             // the air's grid: left, top, and its size
  uniform sampler2D strands, over, foot;

  vec3 ramp(float i, vec3 a, vec3 b, vec3 c, vec3 d, vec3 e) {
    vec3 o = mix(a, b, smoothstep(.16, .40, i));
    o = mix(o, c, smoothstep(.38, .62, i));
    o = mix(o, d, smoothstep(.58, .82, i));
    return mix(o, e, smoothstep(.80, 1., i));
  }
  vec3 above(float v, vec3 a, vec3 b, vec3 c, vec3 d) {
    return mix(mix(a, b, smoothstep(0., .2, v)), mix(c, d, smoothstep(.42, .8, v)), smoothstep(.12, .5, v));
  }
  // How warm the air is here, smoothly between its cells.
  float smoothly(sampler2D air, vec2 uv) {
    vec2 cells = vec2(textureSize(air, 0)), p = uv * cells - .5, i = floor(p), f = p - i, g = 1. - f;
    vec2 w0 = g * g * g / 6., w1 = (4. - 6. * f * f + 3. * f * f * f) / 6., w3 = f * f * f / 6., w2 = 1. - w0 - w1 - w3;
    vec2 s0 = w0 + w1, s1 = w2 + w3, t0 = (i - .5 + w1 / s0) / cells, t1 = (i + 1.5 + w3 / s1) / cells;
    return s0.y * (s0.x * textureLod(air, t0, 0.).r + s1.x * textureLod(air, vec2(t1.x, t0.y), 0.).r)
         + s1.y * (s0.x * textureLod(air, vec2(t0.x, t1.y), 0.).r + s1.x * textureLod(air, t1, 0.).r);
  }

  // The rays this far under a crest. Each has the soft edge a shadow has, that
  // widens as it goes.
  float raysAt(float x, int k, float deep) {
    float soft = (1.5 + .075 * max(deep, 0.)) / (size.x * ${((1 + 2 * MARGIN) / LINE * 1.15).toFixed(6)});
    return smoothstep(.4, 1.8, line(x, k, 1. + clamp(log2(soft), 0., ${LEVELS - 1}.)));
  }

  void main() {
    vec2 at = vec2(gl_FragCoord.x, size.y * ratio - gl_FragCoord.y) / ratio + vec2(0., top);
    int k = at.y < split ? 0 : 1;
    float high = stand[k].y;
    float h = edgeAt(at.x, k) - at.y, deep = max(-h, 0.);
    float below = at.y - stand[0].x, slant = at.x - .22 * below;
    ivec2 speck = ivec2(gl_FragCoord.xy) + ivec2(0, int(top * ratio));
    float grain = hash(speck + 7) + hash(speck + 9173) - 1.;
    // Behind words the light is held back, up to an uneven edge, as if the strands
    // there were not all as tall. Over the photograph there is no room for one.
    float along = at.x - .35 * h, tall = noise(vec2(along / 34., 41.)) + .6 * noise(vec2(along / 11., 43.)) - .8;
    float calm = calmAt(at + vec2(0., k == 1 || photo.x > words[0].z ? 48. * tall : 0.), k);

    // The light spills over the photograph's edges a little, stands in front of
    // its foot, and passes over it where it goes under the header.
    float inside = insideAt(at), open = smoothstep(bar - 8., bar + ${FADE}., at.y), hidden = 0.;
    if (inside > -1.) hidden = smoothstep(-1., 1., inside) * (1. - .9 * exp(-max(inside, 0.) / 5.))
      * (1. - .96 * exp(-max(photo.w - at.y, 0.) / 20.)) * open;

    // By night two families of colour stand side by side and wander into each other.
    float light = 0., warm = 0., front = 0., air = 0., rays = raysAt(slant, 0, below), family = 0., crowd = 0.;
    if (deep < 900.) {
      family = noise(vec2((at.x - .30 * h) / 340. - time * .012, time * .03 + 60. + deep / 900.));
      crowd = line(at.x, k, 2.);
    }
    if (h > -1.) {
      // The strands, the glow at their feet, and the warm air that rises off it.
      vec4 lit = texelFetch(strands, ivec2(gl_FragCoord.xy), 0);
      vec2 uv = (at - room[k].xy) / room[k].zw;
      air = k == 0 ? smoothly(over, uv) : smoothly(foot, uv);
      float feet = rise[k] * crowd, mist = mix(.17, .34, night) * smoothstep(.02, .8, air) * smoothstep(0., 24., h)
        * (1. - .7 * smoothstep(0., .8, h / high)) * rise[k] * (.45 + .55 * much) * mix(1., .5, calm);
      float glow = feet * (.40 * exp(-max(h, 0.) / 14.) + mix(.08, .16, night) * exp(-max(h, 0.) / 90.)), seen = 1. - hidden;
      light = (lit.r + lit.g + glow + mist) * seen + (lit.b + lit.a) * (1. + .5 * night) + .32 * feet * exp(-max(h, 0.) / 5.5);
      front = (lit.b + lit.a) / (light + .001);
      light = 1.02 * (1. - exp(-light));
      warm = (lit.g * seen + lit.a + smoothstep(.3, .7, family) * (glow + mist + .01)) /
        ((lit.r + lit.g) * seen + lit.b + lit.a + glow + mist + .01);
    }
    if (h < 1. && deep < 900.) {
      // Under a crest its light goes down in rays, sharp near the strands that
      // cast them and softer the further they go, as shadows are.
      float own = k == 0 ? rays : raysAt(at.x - .22 * deep, 1, deep);
      float under = (.94 * exp(-pow(deep / (22. + 16. * min(crowd, 1.2)), .85)) + .36 * much * exp(-deep / 150.) * own * smoothstep(0., 60., deep)) * rise[k];
      light = mix(under, light, smoothstep(-.8, .8, h));
      warm = mix(smoothstep(.16, .88, family), warm, smoothstep(-70., -2., h));
    }

    vec3 ink = vec3(0.);
    float a = 0.;
    light *= smoothstep(0., .12, rise[k]) * smoothstep(0., 130., at.y);
    if (light > .002) {
      light = mix(1.06 * pow(light, 1.75), .92 * pow(light, 1.32), night);
      light = mix(light, most[k] * (1. - exp(-light / most[k])), max(calm, 1. - smoothstep(bar - 20., bar + 110., at.y)));
      // The photograph is darker than the paper: faint ink would lie on it as a white
      // veil. It is thin and grey there, but for the strands in front.
      float veil = (1. - night) * open * (1. - exp(-max(inside, 0.) / 12.)) * (1. - .8 * smoothstep(.2, .8, front));
      float i = clamp(light + grain * mix(.06, .09, night) * smoothstep(.01, .25, light), 0., 1.);
      a = smoothstep(0., mix(.2, .62, veil), mix(light, i, night));
      ink = night < .5 ? ramp(mix(i, .34 + .66 * i, veil), ${glsl(INK)})
        : mix(mix(ramp(i, ${glsl(OCEAN)}), ramp(i, ${glsl(AURORA)}), warm), ramp(i, ${glsl(TIPS)}), .85 * smoothstep(.10, .62, max(h, 0.) / stand[k].z));
    }

    // Behind it, the sky over a crest, and the deep below: slow tints, and the
    // last of the rays. The air carries the warm colours of the horizon up with it.
    float v = clamp(h / high - .6 * air + .1, 0., 1.);
    float sky = (1. - smoothstep(.55, 1., clamp(h / high, 0., 1.))) * smoothstep(-.8, .8, h) * rise[k] * min(1., much) * mix(1., .72, calm);
    vec3 behind = mix(${glsl(WASH)}, above(v, ${glsl(EVENING)}), night);
    float depths = smoothstep(60., 700., below) * (1. - sky) * (.42 + .50 * rays) * min(1.3, much) * risen;
    if (depths > 0.) {
      vec2 p = vec2(slant, at.y) / vec2(420., 760.);
      float one = smoothstep(.25, .75, noise(p + vec2(time * .018, 11.))), two = smoothstep(.25, .75, noise(p * 1.3 + vec2(31., time * .022)));
      float three = smoothstep(.3, .7, noise(p * .8 + vec2(-time * .015, 57.)));
      vec3 dark[4] = vec3[4](${glsl(DEEP_NIGHT)});
      vec3 tint = mix(${glsl(WASH)}, mix(mix(dark[0], dark[1], one), mix(dark[2], dark[3], two), three), night);
      behind = mix(behind, tint, depths / max(depths + sky, .001));
      sky = sky + depths;
    }
    sky = clamp(sky + grain * .03 * smoothstep(0., .3, sky), 0., 1.);
    sky *= 1. - hidden;

    float last = smoothstep(0., 56., bottom - at.y);
    sky *= last;
    a = clamp(a * last + grain / 255., 0., 1.);
    // By day the photograph's foot fades into the paper, or its straight edge would
    // show between two strands.
    float paper = (1. - night) * open * smoothstep(-2., 0., inside) * exp(-max(photo.w - at.y - 1., 0.) / 9.) * (1. - sky);
    colour = vec4(mix(behind * sky + ${glsl(PAPER)} * paper, ink, a), 1. - (1. - sky - paper) * (1. - a));
  }`;

  // --- A star --------------------------------------------------------------

  const STAR = `${SHARED}
  in vec2 corner;
  in vec4 star;                     // which way it is, and how bright
  in vec3 tint;
  uniform mat3 turn;                // from there to right, up and ahead of us (sky.js)
  uniform vec4 view;                // where on the page we look, px to a radian, and how far up
  uniform int field;                // over which crest
  uniform vec4 text[${TEXTS}];           // the lines of text there: left, top, right, bottom
  uniform int texts;
  uniform float shown;
  out vec2 at, from;                // where on the page this is, and how far from its middle
  flat out vec4 bright;             // in each colour; and how wide it is
  void main() {
    vec3 p = turn * star.xyz;
    float up = p.y * cos(view.w) + p.z * sin(view.w);
    gl_Position = vec4(2., 2., 0., 1.);
    if (up < 0. || p.z < -.6) return;
    // No figure among the stars loses its shape, however far to the side it is.
    vec2 middle = view.xy + 2. * view.z * vec2(p.x, -p.y) / (1. + p.z);
    float h = edgeAt(middle.x, field) - middle.y, high = stand[field].y;
    if (h < 0. || h > 1.2 * high) return;
    // A star behind a line of text would look like a full stop.
    float clear = 1.;
    for (int n = 0; n < texts; n++) {
      clear = min(clear, smoothstep(1., 6., length(max(max(text[n].xy - middle, middle - text[n].zw), 0.))));
    }
    if (clear == 0.) return;
    // The lower it is, the more air its light comes through (Rozenberg 1966):
    // that dims it, reddens it, and makes it twinkle.
    float air = 1. / (up + .025 * exp(-11. * up)), beat = time * 4., own = float(gl_InstanceID);
    vec3 flash = vec3(noise(vec2(beat, own)), noise(vec2(beat + .4, own)), noise(vec2(beat + .8, own)));
    bright.rgb = star.w * tint * exp(-vec3(.13, .18, .28) * (air - 1.)) * (1. + min(.09 * air, .6) * (2. * flash - 1.));
    bright.rgb *= shown * clear * smoothstep(0., 50., h) * (1. - smoothstep(high, 1.2 * high, h)) * mix(1., .75, calmAt(middle, field));
    bright.a = max(.65, 1.25 / ratio);
    float most = max(bright.r, max(bright.g, bright.b)) * .4225 / (bright.a * bright.a);
    float reach = max(bright.a * sqrt(pow(1. + most * 2300., .385) - 1.), 4.3 * sqrt(max(pow(most * 9.7, .625) - 1., 0.)));
    from = (corner * 2. - 1.) * reach;
    at = middle + from;
    gl_Position = vec4(at.x / size.x * 2. - 1., 1. - (at.y - top) / size.y * 2., 0., 1.);
  }`;

  const DOT = `${SHARED}
  in vec2 at, from;
  flat in vec4 bright;
  uniform sampler2D strands;
  out vec4 colour;
  void main() {
    // A small sharp disc, and round the brightest a glow. The northern lights
    // hide no star, but they outshine it.
    float far = dot(from, from);
    vec3 light = bright.rgb * .4225 / (bright.a * bright.a) * (pow(1. + far / (bright.a * bright.a), -2.6) + .0042 * pow(1. + far / 18.5, -1.6));
    light *= exp(-5. * dot(texelFetch(strands, ivec2(gl_FragCoord.xy), 0), vec4(1.))) * smoothstep(3., -3., insideAt(at));
    vec3 seen = pow(1.004 - exp(-light), vec3(.4545)) - .0813;
    colour = vec4(seen, max(seen.r, max(seen.g, seen.b)));
  }`;

  const canvas = document.createElement('canvas');
  canvas.className = 'home-mane';
  canvas.setAttribute('aria-hidden', 'true');
  const gl = canvas.getContext('webgl2', { alpha: true, antialias: false, depth: false });
  if (!gl) return;

  let kit = null;               // the programs, buffers and textures, once they are ready
  const compile = (vertex, fragment) => {
    const program = gl.createProgram();
    for (const [type, source] of [[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, fragment]]) {
      const shader = gl.createShader(type);
      gl.shaderSource(shader, source);
      gl.compileShader(shader);
      gl.attachShader(program, shader);
    }
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return null;
    const at = {};
    for (let n = gl.getProgramParameter(program, gl.ACTIVE_UNIFORMS); n--;) {
      const name = gl.getActiveUniform(program, n).name.replace('[0]', '');
      at[name] = gl.getUniformLocation(program, name);
    }
    return { program, at };
  };
  const texture = filter => {
    const made = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, made);
    for (const [name, value] of [[gl.TEXTURE_MIN_FILTER, filter], [gl.TEXTURE_MAG_FILTER, filter],
      [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, name, value);
    return made;
  };
  // Numbers for one input of a shader, from a buffer of its own.
  const feed = (program, name, width, each) => {
    const buffer = gl.createBuffer(), place = gl.getAttribLocation(program, name);
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    gl.enableVertexAttribArray(place);
    gl.vertexAttribPointer(place, width, gl.FLOAT, false, 0, 0);
    gl.vertexAttribDivisor(place, each);
    return buffer;
  };
  const fill = (buffer, values, use = gl.STATIC_DRAW) => {
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    gl.bufferData(gl.ARRAY_BUFFER, values, use);
  };

  const prepare = () => {
    const strand = compile(STRAND, SOFT), mote = compile(MOTE, SOFT), whole = compile(VERTEX, FRAGMENT), star = compile(STAR, DOT);
    if (!strand || !mote || !whole || !star) return false;
    kit = { strand, mote, whole, star, lines: texture(gl.LINEAR), strands: texture(gl.NEAREST),
      airs: [texture(gl.LINEAR), texture(gl.LINEAR)], frame: gl.createFramebuffer(), square: gl.createVertexArray(),
      heaven: gl.createVertexArray() };
    gl.bindVertexArray(kit.square);
    const square = new Float32Array([0, 0, 1, 0, 0, 1, 1, 1]);
    fill(feed(whole.program, 'corner', 2, 0), square);
    const parts = new Float32Array((PARTS + 1) * 4).map((_, n) => n % 2 ? (n >> 1) % 2 * 2 - 1 : (n >> 2) / PARTS);
    for (const field of fields) {
      field.shape = gl.createVertexArray();
      gl.bindVertexArray(field.shape);
      fill(feed(strand.program, 'part', 2, 0), parts);
      field.stems = feed(strand.program, 'stem', 4, 1);
      field.poses = feed(strand.program, 'pose', 4, 1);
      field.sways = feed(strand.program, 'sway', 2, 1);
      field.dots = gl.createVertexArray();
      gl.bindVertexArray(field.dots);
      fill(feed(mote.program, 'corner', 2, 0), square);
      field.motes = feed(mote.program, 'mote', 4, 1);
    }
    gl.bindVertexArray(kit.heaven);
    fill(feed(star.program, 'corner', 2, 0), square);
    kit.stars = feed(star.program, 'star', 4, 1);
    kit.tints = feed(star.program, 'tint', 3, 1);
    hang();
    laid = grown = '';
    return true;
  };

  // --- Where everything is -------------------------------------------------

  const isNight = () => document.documentElement.dataset.theme === 'dark' ? 1 : 0;
  let night = isNight();
  let sharpest = SHARPEST;
  let laid = '', grown = '';
  let across = 0, tallness = 0, height = 0;    // px: the page's width and height, and the canvas's
  let tallest = 0;              // px; the window with a phone's toolbars put away
  let top = 0;                  // px down the page of the canvas's top
  let risen = 0;                // 0 to 1, as the light of the whole page comes up
  let wide = false;             // the photograph beside the words, not under them
  let photo = [0, 0, 0, 0];
  // The two crests: the opening's and the foot's.
  const ends = [0, 1].map(() => ({ y: 0, tall: 1, high: 1, rise: 0, seen: false, words: [0, 0, 0, 0] }));
  // The fields of strands: behind the photograph, before it, and at the foot.
  const fields = [{ end: 0 }, { end: 0, before: true }, { end: 1 }];
  const lines = new Float32Array(LINE * ROWS);
  const placeOf = n => ((n + .5) / LINE * (1 + 2 * MARGIN) - MARGIN) * across;       // px of a sample of a line

  const lay = () => {
    if (across !== document.documentElement.clientWidth) tallest = 0;
    across = document.documentElement.clientWidth;
    tallest = max(tallest, window.innerHeight);
    const frame = page.getBoundingClientRect();
    const here = element => {
      const box = element.getBoundingClientRect();
      return [box.left, box.top - frame.top, box.right, box.bottom - frame.top];
    };
    photo = here(figure);
    const first = here(words), last = here(lastWords), under = here(ending)[1];
    tallness = frame.height;
    height = min(round(tallest + 2 * SPARE), round(tallness));
    wide = photo[0] >= first[2];
    const key = [sharpest, across, height, tallness, under, ...photo, ...first, ...last].map(round).join();
    if (key === laid) return;
    laid = key;
    Object.assign(ends[0], { y: photo[3] + 14, tall: wide ? max(400, photo[3] - 40) : 620, high: photo[3] + 14, words: first });
    Object.assign(ends[1], { y: under - 50, tall: wide ? 450 : 350, high: wide ? 470 : 380, words: last });
    // Over the opening we look south and a little west. The horizon is behind the
    // photograph, or by its foot where there is less sky.
    ends[0].view = [across / 2, wide ? photo[3] - 26 : photo[1] + .375 * (photo[3] - photo[1]), 190 * PI / 180];
    // At the foot of the page we look north, where the stars turn about one that
    // keeps still. The crest is high enough there to hide the lowest.
    ends[1].view = [across * (wide ? .75 : .5), ends[1].y + 100, 0];
    [words, lastWords].forEach((element, k) => {
      const { y, high } = ends[k], text = [], range = document.createRange();
      const each = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
      while (each.nextNode()) {
        range.selectNodeContents(each.currentNode);
        for (const { left, top, right, bottom } of range.getClientRects()) {
          if (right > left && bottom - frame.top > y - 1.2 * high) text.push([left, top - frame.top, right, bottom - frame.top]);
        }
      }
      ends[k].text = text.slice(1 - TEXTS);
    });
    canvas.width = round(across * min(window.devicePixelRatio || 1, sharpest, sqrt(MOST_PIXELS / (across * height))));
    canvas.height = round(height * canvas.width / across);
    canvas.style.height = `${height}px`;
    gl.bindTexture(gl.TEXTURE_2D, kit.strands);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, canvas.width, canvas.height, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    gl.bindFramebuffer(gl.FRAMEBUFFER, kit.frame);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, kit.strands, 0);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, canvas.width, canvas.height);
    grow();
  };

  // --- Chance, the same for everyone ---------------------------------------

  let today = 0;
  const hash = (x, y) => {      // the same as the shaders'
    let n = (imul(x + today, 374761393) + imul(y + today, 668265263)) | 0;
    n = imul(n ^ (n >>> 13), 1274126177);
    return ((n ^ (n >>> 16)) & 65535) / 65535;
  };
  const noise = (x, y) => {
    const i = floor(x), j = floor(y);
    let u = x - i, v = y - j;
    u = u * u * u * (u * (u * 6 - 15) + 10);
    v = v * v * v * (v * (v * 6 - 15) + 10);
    const a = hash(i, j), b = hash(i + 1, j), c = hash(i, j + 1), d = hash(i + 1, j + 1);
    return a + (b - a) * u + (c - a + (a - b - c + d) * u) * v;
  };
  // As uneven at every scale as the last, like the ground, or the wind: -1 to 1 or so.
  const rough = (x, y, octaves, keep) => {
    let sum = 0, size = 1, total = 0;
    for (let n = 0; n < octaves; n++, x *= 2.03, y *= 2.03, size *= keep) {
      sum += size * (noise(x + 19 * n, y + 7 * n) * 2 - 1);
      total += size * size;
    }
    return sum / sqrt(total) * 1.6;
  };
  const chance = seed => () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let n = imul(seed ^ (seed >>> 15), 1 | seed);
    n = (n + imul(n ^ (n >>> 7), 61 | n)) ^ n;
    return ((n ^ (n >>> 14)) >>> 0) / 4294967296;
  };

  // --- The strands ---------------------------------------------------------

  const smooth = (a, b, x) => { x = clamp((x - a) / (b - a), 0, 1); return x * x * (3 - 2 * x); };

  const grow = () => {
    const key = [today, across, round(photo[0]), round(photo[2]), round(photo[3] - photo[1]), ends[0].tall, ends[1].tall].join();
    if (key === grown) return;
    grown = key;
    fields.forEach((field, which) => {
      const end = ends[field.end], random = chance(today * 31 + which * 977 + 1);
      const normal = () => sqrt(-2 * log(1 - random())) * cos(2 * PI * random());
      const span = across * (1 + MARGIN) + 30, gap = max(field.before ? 2 : 1.6, span / 1400);
      const count = floor(span / gap);
      const stems = new Float32Array(count * 4), poses = new Float32Array(count * 4);
      Object.assign(field, { count, foot: [], long: [], thick: [], lean: [], arch: [], soon: [], pace: [], give: [], light: [], clear: [],
        bent: [new Float32Array(count), new Float32Array(count)], speed: [new Float32Array(count), new Float32Array(count)],
        sway: new Float32Array(count * 2), rest: new Float32Array(count * 5), tip: new Float32Array(count * 2), pollen: [], ripe: 0 });
      for (let n = 0; n < count; n++) {
        // They come in tufts, and the tufts in larger ones.
        let foot, crowd;
        do {
          foot = random() * span - MARGIN * across;
          crowd = max(.2, .62 + .36 * rough(foot / 300, 900 + which, 4, .9));
        } while (random() > crowd);
        const x = foot / across, patch = rough(foot / 260, 940 + which, 3, .8), lock = rough(foot / 46, 970 + which, 2, .7);
        let long;
        if (field.before) {
          // Undergrowth, and a taller stem here and there.
          long = (random() < .7 ? 42 : 104) * exp(.42 * normal() + .30 * patch);
        } else {
          const beside = foot - end.words[2], space = max(1, (which ? across : photo[0]) - end.words[2]);
          long = wide ? .62 * (.55 + .6 * smooth(.12, .5, x)) + .62 * exp(-(((beside - space * .24) / (space * .34)) ** 2)) : .80;
          long *= end.tall * exp(.30 * normal() + .22 * patch);
        }
        long = clamp(long, 14, field.before ? .66 * (photo[3] - photo[1]) : 1.9 * end.tall);
        // The laws of a tapering stem: L³/d³ for how far the wind bends it, d/L²
        // for how fast it sways.
        const times = long / MEASURE, own = exp(.13 * normal()), thick = times ** .9 * own;
        field.foot[n] = foot;
        field.long[n] = long;
        const broad = !field.before && random() < .08;      // a few are out of focus
        field.lean[n] = .05 * normal() + .05 * lock;
        field.arch[n] = field.before ? .55 + .26 * normal() + .12 * lock : 1.08 + .11 * normal() + .13 * lock;
        field.soon[n] = field.before ? 1.3 : 1.05 * long / end.tall;
        // Half of those behind stand clear of the photograph, in air that goes by it.
        field.clear[n] = !which && random() < .5;
        field.pace[n] = 2 * PI * SWAY * thick / times ** 2;
        field.give[n] = YIELD * (times / thick) ** 3;
        // Few carry much light, and many a little, less where they stand in a crowd.
        field.light[n] = min(1, (field.before ? .40 : broad ? .13 : .24) * exp(.80 * normal() - .2) * (.62 / crowd) ** .9);
        field.thick[n] = max(1.1, THICK * thick * (field.before ? .72 : 1));
        ALONG.forEach((s, i) => { field.rest[5 * n + i] = field.lean[n] + field.arch[n] * (1 - exp(-field.soon[n] * s)); });
        const kind = smooth(.3, .7, noise(foot / 340, 60) + .10 * normal());
        stems.set([foot, long, field.thick[n] * (broad ? 4.5 : 1), field.light[n]], n * 4);
        poses.set([field.lean[n], field.arch[n], field.soon[n], kind], n * 4);
      }
      fill(field.stems, stems);
      fill(field.poses, poses);
      raise(field, which);
    });
  };

  // --- The air -------------------------------------------------------------

  const raise = (field, which) => {
    const end = ends[field.end], span = across * (1 + 2 * MARGIN) + 60;
    const cell = clamp(span / 130, field.end || field.before ? 12 : 14, 24);
    const over = field.before ? 260 : end.high + (field.end ? 0 : 40);
    const air = window.Air.create({ across: ceil(span / cell), down: ceil(over / cell), cell });
    Object.assign(field, { air, left: -MARGIN * across, over: air.ny * cell });
    const inside = (i, j) => {
      if (which) return false;
      const x = field.left + (i + .5) * cell, y = end.y - field.over + (j + .5) * cell;
      const px = max(photo[0] + CORNER - x, x - photo[2] + CORNER, 0), py = max(photo[1] + CORNER - y, y - photo[3] + CORNER, 0);
      return px * px + py * py < CORNER * CORNER;
    };
    for (let j = 0; j < air.ny; j++) for (let i = 0; i < air.nx; i++) {
      const n = air.at(i, j), z = (air.ny - j - .5) * cell;
      air.heat[n] = 1.5 * exp(-z / 24);
      if (inside(i, j)) air.drag[n] = 1e3;
    }
    // Every strand holds back a little of the air it stands in.
    let canopy = 0, weight = 0;
    for (let n = 0; n < field.count; n++) {
      let x = field.foot[n], y = 0;
      for (let k = 0; k < 10; k++) {
        const s = (k + .5) / 10, turn = field.lean[n] + field.arch[n] * (1 - exp(-field.soon[n] * s)) + .2 * s;
        x += sin(turn) * field.long[n] / 10;
        y += cos(turn) * field.long[n] / 10;
        const i = floor((x - field.left) / cell), j = floor((field.over - y) / cell);
        if (!field.clear[n] && i >= 0 && i < air.nx && j >= 0 && j < air.ny) {
          air.drag[air.at(i, j)] += .0016 * field.thick[n] * (1 - s) * 2 * field.long[n] / 10 / (cell * cell);
        }
      }
      canopy += y * field.thick[n];
      weight += field.thick[n];
    }
    field.canopy = canopy / weight;
    blow(field, 0);
    for (let j = 0; j < air.ny; j++) for (let i = 0; i <= air.nx; i++) air.u[air.at(i, j)] = air.inflow[j];
  };

  // The wind that comes in from the left: slower among the strands, and uneven
  // in time as a real wind is, with each gust the cube root of its length strong.
  const blow = (field, time) => {
    const { air, canopy, end } = field;
    for (let j = 0; j <= air.ny; j++) {
      const z = (air.ny - j - .5) * air.h, over = z / canopy;
      const mean = over < 1 ? .75 * exp(.9 * (over - 1)) : 1 - .25 * exp(1 - over);
      const come = time * BREEZE * .6 / 420;
      if (j < air.ny) air.inflow[j] = BREEZE * mean * max(.15, 1 + .55 * rough(come, z / 420 + 500 + 50 * end, 5, .79));
      air.updraught[j] = BREEZE * mean * .30 * rough(come * 1.3, z / 330 + 700 + 50 * end, 4, .79);
    }
  };

  const hand = { x: 0, y: 0, vx: 0, vy: 0, left: 0 };           // a pointer or a finger in the air
  let lift = 0;                 // the pull of the page being scrolled

  // How much stronger than the breeze the wind of "blustery days" makes it here.
  const gustAt = (x, y) => {
    const wind = window.PortfolioWind;
    if (!wind?.blowing()) return 0;
    const from = ends[0].words, late = (x - from[0] + .4 * (y - from[1])) / wind.front();        // s behind the words
    const ago = clamp((late - wind.since()) / .05, 0, HISTORY - 1.1), i = floor(ago), past = wind.past;
    return 1.3 * (past[4 * i + 3] + (past[4 * i + 7] - past[4 * i + 3]) * (ago - i));
  };

  const gusts = new Float32Array(33);
  const stepField = (field, time, dt) => {
    const { air, left, over, count, foot, long, rest, pace, give, bent: [one, two], speed: [oneSpeed, twoSpeed], tip, pollen } = field;
    const end = ends[field.end], span = air.nx * air.h;
    for (let n = 0; n < 33; n++) gusts[n] = field.end ? 0 : gustAt(left + n / 32 * span, end.y - 80);

    // The same air in a stronger wind does the same things, only faster.
    blow(field, time);
    const fastest = air.fastest();
    if (!(fastest < 40 * BREEZE)) return raise(field, fields.indexOf(field));    // it has run away: start again
    if (hand.left > 0) air.push(hand.x - left, hand.y - (end.y - over), hand.vx, hand.vy, 70, 1 - exp(-dt / .03));
    const longer = dt * (1 + gusts[16]), parts = clamp(ceil(longer * fastest / (.5 * air.h)), 1, 12);
    for (let n = parts; n--;) air.step(longer / parts);

    // Each strand feels the air go past it, at five places along it.
    const scale = 1 / (BREEZE * BREEZE), fall = lift * BREEZE;
    for (let n = 0; n < count; n++) {
      const L = long[n], here = clamp((foot[n] - left) / span * 32, 0, 31.99), g = here | 0;
      // The gusts too small for the grid run along the field with the wind.
      const gust = (1 + gusts[g] + (gusts[g + 1] - gusts[g]) * (here - g)) *
        (1 + SHIVER * (2 * noise((foot[n] - .7 * BREEZE * time) / 140, 800 + field.end) - 1)) * (field.clear[n] ? .55 : 1);
      const { air: around, over: ground } = field.clear[n] ? fields[1] : field;
      let x = foot[n] - left, y = ground, push1 = 0, push2 = 0, hold1 = 0, hold2 = 0;
      for (let i = 0; i < 5; i++) {
        const still = rest[5 * n + i], more = one[n] * ANGLE[0][i] + two[n] * ANGLE[1][i];
        const room = more > 0 ? max(.2, FLAT - still) : FLAT + still, turn = still + more / sqrt(1 + more * more / (room * room));
        const s = sin(turn), c = cos(turn);
        x += s * L * .1;
        y -= c * L * .1;
        const past = (around.along(x, y) * c - around.upward(x, y) * s) * gust + fall * s
          - L * (oneSpeed[n] * OUT[0][i] + twoSpeed[n] * OUT[1][i]);
        const force = abs(past) * scale * (1 - ALONG[i]) * .2;
        push1 += force * past * OUT[0][i];
        push2 += force * past * OUT[1][i];
        hold1 += 2 * force * L * OUT[0][i] ** 2;
        hold2 += 2 * force * L * OUT[1][i] ** 2;
        x += s * L * .1;
        y -= c * L * .1;
      }
      tip[2 * n] = x + left;
      tip[2 * n + 1] = y + end.y - ground;
      // Bent by the wind, pulled back by its own stiffness, and slowed by both.
      // (Solved backwards in time, so that a short stiff one cannot run away.)
      const p = pace[n] * dt, q = p * SECOND, stiff = give[n] / .1521;
      const gain1 = p * p * stiff / (76.03 * MASS[0]), gain2 = q * q * stiff / (447.1 * MASS[1]);
      oneSpeed[n] += (gain1 * push1 - p * p * one[n] - (2 * DAMPING * p + p * p) * oneSpeed[n] * dt) /
        (1 + 2 * DAMPING * p + p * p + gain1 * hold1 / dt) / dt;
      twoSpeed[n] += (gain2 * push2 - q * q * two[n] - (2 * DAMPING * q + q * q) * twoSpeed[n] * dt) /
        (1 + 2 * DAMPING * q + q * q + gain2 * hold2 / dt) / dt;
      one[n] = clamp(one[n] + oneSpeed[n] * dt, -4, 4);
      two[n] = clamp(two[n] + twoSpeed[n] * dt, -1, 1);
    }
    stepPollen(field, dt);
  };

  // The wind shakes pollen off the tips, more of it the stronger it blows, and
  // carries it off. Most grains are small; a few are near the eye and blurred.
  const stepPollen = (field, dt) => {
    const { air, left, over, tip, pollen, count } = field, up = ends[field.end].y - over;
    const gust = 1 + gusts[16];
    for (field.ripe += dt * POLLEN * across / 1000 * gust * gust; field.ripe > 1; field.ripe--) {
      const n = floor(Math.random() * count), size = min(6, .8 / sqrt(Math.random()));
      if (field.long[n] > 60) pollen.push({ x: tip[2 * n], y: tip[2 * n + 1], size, light: .75 / size ** .8, age: 0, life: 4 + 5 * Math.random() });
    }
    for (const grain of pollen) {
      grain.age += dt;
      grain.x += air.along(grain.x - left, grain.y - up) * gust * dt;
      grain.y -= (air.upward(grain.x - left, grain.y - up) * gust - 5) * dt;
    }
    field.pollen = pollen.filter(grain => grain.age < grain.life && grain.x < across + 20 && grain.y > -20);
  };

  // --- The crests and their rays -------------------------------------------

  // A swell of long and short waves, none steeper than another, each going at its
  // own speed: the longer the faster, as on water.
  const WAVES = [900, 610, 415, 280, 190, 130, 88, 60];         // px
  const drawLines = time => {
    ends.forEach((end, k) => {
      if (k && !end.seen && !reducedMotion.matches) return;       // the opening's rays go all the way down
      const summit = wide ? (photo[0] + photo[2]) / 2 : across * .66, half = across * (wide ? .75 : 1);
      const row = k * (1 + LEVELS) * LINE, rays = lines.subarray(row + LINE, row + 2 * LINE);
      const field = fields[k * 2];
      rays.fill(0);
      let total = 0;
      for (let n = 0; n < field.count; n++) {
        const spot = clamp((field.foot[n] / across + MARGIN) / (1 + 2 * MARGIN) * LINE - .5, 0, LINE - 1.001), i = spot | 0;
        const share = field.light[n] * field.thick[n] * (.6 + .8 * noise(field.foot[n] / 150 + 3.1, time * .05)) * (1 + field.bent[0][n]);
        rays[i] += share * (1 - spot + i);
        rays[i + 1] += share * (spot - i);
        total += share;
      }
      for (let n = 0; n < LINE; n++) {
        const x = placeOf(n), u = (x - summit) / half;
        let swell = (wide ? 34 : 26) * u * u / (1 + .35 * u * u);
        WAVES.forEach((long, w) => {
          const each = 2 * PI / long;
          swell += .045 / each * cos(each * x - sqrt(20 * each) * time + 40 * hash(w, 1200 + k));
        });
        lines[row + n] = swell;
        rays[n] *= LINE / total;
      }
      // Each row blurs the last one twice as far.
      for (let level = 1; level < LEVELS; level++) {
        const from = row + level * LINE, hole = 2 ** (level - 1);
        for (let n = 0; n < LINE; n++) {
          const near = m => lines[from + clamp(n + m * hole, 0, LINE - 1)];
          lines[from + LINE + n] = (near(-2) + near(2) + 4 * (near(-1) + near(1)) + 6 * near(0)) / 16;
        }
      }
    });
  };

  // --- The stars -----------------------------------------------------------

  let stars = null, asked = false, shown = 0, planetsAt = 0;
  const PLANETS = 4;            // they come first
  // How much light a star gives, a little less than its share if it is very bright.
  const strength = faint => { const light = .2 * 10 ** (-.4 * (faint - 6)); return min(light, 100 * (light / 100) ** .4); };
  const listed = list => [new Float32Array(list.flatMap(({ at, faint }) => [...at, strength(faint)])),
    new Float32Array(list.flatMap(({ redder }) => window.Sky.tint(redder)))];
  const hang = () => {
    if (!kit || !stars) return;
    fill(kit.stars, stars[0]);
    fill(kit.tints, stars[1]);
  };
  // Fetched the first time it is night here.
  const lookUp = async () => {
    if (asked || !night || !window.Sky) return;
    asked = true;
    try {
      const answer = await fetch('/static/stars.bin?v=1');
      if (!answer.ok) return;
      const list = window.Sky.read(await answer.arrayBuffer());
      stars = listed([...window.Sky.planets(Date.now() / 1000), ...list]);
      hang();
      if (kit && reducedMotion.matches) draw();
    } catch { /* a night without stars */ }
  };
  const drawStars = (now, share) => {
    if (!night || !stars) return;
    if (abs(now - planetsAt) > 60) {
      planetsAt = now;
      stars[0].set(listed(window.Sky.planets(now))[0]);
      gl.bindBuffer(gl.ARRAY_BUFFER, kit.stars);
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, stars[0], 0, PLANETS * 4);
    }
    const { star } = kit;
    share(star);
    put(1, 'strands', kit.strands, star);
    gl.uniform1f(star.at.shown, reducedMotion.matches ? 1 : shown * shown * (3 - 2 * shown));
    gl.bindVertexArray(kit.heaven);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    ends.forEach(({ y, high, text, view: [x, horizon, way] }, k) => {
      if (top > y + 40 || top + height < y - 1.2 * high) return;
      // The name in the header passes before them too.
      const name = !k && document.querySelector('.nav-name')?.getBoundingClientRect(), down = window.scrollY;
      const lines = name ? [...text, [name.left, name.top + down, name.right, name.bottom + down]] : text;
      gl.uniformMatrix3fv(star.at.turn, false, window.Sky.facing(now, way, LOOK));
      gl.uniform4f(star.at.view, x, horizon - 144, RADIAN, LOOK);
      gl.uniform1i(star.at.field, k);
      gl.uniform1i(star.at.texts, lines.length);
      if (lines.length) gl.uniform4fv(star.at.text, lines.flat());
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, stars[0].length / 4);
    });
    gl.disable(gl.BLEND);
  };

  // --- The header ----------------------------------------------------------

  // It has no ground of its own. It shows the light of the page where it is, and
  // whatever is scrolled under it goes out in that light.
  const bar = document.createElement('canvas');
  bar.className = 'home-header-light';
  bar.setAttribute('aria-hidden', 'true');
  const copy = bar.getContext('2d');
  const barEnd = () => {        // px down the window; 0 when it is put away
    const nav = document.querySelector('#navbar-container > nav');
    if (!nav) return null;
    if (bar.parentNode !== nav) {
      nav.prepend(bar);
      nav.classList.add('is-lit');
    }
    return max(0, nav.getBoundingClientRect().bottom);
  };
  const lightBar = end => {
    // Put away, it still shows its lowest edge at the top of the window.
    if (end === null) return;
    const ratio = canvas.width / across, down = round((BAR + FADE) * ratio);
    if (bar.width !== canvas.width) bar.width = canvas.width;
    if (bar.height !== down) bar.height = down;
    copy.clearRect(0, 0, bar.width, down);
    copy.drawImage(canvas, 0, (window.scrollY + end - BAR - top) * ratio, bar.width, down, 0, 0, bar.width, down);
  };

  // --- Drawing -------------------------------------------------------------

  const breath = seconds => {
    const through = seconds % BREATH / BREATH;
    return .5 - .5 * cos(PI * (through < .4 ? through / .4 : 1 + (through - .4) / .6));
  };

  const follow = () => {
    const want = clamp(window.scrollY - SPARE, 0, max(0, tallness - height));
    if (abs(want - top) < SPARE * .4 && want !== 0 && want !== tallness - height) return false;
    if (want === top) return false;
    top = want;
    canvas.style.transform = `translateY(${top}px)`;
    return true;
  };

  const put = (unit, name, made, from) => {
    gl.activeTexture(gl.TEXTURE0 + unit);
    gl.bindTexture(gl.TEXTURE_2D, made);
    gl.uniform1i(from.at[name], unit);
  };

  let stillTime = 0;
  const draw = () => {
    if (!kit) return;
    const still = reducedMotion.matches;
    const now = still ? (stillTime ||= Date.now() / 1000) : Date.now() / 1000;
    const time = now % DAY;
    // It sinks at midnight, and slows as it comes up.
    const rising = rise => still ? 1 : 1 - (1 - min(rise, time / RISE, (DAY - time) / RISE)) ** 3;
    const breathing = still ? .5 : breath(now);
    const rises = ends.map(end => rising(end.rise));
    drawLines(time);

    const share = from => {
      gl.useProgram(from.program);
      gl.uniform2f(from.at.size, across, height);
      gl.uniform1f(from.at.top, top);
      gl.uniform1f(from.at.ratio, canvas.width / across);
      gl.uniform1f(from.at.time, time);
      gl.uniform1i(from.at.today, today);
      gl.uniform1f(from.at.night, night);
      gl.uniform1f(from.at.much, COLOUR);
      gl.uniform4fv(from.at.words, ends.flatMap(end => end.words));
      gl.uniform4fv(from.at.stand, ends.flatMap((end, k) => [end.y - 28 * breathing * k, end.high, end.tall,
        rises[k] * (.45 + .55 * COLOUR) / .78 * (k ? .34 + 1.36 * breathing : 1)]));
      gl.uniform4f(from.at.photo, ...photo);
      put(0, 'lines', kit.lines, from);
    };

    // First the strands, one by one, into a picture of their own.
    share(kit.strand);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.R16F, LINE, ROWS, 0, gl.RED, gl.FLOAT, lines);
    gl.bindFramebuffer(gl.FRAMEBUFFER, kit.frame);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE);
    fields.forEach((field, which) => {
      const end = ends[field.end];
      if (top > end.y + 40 || top + height < end.y - end.high) return;
      for (let n = 0; n < field.count; n++) {
        field.sway[2 * n] = field.bent[0][n];
        field.sway[2 * n + 1] = field.bent[1][n];
      }
      gl.bindVertexArray(field.shape);
      fill(field.sways, field.sway, gl.DYNAMIC_DRAW);
      gl.uniform1i(kit.strand.at.field, which);
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, (PARTS + 1) * 2, field.count);
    });
    share(kit.mote);
    fields.forEach((field, which) => {
      if (!field.pollen.length) return;
      gl.bindVertexArray(field.dots);
      fill(field.motes, new Float32Array(field.pollen.flatMap(({ x, y, size, light, age, life }) =>
        [x, y, size, light * rises[field.end] * min(1, age / .8, (life - age) / 1.5)])), gl.DYNAMIC_DRAW);
      gl.uniform1i(kit.mote.at.field, which);
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, field.pollen.length);
    });
    gl.disable(gl.BLEND);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);

    // Then everything together.
    const { whole } = kit;
    share(whole);
    put(1, 'strands', kit.strands, whole);
    [fields[0], fields[2]].forEach((field, k) => {
      put(2 + k, k ? 'foot' : 'over', kit.airs[k], whole);
      const { air } = field, cells = new Float32Array(air.nx * air.ny);
      for (let j = 0; j < air.ny; j++) cells.set(air.warm.subarray(air.at(0, j), air.at(air.nx, j)), j * air.nx);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.R16F, air.nx, air.ny, 0, gl.RED, gl.FLOAT, cells);
    });
    gl.uniform4fv(whole.at.room, [fields[0], fields[2]].flatMap(({ air, left, over, end }) =>
      [left, ends[end].y - 28 * breathing * end - over, air.nx * air.h, over]));
    gl.uniform1f(whole.at.bottom, tallness);
    gl.uniform1f(whole.at.split, ends[1].y - 2 * ends[1].tall);          // over the tips of the longest strands
    gl.uniform1f(whole.at.risen, rising(risen));
    gl.uniform2f(whole.at.rise, ...rises);
    // Black on it is easy to read; the greys at the foot want it paler.
    gl.uniform2f(whole.at.most, .56 - .14 * night, .22 + .06 * night);
    const end = barEnd();
    gl.uniform1f(whole.at.bar, end ? window.scrollY + end : -1e4);
    gl.bindVertexArray(kit.square);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    drawStars(now, share);
    lightBar(end);
  };

  // --- Running it ----------------------------------------------------------

  let frame = 0, then = 0, slow = 0;
  let lastScroll = 0, scrolled = 0, touched = 0;

  const newDay = () => {
    const day = floor(Date.now() / 1000 / DAY) % 4096 * 7;
    if (day === today) return;
    today = day;
    if (kit && laid) grow();
  };

  const tick = now => {
    frame = requestAnimationFrame(tick);
    const passed = then ? (now - then) / 1000 : CALM_FRAME;
    const scroll = window.scrollY, down = scroll + window.innerHeight;
    if (scroll !== lastScroll) scrolled = now;
    ends[0].seen = scroll < ends[0].y + 260;
    ends[1].seen = down > ends[1].y - ends[1].high;
    const gust = window.PortfolioWind?.past;     // its newest strength and its oldest
    const lively = now - scrolled < 400 || now - touched < 1600 || (gust && max(gust[3], gust[4 * HISTORY - 1]) > .02) ||
      ends.some(end => end.seen && end.rise < 1);
    const idle = now - max(scrolled, touched) > IDLE * 1000;
    const pace = lively ? LIVELY_FRAME : ends.some(end => end.seen) && !idle ? CALM_FRAME : DEEP_FRAME;
    if (passed < pace - .004) return;
    then = now;
    slow = passed > TOO_SLOW && passed < HELD_BACK ? slow + 1 : max(0, slow - 1);
    if (slow > 12 && sharpest > .5) {
      slow = 0;
      sharpest = max(.5, sharpest * .6);
      lay();
    }
    const step = min(.05, passed);
    const pull = clamp((scroll - lastScroll) / step / 2600, -1, 1);
    lastScroll = scroll;
    newDay();
    const time = Date.now() / 1000 % DAY;
    lift += (pull - lift) * step / (abs(pull) > abs(lift) ? .10 : .45);
    for (const field of fields) if (ends[field.end].seen) stepField(field, time, step);
    hand.left -= step;
    risen = min(1, risen + step / RISE);
    if (stars) shown = min(1, shown + step / RISE);
    for (const end of ends) end.rise = end.seen ? min(1, end.rise + step / RISE) : 0;
    follow();
    draw();
  };

  // A still picture is of a wind that has been blowing for a while.
  const settle = () => {
    const time = Date.now() / 1000 % DAY;
    for (const end of [0, 1]) {
      const { y, high } = ends[end], group = fields.filter(field => field.end === end);
      if (group[0].settled === grown || top > y + 260 || top + height < y - high) continue;
      for (let n = 100; n--;) for (const field of group) stepField(field, time - n / 30, 1 / 30);
      group[0].settled = grown;
    }
  };

  const drawStill = () => { follow(); settle(); draw(); };

  const run = () => {
    const moving = kit && !document.hidden && !reducedMotion.matches;
    if (moving && !frame) { then = 0; frame = requestAnimationFrame(tick); }
    if (!moving && frame) { cancelAnimationFrame(frame); frame = 0; }
    if (kit && reducedMotion.matches) drawStill();
  };

  // A pointer or a finger takes the air it passes through along with it.
  let from = null;
  const reach = ({ clientX: x, clientY }, when) => {
    const y = clientY + window.scrollY, past = when - from?.when;
    if (past > 0 && past < 120 && ends.some(end => y > end.y - end.high && y < end.y + 30)) {
      const most = 4 * BREEZE, speed = d => clamp(d / past * 1000, -most, most);
      Object.assign(hand, { x, y, vx: speed(x - from.x), vy: speed(y - from.y), left: .06 });
      touched = performance.now();
    }
    from = { x, y, when };
  };

  // A phone may drop the canvas while the page is in the background.
  canvas.addEventListener('webglcontextlost', event => { event.preventDefault(); kit = null; run(); });
  canvas.addEventListener('webglcontextrestored', () => { if (prepare()) { lay(); draw(); run(); } });

  // After the page itself has been painted.
  requestAnimationFrame(() => setTimeout(() => {
    // The theme may have changed since, in another tab for one.
    night = isNight();
    newDay();
    if (!prepare()) return;
    lookUp();
    page.prepend(canvas);
    lay();
    lastScroll = window.scrollY;
    follow();
    run();
    const again = () => {
      if (!kit) return;
      lay();
      if (reducedMotion.matches) drawStill();
      else { follow(); draw(); }
    };
    new ResizeObserver(again).observe(page);
    window.addEventListener('resize', again);
    window.addEventListener('pointermove', event => {
      if (event.pointerType !== 'touch') reach(event, event.timeStamp);
    }, { passive: true });
    // A touch goes on moving while it scrolls the page; its pointer does not.
    window.addEventListener('touchstart', () => { from = null; }, { passive: true });
    window.addEventListener('touchmove', event => reach(event.touches[0], event.timeStamp), { passive: true });
    document.addEventListener('project-nav-position', () => { if (kit && reducedMotion.matches) drawStill(); });
    document.addEventListener('visibilitychange', run);
    reducedMotion.addEventListener?.('change', run);
    // Day or night, its light comes up from nothing: the grass never mixes with the sky.
    new MutationObserver(() => {
      if (night === isNight()) return;
      night = isNight();
      risen = ends[0].rise = ends[1].rise = shown = 0;
      lookUp();
      draw();
    }).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
  }));
})();
