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

// On a phone the page moves under a finger before a script hears of it, so whatever
// a script draws or moves under the header shakes against the page.
test('the browser itself softens what passes under the header and under the top of the window', () => {
  const rule = css.match(/\.home-record::before,\s*\.home-page #navbar-container > nav::before \{([^}]*)\}/)[1];
  assert.match(rule, /\n  -webkit-backdrop-filter: blur\(/);
  assert.match(rule, /\n  backdrop-filter: blur\(/);
  assert.match(rule, /pointer-events: none;/);
  assert.match(css, /\.home-record::before \{\s+position: sticky;[^}]*\btop: 0;/);
  assert.doesNotMatch(mane, /navbar|nav-name/);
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

test('by day it is one ink, from paler to darker, on the paper of the page', () => {
  const colours = name => mane.match(new RegExp(`\\b${name} = \\[(.*?)\\]`))[1].match(/#[\da-f]{6}/g);
  assert.equal(colours('PAPER')[0], css.match(/--theme-bg: (#[\da-f]{6});/)[1]);
  let before = Infinity;
  for (const hex of [...colours('PAPER'), ...colours('INK')]) {
    const parts = [1, 3, 5].map(n => parseInt(hex.slice(n, n + 2), 16));
    assert.ok(Math.max(...parts) - Math.min(...parts) < 8, `${hex} has a colour`);
    assert.ok(parts[1] < before, `${hex} is no darker`);
    before = parts[1];
  }
});
