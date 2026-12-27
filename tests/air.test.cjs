const assert = require('node:assert/strict');
const path = require('node:path');
const { test } = require('node:test');

require(path.join(__dirname, '..', 'static/js/air.js'));
const { Air } = globalThis;

test('air with nothing in its way just blows by', () => {
  const air = Air.create({ across: 40, down: 24, cell: 12 });
  air.inflow.fill(150);
  air.u.fill(150);
  for (let n = 0; n < 200; n++) air.step(1 / 60);
  assert.ok(Math.abs(air.along(240, 140) - 150) < 0.01);
  assert.ok(Math.abs(air.upward(240, 140)) < 0.01);
});

test('none of it is made or lost, however it is stirred', () => {
  const air = Air.create({ across: 48, down: 30, cell: 12 });
  air.inflow.fill(150);
  air.u.fill(150);
  for (let j = 12; j < 30; j++) for (let i = 20; i < 30; i++) air.drag[air.at(i, j)] = 1e3;
  for (let n = 0; n < 300; n++) {
    if (n % 40 < 6) air.push(120 + n % 200, 100, 700, n % 80 < 40 ? 500 : -500, 70, 0.5);
    const parts = Math.ceil(air.fastest() / 60 / (0.5 * air.h)) || 1;
    for (let part = 0; part < parts; part++) air.step(1 / 60 / parts);
  }
  assert.ok(air.fastest() < 3000, `it went at ${air.fastest()} px/s`);
  assert.ok(air.divergence() < 0.01, `it lost ${air.divergence()} px/s`);
});

// At a Reynolds number of 100, vortices leave a square cylinder at a Strouhal
// number of 0.137 to 0.145 in published studies (arxiv.org/abs/1502.04494,
// arxiv.org/abs/1002.2605).
test('vortices leave a square cylinder at the measured rhythm', () => {
  const side = 5, step = 0.25;
  const air = Air.create({ across: 19 * side, down: 14 * side, cell: 1, viscosity: side / 100 });
  const left = 5 * side, high = Math.round(6.5 * side);
  for (let j = 0; j < side; j++) for (let i = 0; i < side; i++) air.drag[air.at(left + i, high + j)] = 1e5;
  air.inflow.fill(1);
  air.u.fill(1);
  const crossings = [];
  let before = 0;
  for (let time = 0; time < 125 * side; time += step) {
    air.updraught.fill(time < 12 * side ? 0.15 * Math.sin(time / (1.5 * side)) : 0);
    air.step(step);
    const now = air.upward(left + 4 * side, 7 * side);
    if (time > 60 * side && before < 0 && now >= 0) crossings.push(time - step * now / (now - before));
    before = now;
  }
  const strouhal = side * (crossings.length - 1) / (crossings.at(-1) - crossings[0]);
  assert.ok(crossings.length > 5, `only ${crossings.length} vortices`);
  assert.ok(strouhal > 0.13 && strouhal < 0.155, `Strouhal ${strouhal.toFixed(3)}`);
});
