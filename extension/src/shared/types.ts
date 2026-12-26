// Shared data shapes. Everything here is stored only in the browser
// (chrome.storage.local). Nothing here leaves the device; what the leaderboard and
// the account send is in board.ts and progress.ts.
import type { Pet } from '../../../pets/player.ts';

/** English, Simplified Chinese, Spanish, Arabic (right to left), French: the same five as the other apps. */
export type Lang = 'en' | 'zh' | 'es' | 'ar' | 'fr';

/** Where the pet lives, which is also the colours of everything. 'auto' follows the light or dark mode. */
export type Place = 'paper' | 'obsidian' | 'forest' | 'sakura' | 'butter' | 'matcha';
export type Theme = 'auto' | Place;

/** soft: the pet insists less, and never looks upset. */
export type Tone = 'soft' | 'normal';

/** A kind of work ("profile" on screen): what goes with it and what takes you away. */
export interface Preset {
  id: string;
  name: string;
  /** Not shown any more. Kept so nothing people chose is lost. */
  emoji: string;
  /** Sites that go with the task, e.g. "github.com" or "docs.google.com/document". */
  sites: string[];
  /** Sites that distract: the pet tells you. When a page is on both lists, the more exact entry wins. */
  blocked: string[];
  /** What is on neither list: the pet asks about it (true), or it counts as work (false). */
  askUnlisted: boolean;
  /**
   * If true, time keeps counting while the browser isn't the focused app
   * (you are probably in your editor, notes app, etc).
   */
  countOutsideBrowser: boolean;
}

/** The part of a preset that decides what counts as focus. */
export type PresetRules = Pick<Preset, 'sites' | 'blocked' | 'askUnlisted' | 'countOutsideBrowser'>;

export interface Settings {
  lang: Lang;
  petId: string;
  theme: Theme;
  tone: Tone;
  presets: Preset[];
  /** Seconds on a distracting site before the pet pops out. */
  graceSeconds: number;
  /** Minutes without keyboard/mouse before the timer pauses. */
  idleMinutes: number;
}

/**
 * focus      = on a site that goes with the task, timer advances
 * distracted = on a site that distracts, or on one the pet has to ask about: timer stops
 * neutral    = new tab, settings page, browser in background: timer stops, no nag
 * idle       = no input for a while: timer stops
 * paused     = the user pressed pause / took a break
 */
export type Status = 'focus' | 'distracted' | 'neutral' | 'idle' | 'paused';

export interface Session {
  presetId: string;
  task: string;
  /** The task on the list of the day, to add these minutes to it. */
  taskId?: string;
  goalMin: number;
  focusedMs: number;
  /** The same minutes by local date, so a session that goes past midnight counts on both days. */
  focusByDay?: Record<string, number>;
  status: Status;
  /** When the current status started (ms). */
  since: number;
  /** Last time focusedMs was brought up to date (ms). */
  lastTick: number;
  startedAt: number;
  currentHost: string;
  /** Distracted by a site on neither list: the pet asks instead of telling. */
  asking?: boolean;
  /** How many times each distracting host was visited this session. */
  distractions: Record<string, number>;
  /** Time off task in this detour, up to the last time something else was in front (see driftMs). */
  driftMs?: number;
  /** Work since the last distraction. With 20 s of it the detour is over. */
  workMs?: number;
  /** This detour has touched a site of the "distracts me" list. */
  listed?: boolean;
  /** Nudges shown during this detour, and when the last one was (ms). */
  streakNudges: number;
  nudgedAt?: number;
  /** The pet has nudged and still has to say "welcome back". */
  welcome?: boolean;
  totalNudges: number;
  /** Times you came back to work after a nudge. Optional: older sessions don't have it. */
  comebacks?: number;
  /** Last 25% milestone celebrated (0..3). */
  lastMilestone: number;
  /** If set, the break ends at this time (ms). */
  pausedUntil: number | null;
  /** A pause without an end: when to ask, once, if you want to carry on (ms). */
  remindAt?: number | null;
  done: boolean;
  /**
   * Copy of the preset's rules, refreshed while the preset exists. If the preset is
   * deleted mid-session, the session keeps using this copy instead of getting stuck.
   * Optional because sessions saved by older versions don't have it.
   */
  preset?: PresetRules;
  /** When the pet is due to pop out (ms). Set while distracted, kept through a new tab or a moment of work. */
  nudgeAt?: number | null;
  /** When the timer is next checked (ms): the next minute, milestone or goal. Set only while focused. */
  checkAt?: number | null;
  /**
   * Sites allowed for this session only, with the pet's "It's for the task". They add to the
   * preset's sites and are wiped when the session ends, like the other site names.
   */
  allowed?: string[];
  /**
   * The tab you last worked in, for the nudge's "Take me back". Its id only, never what's in the tab.
   * Not its window: a tab can be dragged to another one, so the window is read when it's needed.
   */
  workTab?: { tabId: number } | null;
  /** The bubble that waits for an answer: which one, in which tab, and the site it is about (null: the pause). */
  bubble?: { stamp: string; tabId: number; host: string | null };
  /** The diary was deleted during this session: what it had by then is not added when it ends. */
  forgotten?: { focusedMs: number; nudges: number; comebacks: number };
}

// ---------- pets ----------

/** The five rows an imported picture has. Our own pets have many more clips (see pets/player.ts). */
export type Mood = 'idle' | 'happy' | 'alert' | 'annoyed' | 'celebrate';

/** Contents of pet.json. See docs/PET_FORMAT.md. */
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
  /** Pixel art: scaled with hard edges, never blurred. */
  pixelated?: boolean;
  rows: Record<Mood, number>;
  /** Its picture is still saved under this older id (one of our pets took it later). */
  savedAs?: string;
}

/** An imported pet as it is saved: its pet.json and its picture as a data: URL. */
export interface StoredPet {
  manifest: PetManifest;
  sheetUrl: string;
}

// ---------- messages ----------

/** Messages sent from the popup / Settings / the pet's bubble to the background. */
export type Command =
  | { type: 'start'; presetId: string; task: string; goalMin: number }
  /** Leave the session. */
  | { type: 'stop' }
  /** The task is done before the time is up. */
  | { type: 'finish' }
  /** The time was up: did you finish it? */
  | { type: 'answer-finish'; answer: 'yes' | 'almost' | 'later' }
  | { type: 'pause'; minutes: number | null }
  | { type: 'resume' }
  | { type: 'test-pop' }
  /**
   * Stop counting a site as a distraction, for this session or (toPreset) for good. From the pet's
   * bubble the background uses the bubble's own tab, not the name sent.
   */
  | { type: 'allow-host'; host: string; toPreset?: boolean }
  /** The nudge's "Take me back": switch to the tab you last worked in. */
  | { type: 'back-to-work' }
  | { type: 'task-add'; text: string }
  | { type: 'task-done'; id: string; done: boolean }
  | { type: 'task-remove'; id: string }
  | { type: 'forget-diary' }
  /** A profile was deleted: no task keeps its id, which holds its name. */
  | { type: 'forget-profile'; id: string }
  /** Days and finished tasks past their time go. Asked for when the popup opens. */
  | { type: 'drop-old' }
  | AccountCommand;

/** What the page of the account asks for. The answer says how it went (see account.ts). */
export type AccountCommand =
  | { type: 'account-code'; email: string }
  | { type: 'account-enter'; email: string; code: string }
  | { type: 'account-sync' }
  | { type: 'account-export' }
  | { type: 'account-leave' }
  | { type: 'account-delete' };

/** What a bubble sends: its answer, and which bubble it is. An old one is not listened to. */
export type Answer = Command & { stamp?: string };

/** nudge: you strayed. ask: is this for the task? pause: still paused? news: nothing to answer. */
export type BubbleKind = 'nudge' | 'ask' | 'pause' | 'news';

/** One answer in the pet's bubble: what it says and what it asks the background to do. */
export interface PopButton {
  label: string;
  look: 'main' | 'small' | 'plain';
  icon?: 'back' | 'play';
  /** Nothing to do but close the bubble when it's missing. */
  send?: Command;
}

/** The colours a bubble needs, from design/retro.css (see themes.ts). */
export interface BubbleColors {
  ink: string;
  text: string;
  muted: string;
  card: string;
  raise: string;
  well: string;
  edge: string;
  brand: string;
  lip: string;
  up: string;
  onBrand: string;
  focus: string;
}

/**
 * What the background sends to the script in a tab, with everything it needs inside: words already
 * translated, the pet's picture, the letters and the colours. So the script carries no dictionary,
 * and pages load no file of the extension.
 */
export interface PopMessage {
  type: 'pop';
  kind: BubbleKind;
  text: string;
  /** "youtube.com, 30 s off task", or empty. */
  about: string;
  /** What the pet does (a clip of pets.json), and how many times. */
  clip: string;
  times: number;
  /** Null when its picture can't be read: the bubble still says it. */
  pet: Pet | null;
  lang: Lang;
  closeLabel: string;
  buttons: PopButton[];
  /** The session and the moment it was drawn for, when it asks something. */
  stamp?: string;
  /** Colours for a light and for a dark system. The same ones when the person chose a place. */
  colors: { light: BubbleColors; dark: BubbleColors };
  /** The pixel letters (woff2) in base64, or empty: then the page's system letters are used. */
  font: string;
  /** Close by itself after this many seconds (0 = stay until closed). */
  autoHide: number;
}

/** Every message the background sends to a tab. "focus-pet" is the keyboard shortcut. */
export type TabMessage = PopMessage | { type: 'focus-pet' } | { type: 'close-pet'; stamp: string };
