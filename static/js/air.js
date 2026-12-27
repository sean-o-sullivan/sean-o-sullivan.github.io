// The air over a field, seen from the side: a small wind tunnel with no roof.
//
// Two-dimensional incompressible flow (the Navier-Stokes equations) on a
// staggered grid, in page pixels, with the wind from the left. In each step the
// air carries itself along (third-order upwind differences), whatever stands in
// it holds it back, and an exact pressure solve lets none of it be made or lost:
// cosines up each column, then one tridiagonal sweep along each. It also carries
// off the warmth of the ground.
//
// tests/air.test.cjs holds it to published measurements.
(() => {
  'use strict';

  const { PI, abs, cos, exp, max, min } = Math;
  const COOLING = 0.15;         // of its warmth, that the air loses in a second

  // across, down: cells. cell: px. viscosity: px²/s; the grid has a little of its own.
  const create = ({ across: nx, down: ny, cell: h, viscosity = 0 }) => {
    // Every field shares one layout, with two spare samples on each side:
    // u on the left face of a cell, v on its top face, the rest in its middle.
    const W = nx + 5, all = W * (ny + 5), at = (i, j) => (j + 2) * W + i + 2;
    const field = () => new Float32Array(all);
    const u = field(), v = field();            // px/s, to the right and down
    const warm = field();                      // 0 to 1
    // What each cell holds: how hard it holds the air back (per px), and how
    // fast it warms it (per s).
    const drag = field(), heat = field();
    const inflow = new Float32Array(ny), updraught = new Float32Array(ny + 1);
    const carried = [[u, nx + 1, ny, 1], [v, nx, ny + 1, 2], [warm, nx, ny, 0]]
      .map(([values, w, l, kind]) => ({ values, w, l, kind, now: field(), before: field() }));

    // The spare samples repeat the last ones.
    const edges = ({ values: f, w, l }) => {
      for (let j = 0; j < l; j++) {
        const first = at(0, j), last = at(w - 1, j);
        f[first - 1] = f[first - 2] = f[first];
        f[last + 1] = f[last + 2] = f[last];
      }
      f.copyWithin(0, 2 * W, 3 * W);
      f.copyWithin(W, 2 * W, 3 * W);
      for (const j of [l + 2, l + 3]) if (j < ny + 5) f.copyWithin(j * W, (l + 1) * W, (l + 2) * W);
    };

    // How fast a field changes as the air carries it.
    const rate = ({ values: f, w, l, kind, now }) => {
      const k = 1 / (6 * h), spread = viscosity / (h * h);
      for (let j = 0; j < l; j++) for (let i = 0, n = at(0, j); i < w; i++, n++) {
        const p = kind === 1 ? u[n] : kind === 2 ? 0.25 * (u[n - W] + u[n - W + 1] + u[n] + u[n + 1]) : 0.5 * (u[n] + u[n + 1]);
        const q = kind === 2 ? v[n] : kind === 1 ? 0.25 * (v[n - 1] + v[n] + v[n - 1 + W] + v[n + W]) : 0.5 * (v[n] + v[n + W]);
        const c = f[n], left = f[n - 1], right = f[n + 1], over = f[n - W], under = f[n + W];
        const x = p > 0 ? 2 * right + 3 * c - 6 * left + f[n - 2] : 6 * right - 3 * c - 2 * left - f[n + 2];
        const y = q > 0 ? 2 * under + 3 * c - 6 * over + f[n - 2 * W] : 6 * under - 3 * c - 2 * over - f[n + 2 * W];
        now[n] = -k * (p * x + q * y) + spread * (left + right + over + under - 4 * c);
      }
    };

    // The pressure. The ground is a wall, the wind is given on the left, and the
    // air is free to leave or enter above and on the right.
    const table = new Float32Array(ny * ny), eigen = new Float64Array(ny);
    for (let k = 0; k < ny; k++) {
      eigen[k] = 2 - 2 * cos(PI * (k + 0.5) / ny);
      for (let j = 0; j < ny; j++) table[k * ny + j] = cos(PI * (k + 0.5) * (ny - j - 0.5) / ny);
    }
    const hat = new Float32Array(nx * ny), sum = new Float32Array(nx), sweep = new Float64Array(nx), p = field();
    const project = () => {
      hat.fill(0);
      for (let j = 0; j < ny; j++) {
        for (let i = 0, n = at(0, j); i < nx; i++, n++) sum[i] = u[n + 1] - u[n] + v[n + W] - v[n];
        for (let k = 0; k < ny; k++) {
          const c = table[k * ny + j], to = k * nx;
          for (let i = 0; i < nx; i++) hat[to + i] += c * sum[i];
        }
      }
      for (let k = 0; k < ny; k++) {
        const row = k * nx, middle = -(2 + eigen[k]);
        let beta = middle + 1;
        hat[row] /= beta;
        for (let i = 1; i < nx; i++) {
          sweep[i] = 1 / beta;
          beta = middle - sweep[i];
          hat[row + i] = (hat[row + i] - hat[row + i - 1]) / beta;
        }
        for (let i = nx - 2; i >= 0; i--) hat[row + i] -= sweep[i + 1] * hat[row + i + 1];
      }
      for (let j = 0; j < ny; j++) {
        sum.fill(0);
        for (let k = 0; k < ny; k++) {
          const c = table[k * ny + j] * 2 / ny, from = k * nx;
          for (let i = 0; i < nx; i++) sum[i] += c * hat[from + i];
        }
        p.set(sum, at(0, j));
        p[at(nx, j)] = 0;
      }
      for (let i = 0; i < nx; i++) v[at(i, 0)] -= 2 * p[at(i, 0)];
      for (let j = 0; j < ny; j++) for (let i = 0, n = at(0, j); i <= nx; i++, n++) {
        if (i) u[n] -= p[n] - p[n - 1];
        if (j && i < nx) v[n] -= p[n] - p[n - W];
      }
    };

    let last = 0;                 // s; the step before
    const step = dt => {
      const r = last ? min(0.75, dt / last / 2) : 0;
      last = dt;
      carried.forEach(edges);
      carried.forEach(rate);
      for (const field of carried) {
        const { values, now, before } = field;
        for (let n = 0; n < all; n++) values[n] += dt * ((1 + r) * now[n] - r * before[n]);
        field.now = before;
        field.before = now;
      }
      for (let j = 0; j < ny; j++) for (let i = 0, n = at(0, j); i < nx; i++, n++) {
        // What stands in the wind holds it back, the more the faster it goes.
        u[n] /= 1 + dt * 0.5 * (drag[n] + drag[n - 1]) * (abs(u[n]) + h);
        v[n] /= 1 + dt * 0.5 * (drag[n] + drag[n - W]) * (abs(v[n]) + h);
        warm[n] += dt * (heat[n] * (1 - warm[n]) - COOLING * warm[n]);
      }
      for (let j = 0; j < ny; j++) {
        const n = at(0, j);
        u[n] = inflow[j];
        v[n] = -updraught[j];
        warm[n] = 0;
      }
      for (let i = 0; i < nx; i++) v[at(i, ny)] = 0;
      project();
    };

    // The fastest air there is, for choosing a step it can follow. px/s
    const fastest = () => {
      let most = 0;
      for (let n = 0; n < all; n++) most = max(most, abs(u[n]) + abs(v[n]));
      return most;
    };

    // A hand passed through: the air near it goes along with it. px, px/s
    const push = (x, y, vx, vy, radius, share) => {
      const far = 2 * radius, i0 = max(1, (x - far) / h | 0), i1 = min(nx - 1, (x + far) / h | 0);
      for (let j = max(0, (y - far) / h | 0); j <= min(ny - 1, (y + far) / h | 0); j++) for (let i = i0; i <= i1; i++) {
        const n = at(i, j), dx = i * h - x, dy = j * h - y, half = h / 2, r = radius * radius;
        u[n] += (vx - u[n]) * share * exp(-(dx * dx + (dy + half) ** 2) / r);
        if (j) v[n] += (vy - v[n]) * share * exp(-((dx + half) ** 2 + dy * dy) / r);
      }
    };

    const divergence = () => {
      let worst = 0;
      for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
        const n = at(i, j);
        worst = max(worst, abs(u[n + 1] - u[n] + v[n + W] - v[n]));
      }
      return worst;
    };

    // A field between its samples; x and y in cells.
    const read = (f, x, y) => {
      x = x < -1 ? -1 : x > nx ? nx : x;
      y = y < -1 ? -1 : y > ny ? ny : y;
      const i = Math.floor(x), j = Math.floor(y), n = at(i, j), a = x - i, b = y - j;
      return (f[n] * (1 - a) + f[n + 1] * a) * (1 - b) + (f[n + W] * (1 - a) + f[n + W + 1] * a) * b;
    };

    return { nx, ny, h, at, u, v, warm, drag, heat, inflow, updraught, step, push, fastest, divergence,
      // The wind at a place, px from the grid's top left: to the right, and up.
      along: (x, y) => read(u, x / h, y / h - 0.5),
      upward: (x, y) => -read(v, x / h - 0.5, y / h) };
  };

  globalThis.Air = { create };
})();
