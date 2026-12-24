import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { react } from '../src/shared/brain.ts';
import { LANGUAGES } from '../src/shared/i18n.ts';
import { validateIpOrCidr } from './core.ts';
import './voices.ts';

// The same table as in desktop/src-tauri/src/platform/shield.rs: what the shared rules accept and what the
// admin helper accepts must never drift apart. Change both together (the test below checks it).
const IP_CASES = `
8.8.8.8 -> ok
8.8.8.8/32 -> ok
1.1.1.0/24 -> ok
8.8.8.8/24 -> ok
8.0.0.0/8 -> ok
11.0.0.0/8 -> ok
100.0.0.0/10 -> ok
100.128.0.0/9 -> ok
169.255.0.0/16 -> ok
172.0.0.0/12 -> ok
172.15.255.255 -> ok
172.32.0.0/11 -> ok
192.0.3.0/24 -> ok
192.160.0.0/13 -> ok
192.169.0.0/16 -> ok
198.20.0.0/16 -> ok
203.0.114.0/24 -> ok
223.0.0.0/8 -> ok
2606:4700:4700::1111 -> ok
2606:4700:4700::1111/128 -> ok
2606:4700::/32 -> ok
2001:4860:4860::8888/48 -> ok
2001:DB7::/32 -> ok
2001:db9::/32 -> ok
3fff:1000::/32 -> ok
0.0.0.0 -> protected_local
0.0.0.0/8 -> protected_local
10.0.0.1 -> protected_local
10.0.0.0/8 -> protected_local
10.255.255.255/9 -> protected_local
100.64.0.1 -> protected_local
100.0.0.0/8 -> protected_local
100.0.0.0/9 -> protected_local
127.0.0.1 -> protected_local
127.0.0.0/8 -> protected_local
169.254.1.1 -> protected_local
169.0.0.0/8 -> protected_local
169.255.0.0/15 -> protected_local
172.16.0.1 -> protected_local
172.31.255.255 -> protected_local
172.0.0.0/8 -> protected_local
172.200.1.1/8 -> protected_local
172.0.0.0/11 -> protected_local
192.168.1.1 -> protected_local
192.168.0.0/16 -> protected_local
192.0.0.0/8 -> protected_local
192.160.0.0/11 -> protected_local
192.160.0.0/12 -> protected_local
192.169.0.0/15 -> protected_local
192.0.0.8 -> protected_local
192.0.2.1 -> protected_local
192.0.0.0/22 -> protected_local
198.18.0.0/15 -> protected_local
198.16.0.0/14 -> protected_local
198.51.100.14 -> protected_local
198.0.0.0/8 -> protected_local
203.0.113.0/24 -> protected_local
203.0.112.0/22 -> protected_local
224.0.0.1 -> protected_local
239.0.0.0/8 -> protected_local
240.0.0.0/8 -> protected_local
255.255.255.255 -> protected_local
:: -> protected_local
::1 -> protected_local
::/32 -> protected_local
::/96 -> protected_local
::ffff:808:808 -> protected_local
::ffff:c0a8:101 -> protected_local
::ffff:0:0/96 -> protected_local
64:ff9b::a00:1 -> protected_local
fc00::1 -> protected_local
fc00::/32 -> protected_local
fd12:3456::/48 -> protected_local
fe80::1 -> protected_local
fe80::/64 -> protected_local
febf::1 -> protected_local
ff02::1 -> protected_local
ff00::/32 -> protected_local
2001:db8::1 -> protected_local
2001:0DB8::/32 -> protected_local
3fff::1 -> protected_local
3fff:fff::/32 -> protected_local
0.0.0.0/0 -> too_broad
0.0.0.0/1 -> too_broad
128.0.0.0/1 -> too_broad
160.0.0.0/3 -> too_broad
8.0.0.0/7 -> too_broad
198.51.100.0/4 -> too_broad
::/0 -> too_broad
::/1 -> too_broad
2000::/3 -> too_broad
2001:db8::/16 -> too_broad
2606:4700::/31 -> too_broad
8.8.8.8/33 -> invalid
8.8.8.8/256 -> invalid
8.8.8.8/-1 -> invalid
8.8.8.0/+24 -> invalid
8.8.8.0/0024 -> invalid
8.8.8.0/ -> invalid
8.8.8.0/24/24 -> invalid
08.8.8.8 -> invalid
8.8.8 -> invalid
256.1.1.1 -> invalid
1.1.1.1,9.9.9.9 -> invalid
1.1.1.1-9.9.9.9 -> invalid
2606:4700::/129 -> invalid
2606:4700::1::1 -> invalid
::ffff:192.168.1.1 -> invalid
2001:4860::8.8.8.8 -> invalid
fe80::1%eth0 -> invalid
any -> invalid
LocalSubnet -> invalid
example.com -> invalid
1.2.3.4; whoami -> invalid
`;

test('IP rules match the table shared with the Rust helper', () => {
  for (const line of IP_CASES.trim().split('\n')) {
    const [input, verdict] = line.split(' -> ');
    const res = validateIpOrCidr(input);
    assert.equal(res.ok ? 'ok' : res.reason, verdict, input);
  }

  const rust = readFileSync(new URL('../src-tauri/src/platform/shield.rs', import.meta.url), 'utf8');
  assert.ok(rust.replaceAll('\r\n', '\n').includes(`r#"${IP_CASES}"#`), 'both suites hold the same table');
});

test('companion brain produces clean blocked messages in all 5 languages', () => {
  for (const info of LANGUAGES) {
    const res = react({ kind: 'blocked', target: 'Steam', task: 'Deep Work' }, info.code);
    assert.ok(res.text.length > 5);
    assert.ok(!res.text.includes('{'), `Unreplaced placeholder in ${info.code}: ${res.text}`);
    assert.equal(res.allowTarget, 'Steam');
  }
});
