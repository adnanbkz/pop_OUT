// The account that keeps somebody's progress, asked the way the extension asks: Supabase's own sign-in, with a
// real letter, and then the API. Needs DATABASE_URL, POSTGREST and GOTRUE (see server.mjs).
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { after, before, test } from 'node:test';
import { startServer } from './server.mjs';

let server;
before(async () => (server = await startServer()));
after(() => server?.stop());

async function ask(path, body, token) {
  const res = await fetch(server.url + path, {
    method: 'POST',
    headers: { apikey: server.key, 'content-type': 'application/json', ...(token && { authorization: `Bearer ${token}` }) },
    body: JSON.stringify(body),
  });
  const text = await res.text();
  return { status: res.status, body: text ? JSON.parse(text) : null };
}
const door = (name, token, body = {}) => ask(`/rest/v1/rpc/account_${name}`, body, token);

let people = 0;
async function signIn(email = `person${++people}@example.com`) {
  const had = server.letters.length;
  assert.equal((await ask('/auth/v1/otp', { email, create_user: true })).status, 200);
  while (server.letters.length === had) await new Promise((r) => setTimeout(r, 50));
  const { status, body } = await ask('/auth/v1/verify', { type: 'email', email, token: await server.codeFor(email) });
  assert.equal(status, 200);
  return { email, id: body.user.id, token: body.access_token, refresh: body.refresh_token };
}

const day = (n) => server.sql(`select current_date + (${n})`);
const EMPTY = { days: {}, pets: {}, feats: null };
/** A browser of somebody, with what it has of its own. */
const browser = (who) => {
  const it = { device: randomUUID(), known: false };
  it.sync = async (own = {}, more = {}) => {
    const mine = { ...EMPTY, ...own };
    const { status, body } = await door('sync', who.token, { p_device: it.device, p_known: it.known, p_wipe: false, p_days: mine.days, p_pets: mine.pets, p_feats: mine.feats, ...more });
    assert.equal(status, 200, JSON.stringify(body));
    if (!body.error) it.known = true;
    return body;
  };
  return it;
};
const FEATS = { ms: 100, sessions: 3, days: 2, longest: 60, calm: 1, won: ['row3'] };

test('the letter has a code and no link', async () => {
  const { email } = await signIn();
  const letter = server.letters.findLast((l) => l.includes(email));
  assert.match(letter, /<strong>\d{6}<\/strong>/);
  assert.doesNotMatch(letter.split('\r\n\r\n').slice(1).join(), /http|href/);
});

test('a wrong code opens nothing', async () => {
  await ask('/auth/v1/otp', { email: 'wrong@example.com', create_user: true });
  const code = await server.codeFor('wrong@example.com');
  const { status } = await ask('/auth/v1/verify', { type: 'email', email: 'wrong@example.com', token: code === '000000' ? '111111' : '000000' });
  assert.equal(status, 403);
});

test('two browsers add up, and sending the same twice changes nothing', async () => {
  const ana = await signIn();
  const [home, school] = [browser(ana), browser(ana)];
  const own = { days: { [day(0)]: [1000, 1, 1, 2, 1] }, pets: { pip: [1000, 1] }, feats: FEATS };
  assert.deepEqual(await home.sync(own), EMPTY, 'nobody else yet');
  assert.deepEqual(await home.sync(own), EMPTY);
  const first = await school.sync({ days: { [day(0)]: [500, 1, 0, 0, 0], [day(-3)]: [70, 1, 0, 0, 0] }, pets: { pip: [500, 2], mofle: [1, 1] }, feats: { ...FEATS, longest: 90, won: ['hours10'] } });
  assert.deepEqual(first, { days: own.days, pets: own.pets, feats: FEATS });
  assert.deepEqual(await home.sync(own), { days: { [day(0)]: [500, 1, 0, 0, 0], [day(-3)]: [70, 1, 0, 0, 0] }, pets: { pip: [500, 2], mofle: [1, 1] }, feats: { ...FEATS, longest: 90, won: ['hours10'] } });
  // A third one sees the sum of both.
  const phone = await browser(ana).sync();
  assert.deepEqual(phone.days[day(0)], [1500, 2, 1, 2, 1]);
  assert.deepEqual(phone.pets, { mofle: [1, 1], pip: [1500, 2] });
  assert.deepEqual(phone.feats, { ms: 200, sessions: 6, days: 4, longest: 90, calm: 2, won: ['hours10', 'row3'] });
});

test('nobody sees or touches what is another person’s', async () => {
  const [ana, leo] = [await signIn(), await signIn()];
  const hers = browser(ana);
  await hers.sync({ pets: { pip: [1000, 3] } });
  const his = browser(leo);
  his.device = hers.device; // even with the same drawer number
  assert.deepEqual(await his.sync({ pets: { pip: [1, 1] } }), EMPTY);
  assert.deepEqual((await door('export', ana.token)).body.progress.pets, { pip: [1000, 3] });
  await door('delete', leo.token);
  assert.deepEqual((await door('export', ana.token)).body.progress.pets, { pip: [1000, 3] });
});

test('without signing in no door opens, and no table is in sight', async () => {
  const body = { p_device: randomUUID(), p_known: false, p_wipe: false, p_days: {}, p_pets: {}, p_feats: null };
  for (const [name, asks] of [['sync', body], ['export', {}], ['delete', {}]]) assert.equal((await door(name, undefined, asks)).status, 401, name);
  assert.equal((await door('sync', 'eyJhbGciOiJIUzI1NiJ9.e30.x', body)).status, 401);
  const ana = await signIn();
  for (const table of ['people', 'devices', 'days', 'pets', 'feats', 'users']) {
    const res = await fetch(`${server.url}/rest/v1/${table}`, { headers: { apikey: server.key, authorization: `Bearer ${ana.token}` } });
    assert.equal(res.status, 404, table);
  }
  for (const schema of ['progress', 'board', 'auth']) {
    const res = await fetch(`${server.url}/rest/v1/people`, { headers: { apikey: server.key, authorization: `Bearer ${ana.token}`, 'accept-profile': schema } });
    assert.equal(res.status, 406, schema);
  }
});

test('deleting the diary deletes the numbers of every browser, and the forms and what was won stay', async () => {
  const ana = await signIn();
  const [home, school] = [browser(ana), browser(ana)];
  const own = { days: { [day(0)]: [1000, 1, 1, 2, 1] }, pets: { pip: [1000, 2], mofle: [5, 1] }, feats: FEATS };
  await home.sync(own);
  await school.sync(own);
  home.device = randomUUID();
  const left = { days: {}, pets: { pip: [0, 2] }, feats: { ms: 0, sessions: 0, days: 0, longest: 0, calm: 0, won: ['row3'] } };
  assert.deepEqual(await home.sync({}, { p_wipe: true }), left);
  assert.deepEqual(await school.sync(own), { error: 'lost' }, 'the other one is told, and what it sent is not taken');
  Object.assign(school, { device: randomUUID(), known: false });
  assert.deepEqual(await school.sync({ days: { [day(0)]: [7, 1, 0, 0, 0] } }), left);
  assert.deepEqual((await home.sync({})).days, { [day(0)]: [7, 1, 0, 0, 0] });
});

test('the twenty-first browser puts the oldest away, and nothing of it is lost', async () => {
  const ana = await signIn();
  const all = Array.from({ length: 22 }, () => browser(ana));
  for (const b of all) await b.sync({ days: { [day(0)]: [10, 1, 0, 0, 0] }, pets: { pip: [10, 1] }, feats: FEATS });
  assert.equal(server.sql(`select count(*) from progress.devices where user_id = '${ana.id}'`), '21');
  const { body } = await door('export', ana.token);
  assert.deepEqual(body.progress.days, { [day(0)]: [220, 22, 0, 0, 0] });
  assert.deepEqual(body.progress.pets, { pip: [220, 1] });
  assert.equal(body.progress.feats.ms, 2200);
  assert.deepEqual(await all[0].sync({}), { error: 'lost' });
});

test('what makes no sense is not taken', async () => {
  const ana = await signIn();
  await browser(ana).sync({
    days: { [day(0)]: [-5, 1.9, 'x', 1e30, null], [day(-40)]: [1, 1, 1, 1, 1], [day(9)]: [1, 1, 1, 1, 1], nonsense: [1] },
    pets: { 'Not A Pet!': [1, 1], pip: [1e30, 9] },
    feats: { ms: -1, won: ['ok', 'Mi tarea secreta', 5] },
  });
  const { progress } = (await door('export', ana.token)).body;
  assert.deepEqual(progress.days, { [day(0)]: [0, 1, 0, 10000, 0] });
  assert.deepEqual(progress.pets, { pip: [1e12, 3] });
  assert.deepEqual(progress.feats, { ms: 0, sessions: 0, days: 0, longest: 0, calm: 0, won: ['5', 'ok'] });
});

test('people can take away all there is about them', async () => {
  const ana = await signIn();
  await browser(ana).sync({ pets: { pip: [5, 1] } });
  const { body } = await door('export', ana.token);
  assert.deepEqual(Object.keys(body).sort(), ['browsers', 'created_at', 'email', 'last_connected_on', 'last_sign_in_at', 'progress', 'sign_ins']);
  assert.equal(body.email, ana.email);
  assert.deepEqual([body.browsers.length, body.sign_ins.length], [1, 1]);
});

test('deleting the account leaves nothing, and its session opens nothing more', async () => {
  const ana = await signIn();
  const hers = browser(ana);
  await hers.sync({ days: { [day(0)]: [10, 1, 0, 0, 0] }, pets: { pip: [5, 1] }, feats: FEATS });
  assert.equal((await door('delete', ana.token)).status, 200);
  for (const table of ['people', 'devices', 'days', 'pets', 'feats']) assert.equal(server.sql(`select count(*) from progress.${table} where user_id = '${ana.id}'`), '0', table);
  for (const table of ['sessions', 'identities', 'one_time_tokens']) assert.equal(server.sql(`select count(*) from auth.${table} where user_id::text = '${ana.id}'`), '0', table);
  assert.equal(server.sql(`select count(*) from auth.users where email = '${ana.email}'`), '0');
  assert.equal(server.sql(`select count(*) from auth.audit_log_entries where payload::text like '%${ana.email}%'`), '0', 'nor in the notes of the sign-in');
  assert.deepEqual(await hers.sync(), { error: 'gone' });
  assert.ok((await ask('/auth/v1/token?grant_type=refresh_token', { refresh_token: ana.refresh })).status >= 400);
});

test('what is past its time goes when anybody connects', async () => {
  const [old, idle, ana] = [await signIn(), await signIn(), await signIn()];
  await browser(old).sync();
  await browser(idle).sync({ days: { [day(0)]: [10, 1, 0, 0, 0] } });
  await ask('/auth/v1/otp', { email: 'never@example.com', create_user: true });
  server.sql(`update auth.users set created_at = now() - interval '800 days' where id in ('${old.id}', '${idle.id}')`);
  server.sql(`update progress.people set seen_on = current_date - 731 where user_id = '${old.id}'`);
  server.sql(`update progress.days set day = current_date - 16 where user_id = '${idle.id}'`);
  server.sql("update auth.users set created_at = now() - interval '2 days' where email = 'never@example.com'");
  server.sql("update auth.audit_log_entries set created_at = now() - interval '31 days'");
  await browser(ana).sync();
  assert.equal(server.sql(`select string_agg(email, ',') from auth.users where id in ('${old.id}', '${idle.id}') or email = 'never@example.com'`), idle.email);
  assert.equal(server.sql(`select count(*) from progress.days where user_id = '${idle.id}'`), '0');
  assert.equal(server.sql('select count(*) from auth.audit_log_entries'), '0');
});
