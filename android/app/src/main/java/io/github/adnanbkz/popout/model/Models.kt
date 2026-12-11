package io.github.adnanbkz.popout.model

enum class Lang(val code: String, val nativeName: String, val isRtl: Boolean) {
    EN("en", "English", false),
    ZH("zh", "中文", false),
    ES("es", "Español", false),
    AR("ar", "العربية", true),
    FR("fr", "Français", false);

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
    val blockDomains: List<String>,
    val blockIps: List<String>,
    val blockMode: BlockMode = BlockMode.SOFT_APP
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
    val lang: Lang = Lang.EN,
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
    val hapticsEnabled: Boolean = true
)

data class SessionSummary(
    val task: String,
    val presetId: String,
    val focusedSec: Int,
    val goalSec: Int,
    val distractCount: Int,
    val blockedCount: Int,
    val completedAtMs: Long,
    val reachedGoal: Boolean
)

data class FocusSession(
    val active: Boolean = false,
    val task: String = "",
    val presetId: String = "code",
    val durationSec: Int = 25 * 60,
    val startedAtMs: Long = 0L,
    val focusedSec: Int = 0,
    val lastTickAtMs: Long = 0L,
    val distractCount: Int = 0,
    val blockedCount: Int = 0,
    val lastMilestone: Int = 0,
    val breakUntilMs: Long = 0L,
    val allowOncePkg: String? = null,
    val currentPkg: String? = null,
    val currentAppLabel: String? = null,
    val currentCategory: AppCategory = AppCategory.SELF,
    val offTaskSinceMs: Long? = null,
    val lastNudgeAtMs: Long? = null,
    val nudgeCountForCurrentPkg: Int = 0,
    val completed: Boolean = false,
    val completedSummary: SessionSummary? = null
)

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
    val lastSessionSummary: SessionSummary? = null
)

data class OverlayMessage(
    val mood: Mood,
    val title: String,
    val body: String,
    val pkg: String? = null,
    val showActions: Boolean = false,
    val createdAtMs: Long = 0L
)

data class ShieldRuntimeStatus(
    val vpnActive: Boolean = false,
    val blockedDomainsCount: Int = 0,
    val blockedIpsCount: Int = 0,
    val blockedHits: Int = 0,
    val lastBlockedTarget: String? = null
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
