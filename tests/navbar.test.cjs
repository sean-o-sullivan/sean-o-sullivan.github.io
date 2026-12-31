const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const navbar = fs.readFileSync(path.join(__dirname, '../static/navbar.html'), 'utf8');

test('Home precedes the theme button, leaving the toggle at the right edge', () => {
  const links = navbar.match(/<ul class="nav-links">([\s\S]*?)<\/ul>/)[1];
  const items = [...links.matchAll(/<li\b[^>]*>([\s\S]*?)<\/li>/g)];

  assert.equal(items.length, 2);
  assert.match(items[0][1], /id="nav-home">Home<\/a>/);
  assert.match(items[1][1], /data-theme-toggle/);
});

const read = file => fs.readFileSync(path.join(__dirname, '..', file), 'utf8');

test('the header leaves on scroll down and returns on scroll up on a project page', () => {
  assert.match(read('static/js/nav-loader.js'), /classList\.contains\('project-page'\)/);
  assert.match(read('static/project-page.css'), /#navbar-container > nav \{[^}]*translateY\(calc\(var\(--project-nav-reveal/);
});

// The header's top is where its track lets it be: at the top of the window, or
// pushed out over it by the track's end.
test('on the homepage the browser does the same with a header that sticks', () => {
  assert.match(read('static/home.css'), /#navbar-container > nav \{\s+position: sticky;\s+top: 0;/);
  const loader = read('static/js/nav-loader.js');
  const listeners = {}, track = { style: { height: '56px' }, addEventListener: () => {} };
  const window = { scrollY: 0, innerHeight: 800, addEventListener: (name, heard) => { listeners[name] = heard; } };
  const start = loader.slice(loader.indexOf('const initHomeNavbar'), loader.indexOf('const initNavbarReveal'));
  new Function('window', 'document', 'track', `${start} initHomeNavbar(track);`)(window, { documentElement: { scrollHeight: 4000 } }, track);
  const shown = scrollY => Math.min(0, parseFloat(track.style.height) - 56 - scrollY);
  const scroll = scrollY => { window.scrollY = scrollY; const before = shown(scrollY); listeners.scroll(); return [before, shown(scrollY)]; };
  // Down: it leaves with the page, and is then gone with all it softens.
  assert.deepEqual(scroll(30), [-30, -30]);
  assert.ok(scroll(400)[1] === -92);
  // Up: it comes back with the page, stops at the top, and leaves again at once.
  assert.deepEqual(scroll(350), [-42, -42]);
  assert.deepEqual(scroll(300), [0, 0]);
  assert.deepEqual(scroll(320), [-20, -20]);
  // The script never moves it while it can be seen.
  for (const y of [500, 470, 440, 445, 430, 380, 900, 860, 3200, 3290, 3200, 3170, -40, 0, 12]) {
    const [before, after] = scroll(y);
    assert.ok(before === after || (before <= -92 && after <= -92), `at ${y}: ${before} to ${after}`);
  }
});
