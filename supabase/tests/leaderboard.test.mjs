// The database of the leaderboard, asked the way the extension asks: through the API, with the public key.
// Needs DATABASE_URL and POSTGREST (see server.mjs):  node --test supabase/tests/*.test.mjs
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { after, before, test } from 'node:test';
import { startServer } from './server.mjs';

let server;
before(async () => (server = await startServer()));
after(() => server?.stop());

const headers = () => ({ apikey: server.key, 'content-type': 'application/json' });
async function call(name, body) {
  const res = await fetch(`${server.url}/rest/v1/rpc/board_${name}`, { method: 'POST', headers: headers(), body: JSON.stringify(body) });
  return { status: res.status, ...(await res.json()) };
}
const secret = () => randomBytes(32).toString('base64url');

/** Days are counted from the server's own date, so the tests pass on any day. */
const day = (from, n) => new Date(Date.parse(`${from}T12:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
const today = () => server.sql('select current_date');
const monday = () => server.sql("select date_trunc('week', current_date)::date");

const sync = (who, days = {}, more = {}) =>
  call('sync', { p_secret: who.secret, p_name: who.name, p_pet: who.pet ?? 'pip', p_today: today(), p_days: days, ...more });

async function group(...names) {
  const [first, ...others] = names.map((name) => ({ name, secret: secret() }));
  const { code } = await call('create', { p_secret: first.secret, p_name: first.name, p_pet: 'pip' });
  for (const p of others) assert.equal((await call('join', { p_secret: p.secret, p_code: code, p_name: p.name, p_pet: 'pip' })).code, code);
  return { code, people: [first, ...others] };
}

test('two friends compete: the one with more minutes this week is first', async () => {
  const { code, people: [ana, leo] } = await group('Ana', 'Leo');
  assert.match(code, /^[A-HJ-NP-Z2-9]{10}$/);
  await sync(ana, { [monday()]: 30, [day(monday(), -1)]: 100 });
  const seen = await sync(leo, { [monday()]: 45 });
  assert.equal(seen.week, monday());
  assert.deepEqual(seen.players.map(({ name, minutes, before, you }) => ({ name, minutes, before, you })), [
    { name: 'Leo', minutes: 45, before: 0, you: true },
    { name: 'Ana', minutes: 30, before: 100, you: false },
  ]);
  assert.equal(seen.chief, false);
  assert.equal((await sync(ana)).chief, true, 'who started it');
});

test('a day is sent whole: twice is the same, less is less, and 0 deletes it', async () => {
  const { people: [ana] } = await group('Ana');
  const mine = async (days) => (await sync(ana, days)).players[0].minutes;
  assert.equal(await mine({ [monday()]: 30 }), 30);
  assert.equal(await mine({ [monday()]: 30 }), 30);
  assert.equal(await mine({}), 30);
  assert.equal(await mine({ [monday()]: 10 }), 10);
  assert.equal(await mine({ [monday()]: 0 }), 0);
});

test('days that make no sense are not taken', async () => {
  const { people: [ana] } = await group('Ana');
  const seen = await sync(ana, { [day(today(), 1)]: 60, [day(monday(), -8)]: 60, nonsense: 60, [monday()]: 99_999 });
  assert.equal(seen.players[0].minutes, 1440, 'a day has no more');
  assert.equal(seen.players[0].before, 0);
  const id = seen.players[0].id;
  assert.equal(server.sql(`select count(*) from board.days where player_id = '${id}'`), '1');
  // A computer with its clock years ahead cannot write in the future either.
  await sync(ana, { '2099-01-01': 60 }, { p_today: '2099-01-01' });
  assert.equal(server.sql(`select count(*) from board.days where player_id = '${id}'`), '1');
  assert.equal((await sync(ana, [1, 2])).status, 200);
});

test('nobody reads or writes the tables, only the five doors', async () => {
  for (const table of ['players', 'groups', 'days']) {
    assert.equal((await fetch(`${server.url}/rest/v1/${table}`, { headers: headers() })).status, 404);
    assert.notEqual((await fetch(`${server.url}/rest/v1/${table}`, { headers: { ...headers(), 'accept-profile': 'board' } })).status, 200);
    assert.throws(() => server.sql(`set role anon; select * from board.${table}`), /permission denied/);
  }
  const doors = server.sql(`select string_agg(p.proname, ',' order by p.proname) from pg_proc p
    where p.pronamespace in ('board'::regnamespace, 'public'::regnamespace) and has_function_privilege('anon', p.oid, 'execute')`);
  assert.equal(doors, 'board_create,board_join,board_leave,board_remove,board_sync');
  assert.equal(server.sql("select count(*) from pg_class where relnamespace = 'board'::regnamespace and relkind = 'r' and not relrowsecurity"), '0');
});

test('without the secret there is nothing to see, and it is not kept as it is', async () => {
  const { people: [ana] } = await group('Ana');
  assert.equal((await sync({ ...ana, secret: secret() })).error, 'gone');
  assert.equal((await sync({ ...ana, secret: 'short' })).status, 400);
  assert.equal(server.sql(`select count(*) from board.players p where p::text like '%${ana.secret}%'`), '0');
});

test('a group does not see another one', async () => {
  await group('Ana');
  const { people: [leo] } = await group('Leo');
  assert.deepEqual((await sync(leo)).players.map((p) => p.name), ['Leo']);
});

test('the code works however it is written, and a wrong one says so', async () => {
  const { code } = await group('Ana');
  const join = (p_code) => call('join', { p_secret: secret(), p_code, p_name: 'Leo', p_pet: 'pip' });
  assert.equal((await join(` ${code.slice(0, 5).toLowerCase()}-${code.slice(5)} `)).code, code);
  assert.equal((await join('AAAAAAAAAA')).error, 'code');
  assert.equal((await join('')).error, 'code');
});

test('names: no invisible tricks, no line breaks, 20 letters at most, and never empty', async () => {
  const { people: [ana] } = await group('Ana');
  const named = async (name) => (await sync({ ...ana, name })).players[0].name;
  assert.equal(await named('  Ana\n\u202eevil\u2069  '), 'Ana evil');
  assert.equal(await named('x'.repeat(50)), 'x'.repeat(20));
  assert.equal(await named('👩‍🎓 Zoé'), '👩‍🎓 Zoé', 'an emoji of several parts stays whole');
  assert.equal(await named(' \n '), '👩‍🎓 Zoé', 'the last good one stays');
  assert.equal((await call('create', { p_secret: secret(), p_name: ' ', p_pet: 'pip' })).error, 'name');
  assert.equal((await call('create', { p_secret: secret(), p_name: 'A', p_pet: '<b>' })).status, 400);
});

test('leaving deletes everything of that person; the last one takes the group along', async () => {
  const { code, people: [ana, leo] } = await group('Ana', 'Leo');
  await sync(ana, { [monday()]: 30 });
  const id = (await sync(ana)).players.find((p) => p.you).id;
  await call('leave', { p_secret: ana.secret });
  assert.equal(server.sql(`select (select count(*) from board.players where id = '${id}') + (select count(*) from board.days where player_id = '${id}')`), '0');
  const seen = await sync(leo);
  assert.deepEqual([seen.players.length, seen.chief], [1, true], 'the next one looks after the group');
  await call('leave', { p_secret: leo.secret });
  assert.equal(server.sql(`select count(*) from board.groups where code = '${code}'`), '0');
  assert.equal((await call('leave', { p_secret: leo.secret })).status, 200, 'twice does no harm');
});

test('only the first of the group takes others out, and the old code stops working', async () => {
  const { code, people: [ana, leo] } = await group('Ana', 'Leo');
  const other = await group('Eva');
  const ids = Object.fromEntries((await sync(ana)).players.map((p) => [p.name, p.id]));
  const eva = (await sync(other.people[0])).players[0].id;
  assert.equal((await call('remove', { p_secret: leo.secret, p_player: ids.Ana })).error, 'not-yours');
  assert.equal((await call('remove', { p_secret: ana.secret, p_player: ids.Ana })).error, 'not-yours');
  await call('remove', { p_secret: ana.secret, p_player: eva });
  assert.equal((await sync(other.people[0])).players.length, 1, 'somebody of another group stays');
  await call('remove', { p_secret: ana.secret, p_player: ids.Leo });
  assert.equal((await sync(leo)).error, 'gone');
  assert.notEqual((await sync(ana)).code, code);
  assert.equal((await call('join', { p_secret: leo.secret, p_code: code, p_name: 'Leo', p_pet: 'pip' })).error, 'code');
});

test('trying again after a lost answer leaves one person, not two', async () => {
  const { code, people: [ana] } = await group('Ana');
  const leo = { p_secret: secret(), p_code: code, p_name: 'Leo', p_pet: 'pip' };
  await call('join', leo);
  await call('join', leo);
  assert.equal((await sync(ana)).players.length, 2);
  const eva = { p_secret: secret(), p_name: 'Eva', p_pet: 'pip' };
  const lost = await call('create', eva);
  const kept = await call('create', eva);
  assert.notEqual(lost.code, kept.code);
  assert.equal(server.sql(`select count(*) from board.groups where code = '${lost.code}'`), '0');
});

test('twenty in a group at most, also when they all come at once', async () => {
  const { code } = await group('Ana');
  const all = await Promise.all(Array.from({ length: 25 }, (_, n) => call('join', { p_secret: secret(), p_code: code, p_name: `P${n}`, p_pet: 'pip' })));
  assert.equal(all.filter((r) => r.code).length, 19);
  assert.equal(all.filter((r) => r.error === 'full').length, 6);
});

test('old days, and people who stopped coming, are deleted when somebody uses it', async () => {
  const { people: [ana, leo] } = await group('Ana', 'Leo');
  await sync(leo, { [monday()]: 5 });
  const id = (await sync(leo)).players.find((p) => p.you).id;
  server.sql(`insert into board.days values ('${id}', current_date - 20, 50)`);
  server.sql(`update board.players set seen_on = current_date - 1 where secret_hash = sha256('${ana.secret}')`);
  await sync(ana);
  assert.equal(server.sql(`select count(*) from board.days where player_id = '${id}' and day < current_date - 15`), '0');
  server.sql(`update board.players set seen_on = current_date - 181 where id = '${id}'`);
  await group('Eva');
  assert.deepEqual((await sync(ana)).players.map((p) => p.name), ['Ana']);
});

test('a flood of new groups stops at a hundred an hour', async () => {
  server.sql("insert into board.groups (code) select 'FLOOD' || n from generate_series(1, 100) n");
  // tidy() takes the empty ones first, so give them somebody.
  server.sql("insert into board.players (secret_hash, group_id, name, pet) select sha256(code::bytea), id, 'x', 'pip' from board.groups where code like 'FLOOD%'");
  assert.equal((await call('create', { p_secret: secret(), p_name: 'Ana', p_pet: 'pip' })).error, 'busy');
});
