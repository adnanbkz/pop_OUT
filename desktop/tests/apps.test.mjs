import assert from 'node:assert/strict';
import test from 'node:test';
import { appName, sortByName, unknownIds } from '../ui/apps.mjs';

const info = new Map([
  ['org.mozilla.firefox', { name: 'Firefox', icon: 'data:image/png;base64,AA==' }],
  ['org.gnome.nautilus', { name: 'Files', icon: null }],
  ['gimp', { name: null, icon: null }],
]);

test('apps show their launcher name, or their ID when they have none', () => {
  assert.equal(appName(info, 'org.mozilla.firefox'), 'Firefox');
  assert.equal(appName(info, 'Org.Gnome.Nautilus'), 'Files');
  assert.equal(appName(info, 'gimp'), 'gimp');
  assert.equal(appName(info, 'foot'), 'foot');
});

test('open apps are ordered by the name people see', () => {
  const ids = ['org.mozilla.firefox', 'zed', 'org.gnome.Nautilus', 'code'];
  assert.deepEqual(sortByName(ids, info, 'en'), ['code', 'org.gnome.Nautilus', 'org.mozilla.firefox', 'zed']);
  assert.deepEqual(ids[0], 'org.mozilla.firefox', 'the input is not changed');
});

test('each unknown ID is asked for once', () => {
  const pending = new Set(['foot']);
  assert.deepEqual(
    unknownIds(['Code', 'code', 'foot', 'gimp', 'org.mozilla.firefox', null, '', 'Zed'], info, pending),
    ['Code', 'Zed'],
  );
  assert.deepEqual(unknownIds([], info, pending), []);
});
