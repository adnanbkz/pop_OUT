import { test } from 'node:test';
import assert from 'node:assert/strict';
import { bestMatch, covers, hostOf, isBrokenPattern, isFileUrl, isNeutralUrl, matchesAny, matchesPattern, normalizePattern } from '../src/shared/match.ts';

test('normalizePattern cleans what users type', () => {
  assert.equal(normalizePattern(' https://www.GitHub.com/ '), 'github.com');
  assert.equal(normalizePattern('docs.google.com/document?x=1'), 'docs.google.com/document');
  assert.equal(normalizePattern(''), '');
});

test('domain matches itself and subdomains, not look-alikes', () => {
  assert.ok(matchesPattern('https://github.com/adnanbkz', 'github.com'));
  assert.ok(matchesPattern('https://gist.github.com/x', 'github.com'));
  assert.ok(matchesPattern('https://www.github.com/', 'github.com'));
  assert.ok(!matchesPattern('https://notgithub.com/', 'github.com'));
  assert.ok(!matchesPattern('https://github.com.evil.io/', 'github.com'));
});

test('path patterns require the path prefix', () => {
  assert.ok(matchesPattern('https://docs.google.com/document/d/1', 'docs.google.com/document'));
  assert.ok(!matchesPattern('https://docs.google.com/spreadsheets/d/1', 'docs.google.com/document'));
});

test('localhost and ports work', () => {
  assert.ok(matchesAny('http://localhost:5173/', ['localhost']));
  assert.ok(!matchesAny('https://youtube.com/watch?v=1', ['github.com', 'localhost']));
});

test('browser pages are neutral', () => {
  assert.ok(isNeutralUrl('chrome://newtab/'));
  assert.ok(isNeutralUrl('about:blank'));
  assert.ok(isNeutralUrl(''));
  assert.ok(!isNeutralUrl('https://youtube.com'));
  assert.equal(hostOf('https://www.YouTube.com/watch'), 'youtube.com');
});

// EXT-05: patterns with a port or a leading wildcard used to never match.
test('a port in the pattern must match the port of the page', () => {
  assert.ok(matchesPattern('http://localhost:3000/x', 'localhost:3000'));
  assert.ok(!matchesPattern('http://localhost:5173/', 'localhost:3000'));
  assert.ok(matchesPattern('http://127.0.0.1:8080/', '127.0.0.1:8080'));
  assert.ok(matchesPattern('http://localhost/', 'localhost:80'), 'default ports count');
  assert.ok(matchesPattern('https://example.com/', 'example.com:443'));
  assert.ok(matchesPattern('http://[::1]:3000/', '[::1]:3000'));
  assert.ok(matchesPattern('http://localhost:3000/app/x', 'http://localhost:3000/app'));
});

test('"*.google.com" covers google.com and its subdomains', () => {
  assert.equal(normalizePattern('*.google.com'), 'google.com');
  assert.equal(normalizePattern('https://*.google.com/'), 'google.com');
  assert.ok(matchesPattern('https://docs.google.com/', '*.google.com'));
  assert.ok(matchesPattern('https://google.com/', '*.google.com'));
  assert.ok(!matchesPattern('https://notgoogle.com/', '*.google.com'));
});

test('international domain names match what the browser shows', () => {
  assert.ok(matchesPattern('https://xn--mnchen-3ya.de/', 'münchen.de'));
});

test('Settings can tell which patterns will never match', () => {
  for (const ok of ['github.com', 'localhost:3000', '*.google.com', 'docs.google.com/document', 'file:///Users/me/My Notes', '[::1]:8080', '']) {
    assert.equal(isBrokenPattern(ok), false, ok);
  }
  for (const bad of ['docs.*.com', 'github.com youtube.com', 'localhost:abc', 'localhost:99999']) {
    assert.equal(isBrokenPattern(bad), true, bad);
  }
});

// EXT-16: local files.
test('a local folder pattern matches files inside it, spaces included', () => {
  assert.ok(isFileUrl('file:///Users/me/a.pdf'));
  assert.ok(!isFileUrl('https://example.com/file:///'));
  assert.ok(matchesPattern('file:///Users/me/Study/ch3.pdf', 'file:///Users/me/Study'));
  assert.ok(matchesPattern('file:///Users/me/My%20Notes/a.pdf', 'file:///Users/me/My Notes'));
  assert.ok(matchesPattern('file:///Users/me/My%20Notes/a.pdf', 'file:///Users/me/My%20Notes'));
  assert.ok(!matchesPattern('file:///Users/me/Downloads/a.pdf', 'file:///Users/me/Study'));
  assert.ok(!matchesPattern('https://example.com/users/me/study', 'file:///Users/me/Study'), 'a folder never matches a website');
  assert.ok(!matchesPattern('file:///Users/me/a.pdf', 'github.com'));
});

// P2 of the second review: allowing "/@micurso" also let "/@micurso2" through.
test('a path has to match by whole parts', () => {
  assert.ok(matchesPattern('https://www.youtube.com/@micurso', 'youtube.com/@micurso'));
  assert.ok(matchesPattern('https://www.youtube.com/@micurso/videos', 'youtube.com/@micurso'));
  assert.ok(matchesPattern('https://www.youtube.com/@micurso?tab=1', 'youtube.com/@micurso/'));
  assert.ok(!matchesPattern('https://www.youtube.com/@micurso2', 'youtube.com/@micurso'));
  assert.ok(!matchesPattern('https://docs.google.com/documentary', 'docs.google.com/document'));
  assert.ok(!matchesPattern('file:///Users/me/Study-old/a.pdf', 'file:///Users/me/Study'));
});

test('the more exact entry is the longer one, however it was typed', () => {
  const page = 'https://www.youtube.com/@micurso/videos';
  assert.ok(bestMatch(page, ['youtube.com/@micurso']) > bestMatch(page, ['https://www.youtube.com/']));
  assert.equal(bestMatch(page, ['https://www.youtube.com/']), bestMatch(page, ['youtube.com']));
  assert.equal(bestMatch(page, ['github.com']), 0);
});

test('an entry covers everything inside it, and nothing beside it', () => {
  assert.ok(covers('youtube.com', 'm.youtube.com'));
  assert.ok(covers('youtube.com', 'https://www.youtube.com/shorts'));
  assert.ok(covers('file:///Users/me', 'file:///Users/me/Study'));
  assert.ok(!covers('youtube.com/shorts', 'youtube.com'));
  assert.ok(!covers('youtube.com', 'notyoutube.com'));
});
