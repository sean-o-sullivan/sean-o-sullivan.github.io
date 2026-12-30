// The sky over Limerick at any moment, for the light behind the homepage
// (mane.js): which way each star is, worked out from the turning of the Earth.
//
// The stars are those of the Yale Bright Star Catalogue (5th edition) that an eye
// can see from a dark place and that rise in Limerick, 6449 of them. Each takes
// six bytes of static/stars.bin, the brightest first: how far round the sky it
// is, how far up, how bright and how blue or red. Four planets look like stars
// too. They move among them, so they are worked out from their orbits.
(() => {
  'use strict';

  const { PI, atan2, cos, exp, hypot, log10, max, sin, sqrt } = Math;
  const DEGREE = PI / 180;
  const NORTH = 52.66 * DEGREE, EAST = -8.63;           // Limerick
  const SINCE = 10957.5;        // days from 1970 to noon on 1 January 2000

  const swing = (a, b, angle) => [a * cos(angle) + b * sin(angle), b * cos(angle) - a * sin(angle)];
  const toward = (round, up) => [cos(up) * cos(round), cos(up) * sin(round), sin(up)];

  // Turns the stars, as they are listed, to right, up and ahead of someone who
  // stands in Limerick and faces `way` (from north by east), looking up a little.
  // In columns, as WebGL wants it.
  const facing = (seconds, way, tilt) => {
    const days = seconds / 86400 - SINCE, age = days / 36525 * DEGREE;
    const turned = (280.46062 + 360.98564736629 * days + EAST) % 360 * DEGREE;
    return new Float32Array([[1, 0, 0], [0, 1, 0], [0, 0, 1]].flatMap(([x, y, z]) => {
      // The Earth's axis has moved a little since 2000, the list's year.
      [x, y] = swing(x, y, -.640616 * age);
      [z, x] = swing(z, x, .556753 * age);
      [x, y] = swing(x, y, turned - .640616 * age);     // to the south and to the east, along the equator
      [x, z] = swing(x, z, NORTH);                      // up, and north
      [z, y] = swing(z, y, way);                        // ahead, and right
      [z, x] = swing(z, x, tilt);
      return [y, x, z];
    }));
  };

  // The colour of a star that is this much brighter in yellow light than in blue:
  // as a hot body of its temperature glows (Ballesteros 2012; Planck), next to one
  // as hot as the Sun, which looks white.
  const glow = (length, heat) => 1 / (exp(.014388 / (length * 1e-9 * heat)) - 1);
  const tint = redder => {
    const heat = 4600 * (1 / (.92 * redder + 1.7) + 1 / (.92 * redder + .62));
    const light = [600, 545, 450].map(length => glow(length, heat) / glow(length, 5600)), most = max(...light);
    return light.map(share => (share / most) ** 1.25);
  };

  // --- The planets ---------------------------------------------------------

  // JPL's mean orbits, good to a tenth of a degree or so until 2050: size, how
  // far from round, tilt, where the planet is, where it comes nearest the Sun and
  // where it crosses the Earth's plane; then what each changes by in a century.
  const EARTH = [1.00000261, .01671123, -.00001531, 100.46457166, 102.93768193, 0,
    .00000562, -.00004392, -.01294668, 35999.37244981, .32327364, 0];
  const PLANETS = [
    // And how bright: at the Earth's distance from the Sun and from us, how much
    // it fades for each degree it turns its dark side to us, and its colour.
    { look: [-4.4, .017, .82], orbit: [.72333566, .00677672, 3.39467605, 181.97909950, 131.60246718, 76.67984255,        // Venus
      .00000390, -.00004107, -.00078890, 58517.81538729, .00268329, -.27769418] },
    { look: [-1.52, .016, 1.36], orbit: [1.52371034, .09339410, 1.84969142, -4.55343205, -23.94362959, 49.55953891,     // Mars
      .00001847, .00007882, -.00813131, 19140.30268499, .44441088, -.29257343] },
    { look: [-9.4, .005, .83], orbit: [5.20288700, .04838624, 1.30439695, 34.39644051, 14.72847983, 100.47390909,       // Jupiter
      -.00011607, -.00013253, -.00183714, 3034.74612775, .21252668, .20469106] },
    { look: [-9.2, .02, 1.04], orbit: [9.53667594, .05386179, 2.48599187, 49.95424423, 92.59887831, 113.66242448,       // Saturn
      -.00125060, -.00050991, .00193609, 1222.49362201, -.41897216, -.28867794] },
  ];
  const TILT = 23.43928 * DEGREE;       // of the equator, in 2000

  // From the Sun, in Earth's distances, in the plane of the Earth's orbit.
  const along = (orbit, centuries) => {
    const [size, oval, slope, mean, nearest, node] = orbit.slice(0, 6).map((value, n) => value + orbit[n + 6] * centuries);
    const past = (mean - nearest) % 360 * DEGREE;
    let round = past;
    for (let n = 6; n--;) round -= (round - oval * sin(round) - past) / (1 - oval * cos(round));       // Kepler
    let x = size * (cos(round) - oval), y = size * sqrt(1 - oval * oval) * sin(round), z = 0;
    [x, y] = swing(x, y, (node - nearest) * DEGREE);
    [y, z] = swing(y, z, -slope * DEGREE);
    [x, y] = swing(x, y, -node * DEGREE);
    return [x, y, z];
  };

  // Which way each of them is among the stars, how bright and what colour.
  const planets = seconds => {
    const centuries = (seconds / 86400 - SINCE) / 36525, us = along(EARTH, centuries);
    return PLANETS.map(({ look: [bright, fades, redder], orbit }) => {
      const [x, y, z] = along(orbit, centuries), [a, b, c] = [x - us[0], y - us[1], z - us[2]];
      const sun = hypot(x, y, z), away = hypot(a, b, c);
      const turned = atan2(hypot(y * c - z * b, z * a - x * c, x * b - y * a), x * a + y * b + z * c) / DEGREE;
      return { at: [a, ...swing(b, c, -TILT)].map(part => part / away), redder,
        faint: bright + 5 * log10(sun * away) + fades * turned };
    });
  };

  // --- The list ------------------------------------------------------------

  const read = buffer => {
    const list = new DataView(buffer), stars = [];
    for (let n = 0; n + 6 <= buffer.byteLength; n += 6) {
      stars.push({ at: toward(list.getUint16(n, true) / 65536 * 2 * PI, list.getInt16(n + 2, true) / 32767 * PI / 2),
        faint: list.getUint8(n + 4) / 30 - 1.5, redder: list.getUint8(n + 5) / 100 - .4 });
    }
    return stars;
  };

  globalThis.Sky = { facing, planets, read, tint };
})();
