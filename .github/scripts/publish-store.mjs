// Sends a version that is already released to a store. Used by .github/workflows/publish-stores.yml.
// Usage: node .github/scripts/publish-store.mjs chrome <extension.zip>
//        node .github/scripts/publish-store.mjs firefox <extension.zip> <source.zip>
//        node .github/scripts/publish-store.mjs google-play <app.aab>
// VERSION is the version it carries (0.4.1), and for Google Play VERSION_CODE is its number there. What else each store needs is in docs/PIPELINE.md.
//
// It uses only what comes with Node: it holds the keys of the stores, so nobody else's code runs here.
// It can be run twice: a version that the store already has is left as it is.
import { createHmac, createSign, randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { basename } from 'node:path';
import { fileURLToPath } from 'node:url';

const b64 = (value) => Buffer.from(typeof value === 'string' ? value : JSON.stringify(value)).toString('base64url');
const now = () => Math.floor(Date.now() / 1000);

/** The settings a store needs, or an error that names every one that is missing. */
function settings(env, names) {
  const missing = names.filter((name) => !env[name]);
  if (missing.length) throw new Error(`Missing in the repository's settings: ${missing.join(', ')}. See docs/PIPELINE.md.`);
  return names.map((name) => env[name]);
}

/** One request. It answers with the JSON, or fails with what the store said. `allow`: statuses that are an answer too. */
async function call(fetch, url, { allow = [], ...options } = {}) {
  const response = await fetch(url, { signal: AbortSignal.timeout(300_000), ...options });
  const text = await response.text();
  if (!response.ok && !allow.includes(response.status)) {
    throw new Error(`${options.method ?? 'GET'} ${new URL(url).pathname} answered ${response.status}: ${text.slice(0, 2000)}`);
  }
  let body = {};
  try { body = text ? JSON.parse(text) : {}; } catch { /* Not JSON: an error page of a status we allow. */ }
  return { status: response.status, body };
}

/** Asks until `done` gives an answer, for ten minutes at most. */
async function until(sleep, what, ask) {
  for (let i = 0; i < 60; i++) {
    const answer = await ask();
    if (answer) return answer;
    await sleep(10_000);
  }
  throw new Error(`${what} is taking more than ten minutes. Look at it in the store, and run this again.`);
}

/** Google gives a pass for one hour to whoever holds the key of the robot account. */
async function googleToken(fetch, keyFile, scope) {
  let key;
  // Not the original error: it can quote a piece of the key.
  try { key = JSON.parse(keyFile); } catch { throw new Error('The key of the Google service account is not the JSON file that Google gives.'); }
  if (!key.client_email || !key.private_key) throw new Error('The key of the Google service account has no client_email or private_key.');
  const aud = 'https://oauth2.googleapis.com/token';
  const unsigned = `${b64({ alg: 'RS256', typ: 'JWT' })}.${b64({ iss: key.client_email, scope, aud, iat: now(), exp: now() + 3600 })}`;
  const assertion = `${unsigned}.${createSign('RSA-SHA256').update(unsigned).sign(key.private_key, 'base64url')}`;
  const { body } = await call(fetch, aud, {
    method: 'POST',
    body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion }),
  });
  return body.access_token;
}

/** https://developer.chrome.com/docs/webstore/using-api */
export async function chrome({ env, files: [zip], fetch, sleep }) {
  const [version, key, publisher, item] = settings(env, ['VERSION', 'GOOGLE_SERVICE_ACCOUNT_JSON', 'CHROME_PUBLISHER_ID', 'CHROME_EXTENSION_ID']);
  const headers = { authorization: `Bearer ${await googleToken(fetch, key, 'https://www.googleapis.com/auth/chromewebstore')}` };
  const host = 'https://chromewebstore.googleapis.com';
  const name = `v2/publishers/${publisher}/items/${item}`;
  const status = async () => (await call(fetch, `${host}/${name}:fetchStatus`, { headers })).body;

  const before = await status();
  const has = (revision) => revision?.distributionChannels?.some((channel) => channel.crxVersion === version);
  if (has(before.publishedItemRevisionStatus)) return `Chrome Web Store already has ${version}.`;
  if (has(before.submittedItemRevisionStatus)) {
    // Google also remembers here what was rejected or taken back.
    const { state } = before.submittedItemRevisionStatus;
    if (state === 'REJECTED') throw new Error(`Google rejected ${version}. Read why in the developer dashboard: sending the same file again won't help.`);
    if (state !== 'CANCELLED') return `Chrome Web Store already has ${version} (${state}).`;
  }

  const { body } = await call(fetch, `${host}/upload/${name}:upload`, { method: 'POST', headers, body: readFileSync(zip) });
  // Google writes these names with and without a prefix, depending on the page: SUCCEEDED, UPLOAD_IN_PROGRESS.
  const finished = (state) => state && !state.endsWith('IN_PROGRESS') && state;
  const state = finished(body.uploadState)
    || await until(sleep, 'The upload to the Chrome Web Store', async () => finished((await status()).lastAsyncUploadState));
  if (!state.endsWith('SUCCEEDED')) throw new Error(`The Chrome Web Store did not take the file: ${state}. ${JSON.stringify(body)}`);
  await call(fetch, `${host}/${name}:publish`, { method: 'POST', headers });
  return `${version} is with the Chrome Web Store. It goes out by itself when Google approves it.`;
}

/** https://mozilla.github.io/addons-server/topics/api/addons.html */
export async function firefox({ env, files: [zip, source], fetch, sleep }) {
  const [version, issuer, secret, addon] = settings(env, ['VERSION', 'AMO_JWT_ISSUER', 'AMO_JWT_SECRET', 'AMO_ADDON_ID']);
  // A new pass for each request: they last five minutes at most.
  const headers = () => {
    const unsigned = `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ iss: issuer, jti: randomUUID(), iat: now(), exp: now() + 240 })}`;
    return { authorization: `JWT ${unsigned}.${createHmac('sha256', secret).update(unsigned).digest('base64url')}` };
  };
  const api = 'https://addons.mozilla.org/api/v5/addons';
  const file = (path) => new File([readFileSync(path)], basename(path), { type: 'application/zip' });
  const form = (fields) => {
    const data = new FormData();
    for (const [name, value] of Object.entries(fields)) data.append(name, value);
    return data;
  };
  const versions = `${api}/addon/${encodeURIComponent(addon)}/versions/`;

  await call(fetch, `${api}/addon/${encodeURIComponent(addon)}/`, { headers: headers() });
  // The "v" says that it is a version and not the number of a file.
  const there = await call(fetch, `${versions}v${version}/`, { headers: headers(), allow: [404] });
  if (there.status === 200) return `Firefox Add-ons already has ${version}.`;

  const { body: upload } = await call(fetch, `${api}/upload/`, { method: 'POST', headers: headers(), body: form({ upload: file(zip), channel: 'listed' }) });
  const checked = await until(sleep, "Mozilla's check of the file", async () => {
    const { body } = await call(fetch, `${api}/upload/${upload.uuid}/`, { headers: headers() });
    return body.processed && body;
  });
  if (!checked.valid) {
    const problems = checked.validation?.messages?.filter((message) => message.type === 'error').map((message) => message.message);
    throw new Error(`Mozilla found problems in the file: ${problems?.join(' · ') || 'see them in the store'}`);
  }
  // With the source: the file that people install is put together by a program, and Mozilla asks for both.
  await call(fetch, versions, { method: 'POST', headers: headers(), body: form({ upload: upload.uuid, source: file(source) }) });
  return `${version} is with Firefox Add-ons, together with its source code.`;
}

/** https://developers.google.com/android-publisher/edits */
export async function googlePlay({ env, files: [aab], fetch }) {
  const [version, code, key, name] = settings(env, ['VERSION', 'VERSION_CODE', 'GOOGLE_SERVICE_ACCOUNT_JSON', 'GOOGLE_PLAY_PACKAGE']);
  const track = env.GOOGLE_PLAY_TRACK || 'internal';
  const status = env.GOOGLE_PLAY_STATUS || 'draft';
  const headers = { authorization: `Bearer ${await googleToken(fetch, key, 'https://www.googleapis.com/auth/androidpublisher')}` };
  const path = `androidpublisher/v3/applications/${name}/edits`;
  const host = 'https://androidpublisher.googleapis.com';
  const json = (method, body) => ({ method, headers: { ...headers, 'content-type': 'application/json' }, body: JSON.stringify(body) });

  // Nothing is seen in the store until the last request: if one fails before it, nothing has changed.
  const { body: edit } = await call(fetch, `${host}/${path}`, json('POST', {}));
  const { body: current } = await call(fetch, `${host}/${path}/${edit.id}/tracks/${encodeURIComponent(track)}`, { headers });
  // By its code and not its name: a version sent by hand can be called anything.
  const there = current.releases?.find((release) => release.versionCodes?.includes(code));
  // A draft goes on if the settings now say to send it. Anything else is in somebody's hands already.
  if (there && (there.status !== 'draft' || status === 'draft')) return `Google Play already has ${version} in "${track}", as "${there.status}".`;
  // Google takes each code once. If the testers have it, everybody gets that same file.
  const { body: uploaded } = await call(fetch, `${host}/${path}/${edit.id}/bundles`, { headers });
  if (!uploaded.bundles?.some((bundle) => String(bundle.versionCode) === code)) {
    await call(fetch, `${host}/upload/${path}/${edit.id}/bundles?uploadType=media`, {
      method: 'POST', headers: { ...headers, 'content-type': 'application/octet-stream' }, body: readFileSync(aab),
    });
  }
  await call(fetch, `${host}/${path}/${edit.id}/tracks/${encodeURIComponent(track)}`, json('PUT', {
    track, releases: [{ name: version, versionCodes: [code], status }],
  }));
  await call(fetch, `${host}/${path}/${edit.id}:commit`, { method: 'POST', headers });
  return `${version} is in Google Play, track "${track}", as "${status}".${status === 'draft' ? ' Send it from the Play Console.' : ''}`;
}

const STORES = { chrome: [chrome, 1], firefox: [firefox, 2], 'google-play': [googlePlay, 1] };

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const [store, ...files] = process.argv.slice(2);
  const [send, count] = STORES[store] ?? [];
  if (!send || files.length !== count) {
    console.error(`Usage: publish-store.mjs ${Object.keys(STORES).join('|')} <files>`);
    process.exit(2);
  }
  try {
    const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
    console.log(`::notice::${await send({ env: process.env, files, fetch, sleep })}`);
  } catch (error) {
    // In one line: GitHub cuts the message at the first line break.
    console.log(`::error::${error.message.replaceAll('\n', ' ')}`);
    process.exit(1);
  }
}
