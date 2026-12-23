package io.github.adnanbkz.popout.model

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

enum class AppThemeMode(val id: String) {
    AUTO("auto"),
    OBSIDIAN("obsidian"),
    PAPER("paper"),
    FOREST("forest"),
    SAKURA("sakura");

    companion object {
        fun fromId(id: String?): AppThemeMode =
            entries.firstOrNull { it.id.equals(id, ignoreCase = true) } ?: OBSIDIAN
    }
}

enum class BlockMode(val id: String) {
    GENTLE("gentle"),
    SOFT_APP("soft_app"),
    STRICT_SHIELD("strict_shield");

    companion object {
        fun fromId(id: String?): BlockMode =
            entries.firstOrNull { it.id.equals(id, ignoreCase = true) } ?: SOFT_APP
    }
}

enum class Mood(val rowIndex: Int) {
    IDLE(0),
    HAPPY(1),
    ALERT(2),
    ANNOYED(3),
    CELEBRATE(4)
}

enum class PetSize(val id: String, val dp: Int) {
    S("S", 92),
    M("M", 116),
    L("L", 142);

    companion object {
        fun fromId(id: String?): PetSize =
            entries.firstOrNull { it.id.equals(id, ignoreCase = true) } ?: M
    }
}

enum class AppCategory {
    ALLOW,
    DISTRACT,
    BLOCKED,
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
     * Off (default): only allowed apps and pop_OUT move the timer; any other app pauses it without
     * a nudge. On: the old lenient rule, where every app that isn't a distraction or blocked counts.
     */
    val countOtherApps: Boolean = false
)

enum class PetStyle(val id: String) {
    COZY("cozy"),
    PIXEL("pixel"),
    STUDIO("studio"),
    CUSTOM("custom")
}

data class PetDescriptor(
    val id: String,
    val name: String,
    val taglineKey: String,
    val assetPath: String? = null,
    val customFileName: String? = null,
    val isBuiltIn: Boolean = true,
    val style: PetStyle = PetStyle.COZY,
    val pixelated: Boolean = false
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
    val theme: AppThemeMode = AppThemeMode.OBSIDIAN,
    val petId: String = "pip",
    val graceSec: Int = 8,
    val repeatSec: Int = 60,
    val idlePauseSec: Int = 120,
    val floatingPetEnabled: Boolean = true,
    val floatingPetSize: PetSize = PetSize.M,
    val floatingPetX: Int = 24,
    val floatingPetY: Int = 260,
    val floatingPetShowTimer: Boolean = true,
    val hapticsEnabled: Boolean = true,
    /** "Calm pet": a still pet with no bouncing or hearts (also on when Android's animations are off). */
    val calmPet: Boolean = false,
    /** False only on a fresh install, until the first-run intro is finished or skipped. */
    val onboardingDone: Boolean = false
)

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
    val untrackedSec: Int = 0
)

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
    val nudges: Int = 0,
    val lastNudgeElapsedMs: Long? = null,
    /** The app of the current visit. It stays while the user passes through the home screen. */
    val pkg: String? = null,
    /** This visit is already in the distraction count. */
    val counted: Boolean = false,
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
    /** Focused milliseconds that don't make a whole second yet; kept so nothing is lost between ticks. */
    val focusCarryMs: Int = 0,
    val lastTickElapsedMs: Long = 0L,
    val lastTickWallMs: Long = 0L,
    /** Android's boot counter when the session was saved; tells an app restart from a phone reboot. */
    val bootCount: Int = -1,
    /** False when pop_OUT can't see which app is open (no Usage Access): the session is a plain timer. */
    val tracking: Boolean = true,
    /** Focus seconds counted while tracking was off. */
    val untrackedSec: Int = 0,
    val distractCount: Int = 0,
    val blockedCount: Int = 0,
    val lastMilestone: Int = 0,
    /** End of the current break on the monotonic clock; 0 when there is no break. */
    val breakUntilElapsedMs: Long = 0L,
    val allowOncePkg: String? = null,
    val currentPkg: String? = null,
    val currentAppLabel: String? = null,
    val currentCategory: AppCategory = AppCategory.SELF,
    /** When the distraction in front was opened; null on any other app. */
    val offTaskSinceElapsedMs: Long? = null,
    val detour: Detour = Detour(),
    val completed: Boolean = false,
    val completedSummary: SessionSummary? = null
) {
    fun isOnBreak(nowElapsedMs: Long): Boolean = breakUntilElapsedMs > nowElapsedMs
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
    val customPets: List<PetDescriptor> = emptyList(),
    val stats: Map<String, DailyStat> = emptyMap(),
    val lastSessionSummary: SessionSummary? = null,
    /** Only filled when writing to or reading from disk, so a running session survives the app being killed. */
    val runningSession: FocusSession? = null
)

data class OverlayMessage(
    val mood: Mood,
    val title: String,
    val body: String,
    val pkg: String? = null,
    val showActions: Boolean = false,
    val createdAtMs: Long = 0L
)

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
