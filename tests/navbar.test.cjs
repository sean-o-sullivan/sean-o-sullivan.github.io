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

// The header's top is where its track lets it be: at the top of the window, or
// pushed out over it by the track's end. On the homepage it takes what it softens
// under itself along.
for (const [page, sheet, fade] of [['home-page', 'static/home.css', 36], ['project-page', 'static/project-page.css', 0]]) {
  test(`the browser moves the header of a ${page}: out on the way down, back on the way up`, () => {
    assert.match(read(sheet), /#navbar-container \{\s+position: absolute;\s+top: 0;/);
    assert.match(read(sheet), /#navbar-container > nav \{\s+position: sticky;\s+top: 0;/);
    const loader = read('static/js/nav-loader.js');
    const start = loader.slice(loader.indexOf('const initNavbarReveal'), loader.indexOf("document.addEventListener('DOMContentLoaded'"));
    const listeners = {}, track = { style: { height: '56px' }, addEventListener: () => {} }, gone = -56 - fade;
    const window = { scrollY: 0, innerHeight: 800, addEventListener: (name, heard) => { listeners[name] = heard; } };
    const document = { documentElement: { scrollHeight: 4000 }, body: { classList: { contains: name => name === page } } };
    new Function('window', 'document', 'track', `${start} initNavbarReveal(track);`)(window, document, track);
    const shown = scrollY => Math.min(0, parseFloat(track.style.height) - 56 - scrollY);
    const scroll = scrollY => { window.scrollY = scrollY; const before = shown(scrollY); listeners.scroll(); return [before, shown(scrollY)]; };
    // Down: it leaves with the page, and is then gone.
    assert.deepEqual(scroll(30), [-30, -30]);
    assert.equal(scroll(400)[1], gone);
    // Up: it comes back with the page, stops at the top, and leaves again at once.
    assert.deepEqual(scroll(380), [gone + 20, gone + 20]);
    assert.deepEqual(scroll(300), [0, 0]);
    assert.deepEqual(scroll(320), [-20, -20]);
    // The script never moves it while it can be seen.
    for (const y of [500, 470, 440, 445, 430, 380, 900, 860, 3200, 3290, 3200, 3170, -40, 0, 12]) {
      const [before, after] = scroll(y);
      assert.ok(before === after || (before <= gone && after <= gone), `at ${y}: ${before} to ${after}`);
    }
  });
}

// A project page has no box around its header, so the page itself leaves the room.
test('a project page starts under its header', () => {
  assert.match(read('static/project-page.css'), /body\.project-page \{[^}]*\n  padding: 56px 0 0 !important;/);
});
