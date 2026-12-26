// The leaderboard with friends, from the extension's side: nothing goes online for who has not joined,
// and for who has, exactly what docs/PRIVACY.md says. The server's side is in supabase/tests.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { bootBackground, fakeFetch, type BootOptions } from './helpers/fake-browser.ts';
import { loadSource } from './helpers/load-source.ts';

const { daysToSend, leaveBoard, mondayOf, showCode } = await loadSource<typeof import('../src/shared/board.ts')>('src/shared/board.ts');

const SERVER = { url: 'https://board.example', key: 'sb_publishable_test' };
const MEMBER = { secret: 'f'.repeat(64), name: 'Ana', code: 'ABCDEFGHJK', since: '2023-11-13' };
const DOOR = `${SERVER.url}/rest/v1/rpc/board_sync`;

/** A browser whose build has a leaderboard, and what it asks the internet for. */
async function boot(answer: (body: any) => unknown = () => ({ code: MEMBER.code, chief: true, players: [] }), opts: BootOptions = {}) {
  const fake = await bootBackground({ board: SERVER, ...opts });
  const sent: { url: string; request: RequestInit; body: any }[] = [];
  globalThis.fetch = (async (url: string, request?: RequestInit) => {
    if (!url.startsWith('http')) return fakeFetch(url);
    const body = JSON.parse(String(request!.body));
    sent.push({ url, request: request!, body });
    const said = answer(body);
    if (said instanceof Error) throw said;
    return { ok: true, json: async () => said };
  }) as typeof fetch;
  return { fake, sent };
}

type Fake = Awaited<ReturnType<typeof boot>>['fake'];
async function work(fake: Fake, min: number, task = 'Secret essay') {
  await fake.send({ type: 'start', presetId: 'project', task, goalMin: 60 });
  await fake.advance(min * 60_000);
  await fake.send({ type: 'stop' });
  await fake.settle();
}

test('who has not joined a group never goes online', async () => {
  const { fake, sent } = await boot();
  await work(fake, 20);
  await fake.send({ type: 'forget-diary' });
  await fake.restart(['https://github.com/']);
  assert.deepEqual(sent, []);
});

test('a build without a server never goes online, not even with a group saved', async () => {
  const { fake, sent } = await boot(undefined, { board: { url: '', key: '' } });
  fake.store.board = MEMBER;
  await work(fake, 20);
  assert.deepEqual(sent, []);
});

test('a session that ends sends the nickname, the pet and the minutes per day, and nothing else', async () => {
  const { fake, sent } = await boot();
  fake.store.board = MEMBER;
  await fake.send({ type: 'start', presetId: 'project', task: 'Secret essay', goalMin: 60 });
  await fake.advance(20 * 60_000);
  assert.equal(sent.length, 0, 'nothing while it runs');
  await fake.send({ type: 'stop' });
  await fake.settle();
  assert.equal(sent.length, 1, 'once');
  const [{ url, request, body }] = sent;
  assert.equal(url, DOOR);
  assert.deepEqual(request.headers, { apikey: SERVER.key, 'content-type': 'application/json' });
  assert.deepEqual([request.credentials, request.referrerPolicy], ['omit', 'no-referrer']);
  assert.deepEqual(Object.keys(body).sort(), ['p_days', 'p_name', 'p_pet', 'p_secret', 'p_today']);
  assert.equal(body.p_days[body.p_today], 20);
  assert.ok(Object.entries(body.p_days).every(([day, min]) => /^\d{4}-\d{2}-\d{2}$/.test(day) && Number.isInteger(min)));
  assert.doesNotMatch(String(request.body), /Secret|github|project/);
});

test('a pet that somebody brought keeps its name here', async () => {
  const { fake, sent } = await boot();
  fake.store.board = MEMBER;
  fake.store.settings = { petId: 'maria' };
  await work(fake, 5);
  assert.equal(sent[0].body.p_pet, 'mofle');
});

test('without internet the session is saved as always, and the next one sends the whole day', async () => {
  let online = false;
  const { fake, sent } = await boot(() => (online ? { code: MEMBER.code, chief: true, players: [] } : new Error('offline')));
  fake.store.board = MEMBER;
  await work(fake, 20);
  assert.equal(fake.session, undefined);
  assert.equal((Object.values(fake.store.totals as object)[0] as any).focusedMs, 20 * 60_000);
  assert.deepEqual(fake.store.board, MEMBER);
  online = true;
  await work(fake, 10);
  assert.equal(sent.at(-1)!.body.p_days[sent.at(-1)!.body.p_today], 30);
});

test('an answer that never comes holds nothing back', async () => {
  const { fake } = await boot();
  fake.store.board = MEMBER;
  globalThis.fetch = ((url: string) => (url.startsWith('http') ? new Promise(() => {}) : fakeFetch(url))) as typeof fetch;
  await work(fake, 5);
  assert.deepEqual(await fake.send({ type: 'start', presetId: 'project', task: 'Next', goalMin: 25 }), { ok: true });
  assert.equal(fake.session.task, 'Next');
});

test('deleting the diary deletes the minutes there too', async () => {
  const { fake, sent } = await boot();
  fake.store.board = MEMBER;
  await work(fake, 20);
  await fake.send({ type: 'forget-diary' });
  await fake.settle();
  assert.equal(sent.length, 2);
  assert.ok(Object.values(sent[1].body.p_days).every((min) => min === 0));
});

test('taken out of the group: this browser forgets it, says so once and sends no more', async () => {
  const { fake, sent } = await boot(() => ({ error: 'gone' }));
  fake.store.board = MEMBER;
  await work(fake, 5);
  assert.equal(fake.store.board, undefined);
  assert.equal(fake.store.boardGone, true);
  await work(fake, 5);
  assert.equal(sent.length, 1);
});

test('the code of the group can change: the new one is kept', async () => {
  const { fake } = await boot(() => ({ code: 'NEWCODE234', chief: true, players: [] }));
  fake.store.board = MEMBER;
  await work(fake, 5);
  assert.deepEqual(fake.store.board, { ...MEMBER, code: 'NEWCODE234' });
});

test('Firefox: if the person takes the permission back, nothing is sent', async () => {
  let allowed = false;
  const { fake, sent } = await boot();
  const optional = ['personallyIdentifyingInfo'];
  fake.chrome.runtime.getManifest = () => ({ browser_specific_settings: { gecko: { data_collection_permissions: { required: ['none'], optional } } } });
  fake.chrome.permissions = { contains: async (asked: object) => (assert.deepEqual(asked, { data_collection: optional }), allowed) };
  fake.store.board = MEMBER;
  await work(fake, 5);
  assert.equal(sent.length, 0);
  allowed = true;
  await work(fake, 5);
  assert.equal(sent.length, 1);
  // Leaving is how to delete what is there: it must not need the permission.
  allowed = false;
  const left: string[] = [];
  globalThis.fetch = (async (url: string, request: RequestInit) => (left.push(`${url.replace(/^https?:\/\/[^/]+/, '')} ${request.body}`), { ok: true, json: async () => ({}) })) as typeof fetch;
  assert.equal(await leaveBoard(), null);
  assert.deepEqual(left, [`/rest/v1/rpc/board_leave {"p_secret":"${MEMBER.secret}"}`]);
  assert.equal(fake.store.board, undefined);
});

test('the days sent: this week and the last, none from before joining', () => {
  const now = new Date(2026, 11, 26, 18).getTime(); // a Saturday
  const totals = Object.fromEntries(['2026-12-26', '2026-12-21', '2026-12-20', '2026-12-13'].map((d) => [d, { focusedMs: 90_000 * 10, sessions: 1, goals: 0, nudges: 0, comebacks: 0 }]));
  assert.equal(mondayOf(now), '2026-12-21');
  assert.equal(mondayOf(new Date(2026, 11, 27).getTime()), '2026-12-21', 'Sunday is the end of the week');
  const all = daysToSend(totals, '2026-01-05', now);
  assert.deepEqual([Object.keys(all).length, Object.keys(all).sort()[0]], [13, '2026-12-14']);
  assert.deepEqual([all['2026-12-26'], all['2026-12-25'], all['2026-12-20']], [15, 0, 15]);
  const joined = daysToSend(totals, '2026-12-21', now);
  assert.deepEqual(Object.keys(joined).sort(), ['2026-12-21', '2026-12-22', '2026-12-23', '2026-12-24', '2026-12-25', '2026-12-26']);
  assert.ok(Object.keys(daysToSend(totals, '2026-01-05', new Date(2026, 11, 27, 23).getTime())).length <= 14, 'never more than the diary keeps');
});

test('the code is shown in two halves', () => {
  assert.equal(showCode('ABCDEFGHJK'), 'ABCDE-FGHJK');
});
