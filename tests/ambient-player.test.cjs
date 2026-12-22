const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');
const player = read('static/js/music-player.js');
const navbar = read('static/navbar.html');
const credits = read('static/audio/CREDITS.md');

const tracks = [...player.matchAll(
  /title: '([^']+)',\s+symbol: '([^']+)',\s+src: '([^']+)',\s+url: '([^']+)'/g
)].map(([, title, symbol, src, url]) => ({ title, symbol, src, url }));

test('every recording is there, credited, and has a symbol for the phone', () => {
  assert.equal(tracks.length, (player.match(/src: '\/static\/audio\//g) || []).length);
  assert.ok(tracks.length > 0);
  for (const { title, symbol, src, url } of tracks) {
    assert.ok(fs.existsSync(path.join(root, src)), src);
    assert.ok(navbar.includes(`data-audio-symbol="${symbol}"`), symbol);
    assert.ok(credits.includes(path.basename(src)) && credits.includes(url), title);
    assert.ok(credits.includes(title.split(' · ')[1]), title);
  }
});

test('the header shows the first recording before the player has loaded', () => {
  assert.ok(navbar.includes(tracks[0].title) && navbar.includes(tracks[0].url));
  const shown = [...navbar.matchAll(/<svg data-audio-symbol="(\w+)"([^>]*)>/g)]
    .filter(([, , attributes]) => !/\bhidden\b/.test(attributes)).map(m => m[1]);
  assert.deepEqual(shown, [tracks[0].symbol]);
});
