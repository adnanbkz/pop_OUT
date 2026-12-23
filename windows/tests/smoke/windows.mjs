// Uses the real pop_OUT on a real Windows, the way a person would: installs it, starts a session,
// drifts to "YouTube", answers the pet, kills the app, blocks the network, uninstalls it.
//
//   node tests/smoke/windows.mjs --installer SETUP.exe     everything (only on GitHub's machines)
//   node tests/smoke/windows.mjs --exe APP.exe --id ID     only what is safe on somebody's computer
//
// Both write pictures and a log to --out FOLDER. --only a,b runs just those steps.
//
// It talks to the app's two pages through the DevTools of WebView2 (a port on this computer), and to
// Windows through a small PowerShell program (HELPER, below). Buttons are found by the words a person
// reads, in the language the app is in. What the app saved is read from its own files.
//
// On somebody's computer it never installs, uninstalls, blocks, writes to the registry, takes a
// picture of the desktop or uses the mouse. It does open the pet and three small windows, brings
// them to the front, and tells Windows "somebody is here" with a mouse movement of zero pixels
// (otherwise the app rightly stops the clock when nobody touches the computer).
import { execFile, spawn } from 'node:child_process';
import dns from 'node:dns/promises';
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { createInterface } from 'node:readline';
import { parseArgs, promisify } from 'node:util';
import { inflateSync } from 'node:zlib';
import { t } from '../../src/shared/i18n.ts';

const REAL_ID = 'io.github.adnanbkz.popout';
const RUN_KEY = 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Run';
const HOSTS = path.join(process.env.SystemRoot ?? 'C:\\Windows', 'System32', 'drivers', 'etc', 'hosts');
const BLOCK_START = '# >>> pop_OUT Focus Shield START (auto-cleaned)';
const BLOCK_END = '# <<< pop_OUT Focus Shield END';
/** A public address nothing on the machine needs (Quad9's DNS), for the firewall rule. */
const BLOCKED_IP = '9.9.9.9';
/** GitHub's own machine, thrown away after the run. A runner on somebody's computer does not count. */
const CI = process.env.GITHUB_ACTIONS === 'true' && process.env.RUNNER_ENVIRONMENT !== 'self-hosted';

const { values: opts } = parseArgs({
  options: {
    installer: { type: 'string' },
    exe: { type: 'string' },
    id: { type: 'string', default: REAL_ID },
    out: { type: 'string', default: path.join(os.tmpdir(), `pop-out-smoke-${Date.now()}`) },
    only: { type: 'string' },
  },
});
const OUT = path.resolve(opts.out);
const WORK = fs.mkdtempSync(path.join(os.tmpdir(), 'pop-out-smoke-work-'));
const DATA = path.join(process.env.APPDATA ?? '', opts.id);
const LOCAL_DATA = path.join(process.env.LOCALAPPDATA ?? '', opts.id);
const INSTALLED = path.join(process.env.LOCALAPPDATA ?? '', 'pop_OUT');
const EXE = opts.exe ? path.resolve(opts.exe) : path.join(INSTALLED, 'pop-out-windows.exe');

const sleep = (ms) => new Promise((done) => setTimeout(done, ms));
const run = promisify(execFile);

const began = Date.now();
function log(text) {
  const line = `${((Date.now() - began) / 1000).toFixed(1).padStart(6)} s  ${text}`;
  console.log(line);
  fs.appendFileSync(path.join(OUT, 'smoke.log'), `${line}\n`);
}

/** Fails the step, with words that say what was seen. */
function check(ok, text) {
  if (!ok) throw new Error(text);
}

/** Goes up when a step runs out of time, so that whatever it was still waiting for gives up too. */
let turn = 0;

async function until(what, test, ms = 5000) {
  const end = Date.now() + ms;
  const mine = turn;
  for (;;) {
    if (turn !== mine) throw new Error(`gave up waiting for: ${what}`);
    let trouble = '';
    const value = await Promise.resolve()
      .then(test)
      .catch((e) => void (trouble = ` (${e.message})`));
    if (value) return value;
    if (Date.now() > end) throw new Error(`waited ${ms / 1000} s for: ${what}${trouble}`);
    await sleep(150);
  }
}

// ---------- Is it safe to run here? ----------

const exists = (file) => fs.existsSync(file);
const readHosts = () => fs.readFileSync(HOSTS);

/** What Windows starts at sign-in for pop_OUT, or null. */
async function runValue() {
  const { stdout } = await run('reg', ['query', RUN_KEY, '/v', 'pop_OUT']).catch(() => ({ stdout: '' }));
  return /REG_SZ\s+(.+?)\s*$/m.exec(stdout)?.[1] ?? null;
}

async function whyNot() {
  if (process.platform !== 'win32') return 'this test is for Windows';
  if (!opts.exe && !CI) {
    return 'installing, uninstalling and blocking the network only run on GitHub (GITHUB_ACTIONS=true). Use --exe here';
  }
  if (!opts.exe && !(opts.installer && exists(opts.installer))) return `there is no installer at ${opts.installer}`;
  if (!opts.exe) return null;
  if (!exists(EXE)) return `there is no app at ${EXE}`;
  if (CI) return null;
  if (!opts.id.startsWith(`${REAL_ID}.`) || !fs.readFileSync(EXE).includes(opts.id)) {
    return `--id must be the identifier of a test build (${REAL_ID}.something) and that .exe must carry it: the real one would use this person's own data`;
  }
  // The app writes this value again when it starts, with its own path: it would break the real one's.
  if (await runValue()) return 'pop_OUT starts with Windows here, and a test build would change that';
  if (readHosts().includes(BLOCK_START)) return 'a network block is on, and the app would try to remove it';
  const { stdout } = await run('tasklist', ['/FI', `IMAGENAME eq ${path.basename(EXE)}`, '/FO', 'CSV', '/NH']);
  if (stdout.includes(path.basename(EXE))) return 'pop_OUT (or a test build) is already open';
  return null;
}

// ---------- Windows, through PowerShell ----------

const HELPER = String.raw`
$ErrorActionPreference = 'Stop'
Add-Type -TypeDefinition @'
using System; using System.Collections.Generic; using System.Runtime.InteropServices; using System.Text;
public static class Desk {
  [StructLayout(LayoutKind.Sequential)] public struct Rect { public int Left, Top, Right, Bottom; }
  [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)] struct Entry {
    public uint Size, Usage, Pid; public IntPtr Heap; public uint Module, Threads, Parent; public int Priority; public uint Flags;
    [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 260)] public string Name; }
  delegate bool Each(IntPtr h, IntPtr p);
  [DllImport("user32.dll")] static extern bool EnumWindows(Each f, IntPtr p);
  [DllImport("user32.dll")] static extern bool IsWindowVisible(IntPtr h);
  [DllImport("user32.dll")] static extern bool IsIconic(IntPtr h);
  [DllImport("user32.dll")] static extern bool GetWindowRect(IntPtr h, out Rect r);
  [DllImport("user32.dll")] static extern int GetWindowLong(IntPtr h, int i);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetWindowText(IntPtr h, StringBuilder s, int n);
  [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr h, out uint pid);
  [DllImport("user32.dll")] static extern IntPtr GetForegroundWindow();
  [DllImport("user32.dll")] static extern bool SetForegroundWindow(IntPtr h);
  [DllImport("user32.dll")] static extern bool ShowWindow(IntPtr h, int how);
  [DllImport("user32.dll")] static extern bool SetWindowPos(IntPtr h, IntPtr after, int x, int y, int w, int t, uint flags);
  [DllImport("user32.dll")] static extern IntPtr SetThreadDpiAwarenessContext(IntPtr c);
  [DllImport("user32.dll")] static extern void mouse_event(uint flags, int x, int y, uint data, IntPtr extra);
  [DllImport("kernel32.dll")] static extern IntPtr CreateToolhelp32Snapshot(uint what, uint pid);
  [DllImport("kernel32.dll", CharSet = CharSet.Unicode)] static extern bool Process32FirstW(IntPtr s, ref Entry e);
  [DllImport("kernel32.dll", CharSet = CharSet.Unicode)] static extern bool Process32NextW(IntPtr s, ref Entry e);
  [DllImport("kernel32.dll")] static extern bool CloseHandle(IntPtr h);
  public class Win { public long hwnd; public uint pid; public string title; public bool visible, minimized, onTop; public int x, y, width, height; }

  /// Real pixels, also on a screen at 125 %.
  public static void RealPixels() { SetThreadDpiAwarenessContext(new IntPtr(-4)); }
  static Win Look(IntPtr h) {
    Win w = new Win(); Rect r; StringBuilder s = new StringBuilder(300);
    GetWindowThreadProcessId(h, out w.pid); GetWindowText(h, s, 300); GetWindowRect(h, out r);
    w.hwnd = h.ToInt64(); w.title = s.ToString(); w.visible = IsWindowVisible(h); w.minimized = IsIconic(h);
    w.onTop = (GetWindowLong(h, -20) & 8) != 0; w.x = r.Left; w.y = r.Top; w.width = r.Right - r.Left; w.height = r.Bottom - r.Top;
    return w; }
  public static Win Front() { return Look(GetForegroundWindow()); }
  /// The windows of these processes, or all of them if none is given.
  public static Win[] Windows(uint[] pids) {
    List<Win> all = new List<Win>();
    EnumWindows(delegate (IntPtr h, IntPtr p) {
      uint pid; GetWindowThreadProcessId(h, out pid);
      if (pids.Length == 0 || Array.IndexOf(pids, pid) >= 0) all.Add(Look(h));
      return true; }, IntPtr.Zero);
    return all.ToArray(); }
  /// This process and everything it started that is called the same or is a WebView2.
  public static uint[] Family(uint root, string child) {
    List<Entry> all = new List<Entry>(); Entry e = new Entry(); e.Size = (uint)Marshal.SizeOf(typeof(Entry));
    IntPtr s = CreateToolhelp32Snapshot(2, 0);
    for (bool ok = Process32FirstW(s, ref e); ok; ok = Process32NextW(s, ref e)) all.Add(e);
    CloseHandle(s);
    List<uint> found = new List<uint>();
    if (all.Exists(delegate (Entry x) { return x.Pid == root; })) found.Add(root);
    for (int i = 0; i < found.Count; i++) foreach (Entry x in all)
      if (x.Parent == found[i] && !found.Contains(x.Pid) && string.Equals(x.Name, child, StringComparison.OrdinalIgnoreCase)) found.Add(x.Pid);
    return found.ToArray(); }
  /// Windows does not let just anybody take the front, but a window that comes back from the taskbar has it.
  public static bool ToFront(long hwnd) {
    IntPtr h = new IntPtr(hwnd);
    ShowWindow(h, IsIconic(h) ? 9 : 5); SetForegroundWindow(h);
    if (Arrived(h)) return true;
    ShowWindow(h, 6); ShowWindow(h, 9); SetForegroundWindow(h);
    return Arrived(h); }
  static bool Arrived(IntPtr h) {
    for (int i = 0; i < 20 && GetForegroundWindow() != h; i++) System.Threading.Thread.Sleep(20);
    return GetForegroundWindow() == h; }
  /// To the front, away and back again, all within some milliseconds.
  public static bool Bounce(long hwnd) {
    IntPtr h = new IntPtr(hwnd);
    SetForegroundWindow(h); ShowWindow(h, 6); ShowWindow(h, 9); SetForegroundWindow(h);
    return Arrived(h); }
  public static void MoveTo(long hwnd, int x, int y) { SetWindowPos(new IntPtr(hwnd), IntPtr.Zero, x, y, 0, 0, 0x15); }
  /// "Somebody is here": a movement of zero pixels.
  public static void Stir() { mouse_event(1, 0, 0, 0, IntPtr.Zero); }
}
'@
$do = @{
  front = { [Desk]::Front() }
  windows = { param($q) [Desk]::Windows([uint32[]]@($q.pids)) }
  family = { param($q) [Desk]::Family([uint32]$q.pid, $q.child) }
  toFront = { param($q) [Desk]::ToFront([long]$q.hwnd) }
  bounce = { param($q) [Desk]::Bounce([long]$q.hwnd) }
  moveTo = { param($q) [Desk]::MoveTo([long]$q.hwnd, $q.x, $q.y) }
  stir = { [Desk]::Stir() }
  path = { param($q) (Get-Process -Id $q.pid -ErrorAction SilentlyContinue).Path }
  usage = { param($q) Get-Process -Id @($q.pids) -ErrorAction SilentlyContinue | ForEach-Object {
      @{ pid = $_.Id; cpuMs = $_.TotalProcessorTime.TotalMilliseconds; bytes = $_.PrivateMemorySize64 } } }
}
#MORE#
[Desk]::RealPixels()
$utf8 = New-Object Text.UTF8Encoding $false
$in = New-Object IO.StreamReader ([Console]::OpenStandardInput()), $utf8
$out = New-Object IO.StreamWriter ([Console]::OpenStandardOutput()), $utf8
$out.AutoFlush = $true
$out.WriteLine('{"id":0}')
while ($null -ne ($line = $in.ReadLine())) {
  $q = ConvertFrom-Json $line
  try { $a = @{ id = $q.id; all = @(& $do[$q.do] $q) } } catch { $a = @{ id = $q.id; error = "$_" } }
  $out.WriteLine((ConvertTo-Json $a -Compress -Depth 5))
}`;

/** The mouse and the picture of the whole desktop: this part is not even loaded outside GitHub. */
const HELPER_CI = String.raw`
Add-Type -AssemblyName System.Windows.Forms, System.Drawing
Add-Type -Namespace Real -Name Mouse -MemberDefinition @'
[DllImport("user32.dll")] public static extern bool SetCursorPos(int x, int y);
[DllImport("user32.dll")] public static extern void mouse_event(uint flags, int x, int y, uint data, IntPtr extra);
'@
$do.mouse = { param($q)
  $down, $up = if ($q.right) { 8, 16 } else { 2, 4 }
  [void][Real.Mouse]::SetCursorPos($q.x, $q.y); Start-Sleep -Milliseconds 120
  [Real.Mouse]::mouse_event(1, 1, 0, 0, [IntPtr]::Zero); Start-Sleep -Milliseconds 60
  [Real.Mouse]::mouse_event($down, 0, 0, 0, [IntPtr]::Zero); Start-Sleep -Milliseconds 90
  if ($null -ne $q.toX) {
    foreach ($i in 1..20) {
      [void][Real.Mouse]::SetCursorPos($q.x + ($q.toX - $q.x) * $i / 20, $q.y + ($q.toY - $q.y) * $i / 20)
      Start-Sleep -Milliseconds 30
    }
  }
  [Real.Mouse]::mouse_event($up, 0, 0, 0, [IntPtr]::Zero) }
$do.desktop = { param($q)
  $all = [Windows.Forms.SystemInformation]::VirtualScreen
  $picture = New-Object Drawing.Bitmap $all.Width, $all.Height
  [Drawing.Graphics]::FromImage($picture).CopyFromScreen($all.Location, [Drawing.Point]::Empty, $all.Size)
  $picture.Save($q.file) }
$do.toasts = { param($q)
  [void][Windows.UI.Notifications.ToastNotificationManager, Windows.UI.Notifications, ContentType = WindowsRuntime]
  [Windows.UI.Notifications.ToastNotificationManager]::History.GetHistory($q.app) | ForEach-Object { $_.Tag } }
$do.toastSetting = { param($q)
  [void][Windows.UI.Notifications.ToastNotificationManager, Windows.UI.Notifications, ContentType = WindowsRuntime]
  "$([Windows.UI.Notifications.ToastNotificationManager]::CreateToastNotifier($q.app).Setting)" }`;

const desk = {
  waiting: new Map(),
  id: 0,
  async start() {
    const file = path.join(WORK, 'helper.ps1');
    fs.writeFileSync(file, HELPER.replace('#MORE#', () => (CI ? HELPER_CI : '')));
    this.child = spawn('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', file], { windowsHide: true });
    this.child.stderr.on('data', (d) => log(`helper: ${String(d).trim()}`));
    createInterface({ input: this.child.stdout }).on('line', (line) => {
      const answer = JSON.parse(line);
      this.waiting.get(answer.id)?.(answer);
      this.waiting.delete(answer.id);
    });
    await this.reply(0, 'PowerShell to start', 40_000);
  },
  reply(id, what, ms) {
    return new Promise((done, fail) => {
      const timer = setTimeout(() => fail(new Error(`no answer from PowerShell: ${what}`)), ms);
      this.waiting.set(id, (answer) => {
        clearTimeout(timer);
        if (answer.error) fail(new Error(`${what}: ${answer.error}`));
        else done(answer.all);
      });
    });
  },
  /** All the answers of one command, as a list. */
  async all(what, args = {}) {
    const id = ++this.id;
    const answer = this.reply(id, what, 15_000);
    this.child.stdin.write(`${JSON.stringify({ id, do: what, ...args })}\n`);
    return (await answer) ?? [];
  },
  async one(what, args) {
    return (await this.all(what, args))[0];
  },
};

// ---------- The app's pages, through DevTools ----------

/** Small tools every function that runs inside a page can use. */
const IN_PAGE = `
  const shown = (el) => el.checkVisibility({ visibilityProperty: true });
  const nameOf = (el) => (el.getAttribute('aria-label') ?? el.textContent).trim();
  const row = (title) => [...document.querySelectorAll('.line')].find((l) => l.querySelector('b')?.textContent === title);
  const part = (title) => [...document.querySelectorAll('section')].find((s) => s.querySelector('h2')?.textContent === title);
  const buttons = (box) => [...box.querySelectorAll('button')].filter(shown);
  /** The middle of a button somebody could press now, or words that say why not. */
  const reach = (text, inside) => {
    const box = inside ? (row(inside) ?? part(inside)) : (document.querySelector('dialog[open]') ?? document);
    if (!box) return { problem: 'there is no "' + inside + '" on the page' };
    const el = buttons(box).find((b) => nameOf(b) === text);
    if (!el) return { problem: 'no button "' + text + '", only: ' + buttons(box).map(nameOf).join(' | ') };
    if (el.disabled) return { problem: '"' + text + '" is off' };
    el.scrollIntoView({ block: 'center', inline: 'center' });
    const r = el.getBoundingClientRect();
    const [x, y] = [r.x + r.width / 2, r.y + r.height / 2];
    const hit = document.elementFromPoint(x, y);
    if (!el.contains(hit)) return { problem: '"' + text + '" is under ' + (hit?.outerHTML.slice(0, 80) ?? 'nothing: it is off the window') };
    return { el, x, y };
  };`;

class Page {
  constructor(name, socket) {
    this.name = name;
    this.socket = socket;
    this.id = 0;
    this.waiting = new Map();
    this.asked = new Map();
    socket.onmessage = ({ data }) => this.hear(JSON.parse(data));
    socket.onclose = () => {
      this.waiting.forEach(({ fail }) => fail(new Error(`the ${name} page is gone`)));
      this.waiting.clear();
    };
  }

  static async open(name, url) {
    const socket = new WebSocket(url);
    await new Promise((done, fail) => {
      socket.onopen = done;
      socket.onerror = () => fail(new Error(`DevTools did not let us in (${name})`));
    });
    const page = new Page(name, socket);
    // Both also tell what was written before we came.
    await page.send('Runtime.enable');
    await page.send('Log.enable');
    await page.send('Network.enable');
    return page;
  }

  send(method, params = {}, ms = 15_000) {
    return new Promise((done, fail) => {
      const id = ++this.id;
      const timer = setTimeout(() => {
        this.waiting.delete(id);
        fail(new Error(`${method} got no answer from the ${this.name} page`));
      }, ms);
      const finish = (then) => (value) => (clearTimeout(timer), then(value));
      this.waiting.set(id, { done: finish(done), fail: finish(fail) });
      this.socket.send(JSON.stringify({ id, method, params }));
    });
  }

  hear({ id, result, error, method, params }) {
    if (id) {
      const { done, fail } = this.waiting.get(id) ?? {};
      this.waiting.delete(id);
      if (error) fail?.(new Error(error.message));
      else done?.(result);
    } else if (method === 'Runtime.exceptionThrown') {
      const { exceptionDetails: e } = params;
      app.errors.push(`${this.name}: ${e.exception?.description ?? e.text}`);
    } else if (method === 'Runtime.consoleAPICalled' && ['error', 'assert', 'warning'].includes(params.type)) {
      app.errors.push(`${this.name}: ${params.args.map((a) => a.value ?? a.description).join(' ')}`);
    } else if (method === 'Log.entryAdded' && ['error', 'warning'].includes(params.entry.level)) {
      app.errors.push(`${this.name}: ${params.entry.source}: ${params.entry.text} ${params.entry.url ?? ''}`);
    } else if (method === 'Network.requestWillBeSent') {
      // What the page asks its own Rust side, for example "show_toast".
      const command = /^http:\/\/ipc\.localhost\/(\w+)$/.exec(params.request.url)?.[1];
      if (command === 'show_toast' && params.request.method === 'POST') {
        this.asked.set(params.requestId, { command, args: JSON.parse(params.request.postData ?? '{}') });
      }
    } else if (method === 'Network.loadingFinished' && this.asked.has(params.requestId)) {
      const call = this.asked.get(params.requestId);
      this.send('Network.getResponseBody', { requestId: params.requestId })
        .then(({ body }) => app.answers.push({ ...call, answer: JSON.parse(body) }))
        .catch((e) => log(`could not read the answer to ${call.command}: ${e.message}`));
    }
  }

  /** Runs a function inside the page, with IN_PAGE at hand. */
  async run(fn, ...args) {
    const expression = `(async () => { ${IN_PAGE} return (${fn})(...${JSON.stringify(args)}); })()`;
    const { result, exceptionDetails: e } = await this.send('Runtime.evaluate', {
      expression,
      awaitPromise: true,
      returnByValue: true,
      userGesture: true,
    });
    if (e) throw new Error(`in the ${this.name} page: ${e.exception?.description ?? e.text}`);
    return result.value;
  }

  /** Presses the button with those words. `inside`: the title of the row or box it is in. */
  async press(text, inside) {
    const problem = await until(`the button "${text}"`, async () => {
      const seen = await this.run(
        (label, box) => {
          const at = reach(label, box);
          at.el?.click();
          return at.problem ?? 'pressed';
        },
        text,
        inside,
      );
      if (seen !== 'pressed') throw new Error(seen);
      return seen;
    });
    return problem;
  }

  async picture() {
    const { data } = await this.send('Page.captureScreenshot', { format: 'png' }, 5000);
    return Buffer.from(data, 'base64');
  }
}

/** How many different colours a PNG has: a window that draws nothing has one. */
function coloursIn(png) {
  let [at, width, channels] = [8, 0, 4];
  const parts = [];
  while (at < png.length) {
    const size = png.readUInt32BE(at);
    const kind = png.toString('latin1', at + 4, at + 8);
    if (kind === 'IHDR') [width, channels] = [png.readUInt32BE(at + 8), png[at + 17] === 6 ? 4 : 3];
    if (kind === 'IDAT') parts.push(png.subarray(at + 8, at + 8 + size));
    at += 12 + size;
  }
  const raw = inflateSync(Buffer.concat(parts));
  const line = width * channels;
  let above = Buffer.alloc(line);
  const colours = new Set();
  for (let y = 0; y < raw.length; y += line + 1) {
    const row = Buffer.from(raw.subarray(y + 1, y + 1 + line));
    for (let i = 0; i < line; i++) {
      const [a, b, c] = [row[i - channels] ?? 0, above[i], above[i - channels] ?? 0];
      const p = a + b - c;
      const [pa, pb, pc] = [Math.abs(p - a), Math.abs(p - b), Math.abs(p - c)];
      const guess = [0, a, b, (a + b) >> 1, pa <= pb && pa <= pc ? a : pb <= pc ? b : c][raw[y]];
      row[i] = (row[i] + guess) & 255;
    }
    for (let i = 0; i < line; i += channels) colours.add(row.toString('hex', i, i + channels));
    above = row;
  }
  return colours.size;
}

// ---------- The app ----------

const WEBVIEW = 'msedgewebview2.exe';

const app = {
  pid: 0,
  port: 0,
  since: 0,
  exitCode: null,
  main: null,
  pet: null,
  lang: 'en',
  /** Everything the two pages complained about, in every start. */
  errors: [],
  /** What Rust answered to the calls worth looking at (see Page.hear). */
  answers: [],

  running: () => app.pid !== 0 && app.exitCode === null,

  /** Starts it and waits until both pages are drawn. Returns how long that took. */
  async start(args = []) {
    app.port = await new Promise((done) => {
      const server = net.createServer().listen(0, '127.0.0.1', () => {
        const { port } = server.address();
        server.close(() => done(port));
      });
    });
    const at = Date.now();
    app.exitCode = null;
    app.since = at;
    const env = { ...process.env, WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS: `--remote-debugging-port=${app.port}` };
    const child = spawn(EXE, args, { env, stdio: 'ignore' });
    child.on('error', (e) => log(`the app did not start: ${e.message}`));
    app.pid = child.pid ?? 0;
    child.on('exit', (code, signal) => {
      if (app.pid === child.pid) app.exitCode = code ?? signal;
    });
    const targets = await until(
      'both pages of the app',
      async () => {
        check(app.running(), `the app ended by itself (${app.exitCode})`);
        const list = await (await fetch(`http://127.0.0.1:${app.port}/json`)).json();
        const find = (end) => list.find((x) => x.type === 'page' && x.url === `http://tauri.localhost/${end}`);
        return find('') && find('overlay.html') && [find(''), find('overlay.html')];
      },
      30_000,
    );
    app.main = await Page.open('main', targets[0].webSocketDebuggerUrl);
    app.pet = await Page.open('pet', targets[1].webSocketDebuggerUrl);
    await until('the main page to be drawn', () => app.main.run(() => document.querySelectorAll('button.tab').length === 5), 15_000);
    await until('the pet to be drawn', () => app.pet.run(() => document.getElementById('pet').style.backgroundImage !== ''), 15_000);
    app.lang = await app.main.run(() => document.documentElement.lang);
    const took = Date.now() - at;
    // The same news about the window in front that the app gets, to explain a step that fails.
    await app.main.run(() => {
      window.fronts = [];
      const { invoke, transformCallback } = window.__TAURI_INTERNALS__;
      const handler = transformCallback(({ payload: p }) => {
        window.fronts = [...window.fronts.slice(-7), `${new Date().toISOString().slice(17, 23)} ${p.processName} "${p.windowTitle.slice(0, 20)}"`];
      });
      return invoke('plugin:event|listen', { event: 'win-active-changed', target: { kind: 'Any' }, handler });
    });
    return took;
  },

  /** Ends it at once, as a crash would. Only ever the process this script started. */
  async kill() {
    if (!app.running()) return;
    const file = await desk.one('path', { pid: app.pid });
    if (file && file.toLowerCase() === EXE.toLowerCase()) await run('taskkill', ['/F', '/PID', String(app.pid)]).catch(() => {});
    await until('the app to end', () => !app.running());
  },

  async window(title) {
    const all = await desk.all('windows', { pids: [app.pid] });
    const found = all.find((w) => w.title === title);
    check(found, `the app has no window called "${title}"`);
    return found;
  },
  mainWindow: () => app.window('pop_OUT'),
  petWindow: () => app.window('pop_OUT Pet'),
};

const say = (key, vars) => t(app.lang, key, vars);

/** A file the app saved, or null. Read again if it is caught while Windows swaps it. */
function saved(name) {
  try {
    return JSON.parse(fs.readFileSync(path.join(DATA, name), 'utf8'));
  } catch {
    return null;
  }
}
const session = () => saved('session.json');
const settings = () => saved('state.json')?.settings ?? {};

// ---------- What a person does ----------

const go = (tab) => app.main.press(say(tab));
/** The control of a settings row, by its title. */
async function toggle(title, on) {
  await go('navSettings');
  const problem = await app.main.run(
    (label, want) => {
      const box = row(label)?.querySelector('input[type=checkbox]');
      if (!box) return `there is no switch "${label}"`;
      if (box.checked !== want) box.click();
      return null;
    },
    say(title),
    on,
  );
  check(!problem, problem);
}

/** What the app does with a distraction: "nudge", "shield" (minimize it) or "strict" (the network too). */
async function blockMode(mode) {
  if (settings().blockMode === mode) return;
  await go('navSettings');
  await app.main.press(say({ nudge: 'blockNudge', shield: 'blockShield', strict: 'blockStrict' }[mode]), say('blockLabel'));
  await until(`the "${mode}" mode to be saved`, () => settings().blockMode === mode);
}

/** Types into the field that has the focus, as the keyboard would. */
async function type(selector, text) {
  const found = await app.main.run((s) => {
    const field = document.querySelector(s);
    field?.focus();
    field?.select();
    return Boolean(field);
  }, selector);
  check(found, `there is no field ${selector}`);
  await app.main.send('Input.insertText', { text });
}

const onPage = (selector) => app.main.run((s) => Boolean(document.querySelector(s)), selector);
const pageText = (selector) => app.main.run((s) => document.querySelector(s)?.innerText ?? '', selector);

async function begin(task, minutes = 25) {
  await go('navHome');
  await type('[data-k="task"]', task);
  await type('[data-k="minutes"]', String(minutes));
  await app.main.press(say('start'));
  await until('the clock of the session', () => onPage('.clock'), 25_000);
  await until('the session to be saved', () => session()?.task === task);
}

/** Waits until the app counts the window in front as work. */
const counting = () =>
  until('the session to count as work', async () => {
    if (await onPage('.where.good')) return true;
    const { title } = await desk.one('front');
    const told = await app.main.run(() => [new Date().toISOString().slice(17, 23), ...window.fronts].join(', '));
    throw new Error(`the page says "${await pageText('.where')}", in front is "${title}", and Windows told the app (now it is ${told})`);
  });

/** "I'm stopping", "just because", "OK". */
async function stop() {
  await go('navHome');
  await app.main.press(say('stop'));
  await app.main.press(say('stopJust'));
  await app.main.press(say('endOk'));
}

/** Every step starts here: the app open, its window in view, no session, the pet on the desktop. */
async function tidy() {
  if (!app.running()) await app.start();
  await app.main.run(() => {
    document.querySelectorAll('dialog').forEach((d) => d.close());
    return window.__TAURI_INTERNALS__.invoke('overlay_action', { action: 'open-main', target: null });
  });
  if (await onPage('#view.mini')) await app.main.press(say('expand'));
  await go('navHome');
  for (const [mark, leave] of [
    ['.clock', stop],
    ['[data-k="notyet"]', () => app.main.press(say('finishLater'))],
    ['[data-k="ok"]', () => app.main.press(say('endOk'))],
  ]) {
    if (await onPage(mark)) await leave();
  }
  if (settings().desktopPetEnabled === false) await toggle('deskPet', true);
  // As it comes, the app minimizes a distraction at once. Here it may only talk: on a person's
  // computer, the window it minimizes could be one of theirs.
  await blockMode('nudge');
  await go('navHome');
}

/** Two small windows of our own: one the "Code" profile works with, and one it calls a distraction. */
const windows = {
  async openWork() {
    // The process is powershell.exe, which is on the list of the "Code" profile.
    const form = `Add-Type -A System.Windows.Forms; $f = New-Object Windows.Forms.Form -Property @{
      Text = 'Work, for the pop_OUT test'; Width = 420; Height = 260; StartPosition = 'Manual'; Location = '40,40' }
      $t = New-Object Windows.Forms.Timer -Property @{ Interval = 900000 }; $t.add_Tick({ $f.Close() }); $t.Start()
      [Windows.Forms.Application]::Run($f)`;
    this.work = await this.open('powershell.exe', ['-NoProfile', '-Command', form], 'powershell.exe', /^Work, for the pop_OUT test/);
  },
  async openYouTube() {
    const page = path.join(WORK, 'page.html');
    fs.writeFileSync(page, '<!doctype html><title>YouTube</title><p>Not YouTube: a page of the pop_OUT test. It closes by itself.');
    const browser = [process.env['ProgramFiles(x86)'], process.env.ProgramFiles]
      .flatMap((dir) => ['Microsoft\\Edge\\Application\\msedge.exe', 'Google\\Chrome\\Application\\chrome.exe'].map((exe) => path.join(dir ?? '', exe)))
      .find(exists);
    check(browser, 'neither Edge nor Chrome is installed');
    // A profile of its own in our folder, so it is never the person's browser.
    const args = [`--app=file:///${page.replaceAll('\\', '/')}`, `--user-data-dir=${path.join(WORK, 'browser')}`];
    args.push('--no-first-run', '--no-default-browser-check', '--do-not-de-elevate', '--disable-sync');
    args.push('--window-size=460,320', '--window-position=500,40');
    this.youTube = await this.open(browser, args, path.basename(browser), /^YouTube/);
    log(`the distraction is a page called YouTube in ${path.basename(browser)}`);
  },
  async open(file, args, child, title) {
    const { pid } = spawn(file, args, { stdio: 'ignore', windowsHide: true });
    const found = await until(
      `the window ${title}`,
      async () => {
        // A browser can start itself again as another process. On GitHub's machine the title is enough.
        const pids = CI ? [] : await desk.all('family', { pid, child });
        return (CI || pids.length) && (await desk.all('windows', { pids })).find((w) => title.test(w.title));
      },
      30_000,
    );
    return { pid: found.pid, hwnd: found.hwnd };
  },
  /** Brings one of them to the front and makes sure Windows agrees. */
  async front(which) {
    const { hwnd } = this[which];
    await until(`${which} to be the window in front`, () => desk.one('toFront', { hwnd }));
    await desk.all('stir');
  },
  async isFront(which) {
    return (await desk.one('front')).hwnd === this[which].hwnd;
  },
  minimized(which) {
    return until(`${which} to be minimized`, async () => {
      const { pid, hwnd } = this[which];
      return (await desk.all('windows', { pids: [pid] })).find((w) => w.hwnd === hwnd)?.minimized;
    });
  },
  async close() {
    for (const which of ['work', 'youTube']) {
      if (this[which]) await run('taskkill', ['/F', '/T', '/PID', String(this[which].pid)]).catch(() => {});
    }
  },
};

/** A place in the pet's window, in pixels of the screen. */
async function onScreen({ x, y }) {
  const win = await app.petWindow();
  const ratio = await app.pet.run(() => window.devicePixelRatio);
  return { x: Math.round(win.x + x * ratio), y: Math.round(win.y + y * ratio) };
}

/** A click on the pet's window: with the real mouse on GitHub, through DevTools on a person's computer. */
async function clickPet(at, right = false) {
  if (CI) return desk.all('mouse', { ...(await onScreen(at)), right });
  const button = right ? 'right' : 'left';
  for (const kind of ['mouseMoved', 'mousePressed', 'mouseReleased']) {
    await app.pet.send('Input.dispatchMouseEvent', { type: kind, ...at, button, buttons: right ? 2 : 1, clickCount: 1 });
  }
}

/** The middle of the pet in its window, once it has stopped coming out or moving: a person waits too. */
const petMiddle = () =>
  until('the pet to be still', async () => {
    const look = async () => {
      const { x, y, width, height, visible } = await app.petWindow();
      const at = await app.pet.run(() => {
        const r = document.getElementById('pet').getBoundingClientRect();
        return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
      });
      return { at, all: JSON.stringify([x, y, width, height, visible, Math.round(at.x), Math.round(at.y)]) };
    };
    const before = await look();
    await sleep(400);
    const now = await look();
    return now.all === before.all && now.at;
  });

/** Presses a button of the pet's bubble or menu. */
async function answerPet(text) {
  const at = await app.pet.run((label) => {
    const { x, y, problem } = reach(label);
    return { x, y, problem };
  }, text);
  check(!at.problem, `the pet: ${at.problem}`);
  await clickPet(at);
}

/** What the pet says now, or null. */
const bubble = () =>
  app.pet.run(() => {
    const box = document.getElementById('bubble');
    if (box.hidden || box.classList.contains('measuring')) return null;
    const r = box.getBoundingClientRect();
    return {
      words: box.querySelector('.words').textContent,
      buttons: buttons(box).map(nameOf),
      whole: r.left >= 0 && r.top >= 0 && r.right <= innerWidth && r.bottom <= innerHeight,
    };
  });

/** Right click on the pet: the words of its menu. */
async function openMenu() {
  await clickPet(await petMiddle(), true);
  return until("the pet's menu", () =>
    app.pet.run(() => {
      const menu = document.getElementById('menu');
      return !menu.hidden && !menu.classList.contains('measuring') && buttons(menu).map(nameOf);
    }),
  );
}
async function chooseInMenu(key) {
  await openMenu();
  await answerPet(say(key));
}

const petClock = () => app.pet.run(() => (document.getElementById('timer').hidden ? null : document.getElementById('timer').textContent));
/** Seconds the clock under the pet goes down in about `ms`. */
async function clockMoves(ms = 2200) {
  const seconds = (text) => text?.split(':').reduce((all, n) => all * 60 + Number(n), 0) ?? NaN;
  const before = seconds(await petClock());
  await sleep(ms);
  return before - seconds(await petClock());
}

const usage = async () => {
  const pids = await desk.all('family', { pid: app.pid, child: WEBVIEW });
  return { at: Date.now(), list: await desk.all('usage', { pids }) };
};

// ---------- Who talks to the internet ----------

const isLocal = (address) => /^(127\.|\[::1\]|\[?::ffff:127\.)/.test(address);

const sockets = {
  /** pid -> 'the app' or 'WebView2', of every start. */
  owners: new Map(),
  seen: new Map(),
  looks: 0,
  /** Looks at every open socket about once a second while the app runs. */
  watch() {
    let busy = false;
    this.timer = setInterval(async () => {
      if (busy || !app.running()) return;
      busy = true;
      await this.look().catch(() => {});
      busy = false;
    }, 800);
  },
  async look() {
    const root = app.pid;
    for (const pid of await desk.all('family', { pid: root, child: WEBVIEW })) {
      this.owners.set(pid, pid === root ? 'the app' : 'WebView2');
    }
    const { stdout } = await run('netstat', ['-ano']);
    this.looks++;
    for (const line of stdout.split('\n')) {
      const [kind, here, there, ...rest] = line.trim().split(/\s+/);
      const owner = this.owners.get(Number(rest.at(-1)));
      // This test's own way in is a local port that WebView2 opens because we asked it to.
      if (!owner || !/^(TCP|UDP)$/.test(kind) || here === `127.0.0.1:${app.port}`) continue;
      const what = `${owner} ${kind} ${here.replace(/:\d+$/, ':*')} -> ${there}`;
      if (this.seen.has(what)) continue;
      const after = Math.round((Date.now() - app.since) / 1000);
      this.seen.set(what, { owner, here, there, after });
      log(`    socket: ${what}, ${after} s after the app started`);
    }
  },
};

/** On GitHub, Windows itself writes down every connection it lets out, so none is missed between two looks. */
async function auditOn() {
  await run('wevtutil', ['sl', 'Security', '/ms:209715200']);
  await run('auditpol', ['/set', '/subcategory:{0CCE9226-69AE-11D9-BED3-505054503030}', '/success:enable', '/failure:enable']);
}
async function audited() {
  const found = new Map();
  const query = `*[System[(EventID=5156 or EventID=5157) and TimeCreated[timediff(@SystemTime) <= ${Date.now() - began}]]]`;
  const { stdout } = await run('wevtutil', ['qe', 'Security', `/q:${query}`, '/f:xml'], { maxBuffer: 1 << 29 });
  let events = 0;
  for (const [event] of stdout.matchAll(/<Event .*?<\/Event>/gs)) {
    events++;
    const field = (name) => new RegExp(`Name='${name}'>([^<]*)`).exec(event)?.[1] ?? '';
    const owner = sockets.owners.get(Number(field('ProcessID')));
    // Windows uses a process number again sooner or later, so the program counts too.
    const program = field('Application').split('\\').at(-1).toLowerCase();
    if (!owner || ![WEBVIEW, path.basename(EXE).toLowerCase()].includes(program)) continue;
    const [from, to] = [field('SourceAddress'), field('DestAddress')];
    if (/^(127\.|::1$)/.test(to) && /^(127\.|::1$)/.test(from)) continue;
    found.set(`${owner} ${from} -> ${to}:${field('DestPort')}`, { owner, to });
  }
  check(events > 0, 'Windows wrote down no connection at all, not even of other programs');
  return found;
}

// ---------- Steps ----------

const results = [];
const only = opts.only?.split(',');

const picturesOf = async (name) => {
  for (const page of [app.main, app.pet]) {
    const file = path.join(OUT, `${name}-${page?.name}.png`);
    // A window next to the clock has no picture; that is no reason to stop.
    if (app.running() && page) await page.picture().then((png) => fs.writeFileSync(file, png), () => {});
  }
  if (CI) await desk.all('desktop', { file: path.join(OUT, `${name}-desktop.png`) }).catch((e) => log(`no picture of the desktop: ${e.message}`));
};

/** Runs one step. A step that fails does not stop the others: one run should tell everything. */
async function step(id, title, work, { limit = 90, needsApp = true } = {}) {
  if (only && !only.includes(id)) return;
  const name = `${String(results.length + 1).padStart(2, '0')}-${id}`;
  const result = { id, title, ok: true, facts: [], look: [] };
  results.push(result);
  log(`--- ${name}: ${title}`);
  const at = Date.now();
  const told = app.errors.length;
  const note = (text) => (result.facts.push(text), log(`    ${text}`));
  /** Something the person who reads this must see, though the app did nothing wrong. */
  const look = (text) => (result.look.push(text), log(`    LOOK: ${text}`));
  let timer;
  const late = new Promise((_, fail) => {
    timer = setTimeout(() => (turn++, fail(new Error(`not finished after ${limit} s`))), limit * 1000);
  });
  try {
    await Promise.race([
      (async () => {
        await desk.all('stir');
        if (needsApp) await tidy();
        await work({ note, look, picture: (part) => picturesOf(`${name}-${part}`) });
      })(),
      late,
    ]);
    const errors = app.errors.slice(told);
    check(errors.length === 0, `the pages complained: ${errors.join(' / ')}`);
  } catch (e) {
    result.ok = false;
    result.why = e.message;
    log(`    FAILED: ${e.message}`);
  }
  clearTimeout(timer);
  await picturesOf(name).catch(() => {});
  result.seconds = Math.round((Date.now() - at) / 1000);
  log(`    ${result.ok ? 'ok' : 'FAILED'} in ${result.seconds} s`);
}

const shortcuts = () =>
  [
    path.join(process.env.APPDATA, 'Microsoft', 'Windows', 'Start Menu', 'Programs', 'pop_OUT.lnk'),
    path.join(os.homedir(), 'Desktop', 'pop_OUT.lnk'),
  ].filter(exists);

async function install({ note }) {
  check(!exists(DATA) && !exists(INSTALLED), 'pop_OUT was already on this machine');
  const at = Date.now();
  await run(path.resolve(opts.installer), ['/S'], { timeout: 120_000 });
  await until('the app and its uninstaller', () => exists(EXE) && exists(path.join(INSTALLED, 'uninstall.exe')), 20_000);
  note(`installed in ${Date.now() - at} ms: ${fs.readdirSync(INSTALLED).join(', ')}`);
  check(shortcuts().length === 2, `expected a shortcut in the Start menu and one on the desktop, found: ${shortcuts()}`);
  check((await runValue()) === null, 'the installer made it start with Windows without asking');
}

async function firstStart({ note }) {
  check(saved('state.json') === null, 'there was saved data before the first start');
  note(`both pages drawn after ${await app.start()} ms`);
  const main = await app.mainWindow();
  check(main.visible && !main.minimized, 'the main window is not on the screen');
  check(app.errors.length === 0, `the pages complained: ${app.errors.join(' / ')}`);
  await sleep(1000);
  const { title } = await desk.one('front');
  check(title === 'pop_OUT', `the keyboard is in "${title}": what the person types does not reach the main window until they click on it`);
  note('the main window has the keyboard');
  check((await pageText('.note')).includes(say('todayEmpty')), 'the list of the day of somebody new should be empty');
  check((await pageText('#say')).length > 0, 'the pet of the window says nothing');
  const colours = coloursIn(await app.main.picture());
  check(colours > 20, `the main window has ${colours} colours: it is not drawn`);
  note(`language ${app.lang}, main window ${main.width} x ${main.height}, ${colours} colours`);

  // The policy of the page lets nothing out. This also proves that we do hear the pages complain.
  const answer = await app.main.run(
    () =>
      new Promise((done) => {
        document.addEventListener('securitypolicyviolation', (e) => done(e.effectiveDirective), { once: true });
        fetch('https://example.com/pop-out-smoke-test').then(() => done('it got out'), () => {});
        setTimeout(() => done('nothing stopped it'), 4000);
      }),
  );
  check(answer === 'connect-src', `a request to the internet from the page: ${answer}`);
  const mine = await until('the page to complain about it', () => app.errors.filter((e) => e.includes('pop-out-smoke-test')).length);
  app.errors = app.errors.filter((e) => !e.includes('pop-out-smoke-test'));
  note(`the page's policy stopped a request to the internet (${mine} complaints heard)`);
}

async function firstSession({ note, picture }) {
  const task = 'Smoke test: the first session';
  await windows.front('work');
  await begin(task);
  await windows.front('work');
  const pet = await until('the pet on the desktop', async () => {
    const win = await app.petWindow();
    return win.visible && win;
  });
  const colours = coloursIn(await app.pet.picture());
  check(colours > 5, `the pet's window has ${colours} colours: there is no pet`);
  check(pet.onTop, "the pet's window is not in front of the others");
  note(`pet at ${pet.x},${pet.y}, ${pet.width} x ${pet.height}, ${colours} colours`);
  await counting();
  await picture('working');

  const [before] = [await usage()];
  await sleep(15_000);
  const after = await usage();
  const cpu = (list) => list.reduce((all, p) => all + p.cpuMs, 0);
  const megas = (list) => list.reduce((all, p) => all + p.bytes, 0) / 2 ** 20;
  const share = (pick) => (100 * (cpu(after.list.filter(pick)) - cpu(before.list.filter(pick)))) / (after.at - before.at);
  const own = (p) => p.pid === app.pid;
  const total = { cpu: share(() => true), megas: megas(after.list) };
  const alone = { cpu: share(own), megas: megas(after.list.filter(own)) };
  note(`15 s of session: ${total.cpu.toFixed(1)} % of one core and ${total.megas.toFixed(0)} MB in ${after.list.length} processes`);
  note(`the app's own process: ${alone.cpu.toFixed(2)} % and ${alone.megas.toFixed(1)} MB`);
  check(alone.cpu < 3 && alone.megas < 80, "the app's own process should do almost nothing");
  // A machine without a graphics card draws with the processor, so there is more room there.
  check(total.cpu < (CI ? 100 : 15) && total.megas < 700, 'too much for an app that waits');

  const moves = await clockMoves();
  check(moves >= 1 && moves <= 4, `the clock went down ${moves} s in 2 s of work`);
  await app.main.press(say('pause'));
  await until('the pause to be saved', () => session()?.status === 'paused');
  check((await clockMoves()) === 0, 'the clock goes on during a pause');
  await app.main.press(say('resume'));
  await windows.front('work');
  await until('the clock to go on', async () => (await clockMoves(1200)) > 0);

  await app.main.press(say('finished'));
  const said = await until('the end of the session', async () => (await onPage('[data-k="ok"]')) && pageText('section.panel'));
  check(said.includes(say('endDone', { task })), `the end says: ${said}`);
  const state = await until('the diary to be saved', () => {
    const now = saved('state.json');
    return now?.history?.length && now;
  });
  const [today] = state.history;
  check(today.focusedMs > 15_000 && today.focusedMs < 90_000, `the diary has ${today.focusedMs} ms of about 20 s`);
  check(state.tasks.find((x) => x.text === task)?.status === 'done', 'the task is not marked as done');
  check(session() === null, 'the finished session is still saved as running');
  await app.main.press(say('endOk'));
  await go('navDiary');
  const diary = await until('the task in the diary', async () => (await pageText('ul.log')).includes(task) && pageText('#view'));
  check(diary.includes(say('diaryHere')), 'this is not the diary');
  note(`the diary has the task, with ${(today.focusedMs / 1000).toFixed(1)} s of work`);
  await picture('diary');
}

/** The shortest wait the settings allow, set with the buttons of the settings. */
async function shortestGrace() {
  await go('navSettings');
  const title = say('graceLabel');
  for (let i = 0; i < 40 && settings().graceSeconds !== 10; i++) {
    await app.main.press(say('less'), title);
    await sleep(80);
  }
  await until('10 s of grace to be saved', () => settings().graceSeconds === 10);
  // There must be no way further down.
  const off = await app.main.run((label, less) => {
    return buttons(row(label)).find((b) => nameOf(b) === less).disabled;
  }, title, say('less'));
  check(off, 'the grace can go below 10 s');
}

/** Puts "YouTube" in front and waits for the pet to say something about it. */
async function drift() {
  await windows.front('youTube');
  const at = Date.now();
  const said = await until('the pet to speak about YouTube', bubble, 16_000);
  return { ...said, after: (Date.now() - at) / 1000 };
}

async function distraction({ note, look, picture }) {
  await shortestGrace();
  await begin('Smoke test: a detour');
  // The news that Windows gives about such a quick change can come in the wrong order.
  check(await desk.one('bounce', { hwnd: windows.work.hwnd }), 'the work window did not come to the front');
  await counting();
  // As most people have it: the window next to the clock and the pet alone on the desktop.
  await app.main.press(say('winClose'));
  await until('the main window to go', async () => !(await app.mainWindow()).visible);

  const quiet = await app.petWindow();
  const first = await drift();
  note(`the pet spoke ${first.after.toFixed(1)} s after YouTube came to the front: "${first.words}"`);
  check(first.after > 8.5, 'it did not wait the 10 s of grace');
  check(first.whole, 'the bubble does not fit in its window');
  const loud = await app.petWindow();
  check(loud.visible && loud.height > quiet.height, "the pet's window did not grow for the bubble");
  check(await windows.isFront('youTube'), 'the pet took the keyboard from the window in front');
  for (const key of ['takeBack', 'giveMe5', 'itIsWork']) {
    check(first.buttons.includes(say(key)), `the bubble has no "${say(key)}", only: ${first.buttons.join(' | ')}`);
  }
  await picture('bubble');

  await answerPet(say('takeBack'));
  await until('the bubble to close', async () => (await bubble()) === null);
  const refused = say('backRefused');
  const back = await until('the work window, or a word about why not', async () => {
    if (await windows.isFront('work')) return 'the work window came to the front';
    return (await pageText('#strips')).includes(refused) && 'Windows refused, and the app says so';
  });
  note(`"${say('takeBack')}": ${back}`);
  // A click made through DevTools is not a real one, so Windows may say no. A real click must work.
  if (CI) check(await windows.isFront('work'), 'a real click on "Take me back" did not bring the work window back');
  else if (!(await windows.isFront('work'))) look('a real click could not be tried here');

  // A pause ends the detour: the next one starts again with the whole grace.
  await windows.front('work');
  await chooseInMenu('pause');
  await until('the pause', () => session()?.status === 'paused');
  await chooseInMenu('resume');
  await until('the session to go on', () => session()?.status === 'focus');

  const second = await drift();
  note(`again after ${second.after.toFixed(1)} s: "${second.words}"`);
  await answerPet(say('itIsWork'));
  const allowed = await until('YouTube to count as work in this session', () => {
    const now = session();
    return now?.status === 'focus' && now.tempAllowed;
  });
  check(allowed.includes('YouTube'), `allowed in this session: ${allowed}`);
  await until('the bubble to close', async () => (await bubble()) === null);
  const { distractions, totalNudges } = session();
  check(distractions.YouTube === 2 && totalNudges === 2, `counted: ${JSON.stringify(distractions)}, ${totalNudges} reminders`);
}

/** The way the app comes: a distraction is minimized at once, and the pet says so. */
async function putAway({ note, picture }) {
  await blockMode('shield');
  await begin('Smoke test: put away');
  await windows.front('work');
  await counting();
  await windows.front('youTube');
  const at = Date.now();
  await windows.minimized('youTube');
  const said = await until('the pet to say so', bubble);
  note(`YouTube was minimized ${Date.now() - at} ms after it came to the front: "${said.words}"`);
  await picture('bubble');
  await answerPet(say('itIsWork'));
  await until('YouTube to count as work', () => session()?.tempAllowed.includes('YouTube'));
  await windows.front('youTube');
  await counting();
  await sleep(1500);
  check(await windows.isFront('youTube'), 'YouTube was minimized again although it is for the task');
}

async function petMenu({ note, picture }) {
  const start = await app.petWindow();
  const at = await petMiddle();
  const target = { x: start.x - 260, y: start.y - 170 };
  if (CI) {
    const from = await onScreen(at);
    await desk.all('mouse', { ...from, toX: from.x - 260, toY: from.y - 170 });
  } else {
    // The person's mouse is theirs: the window is moved by Windows, and the app hears the same news.
    await desk.all('moveTo', { hwnd: start.hwnd, ...target });
  }
  const moved = await until('the pet in its new place', async () => {
    const win = await app.petWindow();
    return Math.abs(win.x - target.x) < 30 && Math.abs(win.y - target.y) < 30 && win;
  });
  await until('its new place to be saved', () => {
    const { petPosition: p } = settings();
    return p && p.x === moved.x && p.y === moved.y;
  });
  note(`moved from ${start.x},${start.y} to ${moved.x},${moved.y}, and saved`);

  const words = await openMenu();
  const expected = ['petMenuOpen', 'petMenuMotivate', 'petMenuReset', 'petMenuHide'].map((k) => say(k));
  check(words.join() === expected.join(), `its menu has: ${words.join(' | ')}`);
  await picture('menu');
  await answerPet(say('petMenuMotivate'));
  const said = await until('something nice', bubble);
  note(`something nice: "${said.words}"`);
  check(said.whole, 'the bubble does not fit in its window');
  await until('the pet to be quiet again', async () => (await bubble()) === null, 20_000);

  await chooseInMenu('petMenuHide');
  await until('the pet to hide', async () => !(await app.petWindow()).visible);
  await until('that to be saved', () => settings().desktopPetEnabled === false);
  await toggle('deskPet', true);
  const again = await until('the pet to come back', async () => {
    const win = await app.petWindow();
    return win.visible && win;
  });
  check(again.x === moved.x && again.y === moved.y, `it came back at ${again.x},${again.y}`);
  await sleep(300);
  check((await desk.one('front')).title !== 'pop_OUT Pet', 'the pet took the keyboard when it came back');

  await chooseInMenu('petMenuReset');
  await until('the pet back in its corner', async () => {
    const win = await app.petWindow();
    return win.x === start.x && win.y === start.y;
  });
  // Away from the corner again: the step with the crash looks whether it comes back there. Not at
  // once, because the app rightly takes a move right after its own for its own.
  await sleep(800);
  await desk.all('moveTo', { hwnd: start.hwnd, ...target });
  await until('its last place to be saved', async () => {
    const [win, p] = [await app.petWindow(), settings().petPosition];
    return win.x !== start.x && p?.x === win.x && p.y === win.y;
  });
}

async function smallWindow({ note, picture }) {
  await begin('Smoke test: the small window');
  await windows.front('work');
  await app.main.press(say('winSmall'));
  const ratio = await app.main.run(() => window.devicePixelRatio);
  const size = (win) => `${Math.round(win.width / ratio)} x ${Math.round(win.height / ratio)}`;
  const small = await until('the small window, in front of the others', async () => {
    const win = await app.mainWindow();
    return win.height < 200 * ratio && win.onTop && win;
  });
  await until('a clock in the small window', async () => /^\d\d:\d\d$/.test(await pageText('#miniTime')));
  await picture('small');
  await app.main.press(say('pause'));
  await until('a pause from the small window', () => session()?.status === 'paused');
  await app.main.press(say('expand'));
  const big = await until('the big window, not in front of everything', async () => {
    const win = await app.mainWindow();
    return win.height > 500 * ratio && !win.onTop && win;
  });
  note(`small ${size(small)}, big again ${size(big)}`);
}

async function secondCopy({ note }) {
  await app.main.press(say('winClose'));
  await until('the main window to go', async () => !(await app.mainWindow()).visible);
  await sleep(500);
  check(app.running(), 'closing the window ended the app');
  check((await app.petWindow()).visible, 'the pet went away with the window');
  const at = Date.now();
  const code = await new Promise((done) => {
    const copy = spawn(EXE, [], { stdio: 'ignore' });
    const timer = setTimeout(() => (copy.kill(), done('it stayed open')), 10_000);
    copy.on('exit', (exit) => (clearTimeout(timer), done(exit)));
  });
  check(code === 0, `the second copy: ${code}`);
  await until('the first one to come back', async () => (await app.mainWindow()).visible);
  note(`the second copy ended by itself after ${Date.now() - at} ms and the first one came back`);
}

async function killed({ note }) {
  const task = 'Smoke test: a crash';
  const start = Date.now();
  await begin(task);
  await windows.front('work');
  await counting();
  await sleep(3000);
  // The running session is saved when something changes, and once a minute if nothing does.
  await app.main.press(say('pause'));
  await until('the pause to be saved', () => session()?.status === 'paused');
  await app.main.press(say('resume'));
  await windows.front('work');
  const before = await until('the session to go on', () => session()?.status === 'focus' && session());
  check(before.focusedMs >= 2500, `only ${before.focusedMs} ms were saved`);
  const family = await desk.all('family', { pid: app.pid, child: WEBVIEW });
  const open = Date.now() - start;
  await app.kill();
  const left = async () => (await Promise.all(family.map((pid) => desk.one('path', { pid })))).filter(Boolean);
  await until('its WebView2 to end too', async () => (await left()).length === 0, 15_000);
  await sleep(4000);

  const back = Date.now();
  await app.start();
  const page = await until('the session on the page', async () => (await onPage('.clock')) && pageText('#app'));
  check(page.includes(task) && page.includes(say('sessionRestored')), `after the crash the window says: ${page}`);
  await windows.front('work');
  await until('the clock to go on', async () => (await clockMoves(1200)) > 0);
  await app.main.press(say('pause'));
  const after = await until('the session to be saved', () => session()?.status === 'paused' && session());
  check(after.startedAt === before.startedAt, 'it is another session');
  const most = open + (Date.now() - back);
  check(after.focusedMs >= before.focusedMs && after.focusedMs <= most, `${after.focusedMs} ms counted, ${most} ms open`);
  note(`the session is back: ${(before.focusedMs / 1000).toFixed(1)} s saved before the crash, ${(after.focusedMs / 1000).toFixed(1)} s now; the time it was closed does not count`);
  const { petPosition: p } = settings();
  const pet = await app.petWindow();
  if (p) check(pet.x === p.x && pet.y === p.y, `the pet is at ${pet.x},${pet.y}, not where it was left (${p.x},${p.y})`);
  if (p) note('the pet is where it was left');
  await stop();
}

async function notifications({ note, look, picture }) {
  await shortestGrace();
  await toggle('deskPet', false);
  await until('the pet to hide', async () => !(await app.petWindow()).visible);
  const task = 'Smoke test: notifications';
  // On GitHub the session is of one minute, so that it also gets to its end.
  await begin(task, CI ? 1 : 25);
  await windows.front('work');
  await counting();
  const setting = CI ? await desk.one('toastSetting', { app: opts.id }).catch((e) => e.message) : 'unknown';
  if (CI) note(`Windows says notifications for pop_OUT are: ${setting}`);
  app.answers = [];
  await windows.front('youTube');
  const asked = (tag) => app.answers.find((a) => a.command === 'show_toast' && a.args.tag === tag);
  const nudge = await until('the app to ask Windows for a notification', () => asked('nudge'), 16_000);
  note(`asked Windows to show "${nudge.args.text}"; accepted: ${nudge.answer}`);

  if (!nudge.answer) {
    // Not installed, so Windows shows none. Then the pet has to come out although it is hidden.
    check(opts.exe || setting !== 'Enabled', 'Windows did not accept the notification of the installed app');
    const said = await until('the pet to come out instead', bubble);
    check(said.words === nudge.args.text && (await app.petWindow()).visible, 'the pet did not say it');
    look(`Windows showed no notification (${opts.exe ? 'it needs the installed app' : setting}): the pet came out instead, as it should`);
    await answerPet(say('itIsWork'));
    await until('the pet to hide again', async () => !(await app.petWindow()).visible);
  } else {
    await sleep(1200);
    await picture('nudge');
    check(!(await app.petWindow()).visible, 'the hidden pet came out as well');
    const kept = () => desk.all('toasts', { app: opts.id });
    const tags = await kept().catch((e) => [e.message]);
    if (tags.includes('nudge')) note('the notification is in the list of Windows');
    else look(`Windows accepted the notification, but its list has: ${tags.join(', ') || 'nothing'}`);
    await app.main.press(say('itIsWork'));
    if (tags.includes('nudge')) await until('the answered notification to go', async () => !(await kept()).includes('nudge'));
  }
  await until('YouTube to count as work', () => session()?.tempAllowed.includes('YouTube'));
  if (!CI) return;

  const goal = async () => {
    await desk.all('stir');
    return onPage('[data-k="yes"]');
  };
  await until('the goal of one minute', goal, 80_000);
  const text = await pageText('section.panel');
  check(text.includes(say('finishAsk', { task })), `the end says: ${text}`);
  const news = app.answers.filter((a) => a.args.tag === 'news');
  check(news.length > 0 && news.every((a) => a.answer === nudge.answer), `good news: ${JSON.stringify(news)}`);
  note(`good news for Windows to show: ${news.map((a) => `"${a.args.text}"`).join(', ')}`);
  await picture('goal');
  await app.main.press(say('finishYes'));
  const today = await until('the diary', () => saved('state.json')?.history?.at(-1));
  check(today.sessionsCompleted >= 1 && today.focusedMs >= 60_000, `the diary has ${JSON.stringify(today)}`);
}

async function quitAndSignIn({ note }) {
  const task = 'Smoke test: quitting';
  await begin(task);
  await toggle('trayLabel', false);
  await until('that to be saved', () => settings().minimizeToTray === false);
  const at = Date.now();
  await app.main.press(say('winClose'));
  await until('the app to end', () => !app.running(), 8000);
  check(app.exitCode === 0, `it ended with ${app.exitCode}`);
  check(session()?.task === task, 'it did not save the session before it ended');
  note(`closed with its session saved in ${Date.now() - at} ms`);

  // What Windows runs at sign-in: the same program with one more word.
  await app.start(['--autostart']);
  await sleep(700);
  check(!(await app.mainWindow()).visible, 'started with Windows, its window came to the front');
  check((await app.petWindow()).visible, 'started with Windows, the pet is not there');
  check(await onPage('.clock'), 'the session did not come back');
  note('started as at sign-in: only the pet, and the session is back');
  await toggle('trayLabel', true);
  await until('that to be saved', () => settings().minimizeToTray === true);
}

async function signInSwitch({ note }) {
  await toggle('autostart', true);
  const value = await until('the registry value', runValue);
  check(value.toLowerCase() === `"${EXE}" --autostart`.toLowerCase(), `Windows would run: ${value}`);
  note(`on: ${value}`);
  await toggle('autostart', false);
  await until('the registry value to go', async () => (await runValue()) === null);
  note('off: the value is gone');
}

// ---------- Only on GitHub: the network block and the uninstaller ----------

const firewall = async () => (await run('netsh', ['advfirewall', 'firewall', 'show', 'rule', 'name=all'], { maxBuffer: 1 << 28 })).stdout;
const lookUp = (name) => dns.lookup(name).then((x) => x.address, (e) => e.code);
const connect = (host) =>
  new Promise((done) => {
    const socket = net.connect({ host, port: 443, timeout: 4000 });
    const end = (word) => () => (socket.destroy(), done(word));
    socket.on('connect', end('open')).on('timeout', end('no answer'));
    socket.on('error', (e) => done(e.code));
  });
/** What the block leaves around when it is not clean. */
const blockFiles = () =>
  [
    ...['hosts.pop_out.bak', 'hosts.pop_out.tmp'].map((f) => path.join(path.dirname(HOSTS), f)),
    ...['shield_receipt.json', 'shield_receipt.json.tmp', 'shield_pending_plan.json'].map((f) => path.join(DATA, f)),
  ].filter(exists);

const network = {
  /** The hosts file as we found it, and with the odd lines we add: other letters, tabs, two line endings. */
  original: null,
  hosts: null,
  rules: '',
  async prepare() {
    if (this.hosts) return;
    this.original = readHosts();
    const ours = '\r\n# caf\xe9, for the pop_OUT test\r\n127.0.0.1\tpop-out-smoke.test \n\r\n';
    this.hosts = Buffer.concat([this.original, Buffer.from(ours, 'latin1')]);
    fs.writeFileSync(HOSTS, this.hosts);
    this.rules = await firewall();
    check(!this.rules.includes('pop_OUT_Shield'), 'there was a rule of pop_OUT before the block');
  },
  async on() {
    await until('the block in the hosts file', () => readHosts().includes(BLOCK_END), 30_000);
    await until('the receipt of the block', () => saved('shield_receipt.json')?.ruleNames?.length === 1, 30_000);
    await until('the window to finish with it', async () => !(await pageText('#strips')).includes(say('shieldApplying')), 30_000);
  },
  async isGone(what) {
    await until(`the hosts file to be as before ${what}`, () => readHosts().equals(this.hosts), 30_000);
    await until(`no files of the block ${what}`, () => blockFiles().length === 0);
    const [before, now] = [this.rules, await firewall()].map((text) => text.split(/\r?\n/));
    const changes = [...before.filter((l) => !now.includes(l)).map((l) => `- ${l}`), ...now.filter((l) => !before.includes(l)).map((l) => `+ ${l}`)];
    check(changes.length === 0 && before.length === now.length, `the firewall is not as it was ${what}: ${changes.slice(0, 12).join(' / ')}`);
  },
  restore() {
    if (this.original) fs.writeFileSync(HOSTS, this.original);
  },
};

async function networkBlock({ note, picture }) {
  await network.prepare();
  const before = { site: await lookUp('www.youtube.com'), address: await connect(BLOCKED_IP) };

  await go('navPresets');
  await app.main.press(say('listAdd'), say('listBad'));
  await type('dialog[open] input', BLOCKED_IP);
  await app.main.press(say('addAddress', { address: BLOCKED_IP }));
  await app.main.press(say('close'));
  await blockMode('strict');
  check(settings().presets[0].blockedIps.includes(BLOCKED_IP), 'the address was not saved in the profile');

  await begin('Smoke test: the network block');
  await windows.front('work');
  await network.on();
  const now = readHosts();
  check(now.subarray(0, network.hosts.length).equals(network.hosts), 'the other lines of the hosts file changed');
  const lines = now.subarray(network.hosts.length).toString('latin1').trim().split(/\r?\n/);
  check(lines[0] === BLOCK_START && lines.at(-1) === BLOCK_END, `the block is: ${lines.join(' / ')}`);
  check(lines.includes('0.0.0.0 www.youtube.com') && lines.includes(':: www.youtube.com'), 'YouTube is not blocked');
  check(lines.slice(1, -1).every((l) => /^(0\.0\.0\.0|::) [a-z0-9.-]+$/.test(l)), `an odd line: ${lines.join(' / ')}`);
  const { stdout: rule } = await run('netsh', ['advfirewall', 'firewall', 'show', 'rule', 'name=pop_OUT_Shield_IPs_0']);
  for (const part of [/Enabled:\s+Yes/, /Direction:\s+Out/, /RemoteIP:\s+9\.9\.9\.9\/32/, /Action:\s+Block/]) {
    check(part.test(rule), `the firewall rule has no ${part}: ${rule}`);
  }
  const during = { site: await lookUp('www.youtube.com'), address: await connect(BLOCKED_IP) };
  note(`www.youtube.com: ${before.site} before, ${during.site} during. ${BLOCKED_IP}: ${before.address} before, ${during.address} during`);
  await until('www.youtube.com to have no address', async () => ['0.0.0.0', '::'].includes(await lookUp('www.youtube.com')));
  check(during.address !== 'open', `${BLOCKED_IP} still answers`);
  note(`${lines.length - 2} lines in the hosts file and one firewall rule`);
  await go('navSettings');
  await picture('on');

  // With the block, a distraction is also put away at once.
  await windows.front('youTube');
  await windows.minimized('youTube');
  note('YouTube was put away as soon as it came to the front');

  await stop();
  await network.isGone('after the session');
  const after = { site: await lookUp('www.youtube.com'), address: await connect(BLOCKED_IP) };
  note(`after: www.youtube.com ${after.site}, ${BLOCKED_IP} ${after.address}; hosts and firewall are byte for byte as before`);
  await until('www.youtube.com to have its address back', async () => !['0.0.0.0', '::'].includes(await lookUp('www.youtube.com')));
  if (before.address === 'open') check(after.address === 'open', `${BLOCKED_IP} is still blocked`);
}

async function uninstall({ note, look }) {
  await network.prepare();
  await toggle('autostart', true);
  await until('the registry value', runValue);
  await blockMode('strict');
  await begin('Smoke test: killed with the block on');
  await windows.front('work');
  if (settings().presets[0].blockedIps.length) await network.on();
  else await until('the block in the hosts file', () => readHosts().includes(BLOCK_END), 30_000);
  await app.kill();
  await sleep(1000);
  check(readHosts().includes(BLOCK_START), 'the block went away by itself, so there is nothing to test');
  note('the app was killed with the block on, and the block stayed');

  const at = Date.now();
  await run(path.join(INSTALLED, 'uninstall.exe'), ['/S'], { timeout: 60_000 });
  // The uninstaller goes on from a copy of itself after the first one ends.
  await until('the folder of the app to go', () => !exists(INSTALLED), 60_000);
  note(`uninstalled in ${Date.now() - at} ms`);
  await network.isGone('after uninstalling');
  note('the uninstaller removed the block: hosts and firewall are as before');
  check(shortcuts().length === 0, `shortcuts left: ${shortcuts()}`);
  check((await runValue()) === null, 'Windows would still try to start it');
  const key = 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\pop_OUT';
  check(!(await run('reg', ['query', key]).then(() => true, () => false)), 'it is still in the list of installed apps');
  const mine = exists(DATA) ? fs.readdirSync(DATA) : [];
  check(mine.every((f) => ['state.json', 'state.json.bak', 'session.json'].includes(f)), `left in ${DATA}: ${mine}`);
  look(`the person's data stays: ${mine.join(', ') || 'nothing'} in %APPDATA%\\${opts.id}, and ${exists(LOCAL_DATA) ? fs.readdirSync(LOCAL_DATA).join(', ') : 'nothing'} in %LOCALAPPDATA%\\${opts.id}`);
}

async function internet({ note }) {
  check(sockets.looks > 0, 'nobody looked');
  const all = new Map(sockets.seen);
  let witness = CI ? 'the log of Windows' : '';
  if (CI) {
    const more = await audited().catch((e) => void (witness = `nothing from the log of Windows (${e.message})`));
    for (const [line, one] of more ?? []) all.set(`${line} (from the log of Windows)`, one);
  }
  note(`${sockets.looks} looks at the open sockets of ${sockets.owners.size} processes${witness && `, and ${witness}`}`);
  const own = [...all].filter(([, s]) => s.owner === 'the app').map(([line]) => line);
  const out = [...all].filter(([, s]) => s.owner !== 'the app' && !(isLocal(s.here ?? '') && isLocal(s.there ?? ''))).map(([line, s]) => (s.after === undefined ? line : `${line} (${s.after} s after it started)`));
  if (out.length && CI) {
    const { stdout } = await run('powershell.exe', ['-NoProfile', '-Command', 'Get-DnsClientCache | Where-Object Data | ForEach-Object { "$($_.Entry) $($_.Data)" }']).catch(() => ({ stdout: '' }));
    const names = stdout.split(/\r?\n/).filter((l) => out.some((o) => o.includes(l.split(' ')[1])));
    note(`names behind those addresses: ${names.join(', ') || 'unknown'}`);
  }
  check(own.length === 0, `the app's own process opened: ${own.join(' / ')}`);
  note("the app's own process never opened a socket");
  check(out.length === 0, `WebView2, not our code, opened: ${out.join(' / ')}`);
  note('WebView2 opened nothing but the port of this test');
}

// ---------- The run ----------

const FILES = ['state.json', 'state.json.bak', 'session.json'];
/** The test build's own saved files, put aside so that the first start is a first start. */
const aside = new Map();

async function cleanUp() {
  clearInterval(sockets.timer);
  network.restore();
  if (desk.child && desk.child.exitCode === null) {
    await app.kill().catch((e) => log(`could not end the app: ${e.message}`));
    await windows.close();
    desk.child.stdin.end();
  }
  if (!CI) {
    for (const file of FILES) fs.rmSync(path.join(DATA, file), { force: true });
    for (const [file, bytes] of aside) fs.writeFileSync(path.join(DATA, file), bytes);
  }
  await sleep(500);
  fs.rmSync(WORK, { recursive: true, force: true, maxRetries: 5, retryDelay: 300 });
}

function report() {
  const failed = results.filter((r) => !r.ok);
  const cell = (text) => text.replaceAll('|', '\\|').replaceAll('\n', ' ');
  const table = [
    '| | Step | Seconds | What was seen |',
    '| --- | --- | --- | --- |',
    ...results.map((r) => {
      const words = [r.why && `**${r.why}**`, ...r.look.map((l) => `👀 ${l}`), ...r.facts].filter(Boolean);
      return `| ${r.ok ? '✅' : '❌'} | ${cell(r.title)} | ${r.seconds} | ${cell(words.join('<br>'))} |`;
    }),
  ].join('\n');
  fs.writeFileSync(path.join(OUT, 'report.md'), `${table}\n`);
  if (process.env.GITHUB_STEP_SUMMARY) fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, `## pop_OUT for Windows, really used\n\n${table}\n`);
  if (CI) {
    for (const r of failed) console.log(`::error title=${r.title}::${r.why.replaceAll('\n', ' ')}`);
    for (const r of results) for (const l of r.look) console.log(`::warning title=${r.title}::${l.replaceAll('\n', ' ')}`);
  }
  log(`${results.length - failed.length} of ${results.length} steps passed. Pictures and log: ${OUT}`);
  return failed.length === 0 && results.length > 0;
}

const reason = await whyNot();
if (reason) {
  console.error(`Not here: ${reason}.`);
  fs.rmSync(WORK, { recursive: true, force: true });
  process.exit(2);
}

const wholeRun = setTimeout(
  async () => {
    log('the whole test took too long');
    await cleanUp().catch(() => {});
    report();
    process.exit(3);
  },
  (CI ? 11 : 6) * 60_000,
);

let passed = false;
fs.mkdirSync(OUT, { recursive: true });
try {
  log(`pop_OUT ${opts.exe ? EXE : `from ${opts.installer}`}, identifier ${opts.id}`);
  await desk.start();
  if (CI) await auditOn().catch((e) => log(`Windows will not write down the connections: ${e.message}`));
  else {
    for (const file of FILES.filter((f) => exists(path.join(DATA, f)))) {
      aside.set(file, fs.readFileSync(path.join(DATA, file)));
      fs.rmSync(path.join(DATA, file));
    }
  }
  sockets.watch();
  await windows.openWork();
  await windows.openYouTube();

  const real = !opts.exe;
  if (real) await step('install', 'Installs without asking anything', install, { limit: 150, needsApp: false });
  await step('start', 'The window opens for somebody new, with no errors', firstStart, { needsApp: false });
  await step('session', 'A session: the pet, the pause, the end and the diary', firstSession);
  await step('detour', 'A detour: the pet asks, and its buttons do what they say', distraction, { limit: 120 });
  if (CI) await step('away', 'A distraction is minimized at once, as the app comes', putAway);
  await step('pet', 'The pet: moving it, its menu, hiding it', petMenu);
  await step('small', 'The small window', smallWindow);
  await step('tray', 'Next to the clock, and a second copy', secondCopy);
  await step('crash', 'Killed in the middle of a session', killed);
  await step('toast', 'Windows notifications while the pet is hidden', notifications, { limit: 180 });
  await step('quit', 'Quitting, and starting as at sign-in', quitAndSignIn);
  if (real) {
    await step('sign-in', 'Start with Windows, on and off', signInSwitch);
    await step('block', 'The network block, for one session', networkBlock, { limit: 150 });
    await step('uninstall', 'Killed with the block on, then uninstalled', uninstall, { limit: 150 });
  }
  await step('internet', 'Nothing goes to the internet', internet, { needsApp: false });
} catch (e) {
  log(`stopped: ${e.stack}`);
  results.push({ title: 'The test itself', ok: false, why: e.message, facts: [], look: [], seconds: 0 });
} finally {
  clearTimeout(wholeRun);
  await cleanUp().catch((e) => log(`cleaning up: ${e.message}`));
  passed = report();
}
process.exit(passed ? 0 : 1);
