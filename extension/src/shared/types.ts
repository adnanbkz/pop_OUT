// Shared data shapes. Everything here is stored only in the browser
// (chrome.storage.local). Nothing ever leaves the device.

/** English, Simplified Chinese, Spanish, Arabic (right to left), French: the same five as the other apps. */
export type Lang = 'en' | 'zh' | 'es' | 'ar' | 'fr';

export interface Preset {
  id: string;
  name: string;
  emoji: string;
  /** Allowed sites, e.g. "github.com" or "docs.google.com/document". */
  sites: string[];
  /**
   * If true, time keeps counting while the browser isn't the focused app
   * (you are probably in your editor, notes app, etc).
   */
  countOutsideBrowser: boolean;
}

/** The part of a preset that decides what counts as focus. */
export type PresetRules = Pick<Preset, 'sites' | 'countOutsideBrowser'>;

export interface Settings {
  lang: Lang;
  petId: string;
  presets: Preset[];
  /** Seconds on a distracting site before the pet pops out. */
  graceSeconds: number;
  /** Minutes without keyboard/mouse before the timer pauses. */
  idleMinutes: number;
}

/**
 * focus      = on an allowed site, timer advances
 * distracted = on a site that is not in the preset, timer stops
 * neutral    = new tab, settings page, browser in background: timer stops, no nag
 * idle       = no input for a while: timer stops
 * paused     = the user pressed pause / took a break
 */
export type Status = 'focus' | 'distracted' | 'neutral' | 'idle' | 'paused';

export interface Session {
  presetId: string;
  task: string;
  goalMin: number;
  focusedMs: number;
  status: Status;
  /** When the current status started (ms). */
  since: number;
  /** Last time focusedMs was brought up to date (ms). */
  lastTick: number;
  startedAt: number;
  currentHost: string;
  /** How many times each distracting host was visited this session. */
  distractions: Record<string, number>;
  /** Nudges shown during the current distraction streak. */
  streakNudges: number;
  totalNudges: number;
  /** Times you came back to work after a nudge. Optional: older sessions don't have it. */
  comebacks?: number;
  /** Last 25% milestone celebrated (0..3). */
  lastMilestone: number;
  /** If set, the break ends at this time (ms). */
  pausedUntil: number | null;
  done: boolean;
  /**
   * Copy of the preset's rules, refreshed while the preset exists. If the preset is
   * deleted mid-session, the session keeps using this copy instead of getting stuck.
   * Optional because sessions saved by older versions don't have it.
   */
  preset?: PresetRules;
  /** When the pet is due to pop out (ms). Set while distracted, kept through a new tab. */
  nudgeAt?: number | null;
  /** When the timer is next checked (ms): the next minute, milestone or goal. Set only while focused. */
  checkAt?: number | null;
  /**
   * Sites allowed for this session only, with the pet's "Allow" button. They add to the preset's
   * sites and are wiped when the session ends, like the other site names.
   */
  allowed?: string[];
  /**
   * The tab you last worked in, for the nudge's "Take me back". Its id only, never what's in the tab.
   * Not its window: a tab can be dragged to another one, so the window is read when it's needed.
   */
  workTab?: { tabId: number } | null;
}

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
}

/** The three art styles of the built-in pets, as on the website and the other apps. */
export type PetStyle = 'cozy' | 'pixel' | 'studio';

export interface StoredPet {
  manifest: PetManifest;
  /** Data URL (imported pets) or extension URL (built-in pets). */
  sheetUrl: string;
  builtin: boolean;
  /** Built-in pets only. */
  style?: PetStyle;
}

/** Messages sent from the popup / overlay to the background. */
export type Command =
  | { type: 'start'; presetId: string; task: string; goalMin: number }
  | { type: 'stop' }
  | { type: 'pause'; minutes: number | null }
  | { type: 'resume' }
  | { type: 'test-pop' }
  /**
   * Stop counting a site as a distraction. From the pet's bubble it's allowed for this session
   * (the background uses the bubble's own tab, not the name sent). From the popup, toPreset adds
   * it to the running preset for good.
   */
  | { type: 'allow-host'; host: string; toPreset?: boolean }
  /** The nudge's "Take me back": switch to the tab you last worked in. */
  | { type: 'back-to-work' };

/** Message the background sends to the overlay script in a tab. */
export interface PopMessage {
  type: 'pop';
  text: string;
  mood: Mood;
  pet: StoredPet;
  lang: Lang;
  /** Show the "5 min break" button. */
  offerBreak: boolean;
  /** A nudge about this site: offer to allow it for the rest of the session. Empty for none. */
  allowHost?: string;
  /** The first button takes you back to the tab you last worked in (another tab than this one). */
  goBack?: boolean;
  /**
   * The buttons' text, already in the user's language. The background writes them so the
   * script drawn into web pages carries no dictionary (five languages would triple its size).
   */
  labels: PopLabels;
  /** Auto-hide after this many seconds (0 = stay until closed). */
  autoHide: number;
}

export interface PopLabels {
  /** "Take me back", "I'm on it" or "OK", depending on the bubble. */
  first: string;
  break5: string;
  /** "Allow youtube.com this session", or empty when there is no such button. */
  allow: string;
}

/** Every message the background sends to a tab. "focus-pet" is the keyboard shortcut. */
export type TabMessage = PopMessage | { type: 'focus-pet' };
