import assert from 'node:assert/strict';
import test from 'node:test';
import { debounce } from '../src/shared/debounce.ts';

test('a 3 s drag (one move every 16 ms) saves once, half a second after it stops', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  let saves = 0;
  const save = debounce(() => {
    saves += 1;
  }, 500);
  for (let ms = 0; ms < 3_000; ms += 16) {
    save();
    t.mock.timers.tick(16);
  }
  assert.equal(saves, 0, 'nothing written while the pet is moving');
  t.mock.timers.tick(499);
  assert.equal(saves, 1);
  t.mock.timers.tick(5_000);
  assert.equal(saves, 1);
});

test('quitting right after a drag still saves the position, once', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  let saves = 0;
  const save = debounce(async () => {
    saves += 1;
  }, 500);
  save();
  await save.flush();
  assert.equal(saves, 1);
  t.mock.timers.tick(1_000);
  assert.equal(saves, 1, 'the waiting save was replaced, not repeated');
  assert.equal(save.flush(), undefined, 'nothing waiting: nothing to do');
});
