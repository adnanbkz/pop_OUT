// The stores here are made up: nothing goes out to the internet.
import assert from 'node:assert/strict';
import { createHmac, generateKeyPairSync, verify } from 'node:crypto';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test, { after } from 'node:test';
import { chrome, firefox, googlePlay } from './publish-store.mjs';

const folder = mkdtempSync(join(tmpdir(), 'publish-store-'));
after(() => rmSync(folder, { recursive: true }));
const file = (name) => { writeFileSync(join(folder, name), `bytes of ${name}`); return join(folder, name); };
const zip = file('extension.zip');
const source = file('source.zip');
const aab = file('app.aab');
const { publicKey, privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
const GOOGLE_SERVICE_ACCOUNT_JSON = JSON.stringify({ client_email: 'robot@example.test', private_key: privateKey.export({ type: 'pkcs8', format: 'pem' }) });
const part = (jwt, i) => JSON.parse(Buffer.from(jwt.split('.')[i], 'base64url'));

/** A store that answers in order. Each answer is [method and path, JSON, status]. */
function store(...answers) {
  const seen = [];
  const fetch = async (url, { method = 'GET', headers, body } = {}) => {
    const { host, pathname, search } = new URL(url);
    if (host === 'oauth2.googleapis.com') {
      const jwt = body.get('assertion');
      const [head, claims, signature] = jwt.split('.');
      assert.ok(verify('RSA-SHA256', Buffer.from(`${head}.${claims}`), publicKey, Buffer.from(signature, 'base64url')));
      seen.scope = part(jwt, 1).scope;
      return Response.json({ access_token: 'pass' });
    }
    const [expected, json, status = 200] = answers.shift() ?? [];
    assert.equal(`${method} ${pathname}${search}`, expected);
    seen.push({ headers, body });
    return Response.json(json ?? {}, { status });
  };
  return { seen, fetch, sleep: async () => {}, done: () => assert.deepEqual(answers, []) };
}

const chromeEnv = { VERSION: '0.4.1', GOOGLE_SERVICE_ACCOUNT_JSON, CHROME_PUBLISHER_ID: 'pub', CHROME_EXTENSION_ID: 'ext' };
const item = '/v2/publishers/pub/items/ext';

test('Chrome: it uploads, waits until Google has read the file, and publishes', async () => {
  const s = store(
    [`GET ${item}:fetchStatus`, { publishedItemRevisionStatus: { distributionChannels: [{ crxVersion: '0.4.0' }] } }],
    [`POST /upload${item}:upload`, { uploadState: 'UPLOAD_IN_PROGRESS' }],
    [`GET ${item}:fetchStatus`, { lastAsyncUploadState: 'IN_PROGRESS' }],
    [`GET ${item}:fetchStatus`, { lastAsyncUploadState: 'SUCCEEDED' }],
    [`POST ${item}:publish`],
  );
  await chrome({ ...s, env: chromeEnv, files: [zip] });
  s.done();
  assert.equal(s.seen.scope, 'https://www.googleapis.com/auth/chromewebstore');
  assert.equal(String(s.seen[1].body), 'bytes of extension.zip');
  assert.equal(s.seen[1].headers.authorization, 'Bearer pass');
});

test('Chrome: a version in review is left alone, and a file it rejects is never published', async () => {
  const there = store([`GET ${item}:fetchStatus`, { submittedItemRevisionStatus: { distributionChannels: [{ crxVersion: '0.4.1' }], state: 'PENDING_REVIEW' } }]);
  assert.match(await chrome({ ...there, env: chromeEnv, files: [zip] }), /already/);
  const bad = store([`GET ${item}:fetchStatus`], [`POST /upload${item}:upload`, { uploadState: 'FAILED' }]);
  await assert.rejects(chrome({ ...bad, env: chromeEnv, files: [zip] }), /FAILED/);
});

test('Chrome: a version that was taken back is sent again, and a rejected one needs a person', async () => {
  const submitted = (state) => ({ submittedItemRevisionStatus: { state, distributionChannels: [{ crxVersion: '0.4.1' }] } });
  const cancelled = store([`GET ${item}:fetchStatus`, submitted('CANCELLED')], [`POST /upload${item}:upload`, { uploadState: 'SUCCEEDED' }], [`POST ${item}:publish`]);
  await chrome({ ...cancelled, env: chromeEnv, files: [zip] });
  cancelled.done();
  const rejected = store([`GET ${item}:fetchStatus`, submitted('REJECTED')]);
  await assert.rejects(chrome({ ...rejected, env: chromeEnv, files: [zip] }), /rejected 0\.4\.1/);
});

const firefoxEnv = { VERSION: '0.4.1', AMO_JWT_ISSUER: 'user:1:2', AMO_JWT_SECRET: 'secret', AMO_ADDON_ID: 'pop-out@example.test' };
const addon = '/api/v5/addons/addon/pop-out%40example.test/';

test('Firefox: it sends the file, waits for the check, and hands over the source', async () => {
  const s = store(
    [`GET ${addon}`],
    [`GET ${addon}versions/v0.4.1/`, {}, 404],
    ['POST /api/v5/addons/upload/', { uuid: 'u1' }, 201],
    ['GET /api/v5/addons/upload/u1/', { processed: false }],
    ['GET /api/v5/addons/upload/u1/', { processed: true, valid: true }],
    [`POST ${addon}versions/`, {}, 201],
  );
  await firefox({ ...s, env: firefoxEnv, files: [zip, source] });
  s.done();
  assert.equal(s.seen[2].body.get('channel'), 'listed');
  assert.equal(await s.seen[2].body.get('upload').text(), 'bytes of extension.zip');
  assert.equal(s.seen[5].body.get('upload'), 'u1');
  assert.equal(await s.seen[5].body.get('source').text(), 'bytes of source.zip');
  const [jwt, other] = [5, 4].map((i) => s.seen[i].headers.authorization.replace('JWT ', ''));
  const [head, claims, signature] = jwt.split('.');
  assert.equal(signature, createHmac('sha256', 'secret').update(`${head}.${claims}`).digest('base64url'));
  assert.ok(part(jwt, 1).exp - part(jwt, 1).iat <= 300, 'Mozilla takes five minutes at most');
  assert.notEqual(part(jwt, 1).jti, part(other, 1).jti);
});

test('Firefox: it stops if the store has the version, does not know the add-on, or finds problems', async () => {
  const there = store([`GET ${addon}`], [`GET ${addon}versions/v0.4.1/`]);
  assert.match(await firefox({ ...there, env: firefoxEnv, files: [zip, source] }), /already/);
  const unknown = store([`GET ${addon}`, { detail: 'Not found.' }, 404]);
  await assert.rejects(firefox({ ...unknown, env: firefoxEnv, files: [zip, source] }), /404.*Not found/);
  const bad = store(
    [`GET ${addon}`], [`GET ${addon}versions/v0.4.1/`, {}, 404], ['POST /api/v5/addons/upload/', { uuid: 'u1' }],
    ['GET /api/v5/addons/upload/u1/', { processed: true, valid: false, validation: { messages: [{ type: 'error', message: 'Bad manifest' }] } }],
  );
  await assert.rejects(firefox({ ...bad, env: firefoxEnv, files: [zip, source] }), /Bad manifest/);
});

const playEnv = { VERSION: '0.4.1', VERSION_CODE: '5', GOOGLE_SERVICE_ACCOUNT_JSON, GOOGLE_PLAY_PACKAGE: 'app.test' };
const edits = '/androidpublisher/v3/applications/app.test/edits';

test('Google Play: a draft for the internal testers, unless the settings say another thing', async () => {
  for (const [settings, track, status] of [[{}, 'internal', 'draft'], [{ GOOGLE_PLAY_TRACK: 'production', GOOGLE_PLAY_STATUS: 'completed' }, 'production', 'completed']]) {
    const s = store(
      [`POST ${edits}`, { id: 'e1' }],
      [`GET ${edits}/e1/tracks/${track}`, { releases: [{ name: '0.4.0', versionCodes: ['4'], status: 'completed' }] }],
      [`GET ${edits}/e1/bundles`, { bundles: [{ versionCode: 4 }] }],
      [`POST /upload${edits}/e1/bundles?uploadType=media`, { versionCode: 5 }],
      [`PUT ${edits}/e1/tracks/${track}`],
      [`POST ${edits}/e1:commit`],
    );
    await googlePlay({ ...s, env: { ...playEnv, ...settings }, files: [aab] });
    s.done();
    assert.deepEqual(JSON.parse(s.seen[4].body), { track, releases: [{ name: '0.4.1', versionCodes: ['5'], status }] });
  }
});

test('Google Play: what the testers have goes to everybody without a second upload', async () => {
  const s = store(
    [`POST ${edits}`, { id: 'e1' }], [`GET ${edits}/e1/tracks/production`], [`GET ${edits}/e1/bundles`, { bundles: [{ versionCode: 5 }] }],
    [`PUT ${edits}/e1/tracks/production`], [`POST ${edits}/e1:commit`],
  );
  await googlePlay({ ...s, env: { ...playEnv, GOOGLE_PLAY_TRACK: 'production' }, files: [aab] });
  s.done();
});

test('Google Play: a version that is there is left alone, unless it is a draft that can now go out', async () => {
  const there = (status) => [[`POST ${edits}`, { id: 'e1' }], [`GET ${edits}/e1/tracks/internal`, { releases: [{ name: 'by hand', versionCodes: ['5'], status }] }]];
  for (const [status, wanted] of [['draft', 'draft'], ['completed', 'draft'], ['completed', 'completed'], ['halted', 'completed']]) {
    const s = store(...there(status));
    assert.match(await googlePlay({ ...s, env: { ...playEnv, GOOGLE_PLAY_STATUS: wanted }, files: [aab] }), /already/);
  }
  const s = store(...there('draft'), [`GET ${edits}/e1/bundles`, { bundles: [{ versionCode: 5 }] }], [`PUT ${edits}/e1/tracks/internal`], [`POST ${edits}/e1:commit`]);
  await googlePlay({ ...s, env: { ...playEnv, GOOGLE_PLAY_STATUS: 'completed' }, files: [aab] });
  s.done();
});

test('Google Play: a version code that was used before stops it before anything changes', async () => {
  const s = store([`POST ${edits}`, { id: 'e1' }], [`GET ${edits}/e1/tracks/internal`], [`GET ${edits}/e1/bundles`], [`POST /upload${edits}/e1/bundles?uploadType=media`, { error: { message: 'Version code 4 has already been used.' } }, 403]);
  await assert.rejects(googlePlay({ ...s, env: playEnv, files: [aab] }), /already been used/);
  s.done();
});

test('it names every setting that is missing, and never shows a key', async () => {
  const s = store();
  await assert.rejects(chrome({ ...s, env: { VERSION: '1' }, files: [zip] }), /GOOGLE_SERVICE_ACCOUNT_JSON, CHROME_PUBLISHER_ID, CHROME_EXTENSION_ID/);
  await assert.rejects(chrome({ ...s, env: { ...chromeEnv, GOOGLE_SERVICE_ACCOUNT_JSON: 'private-thing' }, files: [zip] }), (error) => !/private-thing/.test(error.message));
});
