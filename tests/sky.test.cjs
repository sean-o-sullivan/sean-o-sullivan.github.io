const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const path = require('node:path');
const { test } = require('node:test');

const root = path.join(__dirname, '..');
require(path.join(root, 'static/js/sky.js'));
const { Sky } = globalThis;

const DEGREE = Math.PI / 180;
const file = readFileSync(path.join(root, 'static/stars.bin'));
const stars = Sky.read(file.buffer.slice(file.byteOffset, file.byteOffset + file.length));
const toward = (round, up) => [Math.cos(up * DEGREE) * Math.cos(round * DEGREE), Math.cos(up * DEGREE) * Math.sin(round * DEGREE), Math.sin(up * DEGREE)];
const apart = ([a, b, c], [x, y, z]) => Math.atan2(Math.hypot(b * z - c * y, c * x - a * z, a * y - b * x), a * x + b * y + c * z) / DEGREE;
const seconds = when => Date.parse(`${when}Z`) / 1000;

test('the list is every star an eye can see from Limerick, the brightest first', () => {
  assert.equal(stars.length, 6449);
  assert.ok(stars.every(({ faint }, n) => !n || faint >= stars[n - 1].faint));
  assert.ok(stars.at(-1).faint <= 6.51);
  assert.ok(stars.every(({ at }) => Math.asin(at[2]) / DEGREE > -38));
  assert.match(readFileSync(path.join(root, 'static/js/sky.js'), 'utf8'), new RegExp(`Limerick, ${stars.length} of them`));
});

// How far round from north and how far up each stood or will stand over
// Limerick, from astropy 7 (ERFA), without the air's own bending of the light.
const SEEN = [
  // where it is listed: round, up; then when, and round and up over Limerick
  ['Sirius', 101.287, -16.716, '2027-01-01T00:00:04', 170.026, 20.070],
  ['Betelgeuse', 88.793, 7.407, '2027-01-01T00:00:04', 183.690, 44.700],
  ['Rigel', 78.634, -8.202, '2027-01-01T00:00:04', 194.456, 28.188],
  ['Dubhe', 165.932, 61.751, '2027-01-01T00:00:04', 46.650, 50.918],
  ['Polaris', 37.955, 89.264, '2027-01-01T00:00:04', 359.277, 53.097],
  ['Vega', 279.235, 38.784, '2027-07-14T23:30:00', 170.291, 75.996],
  ['Arcturus', 213.915, 19.182, '2027-07-14T23:30:00', 259.690, 31.764],
  ['Betelgeuse', 88.793, 7.407, '2035-10-03T04:15:00', 149.794, 41.181],
  ['Polaris', 37.955, 89.264, '2035-10-03T04:15:00', 359.726, 53.235],
  ['Dubhe', 165.932, 61.751, '2044-03-20T21:00:00', 51.741, 66.407],
  ['Sirius', 101.287, -16.716, '2044-03-20T21:00:00', 203.741, 17.606],
];

test('each stands where astronomers say it does, now and in years', () => {
  for (const [name, round, up, when, way, high] of SEEN) {
    const { at } = stars.filter(({ faint }) => faint < 2.5).sort((a, b) => apart(a.at, toward(round, up)) - apart(b.at, toward(round, up)))[0];
    const turn = Sky.facing(seconds(when), 190 * DEGREE, 0);
    const [right, above, ahead] = [0, 1, 2].map(n => turn[n] * at[0] + turn[n + 3] * at[1] + turn[n + 6] * at[2]);
    const off = apart([ahead, right, above], toward(way - 190, high));
    assert.ok(off < 0.03, `${name} on ${when} is ${off} degrees off`);
  }
});

test('looking up brings the sky down, and turns nothing over', () => {
  const [level, tilted] = [0, 17 * DEGREE].map(tilt => Sky.facing(seconds('2027-01-01T00:00:04'), Math.PI, tilt));
  const see = (turn, at) => [0, 1, 2].map(n => turn[n] * at[0] + turn[n + 3] * at[1] + turn[n + 6] * at[2]);
  const { at } = stars[0];
  assert.ok(Math.abs(see(level, at)[0] - see(tilted, at)[0]) < 1e-6);
  assert.ok(see(tilted, at)[1] < see(level, at)[1]);
  // Facing south, the west is on the right: Sirius goes that way as the night goes on.
  assert.ok(see(Sky.facing(seconds('2027-01-01T02:00:00'), Math.PI, 0), at)[0] > see(level, at)[0]);
});

// Among the stars as listed (2000), from the same library: round, up.
const WANDERED = [
  ['2027-01-01T00:00:04', [231.599, -15.272], [162.311, 11.041], [148.625, 13.706], [8.278, 0.897]],
  ['2031-05-05T00:00:00', [86.760, 26.006], [220.932, -15.312], [267.778, -22.898], [66.748, 20.165]],
  ['2035-10-03T04:15:00', [202.483, -8.560], [350.968, -8.783], [47.222, 16.273], [138.493, 16.757]],
  ['2049-12-01T06:00:00', [239.878, -19.946], [205.830, -9.668], [125.870, 19.730], [295.479, -21.541]],
];

test('the planets are where they are, too', () => {
  for (const [when, ...places] of WANDERED) {
    const planets = Sky.planets(seconds(when));
    places.forEach(([round, up], n) => {
      const off = apart(planets[n].at, toward(round, up));
      assert.ok(off < 0.15, `planet ${n} on ${when} is ${off} degrees off`);
    });
  }
  // Jupiter and Venus outshine every star but the Sun.
  const [venus, , jupiter] = Sky.planets(seconds('2027-01-01T00:00:04'));
  assert.ok(venus.faint < -3.7 && venus.faint > -4.9 && jupiter.faint < -1.7 && jupiter.faint > -2.9);
});

test('a hot star is blue and a cool one is red', () => {
  const [rigel, betelgeuse] = [-0.03, 1.85].map(Sky.tint);
  assert.ok(rigel[2] === 1 && rigel[0] < 0.6);
  assert.ok(betelgeuse[0] === 1 && betelgeuse[2] < 0.4);
  assert.ok(Math.min(...Sky.tint(0.65)) > 0.9);
});
