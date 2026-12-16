const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const html = fs.readFileSync('index.html', 'utf8');
const js = fs.readFileSync('app.js', 'utf8') + fs.readFileSync('app-extra.js', 'utf8');
const css = fs.readFileSync('styles.css', 'utf8');

test('media viewer has a fullscreen control', () => {
  assert.match(html, /id="fullscreen"/);
  assert.match(js, /requestFullscreen\(/);
});

test('media viewer keeps previous and next controls', () => {
  assert.match(html, /id="prev"/);
  assert.match(html, /id="next"/);
  assert.match(js, /ArrowLeft/);
  assert.match(js, /ArrowRight/);
});

test('fullscreen viewer has a viewport-filling fallback and exits cleanly', () => {
  assert.match(css, /viewer-fullscreen/);
  assert.match(js, /exitFullscreen\(/);
  assert.match(js, /onclose/);
});

test('site keeps its existing Supabase function connection and admin features', () => {
  assert.match(js, /bali-fileshare/);
  assert.match(html, /adminPanel/);
});

test('viewer navigation combines photos and videos from both albums', () => {
  assert.match(js, /const buckets = \["photos", "videos"\]/);
  assert.match(js, /viewerItems/);
});
