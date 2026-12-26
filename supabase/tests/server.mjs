// A Supabase in miniature, on this computer: Postgres with the migrations, PostgREST (the same program
// Supabase puts in front of it) and a door that asks for the key, as theirs does.
//
//   DATABASE_URL  a Postgres where we may create databases (postgres://user:password@host:5432/postgres)
//   POSTGREST     the PostgREST program (https://github.com/PostgREST/postgrest/releases)
//   GOTRUE        the folder of Supabase's sign-in (https://github.com/supabase/auth/releases): the "auth" program and its
//                 migrations. The e-mails it sends arrive at a mailbox of this file, and go nowhere.
//
// Alone it stays open for trying the extension by hand:  node supabase/tests/server.mjs
import { execFileSync, spawn } from 'node:child_process';
import { readdirSync, readFileSync } from 'node:fs';
import { createServer, request } from 'node:http';
import { createServer as createMailbox } from 'node:net';
import { fileURLToPath } from 'node:url';

const { DATABASE_URL, POSTGREST = 'postgrest', GOTRUE = 'gotrue' } = process.env;
const migrations = fileURLToPath(new URL('../migrations/', import.meta.url));

export const KEY = 'sb_publishable_only_for_tests';

const psql = (url, ...args) => execFileSync('psql', [url, '-X', '-q', '-A', '-t', '-v', 'ON_ERROR_STOP=1', ...args], { encoding: 'utf8' }).trim();

/** The least a mail server can be: it says yes to everything, and keeps the letters. */
async function startMailbox() {
  const letters = [];
  const door = createMailbox((socket) => {
    let text = '';
    let writing = false;
    socket.on('error', () => undefined);
    socket.write('220 mailbox\r\n');
    socket.on('data', (part) => {
      text += part;
      for (;;) {
        const end = text.indexOf(writing ? '\r\n.\r\n' : '\r\n');
        if (end < 0) return;
        const said = text.slice(0, end);
        text = text.slice(end + (writing ? 5 : 2));
        if (writing) {
          letters.push(said.replace(/=\r\n/g, ''));
          writing = false;
          socket.write('250 ok\r\n');
        } else if (/^data/i.test(said)) {
          writing = true;
          socket.write('354 go on\r\n');
        } else if (/^quit/i.test(said)) socket.end('221 bye\r\n');
        else socket.write('250 ok\r\n');
      }
    });
  });
  await new Promise((ready) => door.listen(0, '127.0.0.1', ready));
  return { letters, port: door.address().port, close: () => door.close() };
}

const JWT_SECRET = 'only-for-tests-only-for-tests-only-for-tests';

export async function startServer({ port = 0 } = {}) {
  if (!DATABASE_URL) throw new Error('DATABASE_URL says which Postgres to use');
  const name = `board_test_${process.pid}`;
  const at = new URL(DATABASE_URL);
  at.pathname = `/${name}`;
  psql(DATABASE_URL, '-c', `create database ${name}`);
  // The roles Supabase gives to whoever comes with the public key, and to who has signed in. They belong to the whole
  // Postgres, so another test that starts at the same moment may be making them too.
  for (const role of ['anon', 'authenticated', 'service_role', 'postgres']) {
    psql(at.href, '-c', `do $$ begin create role ${role} nologin; exception when duplicate_object or unique_violation then null; end $$`);
  }
  // As in a new project of theirs: what is made in "public" is for both, unless it says otherwise.
  psql(at.href, '-c', 'alter default privileges in schema public grant execute on functions to anon, authenticated');

  const ports = 30_000 + (process.pid % 15_000);
  const signIn = ports + 15_000;
  const mailbox = await startMailbox();
  const pages = createServer((req, res) => res.end(readFileSync(new URL('../emails/code.html', import.meta.url))));
  await new Promise((ready) => pages.listen(0, '127.0.0.1', ready));
  const letter = `http://127.0.0.1:${pages.address().port}/code.html`;
  const authAt = new URL(at.href);
  authAt.searchParams.set('search_path', 'auth');
  const authEnv = {
    PATH: process.env.PATH,
    GOTRUE_DB_DRIVER: 'postgres',
    DATABASE_URL: authAt.href,
    GOTRUE_DB_MIGRATIONS_PATH: `${GOTRUE}/migrations`,
    GOTRUE_JWT_SECRET: JWT_SECRET,
    GOTRUE_JWT_AUD: 'authenticated',
    GOTRUE_JWT_DEFAULT_GROUP_NAME: 'authenticated',
    GOTRUE_JWT_EXP: '3600',
    GOTRUE_API_HOST: '127.0.0.1',
    PORT: String(signIn),
    API_EXTERNAL_URL: 'http://127.0.0.1',
    GOTRUE_SITE_URL: 'http://127.0.0.1',
    GOTRUE_LOG_LEVEL: 'error',
    GOTRUE_EXTERNAL_EMAIL_ENABLED: 'true',
    GOTRUE_SECURITY_REFRESH_TOKEN_ROTATION_ENABLED: 'true',
    GOTRUE_SECURITY_REFRESH_TOKEN_REUSE_INTERVAL: '10',
    GOTRUE_SMTP_HOST: '127.0.0.1',
    GOTRUE_SMTP_PORT: String(mailbox.port),
    GOTRUE_SMTP_ADMIN_EMAIL: 'pop-out@example.com',
    GOTRUE_SMTP_MAX_FREQUENCY: '1s',
    GOTRUE_RATE_LIMIT_EMAIL_SENT: '1000',
    GOTRUE_MAILER_OTP_LENGTH: '6',
    GOTRUE_MAILER_OTP_EXP: '3600',
    GOTRUE_MAILER_TEMPLATES_CONFIRMATION: letter,
    GOTRUE_MAILER_TEMPLATES_MAGIC_LINK: letter,
  };
  psql(at.href, '-c', 'create schema auth');
  execFileSync(`${GOTRUE}/auth`, ['migrate'], { env: authEnv, stdio: ['ignore', 'ignore', 'pipe'] });
  psql(at.href, '-c', 'grant usage on schema auth to anon, authenticated');
  for (const file of readdirSync(migrations).sort()) psql(at.href, '-f', `${migrations}${file}`);

  const inner = ports;
  const api = spawn(POSTGREST, [], {
    env: { ...process.env, PGRST_DB_URI: at.href, PGRST_DB_SCHEMAS: 'public', PGRST_DB_ANON_ROLE: 'anon', PGRST_JWT_SECRET: JWT_SECRET, PGRST_JWT_AUD: 'authenticated', PGRST_SERVER_PORT: String(inner), PGRST_SERVER_HOST: '127.0.0.1', PGRST_LOG_LEVEL: 'error' },
    stdio: ['ignore', 'ignore', 'inherit'],
  });

  const auth = spawn(`${GOTRUE}/auth`, ['serve'], { env: authEnv, stdio: ['ignore', 'ignore', 'inherit'] });

  /** Every request, to look at what the extension really sends. */
  const seen = [];
  const door = createServer(async (req, res) => {
    const parts = [];
    for await (const part of req) parts.push(part);
    const body = Buffer.concat(parts);
    if (req.headers.apikey !== KEY || !/^\/(rest|auth)\/v1\//.test(req.url)) return res.writeHead(401).end('{}');
    seen.push({ path: req.url, body: body.toString() });
    const { host, connection, ...headers } = req.headers;
    const port = req.url.startsWith('/auth/') ? signIn : inner;
    const pass = request({ host: '127.0.0.1', port, method: req.method, path: req.url.slice('/rest/v1'.length), headers }, (answer) => {
      res.writeHead(answer.statusCode, answer.headers);
      answer.pipe(res);
    });
    pass.on('error', () => res.writeHead(502).end('{}'));
    pass.end(body);
  });
  await new Promise((ready) => door.listen(port, '127.0.0.1', ready));
  for (const [what, address] of [['PostgREST', `http://127.0.0.1:${inner}/`], ['The sign-in', `http://127.0.0.1:${signIn}/health`]]) {
    for (let tries = 0; ; tries++) {
      if (await fetch(address).then((r) => r.ok, () => false)) break;
      if (tries > 100) throw new Error(`${what} did not start`);
      await new Promise((r) => setTimeout(r, 100));
    }
  }
  return {
    url: `http://127.0.0.1:${door.address().port}`,
    key: KEY,
    seen,
    letters: mailbox.letters,
    /** The code in the last letter to somebody. */
    async codeFor(email) {
      for (let tries = 0; tries < 50; tries++) {
        const code = mailbox.letters.findLast((letter) => letter.includes(`To: ${email}`))?.match(/<strong>(\d{6})<\/strong>/)?.[1];
        if (code) return code;
        await new Promise((r) => setTimeout(r, 100));
      }
      throw new Error(`no letter for ${email}`);
    },
    sql: (query) => psql(at.href, '-c', query),
    async stop() {
      door.closeAllConnections();
      door.close();
      pages.close();
      mailbox.close();
      const gone = [api, auth].map((program) => new Promise((r) => program.once('exit', r)));
      api.kill('SIGKILL'); // now and then it takes the polite one for nothing, and its database is thrown away
      auth.kill();
      await Promise.all(gone);
      psql(DATABASE_URL, '-c', `drop database ${name} with (force)`);
    },
  };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const server = await startServer({ port: Number(process.env.PORT ?? 54321) });
  console.log(`Build the extension with:\n  POPOUT_BOARD='${JSON.stringify({ url: server.url, key: server.key, accounts: true })}' npm run build\nThe codes of the e-mails are printed here.\nCtrl+C closes it and deletes the database.`);
  let printed = 0;
  setInterval(() => server.letters.slice(printed).forEach((letter) => (printed++, console.log(letter.match(/To: .*/)?.[0], letter.match(/<strong>(\d+)/)?.[1]))), 1000);
  process.once('SIGINT', () => void server.stop());
}
