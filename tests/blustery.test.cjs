const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..');
const homepage = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
const script = fs.readFileSync(path.join(root, 'static/js/blustery.js'), 'utf8');

test('the opening keeps its sentence, with the two words the wind listens to', () => {
  const copy = homepage.match(/<div class="home-opening__copy">([\s\S]*?)<\/div>/)[1];
  assert.match(copy, /<span class="blustery">blustery days<\/span>/);
  assert.match(copy.replace(/<[^>]+>/g, ''), /I love enormous breakfasts, blustery days and daydreaming\./);
});

test('each opening photograph has a map of what moves in it', () => {
  const maps = [...script.matchAll(/(light|dark): '(\/images\/[^?']+)/g)];
  assert.deepEqual(maps.map(m => m[1]), ['light', 'dark']);
  for (const [, theme, file] of maps) {
    assert.ok(homepage.includes(`data-theme-photo="${theme}"`));
    assert.ok(fs.existsSync(path.join(root, file)), file);
  }
});

test('the wind respects reduced motion', () => {
  assert.match(script, /prefers-reduced-motion: reduce/);
  assert.match(script, /if \(reducedMotion\.matches \|\| document\.hidden\) return;/);
});
