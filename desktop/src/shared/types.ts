// Shared data shapes of the desktop app. Everything is kept on this computer, in one folder of the
// user (storage.rs says which on each system).
import type { Feats } from '../../../pets/achievements.ts';
import type { Growth, Together } from '../../../pets/growth.ts';
import type { Pet } from '../../../pets/player.ts';

export type Lang = 'en' | 'zh' | 'es' | 'ar' | 'fr';

export type Theme = 'auto' | 'obsidian' | 'paper' | 'forest' | 'sakura' | 'butter' | 'matcha';

export type AmbientSound = 'off' | 'rain' | 'brown' | 'drone';

/**
 * nudge  = gentle mode: pet pops out and timer freezes on distractions (no window/network blocking)
 * shield = Zero-Admin Instant Shield: immediately minimizes explicitly blocked apps/tabs & restores work window
 * strict = Full OS Network Block (only on Windows): Instant Shield + Windows hosts (domains) + Windows Defender Firewall (IPs/CIDRs)
 */
export type BlockMode = 'nudge' | 'shield' | 'strict';

export interface ShieldPlan {
  domains: string[];
  ips: string[];
  blockedApps: string[];
  expiresAtMs: number;
}

export interface ShieldStatus {
  osActive: boolean;
  domainsCount: number;
  ipsCount: number;
  domains: string[];
  ips: string[];
  expiresAtMs: number | null;
  staleRecovery: boolean;
  isElevated: boolean;
}

export interface ShieldApplyResult {
  ok: boolean;
  cancelled: boolean;
  message: string;
  status: ShieldStatus;
}

export type PetSize = 'sm' | 'md' | 'lg';

export interface PetPosition {
  x: number;
  y: number;
}

export type OverlayCorner = 'bottom-right' | 'bottom-left' | 'top-right' | 'top-left';

export interface Preset {
  id: string;
  name: string;
  emoji: string;
  /** Allowed apps, by the name the rules know them by on every system ("code.exe", "winword.exe"). */
  apps: string[];
  /** Allowed browser tab title / site keywords (e.g. "github", "docs.google", "wikipedia"). */
  browserKeywords: string[];
  /** Explicit distraction apps or browser keywords that always count as off-track. */
  blockedKeywords: string[];
  /** Explicit IPv4 / IPv6 / CIDR addresses blocked via Windows Defender Firewall in strict mode. */
  blockedIps?: string[];
  /** If true, unmatched browser tabs count as focused unless they hit blockedKeywords. */
  allowUnknownBrowsers: boolean;
  /** The same for apps that are on no list. */
  allowUnknownApps?: boolean;
}

/**
 * How the pet reminds you. soft = twice at most and never away from its place; normal = the same
 * words as always, from its place; firm = it comes to the middle of the screen.
 */
export type Tone = 'soft' | 'normal' | 'firm';

export interface Settings {
  lang: Lang;
  theme: Theme;
  petId: string;
  presets: Preset[];
  /** Seconds on a distracting app/tab before the pet pops out. */
  graceSeconds: number;
  /** Seconds between repeat nudges if the user stays distracted. */
  nudgeRepeatSeconds: number;
  /** Minutes without keyboard or mouse before pausing. */
  idleMinutes: number;
  /** Which corner of the screen the floating pet starts in. */
  overlayCorner: OverlayCorner;
  /** Keep the pet on the desktop, always in sight. */
  desktopPetEnabled: boolean;
  /** Size of the pet on the desktop: each of its pixels takes 2, 3 or 4 of the screen's. */
  petSize: PetSize;
  /** Saved physical screen anchor (x, y) when the user drags the pet on the desktop. */
  petPosition: PetPosition | null;
  /** Periodic motivational bubble interval in minutes (0 = off, 5, 15, 30). */
  motivationIntervalMin: number;
  /** Optional custom user motivational phrases (falls back to localized built-in pool when empty). */
  motivationPhrases: string[];
  /** How the pet reminds you. */
  tone: Tone;
  /** Play subtle offline synthesized chimes for nudges and milestones. */
  soundEnabled: boolean;
  /** Optional offline synthesized focus soundscape (off by default). */
  ambientSound: AmbientSound;
  /** Ambient soundscape volume (0.05..1). */
  ambientVolume: number;
  /** How pop_OUT enforces blocked distractions during a focus session. */
  blockMode: BlockMode;
  /** Optional: ask blocked apps to close, as their own close button does, instead of putting them away. */
  shieldCloseApps: boolean;
  /** The X hides the window in the tray instead of quitting. */
  minimizeToTray: boolean;
  /** Start pop_OUT when the user signs in. */
  launchAtStartup: boolean;
  /** Global keyboard shortcuts (P pause, B close the bubble, F start the last task). Off by default. */
  hotkeys: HotkeyMode;
}

export type HotkeyMode = 'off' | 'ctrl-alt-shift' | 'ctrl-alt';

/**
 * focus      = allowed app or allowed browser tab; focus timer advances
 * distracted = non-allowed app or blocked browser tab; timer freezes, pet pops out after grace period
 * neutral    = taskbar, Start menu, desktop, pop_OUT itself, empty browser new tab
 * idle       = no keyboard/mouse input for idleMinutes; timer freezes
 * paused     = manually paused or on a 5-minute break
 */
export type Status = 'focus' | 'distracted' | 'neutral' | 'idle' | 'paused';

export type Mood = 'idle' | 'happy' | 'alert' | 'annoyed' | 'celebrate';

/**
 * How much the system tells about the window in front: the app and its title, only the app (a
 * browser is then one app, whatever the page), or not even that.
 */
export type Sees = 'titles' | 'apps' | 'nothing';

export interface ActiveWindow {
  processName: string;
  windowTitle: string;
  exePath: string;
  isSelf: boolean;
  idleSeconds: number;
  timestamp: number;
  /** Left out: titles, as on Windows. */
  sees?: Sees;
}

export interface RunningApp {
  processName: string;
  windowTitle: string;
  exePath: string;
}

export interface Session {
  presetId: string;
  /** The task of the day this session works on, if it is on the list. */
  taskId?: string;
  task: string;
  goalMin: number;
  focusedMs: number;
  distractedMs: number;
  status: Status;
  /** Timestamp when current status began (ms). */
  since: number;
  /** Last timestamp focusedMs / distractedMs were banked (ms). */
  lastTick: number;
  startedAt: number;
  /** Friendly name of the currently active app or browser page. */
  currentTarget: string;
  /** The app, by the name the rules know it by, in small letters ("code.exe"). */
  currentProcess: string;
  /** Raw window title. */
  currentTitle: string;
  /** Visits per distraction during this session, under a privacy-safe name (statsKey). */
  distractions: Record<string, number>;
  /** Visits per exact target (may be a title fragment), for the live "N times" nudge. Memory only. */
  targetVisits?: Record<string, number>;
  /** Number of distraction attempts actively intercepted by the Focus Shield. */
  shieldBlocks?: number;
  /** Apps/targets temporarily allowed for the remainder of this session. */
  tempAllowed: string[];
  /** Nudges shown during the current detour (see driftMs); at most MAX_NUDGES, then the pet waits quietly. */
  streakNudges: number;
  totalNudges: number;
  /** Timestamp of the last distraction nudge shown (ms, or null if none in this detour). */
  lastNudgeAt: number | null;
  /** Last 25% milestone celebrated (0..3). */
  lastMilestone: number;
  /** If set, break/pause ends at this timestamp (ms). Number.MAX_SAFE_INTEGER for indefinite pause. */
  pausedUntil: number | null;
  done: boolean;
  /** Copy of the preset taken at start, so deleting it mid-session can't leave the session stuck. */
  presetSnapshot?: Preset;
  /** Idle checks in a row with nobody back yet; spaces out the fallback check (see nextDeadlineMs). */
  idleChecks?: number;
  /** The pet already asked about this pause (once per pause). */
  pauseReminded?: boolean;
  /** True from a nudge until its "welcome back": it survives a neutral, idle or paused stop on the
   *  way back to work (Alt-Tab, taskbar, a break). */
  pendingBack?: boolean;
  /**
   * Watched time off task in the current detour. A detour covers every distraction the user hops
   * through and ends only after BACK_ON_TRACK_MS of real work, a break, or time away.
   */
  driftMs?: number;
  /** Work done since the last distraction; ends the detour once it reaches BACK_ON_TRACK_MS. */
  onTaskMs?: number;
  /** This detour went through something on the blocked list, so the pet does not give it extra time. */
  detourBlocked?: boolean;
  /** Distraction the user was last on without working since, so Alt-Tab and back is one visit. Memory only. */
  lastDetour?: string;
  /** Focused ms per local day (YYYY-MM-DD), so a session that crosses midnight is filed under both days. */
  focusByDay?: Record<string, number>;
  /** How the session went, stretch by stretch: [status, ms] (no apps or titles). */
  timeline?: Array<[Status, number]>;
  /**
   * In session.json: the network block was on when this was saved. Quit removes it, so a resumed
   * Strict session turns it back on only if it was on (not if the user declined or removed it).
   */
  networkBlockOn?: boolean;
  /**
   * Set by "Reset local history" during the session: the focus and nudges it had by then. They
   * still count toward the goal and the summary, but are never added to the new history.
   */
  forgottenFocusMs?: number;
  forgottenNudges?: number;
}

export interface DailyStat {
  /** Local date string YYYY-MM-DD. */
  date: string;
  focusedMs: number;
  sessionsCompleted: number;
  nudges: number;
  distractions: Record<string, number>;
}

/** Contents of pet.json, the format people import (one row per mood). Ours is in pets/player.ts. */
export interface PetManifest {
  format: 1;
  id: string;
  name: string;
  author?: string;
  sheet: string;
  frameWidth: number;
  frameHeight: number;
  frames: number;
  fps: number;
  pixelated?: boolean;
  rows: Record<Mood, number>;
}

/** An imported pet, as it is saved. */
export interface StoredPet {
  manifest: PetManifest;
  /** The picture, as a PNG data URL. */
  sheetUrl: string;
  builtin: boolean;
}

/** Time left on the running session, as the desktop pet shows it (see petsync.ts). */
export interface PetTimer {
  /** Time left when the snapshot was made (or for good, while the clock is frozen). */
  leftMs: number;
  /** While focus time is counted: when the goal is reached if focus goes on. Null = frozen. */
  endsAt: number | null;
}

export interface DesktopPetState {
  visible: boolean;
  petId: string;
  /** The pet and its image: sent only when it changed, since an imported image can be ~1 MB. */
  pet?: Pet;
  /** The clip it plays while nothing is being said. */
  clip: string;
  lang: Lang;
  theme: Exclude<Theme, 'auto'>;
  corner: OverlayCorner;
  petSize: PetSize;
  petPosition: PetPosition | null;
  status: Status | 'ready';
  timer: PetTimer | null;
  hasSession: boolean;
  isPaused: boolean;
  soundEnabled: boolean;
}

export interface OverlayPayload {
  /** Set by the Rust side on pop-show: the id to send back when this bubble closes. */
  showId?: number;
  text: string;
  /** A small line above the words: "40 seconds on YouTube". */
  about?: string;
  clip: string;
  pet: Pet;
  lang: Lang;
  theme: Exclude<Theme, 'auto'>;
  corner: OverlayCorner;
  petSize: PetSize;
  offerBreak: boolean;
  /** When set, shows an "Allow this session" action for this target (it stays allowed until the session ends). */
  allowTarget: string | null;
  /** When set, also shows "Always allow in {preset}" with this label (adds it to the preset for good). */
  alwaysAllowLabel?: string | null;
  /** Auto-hide bubble after this many seconds (0 = stay until dismissed). */
  autoHide: number;
  soundEnabled: boolean;
  /** When true, pet walks smoothly across the monitor toward center before showing its message bubble. */
  walkIn?: boolean;
  /** Set by the Rust side: the pet ambushed from the top of the screen, so show the big shout bubble. */
  ambush?: boolean;
  /** What it is about: a nudge gets the way back to work, the rest only a "close". */
  kind: BubbleKind;
}

export type BubbleKind = 'nudge' | 'ask' | 'pause' | 'news';

export interface PersistedState {
  version: 1;
  settings: Settings;
  customPets: StoredPet[];
  history: DailyStat[];
  lastPresetId: string;
  lastGoalMin: number;
  /** startedAt of the last session merged into history. The running session is saved in its own
   *  small file; if the app stops between saving history and clearing that file, this prevents
   *  counting it twice on the next launch. */
  lastBankedSessionStart?: number;
  /** 2 = distraction stats never hold window titles (older history was scrubbed once on load). */
  historyFormat?: 2;
  /** The last few tasks started, newest first, to start again in one click. */
  recentTasks?: RecentTask[];
  /** The tasks of the day. */
  tasks?: Task[];
  /** How far each pet has got: its hours with the person and its form (pets/growth.ts). */
  growth?: Growth;
  /** What the achievements add up, and the ones won (pets/achievements.ts). */
  feats?: Feats;
  /** Which pets have been there in the running session, if the person changed pet. Gone when it ends. */
  together?: Together;
  /** The new pets were announced to someone who already had pop_OUT. */
  metMofle?: boolean;
  /** The one-time "I started with the computer, I'm in the tray" message was shown. */
  trayHelloShown?: boolean;
}

/** A task of the day: only what the person typed and the minutes really worked. */
export interface Task {
  id: string;
  text: string;
  /** YYYY-MM-DD it is planned for. Open tasks stay on the list the next days. */
  day: string;
  status: 'open' | 'done';
  /** Real focus spent on it, all days together. */
  focusedMs: number;
  sessions: number;
  /** The last day it was worked on, and how much that day. */
  workedOn?: string;
  workedMs?: number;
  doneAt?: number;
  /** The profile and length used the last time. */
  presetId?: string;
  goalMin?: number;
}

/** A task the user ran before: what they typed, with which preset, for how long. */
export interface RecentTask {
  task: string;
  presetId: string;
  goalMin: number;
}
