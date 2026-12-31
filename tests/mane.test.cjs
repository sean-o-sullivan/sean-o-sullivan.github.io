const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const path = require('node:path');
const { test } = require('node:test');

const read = file => readFileSync(path.join(__dirname, '..', file), 'utf8');
const mane = read('static/js/mane.js');
const page = read('index.html');
const css = read('static/home.css');
const number = (source, name) => Number(source.match(new RegExp(`\\b${name} = (-?[\\d.]+)`))[1]);
const list = name => JSON.parse(mane.match(new RegExp(`\\b${name} = (\\[.*\\])[;,]`))[1].replace(/(^|[^\d])\./g, '$10.'));

test('everything the light is laid out from is on the homepage', () => {
  const whole = page + read('static/navbar.html');
  for (const [, name] of mane.matchAll(/querySelector\('\.([\w-]+)[^']*'\)/g)) {
    assert.match(whole, new RegExp(`class="[^"]*\\b${name}\\b`), name);
  }
});

test('it comes after the air it moves in, the wind it bends with and the sky behind it', () => {
  const place = file => page.indexOf(`/static/js/${file}`);
  assert.ok(place('blustery.js') > 0 && place('blustery.js') < place('mane.js'));
  assert.ok(place('air.js') > 0 && place('air.js') < place('mane.js'));
  assert.ok(place('sky.js') > 0 && place('sky.js') < place('mane.js'));
  assert.match(read('static/js/blustery.js'), /window\.PortfolioWind = \{/);
  assert.equal(number(mane, 'HISTORY'), number(read('static/js/blustery.js'), 'HISTORY'));
});

test('it keeps still under reduced motion and rests while the tab is hidden', () => {
  assert.match(mane, /const moving = kit && !document\.hidden && !reducedMotion\.matches;/);
});

test('it asks whether it is night again as it starts, since a tab may wait before that', () => {
  const start = mane.slice(mane.lastIndexOf('requestAnimationFrame(() => setTimeout(() => {'));
  const asked = start.indexOf('night = isNight();'), drawn = start.indexOf('prepare()'), told = start.indexOf('new MutationObserver');
  assert.ok(asked > 0 && asked < drawn && drawn < told);
});

test('it lies under the page and never takes a click', () => {
  const rule = css.match(/\.home-mane \{([^}]*)\}/)[1];
  assert.match(rule, /z-index: -1;/);
  assert.match(rule, /pointer-events: none;/);
});

test('the photograph stands under the light, with the corners the light goes round', () => {
  assert.match(css, /\.home-opening__photograph \{\s*z-index: -2;/);
  assert.equal(Number(css.match(/\.home-opening__wind \{\s*border-radius: (\d+)px;/)[1]), number(mane, 'CORNER'));
});

test('the header shows as much of the light as it has room for', () => {
  assert.equal(number(mane, 'BAR'), number(read('static/js/nav-loader.js'), 'navHeight'));
  const rule = css.match(/\.home-header-light \{([^}]*)\}/)[1];
  assert.equal(Number(rule.match(/height: calc\(100% \+ (\d+)px\);/)[1]), number(mane, 'FADE'));
  assert.match(rule, /pointer-events: none;/);
  // Until the light is there, the header stands on plain ground. An older browser
  // would drop the whole rule over a selector it does not know.
  assert.match(css, /nav:not\(\.is-lit\)::before,\s*\.home-header-light \{/);
  assert.match(mane, /classList\.add\('is-lit'\)/);
});

test('every input of the shaders is set', () => {
  const declared = [...mane.matchAll(/uniform \w+ ([^;]+);/g)]
    .flatMap(([, names]) => names.split(',').map(name => name.trim().replace(/\[.*/, '')));
  assert.ok(declared.length > 15);
  for (const name of declared) assert.match(mane, new RegExp(`\\.at\\.${name}, |'${name}'`), name);
});

// The strands are drawn by a shader and moved by the script, each with its own
// copy of how a tapering stem bends.
test('a strand bends the same way where it is moved and where it is drawn', () => {
  const along = list('ALONG'), angle = list('ANGLE'), out = list('OUT');
  ['x', 'y'].forEach((axis, mode) => {
    const nested = mane.match(new RegExp(`sway\\.${axis} \\* \\((.+?)\\)+[;)]?\\n`))[1];
    const [a, b, c, d] = nested.match(/-?\d*\.\d+/g).map(Number);
    along.forEach((s, n) => {
      const drawn = s * (a + s * (b + s * (c + s * d)));
      assert.ok(Math.abs(drawn - angle[mode][n]) < 0.09, `mode ${mode + 1} at ${s}: ${drawn} and ${angle[mode][n]}`);
      const reached = s * s * (a / 2 + s * (b / 3 + s * (c / 4 + s * d / 5)));
      assert.ok(Math.abs(reached - out[mode][n]) < 0.02, `mode ${mode + 1} at ${s}: ${reached} and ${out[mode][n]}`);
    });
  });
});

// Above this line the picture belongs to the opening, which knows nothing of them.
test('the longest strands at the foot are drawn to their tips', () => {
  const longest = Number(mane.match(/clamp\(long, 14, field\.before \? [^:]+: ([\d.]+) \* end\.tall\)/)[1]);
  const line = Number(mane.match(/whole\.at\.split, ends\[1\]\.y - ([\d.]+) \* ends\[1\]\.tall\)/)[1]);
  assert.ok(line > longest);
});

// Pink and green mixed as paints make the brown of a cigarette packet.
test('the daylight never goes brown on its way from pink to green', () => {
  const colours = name => mane.match(new RegExp(`const ${name} = \\[(.*)\\];`))[1].match(/[\da-f]{6}/g)
    .map(hex => [0, 2, 4].map(n => parseInt(hex.slice(n, n + 2), 16) / 255));
  const steps = [...mane.match(/vec3 o = mix\(a, b[\s\S]+?\}/)[0].matchAll(/smoothstep\(([\d.]+), ([\d.]+), i\)/g)].map(([, from, to]) => [+from, +to]);
  assert.equal(steps.length, 4);
  const mix = (a, b, t) => a.map((v, n) => v + (b[n] - v) * t);
  const ramp = (family, i) => steps.reduce((ink, [from, to], n) => {
    const t = Math.min(1, Math.max(0, (i - from) / (to - from)));
    return mix(ink, family[n + 1], t * t * (3 - 2 * t));
  }, family[0]);
  const fog = colours('FOG'), bent = colours('BENT');
  for (let i = 0; i <= 1; i += .01) {
    for (let warm = 0; warm <= 1; warm += .1) {
      const ink = mix(ramp(fog, i), ramp(bent, i), warm);
      // Oklab: how light it is, and how far towards red and yellow.
      const [r, g, b] = ink.map(v => v > .04045 ? ((v + .055) / 1.055) ** 2.4 : v / 12.92);
      const l = Math.cbrt(.4122 * r + .5363 * g + .0815 * b), m = Math.cbrt(.2119 * r + .6807 * g + .1074 * b), s = Math.cbrt(.0883 * r + .2817 * g + .63 * b);
      const light = .2105 * l + .7936 * m - .0041 * s, red = 1.978 * l - 2.4286 * m + .4506 * s, yellow = .0259 * l + .7828 * m - .8087 * s;
      const hue = Math.atan2(yellow, red) * 180 / Math.PI, strength = Math.hypot(red, yellow);
      const brown = light > .4 && light < .9 && strength > .012 && strength < .075 && hue > 15 && hue < 128;
      assert.ok(!brown, `at ${i.toFixed(2)}, ${warm.toFixed(1)}: ${ink.map(v => Math.round(v * 255))}`);
    }
  }
});
