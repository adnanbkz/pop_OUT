package io.github.adnanbkz.popout.model

import io.github.adnanbkz.popout.BuildConfig
import io.github.adnanbkz.popout.core.ShieldMode

/**
 * [localeTag] is what Android's per-app language setting stores (and what dates are formatted
 * with). [latinScript] is false for scripts that break apart with the tight letter spacing used
 * on Latin headlines (Arabic letters join, Chinese has no letter spacing at all).
 */
enum class Lang(
    val code: String,
    val nativeName: String,
    val isRtl: Boolean,
    val localeTag: String,
    val latinScript: Boolean
) {
    EN("en", "English", false, "en", true),
    ZH("zh", "中文", false, "zh-Hans", false),
    ES("es", "Español", false, "es", true),
    AR("ar", "العربية", true, "ar", false),
    FR("fr", "Français", false, "fr", true);

    companion object {
        fun fromCode(code: String?): Lang =
            entries.firstOrNull { it.code.equals(code, ignoreCase = true) } ?: EN
    }
}

/** Each theme is a place where the pet lives; AUTO is the study by day and the attic by night. */
enum class AppThemeMode(val id: String) {
    AUTO("auto"),
    PAPER("paper"),
    OBSIDIAN("obsidian"),
    FOREST("forest"),
    SAKURA("sakura"),
    BUTTER("butter"),
    MATCHA("matcha");

    companion object {
        fun fromId(id: String?): AppThemeMode =
            entries.firstOrNull { it.id.equals(id, ignoreCase = true) } ?: AUTO
    }
}

/** How the pet reminds: SOFT asks twice at most, FIRM comes to the middle of the screen. */
enum class Tone(val id: String) {
    SOFT("soft"),
    NORMAL("normal"),
    FIRM("firm");

    companion object {
        fun fromId(id: String?): Tone = entries.firstOrNull { it.id == id } ?: NORMAL
    }
}

enum class BlockMode(val id: String) {
    GENTLE("gentle"),
    SOFT_APP("soft_app"),
    STRICT_SHIELD("strict_shield");

    companion object {
        /** The ones this build has: Google Play's leaves the network block out. */
        val available: List<BlockMode> = entries.filter { BuildConfig.NETWORK_BLOCK || it != STRICT_SHIELD }

        fun fromId(id: String?): BlockMode =
            available.firstOrNull { it.id.equals(id, ignoreCase = true) } ?: SOFT_APP
    }
}

/** [zoomDp] is how many dp one of the pet's squares takes; on screen it is a whole number of pixels. */
enum class PetSize(val id: String, val zoomDp: Float) {
    S("S", 2f),
    M("M", 2.5f),
    L("L", 3f);

    companion object {
        fun fromId(id: String?): PetSize =
            entries.firstOrNull { it.id.equals(id, ignoreCase = true) } ?: M
    }
}

enum class AppCategory {
    ALLOW,
    DISTRACT,
    BLOCKED,

    /** On neither list of the profile: the timer stops and, after a while, the pet asks. */
    UNLISTED,

    /** The home screen, calls, keyboards and other system screens: never a distraction. */
    NEUTRAL,
    SELF
}

data class Preset(
    val id: String,
    val name: String,
    val iconKey: String,
    val accentHex: Long,
    val allowApps: List<String>,
    val distractApps: List<String>,
    val blockApps: List<String>,
    val blockIps: List<String>,
    val blockMode: BlockMode = BlockMode.SOFT_APP,
    /**
     * Off (default): only allowed apps and pop_OUT move the timer, and the pet asks about an app
     * that is on neither list. On: every app that isn't a distraction or blocked counts as work.
     */
    val countOtherApps: Boolean = false
)

/** A pet the person brought: a picture with 4 columns and 5 rows (see SpriteImporter). */
data class CustomPet(
    val id: String,
    val name: String,
    val fileName: String
)

data class Settings(
    /** The language the app shows right now (worked out from [langAuto] and the phone's languages). */
    val lang: Lang = Lang.EN,
    /** True (the default) to follow the phone's language; false once the user picks one. */
    val langAuto: Boolean = true,
    /**
     * The per-app language Android held the last time we looked ("" for none). If it differs now,
     * the user changed it in Android's settings, and that choice wins (see LanguageResolver).
     */
    val langSystemTag: String = "",
    val theme: AppThemeMode = AppThemeMode.AUTO,
    val petId: String = "mofle",
    val tone: Tone = Tone.NORMAL,
    val graceSec: Int = 8,
    val repeatSec: Int = 60,
    val idlePauseSec: Int = 120,
    val floatingPetEnabled: Boolean = true,
    val floatingPetSize: PetSize = PetSize.M,
    val floatingPetX: Int = 24,
    val floatingPetY: Int = 260,
    val floatingPetShowTimer: Boolean = true,
    val hapticsEnabled: Boolean = true,
    /** "Calm pet": a pet that keeps still (also on when Android's animations are off). */
    val calmPet: Boolean = false,
    /** False only on a fresh install, until the first-run intro is finished or skipped. */
    val onboardingDone: Boolean = false,
    /** False after updating from a version with ten pets, until the news about them is read. */
    val metNewPets: Boolean = true
)

/** What a stretch of a session was. The bar at the end shows these three and nothing else. */
enum class StretchKind(val id: String) {
    FOCUS("focus"),
    OFF("off"),

    /** Breaks, the home screen, calls, or the screen off. */
    AWAY("away")
}

data class Stretch(val kind: StretchKind, val ms: Long)

/** What the person said to "Did you finish it?". */
enum class FinishAnswer(val id: String) {
    /** Not asked: the session was stopped before its time. */
    NONE("none"),
    PENDING("pending"),
    YES("yes"),
    LATER("later");

    companion object {
        fun fromId(id: String?): FinishAnswer = entries.firstOrNull { it.id == id } ?: NONE
    }
}

data class SessionSummary(
    val task: String,
    val presetId: String,
    val focusedSec: Int,
    val goalSec: Int,
    val distractCount: Int,
    val blockedCount: Int,
    val completedAtMs: Long,
    val reachedGoal: Boolean,
    /** Seconds counted while pop_OUT couldn't see which app was open (timer-only). */
    val untrackedSec: Int = 0,
    /** The task of the day this session was for, if it is on the list. */
    val taskId: String? = null,
    val timeline: List<Stretch> = emptyList(),
    val answer: FinishAnswer = FinishAnswer.NONE
)

/** One task of the day (see DayTasks). It is done when it has [doneAtMs]. */
data class DayTask(
    val id: String,
    val text: String,
    /** YYYY-MM-DD it was planned for. Open tasks stay on the list the next days. */
    val day: String,
    /** Real focus spent on it, all days together. */
    val focusedMs: Long = 0L,
    val sessions: Int = 0,
    /** The last day it was worked on, and how much that day. */
    val workedOn: String? = null,
    val workedMs: Long = 0L,
    val doneAtMs: Long? = null,
    /** The profile and length used the last time. */
    val presetId: String? = null,
    val goalMin: Int? = null
) {
    val done: Boolean get() = doneAtMs != null
}

/**
 * One stretch away from the task. It covers every distraction the user hops through, so opening
 * another one doesn't restart the grace period or the nudges. Only 20 s of real work, a break or
 * time away starts a new one (see FocusEngine).
 */
data class Detour(
    /** Time on distractions and blocked apps so far. */
    val driftMs: Long = 0L,
    /** Real work since the last distraction. Less than 20 s is only a peek. */
    val workMs: Long = 0L,
    /** It went through something the profile lists as a distraction, so the grace period isn't doubled. */
    val listed: Boolean = false,
    val nudges: Int = 0,
    val lastNudgeElapsedMs: Long? = null,
    /** The app of the current visit. It stays while the user passes through the home screen. */
    val pkg: String? = null,
    /** This visit is already in the distraction count. */
    val counted: Boolean = false,
    /** The pet has asked about this visit, so the diary has the name of its app. */
    val asked: Boolean = false,
    /** The pet nudged and hasn't welcomed the user back yet. */
    val welcomeDue: Boolean = false,
    /** How many times App Shield stepped in since the blocked app came to the front. */
    val shieldTries: Int = 0,
    val lastShieldElapsedMs: Long? = null
)

/**
 * A running (or just finished) focus session.
 *
 * Durations are measured on the monotonic clock (SystemClock.elapsedRealtime, fields ending in
 * "ElapsedMs"), so changing the phone's clock can't add or remove focus time. Fields ending in
 * "WallMs" or "AtMs" use the normal clock and are only for dates, summaries and lining up with
 * Android's app-usage events.
 */
data class FocusSession(
    val active: Boolean = false,
    val task: String = "",
    val presetId: String = "code",
    val durationSec: Int = 25 * 60,
    val startedAtMs: Long = 0L,
    val focusedSec: Int = 0,
    /** The seconds of each local day (YYYY-MM-DD). Less than [focusedSec] once the diary was deleted halfway. */
    val focusedByDay: Map<String, Int> = emptyMap(),
    /** Focused milliseconds that don't make a whole second yet; kept so nothing is lost between ticks. */
    val focusCarryMs: Int = 0,
    val lastTickElapsedMs: Long = 0L,
    val lastTickWallMs: Long = 0L,
    /**
     * The clock moved on without looking at the app switches since this moment (the screen came on), so
     * the next check still has to.
     */
    val unreadSinceElapsedMs: Long? = null,
    /**
     * When Android says that the last app switch this session knows was made (0 for none), so that none
     * is counted twice.
     */
    val lastSwitchWallMs: Long = 0L,
    /** The screen was off or locked at the last check: from there on nobody was working. */
    val away: Boolean = false,
    /** Android's boot counter when the session was saved; tells an app restart from a phone reboot. */
    val bootCount: Int = -1,
    /** False when pop_OUT can't see which app is open (no Usage Access): the session is a plain timer. */
    val tracking: Boolean = true,
    /** Focus seconds counted while tracking was off. */
    val untrackedSec: Int = 0,
    val distractCount: Int = 0,
    val blockedCount: Int = 0,
    val lastMilestone: Int = 0,
    /** End of the current break on the monotonic clock; 0 for no break, [OPEN_PAUSE] for a pause without an end. */
    val breakUntilElapsedMs: Long = 0L,
    /** When the pause or break began. */
    val pausedSinceElapsedMs: Long = 0L,
    /** The one reminder of a forgotten pause was given. */
    val pauseReminded: Boolean = false,
    /** The person removed the network block for the rest of this session. */
    val networkOff: Boolean = false,
    /** The task of the day this session is for, if it is on the list. */
    val taskId: String? = null,
    val timeline: List<Stretch> = emptyList(),
    /** How many times each app took the person away. Only in memory, never saved. */
    val visits: Map<String, Int> = emptyMap(),
    val allowOncePkg: String? = null,
    /** Apps the person said are for the task, for the rest of this session. */
    val sessionAllowed: Set<String> = emptySet(),
    val currentPkg: String? = null,
    val currentAppLabel: String? = null,
    val currentCategory: AppCategory = AppCategory.SELF,
    /** When the distraction in front was opened; null on any other app. */
    val offTaskSinceElapsedMs: Long? = null,
    val detour: Detour = Detour(),
    val completed: Boolean = false,
    val completedSummary: SessionSummary? = null
) {
    /** On a break or paused: no reminders, no blocks, and the time doesn't count. */
    fun isOnBreak(nowElapsedMs: Long): Boolean = breakUntilElapsedMs > nowElapsedMs

    /** Paused until the person says otherwise. */
    val isPaused: Boolean get() = breakUntilElapsedMs == OPEN_PAUSE

    /** The app switches from here on are still to be read. */
    val readFromElapsedMs: Long get() = unreadSinceElapsedMs ?: lastTickElapsedMs

    val leftSec: Int get() = (durationSec - focusedSec).coerceAtLeast(0)

    /** Minutes left, rounded up: what every timer outside the app shows. */
    val leftMin: Int get() = (leftSec + 59) / 60

    companion object {
        const val OPEN_PAUSE = Long.MAX_VALUE
    }
}

data class DailyStat(
    val dateKey: String,
    val focusedSec: Int = 0,
    val sessionsCompleted: Int = 0,
    val distractions: Map<String, Int> = emptyMap(),
    val blocks: Int = 0
)

data class PersistedState(
    val settings: Settings = Settings(),
    val presets: List<Preset> = emptyList(),
    val activePresetId: String = "code",
    val customPets: List<CustomPet> = emptyList(),
    val tasks: List<DayTask> = emptyList(),
    val stats: Map<String, DailyStat> = emptyMap(),
    val lastSessionSummary: SessionSummary? = null,
    /** Only filled when writing to or reading from disk, so a running session survives the app being killed. */
    val runningSession: FocusSession? = null
)

/** What the pet is saying, and what the person can answer. */
data class PetMessage(
    val text: String,
    /** What the pet does while it says it (a clip of pets.json). */
    val clip: String,
    /** A small line above it: which app, and for how long. */
    val about: String? = null,
    /** In the order of the buttons. */
    val answers: Set<PetAnswer> = emptySet(),
    /** The app it is about, for the answers that allow it. */
    val pkg: String? = null,
    /** How long the bubble stays. */
    val showMs: Long = 5_000L,
    val createdAtMs: Long = 0L
)

/** What the person can answer. [key] is the text of the button. */
enum class PetAnswer(val key: String) {
    TAKE_ME_BACK("takeBack"),

    /** Both start the same five minutes of break. */
    FIVE_MINUTES("giveMe5"),
    BREAK("break5"),

    /** The app counts as work until the session ends. */
    FOR_THE_TASK("itIsWork"),

    /** For an app with a lock: it opens this time, and the lock is back once they leave it. */
    JUST_ONCE("justOnce"),
    ALWAYS_ALLOW("alwaysAllowIn"),
    CARRY_ON("resume"),
    STAY_PAUSED("stillPaused"),
    STOP("stop"),
    OPEN_APP("petMenuOpen"),
    HIDE_PET("petHideNow")
}

/**
 * What Full Shield is doing right now, for the status line. Counts only: no record of which
 * addresses were contacted is kept.
 */
data class ShieldRuntimeStatus(
    val vpnActive: Boolean = false,
    val mode: ShieldMode = ShieldMode.OFF,
    val blockedAppsCount: Int = 0,
    val blockedIpsCount: Int = 0,
    /** IPs in the profile that aren't used because the profile also blocks apps. */
    val ignoredIpsCount: Int = 0
)

data class ValidatedIpRoute(
    val address: String,
    val prefixLength: Int,
    val isIpv6: Boolean,
    val canonical: String
)

data class InstalledAppInfo(
    val packageName: String,
    val label: String
)
