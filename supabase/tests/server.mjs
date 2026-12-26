// A Supabase in miniature, on this computer: Postgres with the migrations, PostgREST (the same program
// Supabase puts in front of it) and a door that asks for the key, as theirs does.
//
//   DATABASE_URL  a Postgres where we may create databases (postgres://user:password@host:5432/postgres)
//   POSTGREST     the PostgREST program (https://github.com/PostgREST/postgrest/releases)
//
// Alone it stays open for trying the extension by hand:  node supabase/tests/server.mjs
import { execFileSync, spawn } from 'node:child_process';
import { readdirSync } from 'node:fs';
import { createServer, request } from 'node:http';
import { fileURLToPath } from 'node:url';

const { DATABASE_URL, POSTGREST = 'postgrest' } = process.env;
const migrations = fileURLToPath(new URL('../migrations/', import.meta.url));

export const KEY = 'sb_publishable_only_for_tests';

const psql = (url, ...args) => execFileSync('psql', [url, '-X', '-q', '-A', '-t', '-v', 'ON_ERROR_STOP=1', ...args], { encoding: 'utf8' }).trim();

export async function startServer({ port = 0 } = {}) {
  if (!DATABASE_URL) throw new Error('DATABASE_URL says which Postgres to use');
  const name = `board_test_${process.pid}`;
  const at = new URL(DATABASE_URL);
  at.pathname = `/${name}`;
  psql(DATABASE_URL, '-c', `create database ${name}`);
  // The role Supabase gives to whoever comes with the public key.
  psql(at.href, '-c', "do $$ begin if not exists (select from pg_roles where rolname = 'anon') then create role anon nologin; end if; end $$");
  for (const file of readdirSync(migrations).sort()) psql(at.href, '-f', `${migrations}${file}`);

  const inner = 30_000 + (process.pid % 20_000);
  const api = spawn(POSTGREST, [], {
    env: { ...process.env, PGRST_DB_URI: at.href, PGRST_DB_SCHEMAS: 'public', PGRST_DB_ANON_ROLE: 'anon', PGRST_SERVER_PORT: String(inner), PGRST_SERVER_HOST: '127.0.0.1', PGRST_LOG_LEVEL: 'error' },
    stdio: ['ignore', 'ignore', 'inherit'],
  });

  /** Every request, to look at what the extension really sends. */
  const seen = [];
  const door = createServer(async (req, res) => {
    const parts = [];
    for await (const part of req) parts.push(part);
    const body = Buffer.concat(parts);
    if (req.headers.apikey !== KEY || !req.url.startsWith('/rest/v1/')) return res.writeHead(401).end('{}');
    seen.push({ path: req.url, body: body.toString() });
    const { host, connection, ...headers } = req.headers;
    const pass = request({ host: '127.0.0.1', port: inner, method: req.method, path: req.url.slice('/rest/v1'.length), headers }, (answer) => {
      res.writeHead(answer.statusCode, answer.headers);
      answer.pipe(res);
    });
    pass.on('error', () => res.writeHead(502).end('{}'));
    pass.end(body);
  });
  await new Promise((ready) => door.listen(port, '127.0.0.1', ready));
  for (let tries = 0; ; tries++) {
    if (await fetch(`http://127.0.0.1:${inner}/`).then((r) => r.ok, () => false)) break;
    if (tries > 100) throw new Error('PostgREST did not start');
    await new Promise((r) => setTimeout(r, 100));
  }
  return {
    url: `http://127.0.0.1:${door.address().port}`,
    key: KEY,
    seen,
    sql: (query) => psql(at.href, '-c', query),
    async stop() {
      door.closeAllConnections();
      door.close();
      const gone = new Promise((r) => api.once('exit', r));
      api.kill();
      await gone;
      psql(DATABASE_URL, '-c', `drop database ${name} with (force)`);
    },
  };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const server = await startServer({ port: Number(process.env.PORT ?? 54321) });
  console.log(`Build the extension with:\n  POPOUT_BOARD='${JSON.stringify({ url: server.url, key: server.key })}' npm run build\nCtrl+C closes it and deletes the database.`);
  process.once('SIGINT', () => void server.stop());
}
