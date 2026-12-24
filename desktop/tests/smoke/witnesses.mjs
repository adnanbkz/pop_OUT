// Who talked to the network? Two witnesses, read here and judged in windows.mjs:
//   - the browser inside the app (WebView2), which writes down everything it does with --log-net-log, but not
//     what its crash reporter does: that is another program, with a network of its own;
//   - Windows, which on GitHub's machine writes down every program that starts and every connection.
// A witness that cannot be understood is an error, never "nothing happened".

/** The addresses of the app's own pages. They lead nowhere: WebView2 hands these requests to the app. */
const OWN = ['tauri.localhost', 'ipc.localhost'];
/** What a name becomes with --host-resolver-rules="MAP * ~NOTFOUND": the browser gives up without asking. */
const NOBODY = '~notfound';
/** If the browser ever gives these another name, this test must say so instead of seeing nothing. */
const KINDS = [
  'URL_REQUEST_START_JOB',
  'CORS_REQUEST',
  'HOST_RESOLVER_MANAGER_REQUEST',
  'HOST_RESOLVER_MANAGER_JOB',
  'HOST_RESOLVER_SYSTEM_TASK',
  'DNS_TRANSACTION',
  'TCP_CONNECT_ATTEMPT',
  'UDP_CONNECT',
  'UDP_BYTES_SENT',
];

/** A browser that was killed leaves its log without an end: what is missing is put after the last whole line. */
function parse(text) {
  try {
    return { whole: true, log: JSON.parse(text) };
  } catch {
    return { whole: false, log: JSON.parse(`${text.slice(0, text.lastIndexOf('},\n') + 1)}]}`) };
  }
}

/**
 * The browser's own log. `out`: everything that went out, or tried to, in words. `silent`: addresses it
 * only asked Windows the way to, without sending a byte (that is how it learns whether there is IPv6).
 * `own`: requests to the app's pages, which prove that the log does hear.
 */
export function readNetLog(text) {
  const { whole, log } = parse(text);
  const types = log.constants.logEventTypes;
  const unknown = KINDS.filter((kind) => !(kind in types));
  if (unknown.length) throw new Error(`the browser's log has no such thing as ${unknown.join(', ')}`);
  const names = new Map(Object.entries(types).map(([name, number]) => [number, name]));
  const END = log.constants.logEventPhase.PHASE_END;

  const out = new Map();
  const asked = new Map();
  const spoke = new Set();
  let own = 0;
  for (const { type, phase, source, time, params = {} } of log.events) {
    if (phase === END) continue;
    const kind = names.get(type);
    const tell = (what) => {
      if (!out.has(what)) out.set(what, Math.round((time - log.events[0].time) / 1000));
    };
    for (const url of [params.url, params.original_url]) {
      if (typeof url !== 'string' || /^(data|blob|about):/.test(url)) continue;
      const { host, origin, pathname } = URL.canParse(url) ? new URL(url) : { host: url };
      // Without what comes after "?": it can hold a number that identifies this computer.
      if (OWN.includes(host)) own++;
      else tell(`asked for ${origin ? origin + pathname : url}`);
    }
    if (kind === 'HOST_RESOLVER_MANAGER_REQUEST') {
      const name = String(params.host).replace(/^\w+:\/\//, '').replace(/:\d+$/, '').toLowerCase();
      if (name !== NOBODY) tell(`looked for ${name}`);
    } else if (['HOST_RESOLVER_MANAGER_JOB', 'HOST_RESOLVER_SYSTEM_TASK', 'DNS_TRANSACTION'].includes(kind)) {
      tell(`really looked up a name (${kind})`);
    } else if (kind === 'TCP_CONNECT_ATTEMPT') {
      tell(`TCP to ${params.address}`);
    } else if (kind === 'UDP_CONNECT') {
      asked.set(source.id, params.address);
    } else if (kind === 'UDP_BYTES_SENT') {
      const to = params.address ?? asked.get(source.id) ?? 'somewhere';
      spoke.add(to);
      tell(`sent something by UDP to ${to}`);
    }
  }
  return {
    whole,
    own,
    events: log.events.length,
    commandLine: log.constants.clientInfo.command_line,
    out: [...out].map(([what, after]) => `${what} (${after} s after it started)`),
    silent: [...new Set(asked.values())].filter((address) => !spoke.has(address)),
  };
}

/**
 * The security log of Windows, oldest first: 4688 (a program started), 5156 and 5157 (a connection was let
 * through, or not). Follows the app and everything it starts, by who started whom, so that no process is
 * missed for being short. `heard`: the DevTools ports of this test that Windows saw the app's WebView2 use;
 * they prove that it was listening to the right programs. `found`: any other connection.
 */
export function readWindowsLog(xml, exe, ports) {
  const last = (file) => file.split('\\').at(-1).toLowerCase();
  const app = last(exe);
  const ours = new Map();
  const heard = new Set();
  const found = new Map();
  let [events, starts] = [0, 0];
  for (const [event] of xml.matchAll(/<Event .*?<\/Event>/gs)) {
    events++;
    const field = (name) => new RegExp(`Name=['"]${name}['"]>([^<]*)`).exec(event)?.[1] ?? '';
    if (/<EventID[^>]*>4688</.test(event)) {
      const [pid, name] = [Number(field('NewProcessId')), last(field('NewProcessName'))];
      if (name === app) starts++;
      // Windows gives the number of a program that ended to another one sooner or later.
      if (name === app || ours.has(Number(field('ProcessId')))) ours.set(pid, name);
      else ours.delete(pid);
      continue;
    }
    const program = last(field('Application'));
    if (program !== app && ours.get(Number(field('ProcessID'))) !== program) continue;
    const [from, to] = [field('SourceAddress'), field('DestAddress')];
    const port = [field('SourcePort'), field('DestPort')].map(Number).find((p) => ports.includes(p));
    if (port && [from, to].every((address) => /^(127\.|::1$)/.test(address))) {
      heard.add(port);
      continue;
    }
    const by = { 6: 'TCP', 17: 'UDP' }[field('Protocol')] ?? `protocol ${field('Protocol')}`;
    const line = `${program} ${by} ${from} -> ${to}:${field('DestPort')}`;
    found.set(line, { line, program, by, to: to.includes(':') ? `[${to}]:${field('DestPort')}` : `${to}:${field('DestPort')}` });
  }
  return { events, starts, processes: ours.size, heard, found: [...found.values()] };
}

/**
 * Whose an open socket is, in words, or null if it is somebody else's. Windows gives the number of a program that
 * ended to another one, so its owner is asked again. `is`: the file and the options of the program with that number
 * now, or nothing if there is none. `was`: 'the app' or 'WebView2'. `folder`: where the app's WebView2 keeps its
 * things: every part of it has it among its options, and this computer can have the WebView2 of other apps.
 */
export function socketOwner(is, was, exe, folder) {
  if (!is) return `${was} (it has ended)`;
  const file = is.file?.toLowerCase() ?? '';
  if (was === 'the app') return file === exe.toLowerCase() ? was : null;
  const options = is.options ?? '';
  // Only the end of the folder: Windows can write the beginning in another way (C:\Users\SOMEBO~1).
  const own = `${folder.split('\\').slice(-2).join('\\')}\\EBWebView`.toLowerCase();
  if (!file.endsWith('\\msedgewebview2.exe') || !options.toLowerCase().includes(own)) return null;
  const [type = 'browser', part] = ['type', 'utility-sub-type'].map((name) => new RegExp(`--${name}=(\\S+)`).exec(options)?.[1]);
  return `${was} (${part ? `${type} ${part}` : type})`;
}
