// The optional account, from the extension's side: nothing goes online for who has none, only the numbers of
// the progress for who has one, and two browsers never count the same minute twice. The server here is a small
// imitation; the real one is tried in supabase/tests and e2e/account.e2e.ts.
import assert from 'node:assert/strict';
import { beforeEach, test } from 'node:test';
import { bootBackground, fakeFetch, type BootOptions, type FakeBrowser } from './helpers/fake-browser.ts';
import { loadSource } from './helpers/load-source.ts';

const { join, nothing, packed, takeAway, unpacked } = await loadSource<typeof import('../src/shared/progress.ts')>('src/shared/progress.ts');

const SERVER = { url: 'https://server.example', key: 'sb_publishable_test', accounts: true };
const MIN = 60_000;

interface Sent {
  path: string;
  token: string | undefined;
  body: any;
}

/** One account with its drawers, as supabase/migrations keeps them. */
class Server {
  sent: Sent[] = [];
  drawers = new Map<string, any>();
  online = true;
  exists = true;
  /** The tokens that still open it. */
  good = new Set(['t1']);
  made = 1;
  /** Runs while the answer is on its way. */
  meanwhile: (() => Promise<void>) | null = null;
  /** The next answer is lost, after the server did its part. */
  loseAnswer = false;

  session() {
    this.made++;
    this.good.add(`t${this.made}`);
    return { access_token: `t${this.made}`, refresh_token: `r${this.made}`, expires_in: 3600, user: { id: 'ana-id', email: 'ana@example.com' } };
  }

  answer({ path, token, body }: Sent): [status: number, body?: unknown] {
    if (path === '/auth/v1/otp') return body.email === 'nonsense' ? [400, {}] : [200, {}];
    if (path === '/auth/v1/verify') return body.token === '123456' ? [200, this.session()] : [403, {}];
    if (path === '/auth/v1/token?grant_type=refresh_token') return this.exists ? [200, this.session()] : [400, {}];
    if (!this.good.has(token!)) return [401, {}];
    if (path === '/auth/v1/logout?scope=local') return [204];
    if (path === '/rest/v1/rpc/account_delete') return (this.drawers.clear(), (this.exists = false), [200, {}]);
    assert.equal(path, '/rest/v1/rpc/account_sync');
    if (!this.exists) return [200, { error: 'gone' }];
    if (body.p_wipe) this.drawers.clear();
    else if (body.p_known && !this.drawers.has(body.p_device)) return [200, { error: 'lost' }];
    this.drawers.set(body.p_device, body);
    return [200, wire(this.others(body.p_device))];
  }

  others(but?: string) {
    return [...this.drawers].filter(([id]) => id !== but).reduce((sum, [, d]) => join(sum, unpacked({ days: d.p_days, pets: d.p_pets, feats: d.p_feats })), nothing());
  }

  /** What another browser of the same person has. */
  elsewhere(day: string, min: number, pets: Record<string, [number, number]> = {}) {
    this.drawers.set('elsewhere', { p_days: { [day]: [min * MIN, 1, 0, 0, 0] }, p_pets: pets, p_feats: null });
  }

  fetch = async (url: string, request?: RequestInit): Promise<any> => {
    if (!url.startsWith('http')) return fakeFetch(url);
    if (!this.online) throw new Error('offline');
    const headers = request!.headers as Record<string, string>;
    const sent = { path: url.replace(SERVER.url, ''), token: headers.authorization?.replace('Bearer ', ''), body: JSON.parse(String(request!.body)) };
    this.sent.push(sent);
    const [status, body] = this.answer(sent);
    const work = this.meanwhile;
    this.meanwhile = null;
    await work?.();
    if (this.loseAnswer) throw ((this.loseAnswer = false), new Error('lost'));
    return { ok: status < 300, status, json: async () => structuredClone(body) };
  };
}
const wire = (p: ReturnType<typeof nothing>) => (({ p_days, p_pets, p_feats }) => ({ days: p_days, pets: p_pets, feats: p_feats }))(packed(p));

let server: Server;
beforeEach(() => (server = new Server()));

async function boot(opts: BootOptions = {}): Promise<FakeBrowser> {
  const fake = await bootBackground({ board: SERVER, ...opts });
  globalThis.fetch = server.fetch as typeof fetch;
  return fake;
}
const ask = (fake: FakeBrowser, type: string, more = {}) => fake.send({ type, ...more }) as Promise<any>;
const enter = (fake: FakeBrowser) => ask(fake, 'account-enter', { email: 'ana@example.com', code: '123456' });
async function work(fake: FakeBrowser, min: number, task = 'Secret essay') {
  await fake.send({ type: 'start', presetId: 'project', task, goalMin: 60 });
  await fake.advance(min * MIN);
  await fake.send({ type: 'stop' });
  for (let i = 0; i < 4; i++) await fake.settle();
}
const today = (fake: FakeBrowser) => {
  const d = new Date(fake.now);
  return [d.getFullYear(), d.getMonth() + 1, d.getDate()].map((n) => String(n).padStart(2, '0')).join('-');
};
const minutes = (fake: FakeBrowser) => Math.round(Object.values((fake.store.totals ?? {}) as Record<string, any>).reduce((sum, day) => sum + day.focusedMs, 0) / MIN);
/** What the whole account has. */
const inAccount = () => Math.round(Object.values(server.others().days).reduce((sum, day) => sum + day.focusedMs, 0) / MIN);

test('without an account nothing goes online: not working, not deleting the diary, not starting the browser', async () => {
  const fake = await boot();
  await work(fake, 20);
  await fake.send({ type: 'forget-diary' });
  await fake.restart(['https://github.com/']);
  assert.deepEqual(await ask(fake, 'account-sync'), { trouble: null });
  assert.deepEqual(server.sent, []);
  assert.equal(fake.store.drawers, undefined, 'and nothing of it is written');
});

test('a build without accounts never goes online, not even with one saved', async () => {
  const fake = await boot({ board: { ...SERVER, accounts: false } });
  fake.store.account = { user: 'ana-id', email: 'ana@example.com', token: 't1', refresh: 'r1', until: Infinity };
  await work(fake, 20);
  assert.deepEqual(await ask(fake, 'account-code', { email: 'ana@example.com' }), { trouble: 'offline' });
  assert.deepEqual(server.sent, []);
});

test('signing in sends the e-mail and the code; then only the numbers of the progress go', async () => {
  const fake = await boot();
  await work(fake, 20);
  assert.deepEqual(await ask(fake, 'account-code', { email: 'ana@example.com' }), { trouble: null });
  assert.deepEqual(await enter(fake), { trouble: null });
  assert.deepEqual(server.sent.slice(0, 2), [
    { path: '/auth/v1/otp', token: undefined, body: { email: 'ana@example.com', create_user: true } },
    { path: '/auth/v1/verify', token: undefined, body: { type: 'email', email: 'ana@example.com', token: '123456' } },
  ]);
  const { path, body } = server.sent[2];
  assert.equal(path, '/rest/v1/rpc/account_sync');
  assert.deepEqual(Object.keys(body).sort(), ['p_days', 'p_device', 'p_feats', 'p_known', 'p_pets', 'p_wipe']);
  assert.deepEqual(body.p_days, { [today(fake)]: [20 * MIN, 1, 0, 0, 0] });
  assert.deepEqual(body.p_pets, { mofle: [20 * MIN, 1] });
  assert.doesNotMatch(JSON.stringify(server.sent), /Secret|project|github/);
  await work(fake, 10);
  assert.equal(server.sent.length, 4, 'once as a session ends, and nothing while it runs');
  assert.equal(inAccount(), 30);
  assert.doesNotMatch(JSON.stringify(server.sent), /Secret|project|github/);
});

test('a wrong code, a wrong address, no internet: it says which, and nobody is signed in', async () => {
  const fake = await boot();
  assert.deepEqual(await ask(fake, 'account-code', { email: 'nonsense' }), { trouble: 'email' });
  assert.deepEqual(await ask(fake, 'account-enter', { email: 'ana@example.com', code: '000000' }), { trouble: 'code' });
  server.online = false;
  assert.deepEqual(await enter(fake), { trouble: 'offline' });
  assert.equal(fake.store.account, undefined);
});

test('a new browser gets all of it, and saving again and again never adds twice', async () => {
  const fake = await boot();
  server.elsewhere(today(fake), 50, { pip: [50 * MIN, 2] });
  await work(fake, 20);
  await enter(fake);
  assert.equal(minutes(fake), 70);
  assert.deepEqual((fake.store.growth as any).pip, { ms: 50 * MIN, form: 2 });
  for (let i = 0; i < 3; i++) await ask(fake, 'account-sync');
  await fake.restart(['https://github.com/']);
  assert.equal(minutes(fake), 70);
  assert.equal(inAccount(), 70);
  server.elsewhere(today(fake), 60, { pip: [60 * MIN, 2] });
  await work(fake, 5);
  assert.equal(minutes(fake), 85);
  assert.equal(inAccount(), 85);
});

test('a lost answer, or no internet, loses nothing and adds nothing twice', async () => {
  const fake = await boot();
  server.elsewhere(today(fake), 50);
  server.loseAnswer = false;
  await enter(fake);
  server.loseAnswer = true;
  await work(fake, 10);
  assert.equal(minutes(fake), 60);
  server.online = false;
  await work(fake, 10);
  server.online = true;
  await work(fake, 10);
  assert.equal(minutes(fake), 80);
  assert.equal(inAccount(), 80);
});

test('minutes done while the answer is on its way are kept', async () => {
  const fake = await boot();
  server.elsewhere(today(fake), 50);
  await enter(fake);
  server.meanwhile = async () => {
    const totals = structuredClone(fake.store.totals) as any;
    totals[today(fake)].focusedMs += 7 * MIN;
    await fake.chrome.storage.local.set({ totals });
  };
  await ask(fake, 'account-sync');
  assert.equal(minutes(fake), 57);
  await ask(fake, 'account-sync');
  assert.equal(minutes(fake), 57);
  assert.equal(inAccount(), 57);
});

test('signing out and in again counts nothing twice; the progress stays here in between', async () => {
  const fake = await boot();
  server.elsewhere(today(fake), 50);
  await work(fake, 20);
  await enter(fake);
  assert.deepEqual(await ask(fake, 'account-leave'), { trouble: null });
  assert.equal(server.sent.at(-1)!.path, '/auth/v1/logout?scope=local');
  assert.equal(fake.store.account, undefined);
  assert.equal(minutes(fake), 70);
  const before = server.sent.length;
  await work(fake, 5);
  assert.equal(server.sent.length, before, 'signed out, nothing goes');
  await enter(fake);
  assert.equal(minutes(fake), 75);
  assert.equal(inAccount(), 75);
});

test('deleting the diary deletes it in the account, also when there was no internet at that moment', async () => {
  const fake = await boot();
  server.elsewhere(today(fake), 50, { pip: [50 * MIN, 2] });
  await work(fake, 20);
  await enter(fake);
  server.online = false;
  await fake.send({ type: 'forget-diary' });
  await fake.settle();
  assert.equal(minutes(fake), 0);
  assert.deepEqual(fake.store.growth, { pip: { ms: 0, form: 2 } });
  assert.deepEqual(await ask(fake, 'account-leave'), { trouble: 'offline' }, 'signing out waits, or it would stay there');
  server.online = true;
  await work(fake, 5);
  assert.equal(inAccount(), 5);
  assert.equal(minutes(fake), 5);
  await work(fake, 5);
  assert.equal(minutes(fake), 10, 'once is enough');
});

test('the diary was deleted in another browser: here it goes too, but not what was done since', async () => {
  const fake = await boot();
  await work(fake, 20);
  await enter(fake);
  server.drawers.clear();
  await work(fake, 5);
  assert.equal(minutes(fake), 5);
  assert.equal(inAccount(), 5);
});

test('an account deleted in another browser: this one says so, forgets it, and keeps the progress', async () => {
  const fake = await boot();
  await work(fake, 20);
  await enter(fake);
  server.exists = false;
  assert.deepEqual(await ask(fake, 'account-sync'), { trouble: 'out' });
  assert.deepEqual([fake.store.account, fake.store.drawers, fake.store.accountGone], [undefined, undefined, true]);
  assert.equal(minutes(fake), 20);
  // The same when the hour of the token is over.
  server.exists = true;
  await enter(fake);
  await fake.advance(2 * 3_600_000);
  server.exists = false;
  assert.deepEqual(await ask(fake, 'account-sync'), { trouble: 'out' });
  assert.deepEqual([fake.store.account, fake.store.accountGone], [undefined, true]);
});

test('deleting the account leaves nothing of it here, and the progress stays', async () => {
  const fake = await boot();
  await work(fake, 20);
  await enter(fake);
  server.online = false;
  assert.deepEqual(await ask(fake, 'account-delete'), { trouble: 'offline' });
  assert.ok(fake.store.account, 'not deleted there: it is not forgotten here');
  server.online = true;
  assert.deepEqual(await ask(fake, 'account-delete'), { trouble: null });
  assert.deepEqual([fake.store.account, fake.store.drawers], [undefined, undefined]);
  assert.equal(minutes(fake), 20);
});

test('after an hour another token is asked for, once; a clock that is wrong does no harm', async () => {
  const fake = await boot();
  await enter(fake);
  await fake.advance(2 * 3_600_000);
  await work(fake, 5);
  assert.deepEqual(server.sent.slice(-2).map(({ path }) => path), ['/auth/v1/token?grant_type=refresh_token', '/rest/v1/rpc/account_sync']);
  server.good.clear();
  await work(fake, 5);
  assert.equal(inAccount(), 10);
});

test('the achievements travel when there are any', async () => {
  const fake = await boot();
  await enter(fake);
  assert.equal(server.sent.at(-1)!.body.p_feats, null);
  assert.equal(fake.store.feats, undefined);
  fake.store.feats = { ms: 10, sessions: 2, days: 1, longest: 6, calm: 0, won: ['row3'] };
  server.drawers.set('elsewhere', { p_days: {}, p_pets: {}, p_feats: { ms: 5, sessions: 1, days: 1, longest: 9, calm: 1, won: ['hours10'] } });
  for (let i = 0; i < 2; i++) await ask(fake, 'account-sync');
  assert.deepEqual(fake.store.feats, { ms: 15, sessions: 3, days: 2, longest: 9, calm: 1, won: ['hours10', 'row3'] });
});

test('a web page can’t ask for any of it', async () => {
  const fake = await boot();
  await enter(fake);
  const before = server.sent.length;
  const answers = fake.chrome.runtime.onMessage.fire({ type: 'account-delete' }, { tab: { ...fake.tab }, url: fake.tab.url }, () => assert.fail('answered'));
  await fake.settle();
  assert.deepEqual(answers, [false]);
  assert.equal(server.sent.length, before);
});

test('Firefox: if the person takes the permission back, nothing is sent', async () => {
  const fake = await boot();
  await enter(fake);
  const optional = ['personallyIdentifyingInfo', 'authenticationInfo', 'technicalAndInteraction'];
  fake.chrome.runtime.getManifest = () => ({ browser_specific_settings: { gecko: { data_collection_permissions: { required: ['none'], optional } } } });
  fake.chrome.permissions = { contains: async (asked: object) => (assert.deepEqual(asked, { data_collection: optional }), false) };
  const before = server.sent.length;
  assert.deepEqual(await ask(fake, 'account-sync'), { trouble: 'refused' });
  assert.equal(server.sent.length, before);
});

test('a server that is slow holds nothing back', async () => {
  const fake = await boot();
  await enter(fake);
  globalThis.fetch = ((url: string) => (url.startsWith('http') ? new Promise(() => {}) : fakeFetch(url))) as typeof fetch;
  await work(fake, 5);
  assert.deepEqual(await fake.send({ type: 'start', presetId: 'project', task: 'Next', goalMin: 25 }), { ok: true });
  assert.equal(fake.session.task, 'Next');
});

test('own is all less the others, whatever is missing on either side', () => {
  const day = (focusedMs: number) => ({ focusedMs, sessions: 1, goals: 0, nudges: 0, comebacks: 0 });
  const others = { days: { '2026-12-01': day(5), '2026-12-02': day(9) }, pets: { pip: { ms: 5, form: 2 as const } }, feats: null };
  const own = { days: { '2026-12-02': day(3) }, pets: { pip: { ms: 1, form: 2 as const }, mofle: { ms: 2, form: 1 as const } }, feats: null };
  assert.deepEqual(takeAway(join(own, others), others), own);
  assert.deepEqual(takeAway(nothing(), others), nothing(), 'days that this browser already dropped');
  assert.deepEqual(unpacked({ days: { x: [1], '2026-12-01': 'x' }, pets: { 'Bad id': [1, 1], pip: null }, feats: 3 }), nothing());
});
