const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const read = file => fs.readFileSync(path.join(__dirname, '..', file), 'utf8');
const css = read('static/tooling-page.css');
const script = read('static/js/project-page.js');
const block = script.slice(script.indexOf('// Twister ends on a black half'), script.indexOf('const initialiseOgmaThemeMedia')).replace(/\(\(\) => \{\s*$/, '');

// Twister's header turns black where the page does. The glass that inverts it has to
// move as the header does, so it sticks in the same track, and is cut by the page.
test('the glass over Twister\'s header sticks as the header does and is cut where the black begins', () => {
  const rules = css.slice(css.indexOf('/* Twister ends on a black half'), css.indexOf('/* By night the header is nearly black'));
  assert.match(rules, /\n\.twister-night \{\s+top: calc\(var\(--twister-night-top\) \+ 3px\);\s+overflow: clip;/);
  assert.match(rules, /\n\.twister-night > div \{\s+top: calc\(-1 \* \(var\(--twister-night-top\) \+ 3px\)\);/);
  assert.match(rules, /\n\.twister-night > div::before \{[^}]*position: sticky;\s+top: 0;[^}]*height: 56px;\s+-webkit-backdrop-filter: invert\(1\);\s+backdrop-filter: invert\(1\);/);
  assert.match(css, /\.twister-page \{\s+--twister-night: #000;/);
});

test('the script lays the glass once the header is there, and never hears of a scroll', () => {
  assert.doesNotMatch(block, /scroll'|requestAnimationFrame/);

  let nav = null, changed, sized, disconnected = 0;
  const laid = [], set = {};
  const header = { querySelector: () => nav, append: glass => laid.push(glass) };
  const document = {
    readyState: 'complete', body: {},
    querySelector: () => ({ getBoundingClientRect: () => ({ top: 500 }) }),
    getElementById: () => header,
    createElement: () => ({ append() {}, style: { setProperty: (name, value) => { set[name] = value; } } }),
  };
  class MutationObserver { constructor(heard) { changed = heard; } observe() {} disconnect() { disconnected += 1; } }
  class ResizeObserver { constructor(heard) { sized = heard; } observe() {} }
  new Function('window', 'document', 'MutationObserver', 'ResizeObserver', block)({ scrollY: 100 }, document, MutationObserver, ResizeObserver);

  assert.equal(laid.length, 0);
  nav = {};
  changed();
  assert.deepEqual([laid.length, laid[0].className, disconnected], [1, 'twister-night', 1]);
  sized();
  assert.deepEqual(set, { '--twister-night-top': '600px' });
});
