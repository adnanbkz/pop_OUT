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
// (otherwise the app rightly stops the clock when nobody touches the computer). The titles of that
// person's windows are never written down, and the files a test build had saved come back at the end,
// or at the next run if this one is killed.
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
import { readNetLog, readWindowsLog, socketOwner } from './witnesses.mjs';

const REAL_ID = 'io.github.adnanbkz.popout';
const RUN_KEY = 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Run';
const HOSTS = path.join(process.env.SystemRoot ?? 'C:\\Windows', 'System32', 'drivers', 'etc', 'hosts');
const BLOCK_START = '# >>> pop_OUT Focus Shield START (auto-cleaned)';
const BLOCK_END = '# <<< pop_OUT Focus Shield END';
/** Public addresses nothing on the machine needs (two DNS services), for the firewall rule: the first that answers. */
const ADDRESSES = ['9.9.9.9', '1.1.1.1'];
/** GitHub's own machine, thrown away after the run. Anything else, or not knowing, counts as somebody's computer. */
const CI = process.env.GITHUB_ACTIONS === 'true' && process.env.RUNNER_ENVIRONMENT === 'github-hosted';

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
/** Where WebView2 keeps its things. Here a new folder of ours, with the app's name so it knows it as its own; on GitHub the app's own, new because nothing was installed. */
const BROWSER_DATA = CI ? LOCAL_DATA : path.join(WORK, 'webview', opts.id);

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

/** Fails the step and ends the run: nothing after it could work, and it would only hide the reason. */
class Stop extends Error {}

/** Goes up when a step runs out of time, so that whatever it was still waiting for gives up too. */
let turn = 0;

/** What a failed call says, with its reason: "fetch failed" alone says nothing. */
const why = (e) => [e.message, e.cause?.message || e.cause?.code].filter(Boolean).join(': ');

/** Why the run ended before its last step, if it did. */
let stopped = '';
/** Ends the run from outside its steps. The one that is running fails, and the rest goes on as after any Stop. */
let giveUp;
const halted = new Promise((_, fail) => {
  giveUp = (reason) => {
    stopped ||= reason;
    turn++;
    fail(new Stop(reason));
  };
});
halted.catch(() => {});

async function until(what, test, ms = 5000) {
  const end = Date.now() + ms;
  const mine = turn;
  for (;;) {
    if (turn !== mine) throw new Error(`gave up waiting for: ${what}`);
    let trouble = '';
    const value = await Promise.resolve()
      .then(test)
      .catch((e) => {
        if (e instanceof Stop) throw e;
        trouble = ` (${why(e)})`;
      });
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
/** Whether this person has the place in the registry where that is written. */
const hasRunKey = () => run('reg', ['query', RUN_KEY]).then(() => true, () => false);

async function whyNot() {
  if (process.platform !== 'win32') return 'this test is for Windows';
  if (!opts.exe && !CI) {
    return 'installing, uninstalling and blocking the network only run on GitHub\'s own machines (RUNNER_ENVIRONMENT=github-hosted). Use --exe here';
  }
  if (!opts.exe && !(opts.installer && exists(opts.installer))) return `there is no installer at ${opts.installer}`;
  if (!opts.exe) {
    const there = [DATA, LOCAL_DATA, INSTALLED].filter(exists);
    if (await runValue()) there.push('its start with Windows');
    if (readHosts().includes(BLOCK_START)) there.push('its network block');
    return there.length ? `pop_OUT was already on this machine (${there.join(', ')}), and this test ends by uninstalling it` : null;
  }
  if (!exists(EXE)) return `there is no app at ${EXE}`;
  if (CI) return null;
  if (!opts.id.startsWith(`${REAL_ID}.`) || !fs.readFileSync(EXE).includes(opts.id)) {
    return `--id must be the identifier of a test build (${REAL_ID}.something) and that .exe must carry it: the real one would use this person's own data`;
  }
  // The app writes this value again when it starts, with its own path: it would break the real one's.
  if (await runValue()) return 'pop_OUT starts with Windows here, and a test build would change that';
  if (readHosts().includes(BLOCK_START)) return 'a network block is on, and the app would try to remove it';
  const { stdout } = await run('tasklist', ['/FI', `IMAGENAME eq ${path.basename(EXE)}`, '/FO', 'CSV', '/NH']);
  if (stdout.includes(path.basename(EXE))) return 'pop_OUT (or a test build) is already open. If a run of this test was killed, close it and try again';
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
  [StructLayout(LayoutKind.Sequential)] public struct Spot { public int X, Y; }
  [DllImport("user32.dll")] static extern IntPtr WindowFromPoint(Spot p);
  [DllImport("user32.dll")] static extern IntPtr GetAncestor(IntPtr h, uint what);
  [DllImport("user32.dll")] static extern bool SetWindowPos(IntPtr h, IntPtr after, int x, int y, int w, int t, uint flags);
  [DllImport("user32.dll")] static extern IntPtr SetThreadDpiAwarenessContext(IntPtr c);
  [DllImport("user32.dll")] static extern void mouse_event(uint flags, int x, int y, uint data, IntPtr extra);
  [DllImport("kernel32.dll")] static extern IntPtr CreateToolhelp32Snapshot(uint what, uint pid);
  [DllImport("kernel32.dll", CharSet = CharSet.Unicode)] static extern bool Process32FirstW(IntPtr s, ref Entry e);
  [DllImport("kernel32.dll", CharSet = CharSet.Unicode)] static extern bool Process32NextW(IntPtr s, ref Entry e);
  [DllImport("kernel32.dll")] static extern bool CloseHandle(IntPtr h);
  [DllImport("user32.dll")] static extern bool ClientToScreen(IntPtr h, ref Spot p);
  /// pageX and pageY: where what is inside starts, without the frame that Windows puts around it.
  public class Win { public long hwnd; public uint pid; public string title, program; public bool visible, minimized, onTop; public int x, y, width, height, pageX, pageY; }

  /// Real pixels, also on a screen at 125 %.
  public static void RealPixels() { SetThreadDpiAwarenessContext(new IntPtr(-4)); }
  static Win Look(IntPtr h) {
    Win w = new Win(); Rect r; StringBuilder s = new StringBuilder(300);
    GetWindowThreadProcessId(h, out w.pid); GetWindowText(h, s, 300); GetWindowRect(h, out r);
    w.hwnd = h.ToInt64(); w.title = s.ToString(); w.visible = IsWindowVisible(h); w.minimized = IsIconic(h);
    w.onTop = (GetWindowLong(h, -20) & 8) != 0; w.x = r.Left; w.y = r.Top; w.width = r.Right - r.Left; w.height = r.Bottom - r.Top;
    Spot p = new Spot(); ClientToScreen(h, ref p); w.pageX = p.X; w.pageY = p.Y;
    return w; }
  delegate void Told(IntPtr hook, uint what, IntPtr h, int part, int child, uint thread, uint at);
  [StructLayout(LayoutKind.Sequential)] struct Post { public IntPtr H; public uint What; public IntPtr W, L; public uint At; public Spot P; }
  [DllImport("user32.dll")] static extern IntPtr SetWinEventHook(uint from, uint to, IntPtr m, Told f, uint pid, uint thread, uint how);
  [DllImport("user32.dll")] static extern int GetMessage(out Post p, IntPtr h, uint from, uint to);
  [DllImport("user32.dll")] static extern IntPtr DispatchMessage(ref Post p);
  public class News { public string at, what; public long hwnd, front; }
  static readonly Queue<News> heard = new Queue<News>(); static Told ear;
  /// A witness of what Windows tells every program: a window in front, one that goes down to the taskbar or comes up.
  public static void Listen() {
    System.Threading.ManualResetEvent ready = new System.Threading.ManualResetEvent(false); bool listens = false;
    ear = delegate (IntPtr hook, uint what, IntPtr h, int part, int child, uint thread, uint at) {
      if (part != 0) return;
      News n = new News(); n.at = DateTime.UtcNow.ToString("ss.fff"); n.hwnd = h.ToInt64(); n.front = GetForegroundWindow().ToInt64();
      n.what = what == 3 ? "in front" : what == 0x16 ? "down" : "up";
      lock (heard) { heard.Enqueue(n); if (heard.Count > 12) heard.Dequeue(); } };
    System.Threading.Thread t = new System.Threading.Thread(delegate () {
      IntPtr front = SetWinEventHook(3, 3, IntPtr.Zero, ear, 0, 0, 0), bar = SetWinEventHook(0x16, 0x17, IntPtr.Zero, ear, 0, 0, 0);
      listens = front != IntPtr.Zero && bar != IntPtr.Zero; ready.Set();
      Post p; while (GetMessage(out p, IntPtr.Zero, 0, 0) > 0) DispatchMessage(ref p); });
    t.IsBackground = true; t.Start(); ready.WaitOne();
    if (!listens) throw new InvalidOperationException("Windows gave no ear to the witness"); }
  public static News[] Heard() { lock (heard) return heard.ToArray(); }
  static Win Named(Win w) {
    try { w.program = System.Diagnostics.Process.GetProcessById((int)w.pid).ProcessName; } catch { w.program = "a program that ended"; }
    return w; }
  public static Win Front() { return Named(Look(GetForegroundWindow())); }
  /// The window that a click there would land on.
  public static Win Under(int x, int y) {
    Spot p = new Spot(); p.X = x; p.Y = y;
    return Named(Look(GetAncestor(WindowFromPoint(p), 2))); }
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
  [DllImport("user32.dll")] static extern IntPtr SendMessage(IntPtr h, uint what, IntPtr w, IntPtr l);
  /// What a click on its button in the taskbar tells a window: go down there, or come back.
  public static void Taskbar(long hwnd, bool down) { SendMessage(new IntPtr(hwnd), 0x112, new IntPtr(down ? 0xF020 : 0xF120), IntPtr.Zero); }
  [DllImport("user32.dll")] static extern void SwitchToThisWindow(IntPtr h, bool asWithTheKeyboard);
  /// Up from the taskbar, once, after some time down there. ToFront insists, and would fight with an app that
  /// puts the window away.
  public static void ComeUp(long hwnd) {
    IntPtr h = new IntPtr(hwnd);
    ShowWindow(h, 6); System.Threading.Thread.Sleep(600);
    SwitchToThisWindow(h, true); }
  /// What a press with the mouse does before anything else: the window that was pressed comes to the front.
  public static bool Pressed(long hwnd) {
    IntPtr h = new IntPtr(hwnd);
    Stir(); SetForegroundWindow(h);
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
  [DllImport("shell32.dll")] static extern int SHQueryUserNotificationState(out int state);
  /// What the app asks before it disturbs: 5 is "go on", 6 the quiet first hour of a new person.
  public static int Mood() { int state; return SHQueryUserNotificationState(out state) < 0 ? -1 : state; }
}
'@
$do = @{
  front = { [Desk]::Front() }
  heard = { [Desk]::Heard() }
  under = { param($q) [Desk]::Under($q.x, $q.y) }
  comeUp = { param($q) [Desk]::ComeUp([long]$q.hwnd) }
  pressed = { param($q) [Desk]::Pressed([long]$q.hwnd) }
  windows = { param($q) [Desk]::Windows([uint32[]]@($q.pids)) }
  family = { param($q) [Desk]::Family([uint32]$q.pid, $q.child) }
  toFront = { param($q) [Desk]::ToFront([long]$q.hwnd) }
  bounce = { param($q) [Desk]::Bounce([long]$q.hwnd) }
  moveTo = { param($q) [Desk]::MoveTo([long]$q.hwnd, $q.x, $q.y) }
  taskbar = { param($q) [Desk]::Taskbar([long]$q.hwnd, $q.down) }
  stir = { [Desk]::Stir() }
  mood = { [Desk]::Mood() }
  children = { param($q) Get-CimInstance Win32_Process -Filter "ParentProcessId=$($q.pid) and Name='$($q.child)'" | ForEach-Object {
      @{ pid = $_.ProcessId; file = $_.ExecutablePath } } }
  path = { param($q) (Get-Process -Id $q.pid -ErrorAction SilentlyContinue).Path }
  who = { param($q) Get-CimInstance Win32_Process -Filter "ProcessId=$($q.pid)" | ForEach-Object {
      @{ file = $_.ExecutablePath; options = $_.CommandLine } } }
  browserOptions = { param($q) (Get-CimInstance Win32_Process -Filter "ParentProcessId=$($q.pid) and Name='$($q.child)'").CommandLine }
  usage = { param($q) Get-Process -Id @($q.pids) -ErrorAction SilentlyContinue | ForEach-Object {
      @{ pid = $_.Id; cpuMs = $_.TotalProcessorTime.TotalMilliseconds; bytes = $_.PrivateMemorySize64 } } }
}
#MORE#
[Desk]::RealPixels()
[Desk]::Listen()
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
  $down, $up = switch ($q.button) { right { 8, 16 } middle { 32, 64 } default { 2, 4 } }
  [void][Real.Mouse]::SetCursorPos($q.x, $q.y); Start-Sleep -Milliseconds 120
  [Real.Mouse]::mouse_event(1, 1, 0, 0, [IntPtr]::Zero); Start-Sleep -Milliseconds 60
  $under = [Desk]::Under($q.x, $q.y); $before = [Desk]::Front()
  [Real.Mouse]::mouse_event($down, 0, 0, 0, [IntPtr]::Zero); Start-Sleep -Milliseconds 90
  $held = [Desk]::Front()
  if ($null -ne $q.toX) {
    foreach ($i in 1..20) {
      [void][Real.Mouse]::SetCursorPos($q.x + ($q.toX - $q.x) * $i / 20, $q.y + ($q.toY - $q.y) * $i / 20)
      Start-Sleep -Milliseconds 30
    }
  }
  [Real.Mouse]::mouse_event($up, 0, 0, 0, [IntPtr]::Zero)
  if ($q.twice) {
    Start-Sleep -Milliseconds 90; [Real.Mouse]::mouse_event($down, 0, 0, 0, [IntPtr]::Zero)
    Start-Sleep -Milliseconds 60; [Real.Mouse]::mouse_event($up, 0, 0, 0, [IntPtr]::Zero)
  }
  @{ under = $under; before = $before; held = $held } }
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
  # Asked in this way because .Setting alone stays empty, with no reason, when Windows does not know the app.
  $says = try { "$([Windows.UI.Notifications.ToastNotifier].GetProperty('Setting').GetValue([Windows.UI.Notifications.ToastNotificationManager]::CreateToastNotifier($q.app)))" }
    catch { "unknown, $($_.Exception.InnerException.Message)" }
  $services = Get-Service WpnService, WpnUserService* -ErrorAction SilentlyContinue | ForEach-Object { "$($_.Name) $($_.Status)" }
  "$says ($((Get-CimInstance Win32_OperatingSystem).Caption); $($services -join ', '))" }`;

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
  /** The middle of something somebody could press now, or words that say why not. block: where to scroll it to. */
  const middle = (el, text, block = 'center') => {
    el.scrollIntoView({ block, inline: 'center' });
    const r = el.getBoundingClientRect();
    const [x, y] = [r.x + r.width / 2, r.y + r.height / 2];
    const hit = document.elementFromPoint(x, y);
    if (!el.contains(hit)) return { problem: '"' + text + '" is under ' + (hit?.outerHTML.slice(0, 80) ?? 'nothing: it is off the window') };
    return { el, x, y };
  };
  const switchOf = (title) => row(title)?.querySelector('.switch');
  const reach = (text, inside, block) => {
    const box = inside ? (row(inside) ?? part(inside)) : (document.querySelector('dialog[open]') ?? document);
    if (!box) return { problem: 'there is no "' + inside + '" on the page' };
    const el = buttons(box).find((b) => nameOf(b) === text);
    if (!el) return { problem: 'no button "' + text + '", only: ' + buttons(box).map(nameOf).join(' | ') };
    if (el.disabled) return { problem: '"' + text + '" is off' };
    return middle(el, text, block);
  };`;

/**
 * What the pages ask their own Rust side, for the log of a step that fails: these calls, with words that
 * can be written down, and with their answer if it says something. The others only by name.
 */
const TOLD = {
  overlay_action: ({ action }) => action,
  dismiss_overlay_bubble: ({ showId }) => `${showId}`,
  show_toast: ({ tag }) => tag,
  set_autostart: ({ enabled }) => `${enabled}`,
  enforce_window_shield: ({ expectedProcess }) => expectedProcess,
  return_to_work: () => '',
  is_user_busy: () => '',
  apply_os_shield: () => '',
  clear_os_shield: () => '',
};
const ANSWERS = ['show_toast', 'set_autostart', 'enforce_window_shield', 'return_to_work', 'is_user_busy', 'apply_os_shield', 'clear_os_shield'];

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

  /** `ms`: how long the page may take to answer. One that has just crashed never does. */
  static async open(name, url, ms) {
    const socket = new WebSocket(url);
    await new Promise((done, fail) => {
      socket.onopen = done;
      socket.onerror = () => fail(new Error(`DevTools did not let us in (${name})`));
    });
    const page = new Page(name, socket);
    // Both also tell what was written before we came.
    try {
      for (const part of ['Runtime', 'Log', 'Network']) await page.send(`${part}.enable`, {}, ms);
    } catch (e) {
      socket.close();
      throw e;
    }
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
    } else if (method === 'Inspector.targetCrashed') {
      this.crashed = true;
    } else if (method === 'Runtime.exceptionThrown') {
      const { exceptionDetails: e } = params;
      // Rust refuses a call with plain words, which are in "value"; an Error of the page is in "description".
      const where = e.stackTrace?.callFrames?.[0];
      const what = e.exception?.description ?? `${e.text} ${JSON.stringify(e.exception?.value) ?? ''}`;
      app.errors.push(`${this.name}: ${what}${where ? ` (${where.functionName} ${where.url}:${where.lineNumber + 1})` : ''}`);
    } else if (method === 'Runtime.consoleAPICalled' && ['error', 'assert', 'warning'].includes(params.type)) {
      app.errors.push(`${this.name}: ${params.args.map((a) => a.value ?? a.description).join(' ')}`);
    } else if (method === 'Log.entryAdded' && ['error', 'warning'].includes(params.entry.level)) {
      app.errors.push(`${this.name}: ${params.entry.source}: ${params.entry.text} ${params.entry.url ?? ''}`);
    } else if (method === 'Network.requestWillBeSent') {
      // What the page asks its own Rust side, for example "show_toast".
      const command = /^http:\/\/ipc\.localhost\/([\w%]+)$/.exec(params.request.url)?.[1];
      if (command && params.request.method === 'POST') {
        const args = TOLD[command] ? JSON.parse(params.request.postData ?? '{}') : {};
        const call = { at: Date.now(), page: this.name, command: decodeURIComponent(command), args };
        app.calls.push(call);
        if (ANSWERS.includes(command)) this.asked.set(params.requestId, call);
      }
    } else if (method === 'Network.loadingFinished' && this.asked.has(params.requestId)) {
      const call = this.asked.get(params.requestId);
      this.send('Network.getResponseBody', { requestId: params.requestId })
        .then(({ body }) => (call.answer = JSON.parse(body)))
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

  /**
   * Presses the button with those words. `inside`: the title of the row or box it is in. The page does it
   * itself, with no mouse, so it works with the window behind another one; whoever calls this looks at what
   * came of it. For the presses made as a person does, see pressMain and answerPet.
   */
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

/**
 * How the test gets into WebView2. It adds what is in an environment variable to the app's own options,
 * but not in a program that runs as administrator, as everything does on GitHub's machine: there only a
 * policy of the whole computer counts. Neither is in the app that people install.
 * https://learn.microsoft.com/en-us/microsoft-edge/webview2/concepts/security (elevated host apps)
 */
const policy = {
  key: 'HKLM\\SOFTWARE\\Policies\\Microsoft\\Edge\\WebView2\\AdditionalBrowserArguments',
  async set(options) {
    if (!CI) return;
    await run('reg', ['add', this.key, '/v', path.basename(EXE), '/t', 'REG_SZ', '/d', options, '/f']);
    this.on = true;
    const { stdout } = await run('reg', ['query', this.key, '/v', path.basename(EXE)]);
    check(stdout.includes(options), `the policy for WebView2 was not written as it should: ${stdout.trim()}`);
  },
  async remove() {
    if (this.on) await run('reg', ['delete', this.key, '/v', path.basename(EXE), '/f']);
    this.on = false;
  },
};

/** A port of this computer that nobody uses, and that fetch accepts: it refuses some, like 10080. */
async function freePort() {
  for (;;) {
    const port = await new Promise((done) => {
      const server = net.createServer().listen(0, '127.0.0.1', () => {
        const { port } = server.address();
        server.close(() => done(port));
      });
    });
    const refused = await fetch(`http://127.0.0.1:${port}/`).then(() => '', (e) => e.cause?.message);
    if (refused !== 'bad port') return port;
  }
}

/** With its five pages to choose from, or as the small window. */
const MAIN_IS_DRAWN = () => document.querySelectorAll('button.tab').length === 5 || Boolean(document.querySelector('#miniTime'));
const PET_IS_DRAWN = () => Boolean(document.getElementById('pet')?.style.backgroundImage);

const app = {
  child: null,
  pid: 0,
  port: 0,
  /** Every start: its DevTools port, the browser's own log of the network, when, and until when. */
  starts: [],
  /** The processes of the last start. */
  family: [],
  /** Whether a window that is not of this test was in front during a session (see shy). */
  stranger: false,
  since: 0,
  exitCode: null,
  main: null,
  pet: null,
  lang: 'en',
  /** Everything the two pages complained about, in every start. */
  errors: [],
  /** What the pages asked Rust, in every start, and what it answered (see TOLD). */
  calls: [],
  /** The first of those calls since a moment. */
  called: (command, since, test = () => true) => app.calls.find((c) => c.command === command && c.at >= since && test(c)),
  /** The last ones, in words, with the seconds of the log. */
  trail: () =>
    app.calls.slice(-16).map(({ at, page, command, args, answer }) => {
      const result = answer === undefined ? '' : ` = ${JSON.stringify(answer).slice(0, 160)}`;
      return `${((at - began) / 1000).toFixed(2)} ${page} ${command}${TOLD[command] ? `(${TOLD[command](args)})` : ''}${result}`;
    }).join(', '),

  running: () => app.pid !== 0 && app.exitCode === null,

  /** Starts it and waits until both pages are drawn. Returns how long that took. */
  async start(args = []) {
    if (stopped) throw new Stop(stopped);
    app.port = await freePort();
    await app.browserGone();
    const netLog = path.join(CI ? OUT : WORK, `network-of-start-${app.starts.length + 1}.json`);
    const options = `--remote-debugging-port=${app.port} --log-net-log=${/\s/.test(netLog) ? `"${netLog}"` : netLog}`;
    await policy.set(options).catch((e) => {
      throw new Stop(`no way into the app's pages: ${e.message}`);
    });
    const env = { ...process.env, WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS: options };
    if (!CI) env.WEBVIEW2_USER_DATA_FOLDER = BROWSER_DATA;
    const start = { port: app.port, netLog, newFolder: !exists(BROWSER_DATA), at: Date.now(), ended: 0 };
    const { at } = start;
    app.starts.push(start);
    app.exitCode = null;
    app.since = at;
    const child = spawn(EXE, args, { env, stdio: 'ignore' });
    child.on('error', (e) => log(`the app did not start: ${e.message}`));
    app.child = child;
    app.pid = child.pid ?? 0;
    child.on('exit', (code, signal) => {
      start.ended = Date.now();
      if (app.pid === child.pid) app.exitCode = code ?? signal;
    });
    await app.pages().catch(async (e) => {
      throw new Stop(`the app's pages did not open at port ${app.port}, and every other step needs them: ${why(e)}; ${await app.whyClosed()}`);
    });
    start.newFolder &&= exists(path.join(BROWSER_DATA, 'EBWebView'));
    await app.listen();
    app.family = await desk.all('family', { pid: app.pid, child: WEBVIEW });
    return Date.now() - at;
  },

  /** Notes what each page notices, to explain a step that fails. A page that is loaded again has forgotten it. */
  async listen() {
    // What the mouse did in each page, to explain a press that came to nothing.
    for (const page of [app.main, app.pet]) {
      await page.run(() => {
        window.touched = [];
        for (const kind of ['pointerdown', 'pointerup', 'click', 'contextmenu']) {
          const hear = (e) => {
            const el = e.target instanceof Element ? e.target.closest('button, label, input, #stage, #bubble, #menu') : null;
            const where = el?.matches('button') ? `"${nameOf(el)}"` : el ? el.id || el.tagName.toLowerCase() : 'nothing to press';
            window.touched = [...window.touched.slice(-7), `${kind} on ${where}`];
          };
          addEventListener(kind, hear, true);
        }
      });
    }
    // The same news about the window in front that the app gets, to explain a step that fails.
    const foreign = isForeign(await desk.one('front'));
    await app.main.run(
      (work, youTube, foreignNow) => {
        const inSession = () => document.querySelector('.clock') !== null;
        window.fronts = [];
        window.stranger = foreignNow && inSession();
        const { invoke, transformCallback } = window.__TAURI_INTERNALS__;
        const handler = transformCallback(({ payload: p }) => {
          const ours = p.isSelf ? 'the app' : p.windowTitle === work ? 'our work window' : p.windowTitle === youTube ? 'our YouTube' : null;
          if (!ours && inSession()) window.stranger = true;
          window.fronts = [...window.fronts.slice(-7), `${new Date().toISOString().slice(17, 23)} ${ours ?? `another window, of ${p.processName}`}`];
        });
        return invoke('plugin:event|listen', { event: 'win-active-changed', target: { kind: 'Any' }, handler });
      },
      windows.work.title,
      windows.youTube.title,
      foreign,
    );
  },

  /** Where DevTools has the pages of the app that are open now, main first. */
  async targets() {
    if (!app.running()) throw new Stop(`the app ended by itself (${app.exitCode})`);
    const list = await (await fetch(`http://127.0.0.1:${app.port}/json`)).json();
    return ['', 'overlay.html'].map((end) => list.find((x) => x.type === 'page' && x.url === `http://tauri.localhost/${end}`)?.webSocketDebuggerUrl);
  },

  /** Asks the app for its two pages until both are there and drawn. */
  async pages() {
    const [main, pet] = await until('both pages of the app', async () => {
      const both = await app.targets();
      return both.every(Boolean) && both;
    }, 45_000);
    app.main = await Page.open('main', main);
    app.pet = await Page.open('pet', pet);
    await until('the main page to be drawn', () => app.main.run(MAIN_IS_DRAWN), 15_000);
    await until('the pet to be drawn', () => app.pet.run(PET_IS_DRAWN), 15_000);
    app.lang = await app.main.run(() => document.documentElement.lang);
  },

  /** A page that crashed, once the app has loaded it again. The other one goes on as it was. */
  async pageBack(name) {
    app[name].socket.close();
    app[name] = await until(`the ${name} page to come back`, async () => {
      const [main, pet] = await app.targets();
      const page = await Page.open(name, name === 'pet' ? pet : main, 1000);
      if (await page.run(name === 'pet' ? PET_IS_DRAWN : MAIN_IS_DRAWN)) return page;
      page.socket.close();
    }, 15_000);
  },

  /** What this app started of its own kind: only that can be it, starting again. */
  async heir() {
    const all = await desk.all('children', { pid: app.pid, child: path.basename(EXE) });
    return all.find((p) => p.file?.toLowerCase() === EXE.toLowerCase())?.pid;
  },

  /** The app started again by itself. From here on, that one is the app of this test. */
  async followHeir() {
    const pid = await until('the app to start again by itself', () => app.heir(), 15_000);
    const start = { ...app.starts.at(-1), newFolder: false, at: Date.now(), ended: 0 };
    app.starts.push(start);
    app.child = { kill: () => process.kill(pid) };
    [app.pid, app.exitCode, app.since] = [pid, null, start.at];
    const look = setInterval(() => {
      try {
        process.kill(pid, 0);
      } catch {
        clearInterval(look);
        start.ended = Date.now();
        // Windows only tells it to whoever started it, and that one is gone.
        if (app.pid === pid) app.exitCode = 'unknown';
      }
    }, 100);
    await app.pages();
    await app.listen();
    app.family = await desk.all('family', { pid, child: WEBVIEW });
  },

  /** What can be said about a start whose pages never opened. */
  async whyClosed() {
    if (!app.running()) return 'the app was not running any more';
    const [line] = await desk.all('browserOptions', { pid: app.pid, child: WEBVIEW }).catch(() => []);
    if (!line) return 'the app was open, but it had started no WebView2';
    if (line.includes(`--remote-debugging-port=${app.port}`)) return 'WebView2 did get the options of this test';
    return `WebView2 was started without the options of this test${CI ? `: ${line}` : ''}`;
  },

  /** Ends it at once, as a crash would. Only ever the process this script started. */
  async kill() {
    if (!app.running()) return;
    await stranger().catch(() => {});
    app.child.kill();
    await until('the app to end', () => !app.running());
  },

  /** The browser of the last start ends a moment after the app. Until then its log is not finished. */
  async browserGone() {
    const open = async () => {
      const files = await Promise.all(app.family.map((pid) => desk.one('path', { pid })));
      return files.some((file) => file && [WEBVIEW, path.basename(EXE)].includes(path.basename(file).toLowerCase()));
    };
    await until('its WebView2 to end too', async () => !(await open()), 15_000);
    app.family = [];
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

const isOurs = ({ hwnd, pid }) => pid === app.pid || [windows.work, windows.youTube].some((w) => w?.hwnd === hwnd);
const isForeign = (win) => !isOurs(win);
/** Which window this is, in words that can be written down. The titles of a person's windows are theirs. */
const whose = (win) =>
  isOurs(win) ? `"${win.title}"` : CI ? `another window, "${win.title}" of ${win.program ?? 'some program'}` : 'a window that is not of this test';

/**
 * The app calls the window in front by its name, which can be the title of a page. So, on a person's
 * computer, once a window of theirs was in front during a session, no words or pictures of the app's
 * pages are kept.
 */
async function stranger() {
  if (CI) return false;
  if (!app.stranger && (await app.main.run(() => window.stranger))) {
    app.stranger = true;
    log('    a window that is not of this test was in front: from here on, no pictures and no words of the pages');
  }
  return app.stranger;
}
const shy = async (text) => ((await stranger().catch(() => true)) ? '(not written down: it could name a window of this person)' : text);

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

async function go(tab) {
  const label = say(tab);
  await app.main.press(label);
  await until(`the page "${label}"`, () =>
    app.main.run((name) => nameOf(document.querySelector('.tab[aria-current="page"]')) === name, label),
  );
}

/** The main window in view and in front, as from the icon next to the clock. */
const openMain = () => app.main.run(() => window.__TAURI_INTERNALS__.invoke('overlay_action', { action: 'open-main', target: null }));

/** A place in a page, in pixels of the screen. */
async function onScreen(page, { x, y }) {
  const win = await (page === app.pet ? app.petWindow() : app.mainWindow());
  const ratio = await page.run(() => window.devicePixelRatio);
  return { x: Math.round(win.pageX + x * ratio), y: Math.round(win.pageY + y * ratio), hwnd: win.hwnd };
}

/**
 * A click on a page of the app: with the real mouse on GitHub, through DevTools on a person's computer.
 * Windows knows nothing of a click made through DevTools, so there the window is put in front first, as a
 * press with the mouse does. Returns a function that tells what is known about it, for when nothing comes of it.
 */
async function click(page, at, { button = 'left', twice = false } = {}) {
  const { x, y, hwnd } = await onScreen(page, at);
  await page.run(() => void (window.touched = []));
  let where = 'it was made through DevTools';
  if (CI) {
    const { under, before, held } = await desk.one('mouse', { x, y, button, twice });
    where = `at ${x},${y} was ${whose(under)}, in front was ${whose(before)}, and with the button down ${whose(held)}`;
  } else {
    for (const clickCount of twice ? [1, 2] : [1]) {
      check(await desk.one('pressed', { hwnd }), 'inconclusive: Windows did not let this test put the window in front, as a press does');
      for (const kind of ['mouseMoved', 'mousePressed', 'mouseReleased']) {
        await page.send('Input.dispatchMouseEvent', { type: kind, ...at, button, buttons: { left: 1, right: 2, middle: 4 }[button], clickCount });
      }
    }
  }
  return async () => {
    const touched = await page.run(() => window.touched.join(', ')).catch((e) => e.message);
    return `The click: ${where}; the ${page.name} page noticed: ${(await shy(touched)) || 'nothing'}`;
  };
}

/** Waits for what a click should change. If that does not come, the failure tells where the click went. */
const proves = (story, what, test, ms) =>
  until(what, test, ms).catch(async (e) => {
    throw e instanceof Stop ? e : new Error(`${e.message}. ${await story()}`);
  });

/**
 * Clicks on something of the main window as a person does: brings the window to the front, and scrolls until
 * no other window is on top (the pet stands in front of everything). `find` runs in the page and gets a place
 * to scroll to and `args`.
 */
async function pressMain(what, find, ...args) {
  await openMain();
  let problem = '';
  for (const block of ['center', 'start', 'end', 'nearest']) {
    const at = await app.main.run(find, block, ...args);
    problem = at.problem;
    if (problem) continue;
    const { x, y, hwnd } = await onScreen(app.main, at);
    const on = CI ? await desk.one('under', { x, y }) : { hwnd };
    if (on.hwnd === hwnd) return click(app.main, at);
    problem = `at ${x},${y} is ${whose(on)}`;
  }
  throw new Error(`nobody could press ${what}: ${problem}`);
}

/**
 * One click on a button of the main window with another app in front, as somebody who comes back to it does:
 * the same press brings the window to the front. False when another window covers the button.
 */
async function clickFromOutside(key, done) {
  // Two within half a second are a double click for Windows, and the second one of those is ignored on purpose.
  await sleep(700);
  await windows.front('work');
  const label = say(key);
  const { problem, ...at } = await app.main.run((name) => reach(name, null, 'nearest'), label);
  check(!problem, `"${label}": ${problem}`);
  const { x, y, hwnd } = await onScreen(app.main, at);
  if ((await desk.one('under', { x, y })).hwnd !== hwnd) return false;
  await proves(await click(app.main, at), `the first click on "${label}", coming from another app, to count`, done, 2500);
  return true;
}

/** The switches of the settings this test uses, and the name each one is saved with. */
const SWITCHES = { deskPet: 'desktopPetEnabled', trayLabel: 'minimizeToTray', autostart: 'launchAtStartup' };
/** Turns a switch of the settings on or off, and sees that it stays so and is saved. */
async function toggle(title, on) {
  await go('navSettings');
  const label = say(title);
  const isOn = () => app.main.run((name) => row(name)?.querySelector('input[role=switch]')?.checked ?? null, label);
  const was = await isOn();
  check(was !== null, `there is no switch "${label}"`);
  if (was === on) return;
  const story = await pressMain(
    `the switch "${label}"`,
    (block, name) => {
      const { x, y, problem } = middle(switchOf(name), name, block);
      return { x, y, problem };
    },
    label,
  );
  await proves(story, `the switch "${label}" to be ${on ? 'on' : 'off'}, and saved so`, async () => (await isOn()) === on && settings()[SWITCHES[title]] === on);
}

/** What the app does with a distraction: "nudge", "shield" (minimize it) or "strict" (the network too). */
async function blockMode(mode) {
  if (settings().blockMode === mode) return;
  await go('navSettings');
  const label = say({ nudge: 'blockNudge', shield: 'blockShield', strict: 'blockStrict' }[mode]);
  const story = await pressMain(
    `"${label}"`,
    (block, name, inside) => {
      const { x, y, problem } = reach(name, inside, block);
      return { x, y, problem };
    },
    label,
    say('blockLabel'),
  );
  await proves(story, `the "${mode}" mode to be saved`, () => settings().blockMode === mode);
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
  const now = await app.main.run(() => document.querySelector('[data-k="minutes"]').value);
  if (now === String(minutes)) {
    await app.main.press(say('start'));
  } else {
    // A field keeps what was typed when one leaves it or presses Enter, and here Enter also starts.
    await type('[data-k="minutes"]', String(minutes));
    const enter = { key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13 };
    await app.main.send('Input.dispatchKeyEvent', { type: 'keyDown', text: '\r', ...enter });
    await app.main.send('Input.dispatchKeyEvent', { type: 'keyUp', ...enter });
  }
  await until('the clock of the session', () => onPage('.clock'), 25_000);
  const saved = await until('the session to be saved', () => session()?.task === task && session());
  check(saved.goalMin === minutes, `the session is of ${saved.goalMin} minutes, not of ${minutes}`);
}

/** Waits until the app counts the window in front as work. */
const counting = () =>
  until('the session to count as work', async () => {
    if (await onPage('.where.good')) return true;
    const front = whose(await desk.one('front'));
    const told = await app.main.run(() => [new Date().toISOString().slice(17, 23), ...(window.fronts ?? [])].join(', '));
    throw new Error(`the page says "${await shy(await pageText('.where'))}", in front is ${front}, and Windows told the app (now it is ${told})`);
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
  await app.main.run(() => document.querySelectorAll('dialog').forEach((d) => d.close()));
  await openMain();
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

const WORK_TITLE = 'Work, for the pop_OUT test';

/** Two small windows of our own: one the "Code" profile works with, and one it calls a distraction. */
const windows = {
  started: [],
  async openWork() {
    // The process is powershell.exe, which is on the list of the "Code" profile.
    const form = `Add-Type -A System.Windows.Forms; $f = New-Object Windows.Forms.Form -Property @{
      Text = '${WORK_TITLE}'; Width = 420; Height = 260; StartPosition = 'Manual'; Location = '40,40' }
      $t = New-Object Windows.Forms.Timer -Property @{ Interval = 900000 }; $t.add_Tick({ $f.Close() }); $t.Start()
      [Windows.Forms.Application]::Run($f)`;
    this.work = await this.open('powershell.exe', ['-NoProfile', '-Command', form], 'powershell.exe', WORK_TITLE);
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
    this.youTube = await this.open(browser, args, path.basename(browser), 'YouTube');
    log(`the distraction is a page called YouTube in ${path.basename(browser)}`);
  },
  async open(file, args, child, title) {
    const own = spawn(file, args, { stdio: 'ignore', windowsHide: true });
    this.started.push(own);
    const { pid } = own;
    const found = await until(
      `the window of ${child}`,
      async () => {
        // A browser can start itself again as another process. On GitHub's machine the title is enough.
        const pids = CI ? [] : await desk.all('family', { pid, child });
        return (CI || pids.length) && (await desk.all('windows', { pids })).find((w) => w.title.startsWith(title));
      },
      30_000,
    );
    return { pid: found.pid, hwnd: found.hwnd, title: found.title };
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
  async state(which) {
    const { pid, hwnd } = this[which];
    const win = (await desk.all('windows', { pids: [pid] })).find((w) => w.hwnd === hwnd);
    if (!win) return { words: `${which} is gone` };
    const how = win.minimized ? 'minimized' : win.visible ? 'open' : 'hidden';
    return { ...win, words: `${which} is ${how} at ${win.x},${win.y}, ${win.width} x ${win.height}` };
  },
  /**
   * YouTube comes up once, as from the taskbar, and the app has to put it away: it says it did, and Windows
   * agrees, also a moment later. A window that goes down while it is still coming up can end open but off the
   * screen. With front() this could never work: it insists, and takes out what the app has just put away.
   */
  async putAway() {
    await desk.all('stir');
    const at = Date.now();
    await desk.all('comeUp', { hwnd: this.youTube.hwnd });
    const now = async () => `${(await this.state('youTube')).words}, and in front is ${whose(await desk.one('front'))}`;
    await until('the app to put YouTube away', async () => {
      const tries = app.calls.filter((c) => c.command === 'enforce_window_shield' && c.at >= at);
      if (tries.some((c) => c.answer === true)) return true;
      throw new Error(`it tried ${tries.length} times; ${await now()}`);
    });
    await sleep(800);
    check((await this.state('youTube')).minimized, `the app says it put YouTube away, but ${await now()}`);
  },
  async close() {
    // While we hold a process that has not ended, Windows does not give its number to another one.
    const pids = this.started.filter((p) => p.pid && p.exitCode === null).map((p) => p.pid);
    const inFamily = (w) => w && this.started.every((p) => p.pid !== w.pid);
    for (const pid of [...pids, ...[this.work, this.youTube].filter(inFamily).map((w) => w.pid)]) {
      await run('taskkill', ['/F', '/T', '/PID', String(pid)]).catch(() => {});
    }
  },
};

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

/**
 * The pet only borrows the keyboard: a press puts its window in front, and when it is over the window that was
 * there has to be in front again. Otherwise what the person types is lost.
 */
const keyboardBack = (story, before) =>
  proves(story, `${whose(before)} to have the keyboard again`, async () => {
    const now = await desk.one('front');
    if (now.hwnd !== before.hwnd) throw new Error(`it is in ${whose(now)}`);
    return true;
  });

/**
 * Presses a button of the pet's bubble or menu, once it has stopped growing, and sees that the app hears it.
 * `before`: the window that had the keyboard, if the pet already borrowed it to open its menu. `elsewhere`: this
 * button brings another window to the front.
 */
async function answerPet(text, { before, elsewhere = false } = {}) {
  before ??= await desk.one('front');
  const look = async () => {
    const { x, y, problem } = await app.pet.run((label) => {
      const place = reach(label);
      return { x: place.x, y: place.y, problem: place.problem };
    }, text);
    check(!problem, `the pet: ${problem}`);
    return { x, y, all: JSON.stringify(await onScreen(app.pet, { x, y })) };
  };
  const at = await until(`"${text}" to be still`, async () => {
    const before = await look();
    await sleep(120);
    const now = await look();
    return now.all === before.all && now;
  });
  const since = Date.now();
  const story = await click(app.pet, { x: at.x, y: at.y });
  // Every one of its buttons tells the app. That the bubble closes proves nothing: it also does by itself.
  await proves(story, `the app to hear "${text}"`, () => app.called('overlay_action', since, (c) => c.page === 'pet'));
  if (!elsewhere) await keyboardBack(story, before);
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

/**
 * Windows makes the pet's window bigger, and its page hears of the new size a moment later: a bubble
 * looked at in between seems cut. What counts is that it soon fits.
 */
const fits = () => until('the bubble to fit in its window', async () => (await bubble())?.whole, 2000);

/** Right click on the pet: the words of its menu. */
async function openMenu() {
  const story = await click(app.pet, await petMiddle(), { button: 'right' });
  return proves(story, "the pet's menu", () =>
    app.pet.run(() => {
      const menu = document.getElementById('menu');
      return !menu.hidden && !menu.classList.contains('measuring') && buttons(menu).map(nameOf);
    }),
  );
}
async function chooseInMenu(key, { elsewhere } = {}) {
  const before = await desk.one('front');
  await openMenu();
  await answerPet(say(key), { before, elsewhere });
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
  /** Looks at every open socket about once a second, also while the app is closed: its WebView2 ends after it. */
  watch() {
    let busy = false;
    this.timer = setInterval(async () => {
      if (busy || !app.starts.length) return;
      busy = true;
      await this.look().catch(() => {});
      busy = false;
    }, 800);
  },
  async look() {
    for (const root of app.running() ? [app.pid] : app.family) {
      for (const pid of await desk.all('family', { pid: root, child: WEBVIEW })) {
        this.owners.set(pid, pid === app.pid ? 'the app' : 'WebView2');
      }
    }
    const { stdout } = await run('netstat', ['-ano']);
    this.looks++;
    for (const line of stdout.split('\n')) {
      const [kind, here, there, ...rest] = line.trim().split(/\s+/);
      const owner = this.owners.get(Number(rest.at(-1)));
      // This test's own way in is a local port that WebView2 opens because we asked it to.
      if (!owner || !/^(TCP|UDP)$/.test(kind) || here === `127.0.0.1:${app.port}`) continue;
      const way = `${kind} ${here.replace(/:\d+$/, ':*')} -> ${there}`;
      const what = `${owner} ${way}`;
      const [at, pid] = [Date.now(), Number(rest.at(-1))];
      const socket = `${pid} ${here}`;
      const known = this.seen.get(what);
      if (known) {
        if (known.sockets.has(socket)) known.stayed = true;
        known.sockets.add(socket);
        continue;
      }
      const after = Math.round((at - app.since) / 1000);
      this.seen.set(what, { owner, line: what, here, there, at, after, sockets: new Set([socket]), stayed: false });
      if (isLocal(here) && isLocal(there)) continue;
      // Which part of WebView2 it is says what it was for. And the number can be somebody else's by now.
      const [is] = await desk.all('who', { pid });
      const whom = socketOwner(is, owner, EXE, BROWSER_DATA);
      if (!whom) {
        this.owners.delete(pid);
        this.seen.delete(what);
        continue;
      }
      this.seen.get(what).line = `${whom} ${way}`;
      log(`    socket: ${whom} ${way}, ${after} s after the app started`);
    }
  },
  /** What went outside since a moment. Without UDP, where Windows cannot tell whether anything was sent. */
  outside: (since) => [...sockets.seen.values()].filter((s) => s.at >= since && s.line.includes(' TCP ') && !isLocal(s.there)).map((s) => s.line),
};

/**
 * On GitHub, Windows itself writes down every program that starts and every connection, so none is missed
 * between two looks. If it cannot, the step about the internet fails: it would prove nothing.
 */
const windowsLog = {
  trouble: '',
  async on() {
    await run('wevtutil', ['sl', 'Security', '/ms:209715200']);
    // "Process Creation" and "Filtering Platform Connection", by number: their names change with the language.
    for (const kind of ['{0CCE922B-69AE-11D9-BED3-505054503030}', '{0CCE9226-69AE-11D9-BED3-505054503030}']) {
      await run('auditpol', ['/set', `/subcategory:${kind}`, '/success:enable', '/failure:enable']);
    }
  },
  async read() {
    check(!this.trouble, this.trouble);
    const query = `*[System[(EventID=4688 or EventID=5156 or EventID=5157) and TimeCreated[timediff(@SystemTime) <= ${Date.now() - began}]]]`;
    const { stdout } = await run('wevtutil', ['qe', 'Security', `/q:${query}`, '/f:xml'], { maxBuffer: 1 << 29 });
    return readWindowsLog(stdout, EXE, app.starts.map((s) => s.port));
  },
};

// ---------- Steps ----------

const results = [];
const only = opts.only?.split(',');

const picturesOf = async (name) => {
  const hidden = app.running() && (await stranger().catch(() => true));
  for (const page of hidden ? [] : [app.main, app.pet]) {
    const file = path.join(OUT, `${name}-${page?.name}.png`);
    // A window next to the clock has no picture; that is no reason to stop.
    if (app.running() && page) await page.picture().then((png) => fs.writeFileSync(file, png), () => {});
  }
  if (CI) await desk.all('desktop', { file: path.join(OUT, `${name}-desktop.png`) }).catch((e) => log(`no picture of the desktop: ${e.message}`));
};

/** What was going on when a step failed. Nobody can go and look at GitHub's machine, so the log has to say it. */
async function scene() {
  const touched = (page) => page.run(() => window.touched?.join(', '));
  const parts = [
    ['in front', async () => whose(await desk.one('front'))],
    ['our windows', async () => `${(await windows.state('work')).words}; ${(await windows.state('youTube')).words}`],
    ['its windows', async () => {
      const own = await desk.all('windows', { pids: [app.pid] });
      return own.filter((w) => w.title.startsWith('pop_OUT')).map((w) => `${w.title} ${w.visible ? 'open' : 'hidden'} at ${w.x},${w.y}, ${w.width} x ${w.height}`).join('; ');
    }],
    ['what Windows told everybody', async () => {
      const own = await desk.all('windows', { pids: [app.pid] });
      const name = (hwnd) =>
        [['work', windows.work], ['YouTube', windows.youTube], ...own.map((w) => [w.title, w])].find(([, w]) => w?.hwnd === hwnd)?.[0] ?? 'another window';
      return (await desk.all('heard')).map((n) => `${n.at} ${name(n.hwnd)} ${n.what}${n.front === n.hwnd ? '' : `, with ${name(n.front)} in front`}`).join('; ');
    }],
    ['what Windows told it', async () => shy(await app.main.run(() => window.fronts?.join(', ')))],
    ['the mouse in the main window', async () => shy(await touched(app.main))],
    ['the mouse in the pet', async () => shy(await touched(app.pet))],
    ['its last calls', async () => app.trail()],
  ];
  for (const [what, look] of parts) log(`      ${what}: ${(await look().catch((e) => e.message)) || 'nothing'}`);
}

/**
 * Runs one step. A step that fails does not stop the others, because one run should tell everything;
 * unless nothing after it could work: `vital`, or an error of the kind Stop.
 */
async function step(id, title, work, { limit = 90, needsApp = true, vital = false } = {}) {
  if (stopped) throw new Stop(stopped);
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
      halted,
    ]);
    const errors = app.errors.slice(told);
    check(errors.length === 0, `the pages complained: ${errors.join(' / ')}`);
  } catch (e) {
    result.ok = false;
    result.why = e.message;
    log(`    FAILED: ${e.message}`);
    if (app.main) await Promise.race([scene(), sleep(8000)]);
    if (vital || e instanceof Stop) stopped ||= `the run ended at "${title}"`;
  }
  clearTimeout(timer);
  await picturesOf(name).catch(() => {});
  result.seconds = Math.round((Date.now() - at) / 1000);
  log(`    ${result.ok ? 'ok' : 'FAILED'} in ${result.seconds} s`);
  if (stopped) throw new Stop(stopped);
}

const shortcuts = () =>
  [
    path.join(process.env.APPDATA, 'Microsoft', 'Windows', 'Start Menu', 'Programs', 'pop_OUT.lnk'),
    path.join(os.homedir(), 'Desktop', 'pop_OUT.lnk'),
  ].filter(exists);

/** Only what this run installed may be uninstalled. */
let installedHere = false;

async function install({ note }) {
  // whyNot() saw that there was no pop_OUT on this machine before the first step.
  installedHere = true;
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
  const front = await desk.one('front');
  check(front.hwnd === main.hwnd, `the keyboard is in ${whose(front)}: what the person types does not reach the main window until they click on it`);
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
  // The pet hears of the pause a moment after it is saved, and its clock can still go down once.
  await until('the clock to stop', async () => (await clockMoves()) === 0);
  await app.main.press(say('resume'));
  await windows.front('work');
  await until('the clock to go on', async () => (await clockMoves(1200)) > 0);

  await app.main.press(say('finished'));
  const said = await until('the end of the session', async () => (await onPage('[data-k="ok"]')) && pageText('section.panel'));
  check(said.includes(say('endDone', { task })), `the end says: ${await shy(said)}`);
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
  // If not, it may be talking about a window of the person who sits here, and by its name.
  check(await windows.isFront('youTube'), 'YouTube is not in front any more: somebody changed the window, or the pet took the keyboard');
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
  await fits();
  const loud = await app.petWindow();
  check(loud.visible && loud.height > quiet.height, "the pet's window did not grow for the bubble");
  for (const key of ['takeBack', 'giveMe5', 'itIsWork']) {
    check(first.buttons.includes(say(key)), `the bubble has no "${say(key)}", only: ${first.buttons.join(' | ')}`);
  }
  await picture('bubble');

  const pressed = Date.now();
  await answerPet(say('takeBack'), { elsewhere: true });
  // It may already say "welcome back" in another one.
  await until('its question to go', async () => (await bubble())?.words !== first.words);
  const refused = say('backRefused');
  const back = await until('the work window, or a word about why not', async () => {
    if (await windows.isFront('work')) return 'the work window came to the front';
    if ((await pageText('#strips')).includes(refused)) return 'Windows refused, and the app says so';
    const went = app.called('return_to_work', pressed);
    throw new Error(`the app ${went ? `tried, and it was: ${went.answer}` : 'did not even try'}; in front is ${whose(await desk.one('front'))}`);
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
  const told = () => app.main.run(() => window.fronts);
  const heard = await told();
  await answerPet(say('itIsWork'));
  await until('YouTube to be allowed in this session', () => session()?.tempAllowed.includes('YouTube'));
  await until('its question to go', async () => (await bubble())?.words !== second.words);
  // Nobody touches YouTube again: the person just goes on watching, and those minutes are work.
  await until('YouTube to count as work', () => session()?.status === 'focus');
  check(await windows.isFront('youTube'), 'YouTube is not in front any more');
  const news = (await told()).filter((line) => !heard.includes(line));
  check(!news.some((line) => line.endsWith(' the app')), `a press on the pet counted as leaving YouTube: ${news.join(', ')}`);
  note('after "it is for the task", YouTube has the keyboard and counts as work, with nobody touching it');
  const { distractions, totalNudges } = session();
  check(distractions.YouTube === 2 && totalNudges === 2, `counted: ${distractions.YouTube} times YouTube, ${totalNudges} reminders, ${Object.keys(distractions).length} names`);
}

/** With the firm tone it comes to the middle of the screen. Afterwards it goes back to where it lives. */
async function firmTone({ note, look, picture }) {
  const tone = async (key, value) => {
    await go('navSettings');
    await app.main.press(say(key), say('toneLabel'));
    await until('the tone to be saved', () => settings().tone === value);
  };
  await shortestGrace();
  await tone('toneFirm', 'firm');
  // Without animations it does not walk, and some of GitHub's computers come without them.
  const motion = (features) => app.main.send('Emulation.setEmulatedMedia', { features });
  await motion([{ name: 'prefers-reduced-motion', value: 'no-preference' }]);
  await windows.front('work');
  const home = await app.petWindow();
  // The pet and not its window, which also grows for the bubble.
  const stands = async () => onScreen(app.pet, await petMiddle());
  const from = await stands();
  const came = (to) => Math.hypot(to.x - from.x, to.y - from.y) > 100;
  const lives = () => JSON.stringify(settings().petPosition ?? null);
  const lived = lives();
  const goesHome = async () => {
    const back = await until('the pet to go home', async () => {
      const now = await app.petWindow();
      return Math.abs(now.x - home.x) < 3 && Math.abs(now.y - home.y) < 3 && now;
    }, 20_000);
    await sleep(1000);
    check(lives() === lived, `another place was saved as its home: ${lives()}, and it was ${lived}`);
    return `its window went back to ${back.x},${back.y}`;
  };

  // Asked for with the button of the settings, it always comes. A setting changes while it is on its way:
  // that lays the pet out again, and it could take the edge of the screen for its home.
  const sounds = () => app.main.run((title) => switchOf(title).querySelector('input').click(), say('soundLabel'));
  const asked = Date.now();
  await app.main.press(say('toneTry'), say('toneLabel'));
  await sounds();
  await until('the pet to speak because it was asked to', bubble, 16_000);
  const shown = await stands();
  check(came(shown), `asked to come, it spoke from its place: ${shown.x},${shown.y}`);
  const [changed, arrived] = ['sync_desktop_pet', 'fit_overlay_bubble'].map((command) => app.called(command, asked)?.at);
  if (!(changed < arrived)) look('the setting did not change while the pet was on its way');
  await picture('asked');
  await answerPet(say('close'));
  note(`asked to come, it went from ${from.x},${from.y} to ${shown.x},${shown.y} in ${((arrived - asked) / 1000).toFixed(1)} s, and ${await goesHome()}`);
  await sounds();

  // By itself it only comes if Windows says that this is a good moment. In a presentation, a game or the first
  // hour of somebody new, as at GitHub, it speaks from its place.
  await begin('Smoke test: the firm tone');
  await windows.front('work');
  await counting();
  const since = Date.now();
  const said = await drift();
  const out = await stands();
  const quiet = await until('what Windows told the app about disturbing', () => {
    const { answer } = app.calls.findLast((c) => c.command === 'is_user_busy' && c.at >= since) ?? {};
    return answer !== undefined && { please: answer };
  });
  const mood = `Windows ${quiet.please ? 'asked for quiet' : 'had nothing against it'} (state ${await desk.one('mood')})`;
  check(came(out) !== quiet.please, `${mood}, and it spoke from ${out.x},${out.y}; its place is ${from.x},${from.y}`);
  await picture('bubble');
  await answerPet(say('itIsWork'));
  note(`${mood}: it said "${said.words}" from ${came(out) ? `${out.x},${out.y}` : 'its place'}, and ${await goesHome()}`);
  await motion([]);
  await tone('toneNormal', 'normal');
}

/** The way the app comes: a distraction is minimized at once, and the pet says so. */
async function putAway({ note, picture }) {
  await blockMode('shield');
  await begin('Smoke test: put away');
  await windows.front('work');
  await counting();
  const place = ({ x, y, width, height }) => `${x},${y}, ${width} x ${height}`;
  const was = place(await windows.state('youTube'));
  // More than once, because it does not go wrong every time.
  for (let i = 0; i < 3; i++) await windows.putAway();
  const said = await until('the pet to say so', bubble);
  note(`YouTube came up from the taskbar three times and was minimized three times: "${said.words}"`);
  await picture('bubble');
  await answerPet(say('itIsWork'));
  await until('YouTube to count as work', () => session()?.tempAllowed.includes('YouTube'));
  await windows.front('youTube');
  await counting();
  await sleep(1500);
  check(await windows.isFront('youTube'), 'YouTube was minimized again although it is for the task');
  // Put away while it was still coming up, it could keep "off the screen" as its place: open, and nowhere to be seen.
  const now = place(await windows.state('youTube'));
  check(now === was, `YouTube was at ${was}, and came back at ${now}`);
}

async function petMenu({ note, picture }) {
  const start = await app.petWindow();
  const at = await petMiddle();
  const before = await desk.one('front');
  const target = { x: start.x - 260, y: start.y - 170 };
  if (CI) {
    const from = await onScreen(app.pet, at);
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
  // Only a real drag puts the pet in front, and that is only tried on GitHub.
  if (CI) await keyboardBack(() => 'The pet was dragged with the mouse', before);
  await keyboardBack(await click(app.pet, await petMiddle()), before);
  await keyboardBack(await click(app.pet, await petMiddle(), { button: 'middle' }), before);
  await openMenu();
  const escape = { key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 };
  for (const type of ['keyDown', 'keyUp']) await app.pet.send('Input.dispatchKeyEvent', { type, ...escape });
  await until('Escape to close the menu', () => app.pet.run(() => document.getElementById('menu').hidden));
  await keyboardBack(() => 'Escape closed the menu of the pet', before);
  note('the keyboard goes back after a click on the pet, also with the middle button, and after closing its menu with Escape');

  const choices = await openMenu();
  const expected = ['petMenuOpen', 'petMenuMotivate', 'petMenuReset', 'petMenuHide'].map((k) => say(k));
  check(choices.join() === expected.join(), `its menu has: ${choices.join(' | ')}`);
  await picture('menu');
  await answerPet(say('petMenuMotivate'), { before });
  const said = await until('something nice', bubble);
  note(`something nice: "${said.words}"`);
  await fits();
  const words = await app.pet.run(() => {
    const r = document.querySelector('#bubble .words').getBoundingClientRect();
    return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
  });
  await keyboardBack(await click(app.pet, words, { button: 'right' }), before);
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
  const paused = () => session()?.status === 'paused';
  if (CI) {
    // More than once: it depends on what comes first, the end of the press or the news that it is in front.
    for (let i = 0; i < 4; i++) {
      check(await clickFromOutside('pause', paused), 'something covers the small window');
      check(await clickFromOutside('resume', () => !paused()), 'something covers the small window');
    }
    note('coming from another app, the first click on the small window counts, eight times out of eight');
  }
  await app.main.press(say('pause'));
  await until('a pause from the small window', paused);
  await app.main.press(say('expand'));
  const big = await until('the big window, not in front of everything', async () => {
    const win = await app.mainWindow();
    return win.height > 500 * ratio && !win.onTop && win;
  });
  note(`small ${size(small)}, big again ${size(big)}`);
  if (CI) {
    const seen = await clickFromOutside('resume', () => !paused());
    note(seen ? 'and so does the first one on the big window' : 'the big window was covered: its first click was not tried');
  }
}

async function secondCopy({ note }) {
  await app.main.press(say('winClose'));
  await until('the main window to go', async () => !(await app.mainWindow()).visible);
  await sleep(500);
  check(app.running(), 'closing the window ended the app');
  check((await app.petWindow()).visible, 'the pet went away with the window');
  await windows.front('work');
  const opened = async () => {
    const main = await app.mainWindow();
    return main.visible && (await desk.one('front')).hwnd === main.hwnd;
  };
  const hide = async () => {
    await app.main.press(say('winClose'));
    await until('the main window to go', async () => !(await app.mainWindow()).visible);
    await windows.front('work');
  };
  await chooseInMenu('petMenuOpen', { elsewhere: true });
  await until('the main window in front, from the menu of the pet', opened);
  await hide();
  await proves(await click(app.pet, await petMiddle(), { twice: true }), 'the main window in front, after two clicks on the pet', opened);
  await hide();
  note('the main window comes to the front from the menu of the pet, and with two clicks on it');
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

/** How long the first start has to be open: with other options, WebView2 looked for new parts of itself 60 s after it. */
const FIRST_START_MS = 75_000;
/** Before the first start ends, whatever ends it. Usually the other steps have taken longer than this. */
async function firstStartLongEnough() {
  const left = app.starts.length === 1 ? app.starts[0].at + FIRST_START_MS - Date.now() : 0;
  if (left <= 0) return;
  log(`    leaving the first start open for ${Math.ceil(left / 1000)} s more, for the step about the internet`);
  await sleep(left);
}

async function killed({ note }) {
  await firstStartLongEnough();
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
  const open = Date.now() - start;
  await app.kill();
  await app.browserGone();
  await sleep(4000);

  const back = Date.now();
  await app.start();
  const page = await until('the session on the page', async () => (await onPage('.clock')) && pageText('#app'));
  check(page.includes(task) && page.includes(say('sessionRestored')), `after the crash the window says: ${await shy(page)}`);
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

/** How long to look after a crash. Without the option for it, the crash reporter called Microsoft 0.2 s after one. */
const AFTER_CRASH_MS = 10_000;

/**
 * The page of each window crashes, then both, and then the whole browser: the app has to come back by itself each
 * time, with the same session, and give up when it is too much. Meanwhile nobody may be told. Left alone, WebView2
 * sends Microsoft a report of each crash, with a copy of some of its memory: what the person typed and the title of
 * their window can be there. The options that close the browser's network do not reach its crash reporter, so there
 * is one more, and here it has to work.
 */
async function webViewCrash({ note, look }) {
  await firstStartLongEnough();
  const [options = ''] = await desk.all('browserOptions', { pid: app.pid, child: WEBVIEW });
  const quiet = options.includes('--edge-webview-disable-crash-reporting=1');
  // On a person's computer, a report that got out would be about them. On GitHub's, better to see it go.
  check(CI || quiet, 'WebView2 was started without the option that keeps its crash reports here, so it was not made to crash');
  const folder = path.join(BROWSER_DATA, 'EBWebView', 'Crashpad', 'reports');
  const reports = () => (exists(folder) ? fs.readdirSync(folder) : []);

  const task = 'Smoke test: a page that dies';
  const start = Date.now();
  await begin(task);
  await windows.front('work');
  await counting();
  await sleep(3000);
  await app.main.press(say('pause'));
  await until('the pause to be saved', () => session()?.status === 'paused');
  await app.main.press(say('resume'));
  await windows.front('work');
  const before = await until('the session to go on', () => session()?.status === 'focus' && session());
  const places = async () =>
    (await Promise.all([app.mainWindow(), app.petWindow()]))
      .map((w) => (w.visible && w.minimized ? 'in the taskbar' : `${w.visible ? 'open' : 'hidden'} at ${w.x},${w.y}, ${w.width} x ${w.height}`))
      .join('; ');
  /** The same session on the page, the clock going on, and both windows as they were, if it is known how. */
  const isBack = async (what, was) => {
    const text = await until(`the session on the page, after ${what}`, async () => ((await onPage('.clock')) || (await onPage('#miniTime'))) && pageText('#app'));
    check(text.includes(task), `after ${what}, the window says: ${await shy(text)}`);
    await windows.front('work');
    await until(`the clock to go on, after ${what}`, async () => (await clockMoves(1200)) > 0, 12_000);
    if (was) {
      await until(`the windows to be as before ${what}, ${was}`, async () => {
        const now = await places();
        if (now === was) return true;
        throw new Error(`now: ${now}`);
      });
    }
    const now = session();
    check(now?.startedAt === before.startedAt, `after ${what} it is another session`);
    check(now.focusedMs >= before.focusedMs && now.focusedMs <= Date.now() - start, `after ${what}, ${now.focusedMs} ms counted; ${before.focusedMs} were saved, and it all took ${Date.now() - start}`);
  };
  /** DevTools says that a page is gone. It does not wait for the report: WebView2 has missed one on GitHub. */
  const crash = async (...pages) => {
    for (const page of pages) await page.send('Inspector.enable');
    // Never answered: whoever had to do it is gone.
    for (const page of pages) page.send('Page.crash').catch(() => {});
    await until('the pages to crash', () => pages.every((page) => page.crashed), 10_000);
  };

  /**
   * The whole browser: every window is gone, and the app starts again. The new browser writes its log over the old one,
   * so the old one is kept as soon as it is finished. Returns how long the app was away.
   */
  const crashBrowser = async () => {
    const old = app.starts.at(-1);
    const [browser] = await desk.all('children', { pid: app.pid, child: WEBVIEW });
    const { webSocketDebuggerUrl } = await (await fetch(`http://127.0.0.1:${app.port}/json/version`)).json();
    const socket = new WebSocket(webSocketDebuggerUrl);
    socket.onopen = () => socket.send(JSON.stringify({ id: 1, method: 'Browser.crash' }));
    for (let open = true; open; await sleep(20)) {
      try {
        process.kill(browser.pid, 0);
      } catch {
        open = false;
      }
    }
    const kept = old.netLog.replace('.json', `-crashed-${app.starts.length}.json`);
    fs.copyFileSync(old.netLog, kept);
    const gone = Date.now();
    await until('the app to end', () => !app.running(), 10_000);
    await app.followHeir();
    old.netLog = kept;
    return Date.now() - gone;
  };

  const at = Date.now();
  const { pid } = app;
  const was = await places();
  await crash(app.main);
  await app.pageBack('main');
  await isBack('the crash of its page', was);
  check((await pageText('#strips')).includes(say('sessionRestored')), 'the window does not say that the session goes on');

  // The pet alone: the main window has not even noticed.
  await app.main.run(() => void (window.sameAsBefore = true));
  await crash(app.pet);
  await app.pageBack('pet');
  await isBack('the crash of the pet', was);
  check(await app.main.run(() => window.sameAsBefore), 'the main page was loaded again for a crash of the pet');

  // Both at once, with the window next to the clock: it stays there.
  await app.main.press(say('winTray'));
  await until('the main window to go', async () => !(await app.mainWindow()).visible);
  const hidden = await places();
  await crash(app.main, app.pet);
  await Promise.all([app.pageBack('main'), app.pageBack('pet')]);
  await isBack('the crash of both pages', hidden);
  check(app.pid === pid && app.running(), 'the app is not the same one any more');
  note('its page crashed, the pet, and both at once: each came back with the same session, where it was, and hidden if it was hidden');
  await openMain();
  await app.main.press(say('winSmall'));
  await until('the small window', async () => (await onPage('#miniTime')) && (await app.mainWindow()).onTop);
  const small = await places();

  const listed = await until('WebView2 to write the crashes down', () => reports().length > 0 && reports(), 20_000).catch(() => []);
  if (listed.length === 0) look('WebView2 wrote no report of any crash, so nobody saw whether the next start deletes them');
  const crashed = Date.now();
  note(`the browser crashed, and the app was back ${((await crashBrowser()) / 1000).toFixed(1)} s later, as another process`);
  await until('the small window again', async () => (await onPage('#miniTime')) && (await app.mainWindow()).onTop);
  await isBack('the crash of the browser', small);
  check(reports().every((name) => !listed.includes(name)), 'the reports of the crashes from before are still there');

  // Once more is too much. It says so and closes, and what was counted stays for the next start.
  const again = app.pid;
  app.main.send('Page.crash').catch(() => {});
  await until('the app to give up and close', () => !app.running(), 10_000);
  await sleep(1000);
  check(!(await app.heir()), 'the app gave up, and started again all the same');
  app.main = app.pet = null;
  const left = session();
  check(left?.startedAt === before.startedAt && left.focusedMs >= before.focusedMs, 'the app gave up and lost the session');
  while (Date.now() - crashed < AFTER_CRASH_MS) await sockets.look();
  const told = sockets.outside(at);
  check(told.length === 0, `after the crashes: ${told.join(' / ')}`);
  note(`the fourth time in a while it closed (process ${again}) with the session saved. Nobody was told of any crash`);

  await app.browserGone();
  await app.start();
  await isBack('giving up');

  // It starts again for the window next to the clock too, and that is not starting with Windows: no first hello.
  const greeted = () => saved('state.json')?.trayHelloShown === true;
  const knew = greeted();
  await app.main.press(say('winTray'));
  await until('the main window to go', async () => !(await app.mainWindow()).visible);
  const away = await places();
  await crashBrowser();
  await isBack('the crash of the browser with the window next to the clock', away);
  check(greeted() === knew, 'after a crash the pet said that it had started with Windows');

  // In the taskbar, it is there again, and a click on it opens it where it was left.
  await openMain();
  const main = await app.mainWindow();
  await desk.one('moveTo', { hwnd: main.hwnd, x: main.x + 40, y: main.y + 24 });
  const moved = await places();
  const taskbar = async (down) => void (await desk.one('taskbar', { hwnd: (await app.mainWindow()).hwnd, down }));
  await taskbar(true);
  await until('the window to go down', async () => (await app.mainWindow()).minimized);
  await crashBrowser();
  await isBack('the crash of the browser with the window in the taskbar', moved.replace(/^[^;]*/, 'in the taskbar'));
  await taskbar(false);
  await until(`the window to open where it was, ${moved}`, async () => {
    const now = await places();
    if (now === moved) return true;
    throw new Error(`now: ${now}`);
  });
  note('the browser crashed twice more: the window stayed next to the clock with no hello from the pet, and in the taskbar, from where it opened in its place');
  await stop();
  fs.writeFileSync(path.join(folder, 'smoke-test.dmp'), 'a task');
  await go('navDiary');
  await app.main.press(say('diaryForget'));
  await app.main.press(say('diaryForget'));
  await until('the reports of crashes to go with the diary', () => reports().length === 0);
  note('the reports of the crashes are deleted at the start, and with the diary');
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
  // pop_OUT looks again a second after each change of window. Past that, only the news itself can tell it.
  await sleep(1500);
  const since = Date.now();
  await windows.front('youTube');
  const asked = (tag) => app.calls.filter((c) => c.command === 'show_toast' && c.at >= since && c.args.tag === tag && c.answer !== undefined);
  const nudge = await until('the app to ask Windows for a notification', () => asked('nudge')[0], 16_000);
  note(`asked Windows to show "${await shy(nudge.args.text)}"; accepted: ${nudge.answer}`);

  if (!nudge.answer) {
    // Not installed, so Windows shows none. Then the pet has to come out although it is hidden.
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

  // Seen from another page, where somebody has to hear that the time is up too.
  await go('navSettings');
  const goal = async () => {
    await desk.all('stir');
    if (await onPage('[data-k="done"]')) return true;
    throw new Error(`${Math.round((session()?.focusedMs ?? 0) / 1000)} s of work were saved, and the pet's clock says ${await petClock()}`);
  };
  await until('the goal of one minute', goal, 80_000);
  const news = await until('Windows to answer about the good news', () => asked('news').length && asked('news'));
  check(news.every((c) => c.answer === nudge.answer), `Windows took some news and not others: ${news.map((c) => c.answer)}`);
  const last = news.at(-1).args.text;
  if (nudge.answer) {
    note(`Windows took the good news: "${last}"`);
  } else {
    const said = await until('the hidden pet to come out with the good news', bubble);
    check(said.words === last && (await app.petWindow()).visible, `the pet says "${said.words}", and the news was "${last}"`);
    note(`the hidden pet came out with the good news: "${last}"`);
  }
  await picture('goal');
  const strip = await pageText('#strips');
  check(strip.includes(say('finishAsk', { task })), `the settings page does not say that the time is up: ${strip}`);
  await app.main.run(() => document.querySelector('[data-k="done"]').click());
  const text = await until('the question of the end', async () => (await onPage('[data-k="yes"]')) && pageText('section.panel'));
  check(text.includes(say('finishAsk', { task })), `the end says: ${text}`);
  note('the settings page said that the time was up, and its button leads to the question');
  await app.main.press(say('finishYes'));
  const today = await until('the diary', () => saved('state.json')?.history?.at(-1));
  check(today.sessionsCompleted >= 1 && today.focusedMs >= 60_000, `the diary has ${JSON.stringify(today)}`);
  // At the end, so that the rest is seen anyway.
  check(opts.exe || nudge.answer || !setting.startsWith('Enabled'), 'Windows has notifications on for the installed app, and did not accept this one');
}

/** Ends the app as a person can: closing its window, with the setting that says so. Returns how long it took. */
async function quit() {
  await firstStartLongEnough();
  await toggle('trayLabel', false);
  await until('that to be saved', () => settings().minimizeToTray === false);
  await stranger();
  const at = Date.now();
  await app.main.press(say('winClose'));
  await until('the app to end', () => !app.running(), 8000);
  check([0, 'unknown'].includes(app.exitCode), `it ended with ${app.exitCode}`);
  return Date.now() - at;
}

async function quitAndSignIn({ note, picture }) {
  // Somebody new who starts it with Windows: only the pet comes, so once it says that it is there.
  check(!saved('state.json')?.trayHelloShown, 'the first hello was already given, before any start with Windows');
  await quit();
  await app.start(['--autostart']);
  const hello = await until('the first hello', bubble, 8000);
  await picture('hello');
  const pet = await app.petWindow();
  check(pet.visible, 'the pet said hello where nobody sees it');
  await fits();
  if (CI) {
    const middle = await app.pet.run(() => {
      const r = document.getElementById('bubble').getBoundingClientRect();
      return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
    });
    const top = await desk.one('under', await onScreen(app.pet, middle));
    check(top.hwnd === pet.hwnd, `${whose(top)} is on top of the first hello`);
  }
  check(!(await app.mainWindow()).visible, 'started with Windows, its window came to the front');
  await until('the app to remember that it said hello', () => saved('state.json')?.trayHelloShown === true);
  note(`the first start with Windows says: "${hello.words}"`);

  const task = 'Smoke test: quitting';
  await openMain();
  await begin(task);
  const took = await quit();
  check(session()?.task === task, 'it did not save the session before it ended');
  note(`closed with its session saved in ${took} ms`);

  // What Windows runs at sign-in: the same program with one more word.
  await app.start(['--autostart']);
  await sleep(700);
  check(!(await app.mainWindow()).visible, 'started with Windows, its window came to the front');
  check((await app.petWindow()).visible, 'started with Windows, the pet is not there');
  check(await onPage('.clock'), 'the session did not come back');
  check((await bubble())?.words !== hello.words, 'it says hello again');
  note('started as at sign-in: only the pet, with no second hello, and the session is back');
  await toggle('trayLabel', true);
  await until('that to be saved', () => settings().minimizeToTray === true);
}

async function signInSwitch({ note }) {
  // Somebody new can have no such place yet, and then the app has to make it.
  note(`before: the place in the registry for what starts with Windows ${(await hasRunKey()) ? 'is there' : 'does not exist'}`);
  await toggle('autostart', true);
  const value = await until('the registry value', runValue);
  check(value.toLowerCase() === `"${EXE}" --autostart`.toLowerCase(), `Windows would run: ${value}`);
  note(`on: ${value}`);

  // Switched off in Task Manager: Windows writes it somewhere else, and leaves the other value there.
  const approved = 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Explorer\\StartupApproved\\Run';
  await run('reg', ['add', approved, '/v', 'pop_OUT', '/t', 'REG_BINARY', '/d', '030000000000000000000000', '/f']);
  await go('navHome');
  await go('navSettings');
  const off = () => app.main.run((name) => !row(name).querySelector('input[role=switch]').checked, say('autostart'));
  await until('the switch to say so, off in Task Manager', off);
  await toggle('autostart', true);
  check(!(await off()), 'the app cannot switch it on again');
  const still = await run('reg', ['query', approved, '/v', 'pop_OUT']).then(() => true, () => false);
  check(!still, 'Windows would go on not starting it');
  note('switched off in Task Manager: the app knows, and can switch it on again');

  await toggle('autostart', false);
  await until('the registry value to go', async () => (await runValue()) === null);
  note('off: the value is gone');
}

// ---------- Only on GitHub: the network block and the uninstaller ----------

const firewall = async () => (await run('netsh', ['advfirewall', 'firewall', 'show', 'rule', 'name=all'], { maxBuffer: 1 << 28 })).stdout;
const lookUp = (name) => dns.lookup(name).then((x) => x.address, (e) => e.code);
/**
 * A real address. A blocked name has none: for a name that leads to 0.0.0.0, Windows gives that address or,
 * in newer versions, says that the name has no address (ENOENT, ENOTFOUND).
 */
const isSomewhere = (address) => net.isIP(address) > 0 && !['0.0.0.0', '::'].includes(address);
/** Where Windows has an address of a blocked name from, for the log. */
async function whereFrom(name) {
  const { stdout: kept } = await run('ipconfig', ['/displaydns'], { maxBuffer: 1 << 26 }).catch((e) => ({ stdout: e.message }));
  const { stdout: rights } = await run('icacls', [HOSTS]).catch((e) => ({ stdout: e.message }));
  const lines = kept.split(/\r?\n/);
  const about = lines.filter((line, i) => lines.slice(Math.max(0, i - 8), i + 1).some((l) => l.includes(name)) && line.trim());
  return `what Windows remembers of it: ${about.slice(0, 24).map((l) => l.trim()).join(' / ') || 'nothing'}; who can read the hosts file: ${rights.split(/\r?\n/).map((l) => l.replace(HOSTS, '').trim()).filter(Boolean).slice(0, 8).join(' / ')}`;
}
const connect = (host) =>
  new Promise((done) => {
    const socket = net.connect({ host, port: 443, timeout: 4000 });
    const end = (word) => () => (socket.destroy(), done(word));
    socket.on('connect', end('open')).on('timeout', end('no answer'));
    socket.on('error', (e) => done(e.code));
  });
/** A name of our own in the hosts file: it shows whether Windows reads that file at all. */
const OUR_NAME = 'pop-out-smoke.test';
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
    const ours = `\r\n# caf\xe9, for the pop_OUT test\r\n127.0.0.1\t${OUR_NAME} \n\r\n`;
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
  // Something that did not answer before cannot show that the block stops it, nor that it comes back.
  const site = await lookUp('www.youtube.com');
  check(isSomewhere(site), `inconclusive: www.youtube.com had no address before the block either (${site})`);
  let ip = '';
  for (const address of ADDRESSES) ip ||= (await connect(address)) === 'open' ? address : '';
  check(ip, `inconclusive: ${ADDRESSES.join(' and ')} did not answer before the block either`);
  note(`before: www.youtube.com is ${site}, and ${ip} answers; our own line of the hosts file gives ${await lookUp(OUR_NAME)}`);

  await go('navPresets');
  await app.main.press(say('listAdd'), say('listBad'));
  await type('dialog[open] input', ip);
  await app.main.press(say('addAddress', { address: ip }));
  await app.main.press(say('close'));
  await blockMode('strict');
  check(settings().presets[0].blockedIps.includes(ip), 'the address was not saved in the profile');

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
  for (const part of [/Enabled:\s+Yes/, /Direction:\s+Out/, new RegExp(`RemoteIP:\\s+${ip.replaceAll('.', '\\.')}/32`), /Action:\s+Block/]) {
    check(part.test(rule), `the firewall rule has no ${part}: ${rule}`);
  }
  const nowhere = await until('www.youtube.com to lead nowhere', async () => {
    const answer = await lookUp('www.youtube.com');
    if (isSomewhere(answer)) throw new Error(`Windows still gives ${answer}`);
    return answer;
  }, 10_000).catch(async (e) => {
    throw new Error(`${e.message}; our own line gives ${await lookUp(OUR_NAME)}; ${await whereFrom('www.youtube.com')}`);
  });
  // No answer at all would look the same with the network down.
  const other = await lookUp('github.com');
  check(isSomewhere(other), `inconclusive: github.com, which is not blocked, has no address either (${other})`);
  const web = await connect('www.youtube.com');
  check(web !== 'open', 'www.youtube.com still opens');
  const during = await connect(ip);
  check(during !== 'open', `${ip} still answers`);
  note(`during: www.youtube.com leads nowhere (${nowhere}) and does not open (${web}), github.com is ${other}, and ${ip} does not answer (${during})`);
  note(`${lines.length - 2} lines in the hosts file and one firewall rule`);
  await go('navSettings');
  await picture('on');

  // With the block, a distraction is also put away at once.
  await windows.putAway();
  note('YouTube was also put away when it came up');

  await stop();
  await network.isGone('after the session');
  const again = await until('www.youtube.com to have a real address again', async () => {
    const now = await lookUp('www.youtube.com');
    return isSomewhere(now) && now;
  }, 15_000);
  await until(`${ip} to answer again`, async () => (await connect(ip)) === 'open', 15_000);
  note(`after: www.youtube.com is ${again}, and ${ip} answers; hosts and firewall are byte for byte as before`);
}

async function uninstall({ note, look }) {
  check(installedHere, 'this run did not install pop_OUT, so it does not uninstall it');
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
  // The folder is not the last thing it takes away: the shortcuts and its entry in the list come after.
  await until('the shortcuts to go', () => {
    const left = shortcuts();
    if (left.length) throw new Error(`still there: ${left}`);
    return true;
  }, 15_000);
  await until('Windows not to start it any more', async () => (await runValue()) === null);
  const key = 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\pop_OUT';
  await until('it to leave the list of installed apps', () => run('reg', ['query', key]).then(() => false, () => true), 15_000);
  const mine = exists(DATA) ? fs.readdirSync(DATA) : [];
  // Killed while it was saving, it leaves the new copy half done. The next start takes it away.
  const known = (f) => ['state.json', 'state.json.bak', 'session.json'].includes(f.replace(/\.tmp$/, ''));
  check(mine.every(known), `left in ${DATA}: ${mine}`);
  look(`the person's data stays: ${mine.join(', ') || 'nothing'} in %APPDATA%\\${opts.id}, and ${exists(LOCAL_DATA) ? fs.readdirSync(LOCAL_DATA).join(', ') : 'nothing'} in %LOCALAPPDATA%\\${opts.id}`);
}

async function internet({ note }) {
  const { starts } = app;
  check(starts.length > 0, 'the app was never started, so there is nothing to look at');
  const [first] = starts;
  if (app.running()) {
    // Closed as a person does, so that the browser finishes its log.
    await tidy();
    await quit();
  }
  const wrong = [];
  // One that stays open is one more thing to tell, not a reason to keep quiet about the rest.
  await app.browserGone().catch((e) => wrong.push(e.message));

  const silent = new Set();
  let [own, whole] = [0, 0];
  if (!first.newFolder) wrong.push('the first start did not have a new WebView2 folder, and that is when it asks for most');
  if (first.ended - first.at < FIRST_START_MS) wrong.push(`the first start was open for only ${Math.round((first.ended - first.at) / 1000)} s`);
  starts.forEach(({ netLog, port }, i) => {
    try {
      const seen = readNetLog(fs.readFileSync(netLog, 'utf8'));
      check(seen.commandLine.includes(`--remote-debugging-port=${port} `), 'it is the log of another start');
      check(seen.own > 0, "it does not even have the app's own pages");
      own += seen.own;
      whole += seen.whole ? 1 : 0;
      seen.silent.forEach((address) => silent.add(address));
      wrong.push(...seen.out.map((what) => `WebView2, start ${i + 1}: ${what}`));
    } catch (e) {
      wrong.push(`no use in the browser's log of start ${i + 1}: ${e.message}`);
    }
  });
  note(`the browser's own log of ${starts.length} starts (${whole} with their end), the first one open for ${Math.round((first.ended - first.at) / 1000)} s with a new folder: ${own} requests to the app's own pages`);
  if (silent.size) note(`it asked Windows for the way to ${[...silent].join(', ')} and sent nothing there: that is how it learns whether there is IPv6`);

  // A UDP "connection" is only a note that Windows takes; the browser's log says whether anything was sent.
  const isSilent = (udp, address) => udp && silent.has(address);
  // This list never says where a UDP socket goes (`*:*`). One of the first seconds that is gone at the next look
  // is that question to Windows, caught in the act: the two logs say if it sent anything (on a person's computer,
  // only the browser's). One that stays is waiting for others.
  const isGone = ({ line, there, after, stayed }) => line.includes(' UDP ') && there === '*:*' && silent.size > 0 && after <= 5 && !stayed;
  check(sockets.looks > 0, 'nobody looked at the open sockets');
  for (const socket of sockets.seen.values()) {
    const { owner, line, here, there, after } = socket;
    if (owner === 'WebView2' && ((isLocal(here) && isLocal(there)) || isGone(socket))) continue;
    wrong.push(`a socket of ${line} (${after} s after it started)`);
  }
  note(`${sockets.looks} looks at the open sockets of ${sockets.owners.size} processes`);
  if (CI) {
    const seen = await windowsLog.read().catch((e) => void wrong.push(`inconclusive, no use in the log of Windows: ${e.message}`));
    if (seen) {
      const deaf = starts.filter((s) => !seen.heard.has(s.port)).length;
      note(`the log of Windows: ${seen.events} events, ${seen.starts} starts of the app, and this test's own way in at ${seen.heard.size} of them`);
      if (seen.starts < starts.length) wrong.push(`inconclusive: the log of Windows has ${seen.starts} starts of the app, and there were ${starts.length}`);
      if (deaf) wrong.push(`inconclusive: the log of Windows does not have this test's own connection to WebView2 in ${deaf} starts, so it could miss others`);
      for (const { line, program, by, to } of seen.found) {
        if (program !== WEBVIEW || !isSilent(by === 'UDP', to)) wrong.push(`the log of Windows: ${line}`);
      }
    }
  }
  wrong.forEach((what) => log(`    ${what}`));
  check(wrong.length === 0, `${wrong.slice(0, 10).join(' / ')}${wrong.length > 10 ? ` / and ${wrong.length - 10} more, in smoke.log` : ''}`);
  note('nothing was asked for, looked up, connected to or sent, by the app or by its WebView2');
}

// ---------- The run ----------

const FILES = ['state.json', 'state.json.bak', 'session.json'];
/**
 * What the test build had saved before, put aside so that the first start is a first start. This folder
 * only has its name once every copy is in it, so it is always whole; and as long as it exists, what is
 * in DATA belongs to the test. So a run that is killed loses nothing: the next one puts it back.
 */
const ASIDE = `${DATA}.before-the-smoke-test`;
const UNFINISHED = `${ASIDE}.unfinished`;

/** Windows says no while another program, an antivirus for example, is reading what is inside. */
const rename = (from, to) => until(`the folder ${path.basename(to)}`, () => (fs.renameSync(from, to), true));

async function putBack() {
  if (!exists(ASIDE)) return;
  if (app.running()) throw new Error(`the app is still open, so its files stay in ${ASIDE}; the next run puts them back`);
  fs.mkdirSync(DATA, { recursive: true });
  for (const file of FILES) {
    if (exists(path.join(ASIDE, file))) fs.copyFileSync(path.join(ASIDE, file), path.join(DATA, file));
    else fs.rmSync(path.join(DATA, file), { force: true });
  }
  await rename(ASIDE, UNFINISHED);
  fs.rmSync(UNFINISHED, { recursive: true });
}

async function putAside() {
  if (exists(ASIDE)) log('the last run was killed: putting back what it had put aside');
  await putBack();
  fs.rmSync(UNFINISHED, { recursive: true, force: true });
  fs.mkdirSync(UNFINISHED, { recursive: true });
  const there = FILES.filter((file) => exists(path.join(DATA, file)));
  for (const file of there) fs.copyFileSync(path.join(DATA, file), path.join(UNFINISHED, file));
  await rename(UNFINISHED, ASIDE);
  for (const file of there) fs.rmSync(path.join(DATA, file));
}

/** Every part on its own: one that fails must not keep the others from being done. */
async function cleanUp() {
  clearInterval(sockets.timer);
  for (const [what, work] of [
    ['the hosts file', () => network.restore()],
    ['the app', () => app.kill()],
    ['the app that started again', async () => {
      const heir = app.pid && desk.child && (await app.heir());
      if (heir) process.kill(heir);
    }],
    ['the windows of the test', () => windows.close()],
    ['the policy of WebView2', () => policy.remove()],
    ['the saved files', () => CI || putBack()],
    ['PowerShell', () => desk.child?.stdin.end()],
    ['the folder of the test', () => sleep(500).then(() => fs.rmSync(WORK, { recursive: true, force: true, maxRetries: 5, retryDelay: 300 }))],
  ]) {
    await Promise.resolve()
      .then(work)
      .catch((e) => log(`cleaning up, ${what}: ${e.message}`));
  }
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
  const end = stopped ? `\n**The steps after that were not tried:** ${cell(stopped)}\n` : '';
  fs.writeFileSync(path.join(OUT, 'report.md'), `${table}\n${end}`);
  if (process.env.GITHUB_STEP_SUMMARY) fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, `## pop_OUT for Windows, really used\n\n${table}\n${end}`);
  if (stopped) log(stopped);
  if (CI) {
    for (const r of failed) console.log(`::error title=${r.title}::${r.why.replaceAll('\n', ' ')}`);
    for (const r of results) for (const l of r.look) console.log(`::warning title=${r.title}::${l.replaceAll('\n', ' ')}`);
  }
  log(`${results.length - failed.length} of the ${results.length} steps that were tried passed. Pictures and log: ${OUT}`);
  return failed.length === 0 && results.length > 0;
}

const reason = await whyNot();
if (reason) {
  console.error(`Not here: ${reason}.`);
  fs.rmSync(WORK, { recursive: true, force: true });
  process.exit(2);
}

const wholeRun = setTimeout(() => giveUp('the whole test took too long'), (CI ? 11 : 6) * 60_000);
for (const signal of ['SIGINT', 'SIGBREAK']) process.once(signal, () => giveUp('somebody stopped it'));

let passed = false;
fs.mkdirSync(OUT, { recursive: true });
try {
  log(`pop_OUT ${opts.exe ? EXE : `from ${opts.installer}`}, identifier ${opts.id}`);
  if (CI) await windowsLog.on().catch((e) => log((windowsLog.trouble = `Windows cannot write down the connections: ${e.message}`)));
  else await putAside();
  await desk.start();
  sockets.watch();
  await windows.openWork();
  await windows.openYouTube();

  const real = !opts.exe;
  if (real) await step('install', 'Installs without asking anything', install, { limit: 150, needsApp: false, vital: true });
  await step('start', 'The window opens for somebody new, with no errors', firstStart, { needsApp: false });
  await step('session', 'A session: the pet, the pause, the end and the diary', firstSession);
  await step('detour', 'A detour: the pet asks, and its buttons do what they say', distraction, { limit: 120 });
  await step('firm', 'The firm tone: the pet comes, and goes home', firmTone, { limit: 120 });
  if (CI) await step('away', 'A distraction is minimized at once, as the app comes', putAway);
  await step('pet', 'The pet: moving it, its menu, hiding it', petMenu);
  await step('small', 'The small window', smallWindow);
  await step('tray', 'Next to the clock, and a second copy', secondCopy);
  await step('crash', 'Killed in the middle of a session', killed, { limit: 150 });
  await step('report', 'WebView2 crashes: the app comes back, and nobody is told', webViewCrash, { limit: 180 });
  await step('toast', 'Windows notifications while the pet is hidden', notifications, { limit: 180 });
  await step('quit', 'Quitting, and starting as at sign-in', quitAndSignIn, { limit: 150 });
  if (real) {
    await step('sign-in', 'Start with Windows, on and off', signInSwitch);
    await step('block', 'The network block, for one session', networkBlock, { limit: 150 });
    await step('uninstall', 'Killed with the block on, then uninstalled', uninstall, { limit: 150 });
  }
  await step('internet', 'Nothing goes to the internet', internet, { limit: 180, needsApp: false });
} catch (e) {
  if (!stopped) {
    log(`the test itself failed: ${e.stack}`);
    results.push({ title: 'The test itself', ok: false, why: e.message, facts: [], look: [], seconds: 0 });
  }
} finally {
  clearTimeout(wholeRun);
  await cleanUp();
  passed = report();
}
process.exit(passed ? 0 : 1);
