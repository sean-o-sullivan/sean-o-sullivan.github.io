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

test('the header leaves on scroll down and returns on scroll up, on both kinds of page', () => {
  const read = file => fs.readFileSync(path.join(__dirname, '..', file), 'utf8');
  const loader = read('static/js/nav-loader.js');
  assert.match(loader, /classList\.contains\('project-page'\)/);
  assert.match(loader, /classList\.contains\('home-page'\)/);
  assert.match(read('static/home.css'), /\.site-header \{\s+position: sticky;/);
  for (const sheet of ['static/home.css', 'static/project-page.css']) {
    assert.match(read(sheet), /#navbar-container > nav \{[^}]*translateY\(calc\(var\(--project-nav-reveal/);
  }
});
