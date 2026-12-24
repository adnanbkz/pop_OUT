package io.github.adnanbkz.popout.data

import io.github.adnanbkz.popout.core.AppCatalog
import io.github.adnanbkz.popout.core.DayTasks
import io.github.adnanbkz.popout.core.FocusHistory
import io.github.adnanbkz.popout.core.PresetRules
import io.github.adnanbkz.popout.model.AppCategory
import io.github.adnanbkz.popout.model.AppThemeMode
import io.github.adnanbkz.popout.model.BlockMode
import io.github.adnanbkz.popout.model.CustomPet
import io.github.adnanbkz.popout.model.DailyStat
import io.github.adnanbkz.popout.model.DayTask
import io.github.adnanbkz.popout.model.Detour
import io.github.adnanbkz.popout.model.FinishAnswer
import io.github.adnanbkz.popout.model.FocusSession
import io.github.adnanbkz.popout.model.Lang
import io.github.adnanbkz.popout.model.PersistedState
import io.github.adnanbkz.popout.model.PetSize
import io.github.adnanbkz.popout.model.Preset
import io.github.adnanbkz.popout.model.SessionSummary
import io.github.adnanbkz.popout.model.Settings
import io.github.adnanbkz.popout.model.Stretch
import io.github.adnanbkz.popout.model.StretchKind
import io.github.adnanbkz.popout.model.Tone
import org.json.JSONArray
import org.json.JSONObject

/**
 * The state as text and back. Reading is forgiving: a field that is missing or makes no sense gets
 * its default and everything else stays, so an older or a damaged file never costs more than that.
 */
object StateCodec {

    /** 2: an app's own entry in a profile decides over the ones that cover it. */
    private const val VERSION = 2

    fun encode(state: PersistedState): String = JSONObject().apply {
        put("version", VERSION)
        put("activePresetId", state.activePresetId)
        put("settings", encodeSettings(state.settings))
        put("presets", state.presets.toJson(::encodePreset))
        put("customPets", state.customPets.toJson(::encodePet))
        put("tasks", state.tasks.toJson(::encodeTask))
        put("stats", JSONObject().apply { state.stats.forEach { (day, stat) -> put(day, encodeDay(stat)) } })
        state.lastSessionSummary?.let { put("lastSessionSummary", encodeSummary(it)) }
        state.runningSession?.takeIf { it.active }?.let { put("runningSession", encodeSession(it)) }
    }.toString()

    fun decode(raw: String): PersistedState = decodeOrNull(raw) ?: defaultState()

    /** Like [decode], but null when [raw] can't be read at all (a damaged file). */
    fun decodeOrNull(raw: String): PersistedState? = try {
        val root = JSONObject(raw)
        val older = root.optInt("version", 1) < VERSION
        val presets = root.optJSONArray("presets").mapObjects(::decodePreset).distinctBy { it.id }
            .map { if (older) PresetRules.withOlderLocks(it) else it }
            .ifEmpty { AppCatalog.defaultPresets() }
        val activePresetId = root.optString("activePresetId").takeIf { id -> presets.any { it.id == id } } ?: presets.first().id
        PersistedState(
            settings = root.optJSONObject("settings")?.let(::decodeSettings) ?: Settings(),
            presets = presets,
            activePresetId = activePresetId,
            customPets = root.optJSONArray("customPets").mapObjects(::decodePet),
            tasks = DayTasks.clean(root.optJSONArray("tasks").mapObjects(::decodeTask)),
            stats = root.optJSONObject("stats").mapFields { day, o -> decodeDay(day, o) },
            lastSessionSummary = root.optJSONObject("lastSessionSummary")?.let { decodeSummary(it, activePresetId) },
            runningSession = root.optJSONObject("runningSession")?.let(::decodeSession)
        )
    } catch (_: Exception) {
        null
    }

    fun defaultState(): PersistedState =
        PersistedState(settings = Settings(), presets = AppCatalog.defaultPresets(), activePresetId = "code")

    private fun encodeSettings(s: Settings) = JSONObject().apply {
        put("lang", s.lang.code)
        put("langAuto", s.langAuto)
        put("langSystemTag", s.langSystemTag)
        put("theme", s.theme.id)
        put("petId", s.petId)
        put("tone", s.tone.id)
        put("graceSec", s.graceSec)
        put("repeatSec", s.repeatSec)
        put("idlePauseSec", s.idlePauseSec)
        put("floatingPetEnabled", s.floatingPetEnabled)
        put("floatingPetSize", s.floatingPetSize.id)
        put("floatingPetX", s.floatingPetX)
        put("floatingPetY", s.floatingPetY)
        put("floatingPetShowTimer", s.floatingPetShowTimer)
        put("hapticsEnabled", s.hapticsEnabled)
        put("calmPet", s.calmPet)
        put("onboardingDone", s.onboardingDone)
        put("metNewPets", s.metNewPets)
    }

    private fun decodeSettings(o: JSONObject): Settings {
        val lang = Lang.fromCode(o.optString("lang", "en"))
        // Saved by a version without the intro: that person already uses the app.
        val onboardingDone = o.optBoolean("onboardingDone", true)
        return Settings(
            lang = lang,
            // Older files have no "langAuto". English was their default, so English means
            // "never picked" and now follows the phone; any other language was picked.
            langAuto = if (o.has("langAuto")) o.optBoolean("langAuto", true) else lang == Lang.EN,
            langSystemTag = o.optString("langSystemTag", ""),
            theme = AppThemeMode.fromId(o.optString("theme")),
            petId = o.optString("petId").ifBlank { Settings().petId },
            tone = Tone.fromId(o.optString("tone")),
            graceSec = o.optInt("graceSec", 8).coerceIn(2, 60),
            repeatSec = o.optInt("repeatSec", 60).coerceIn(15, 300),
            idlePauseSec = o.optInt("idlePauseSec", 120).coerceIn(30, 600),
            floatingPetEnabled = o.optBoolean("floatingPetEnabled", true),
            floatingPetSize = PetSize.fromId(o.optString("floatingPetSize", "M")),
            floatingPetX = o.optInt("floatingPetX", 24),
            floatingPetY = o.optInt("floatingPetY", 260),
            floatingPetShowTimer = o.optBoolean("floatingPetShowTimer", true),
            hapticsEnabled = o.optBoolean("hapticsEnabled", true),
            calmPet = o.optBoolean("calmPet", false),
            onboardingDone = onboardingDone,
            // Whoever comes from a version with ten pets hears once that there are many more.
            metNewPets = o.optBoolean("metNewPets", !onboardingDone)
        )
    }

    private fun encodePreset(p: Preset) = JSONObject().apply {
        put("id", p.id)
        put("name", p.name)
        put("iconKey", p.iconKey)
        put("accentHex", p.accentHex)
        put("allowApps", JSONArray(p.allowApps))
        put("distractApps", JSONArray(p.distractApps))
        put("blockApps", JSONArray(p.blockApps))
        put("blockIps", JSONArray(p.blockIps))
        put("blockMode", p.blockMode.id)
        put("countOtherApps", p.countOtherApps)
    }

    /** Files from 0.3.0 may also hold "blockDomains": it was never enforced, so it is ignored. */
    private fun decodePreset(i: Int, o: JSONObject) = Preset(
        id = o.optString("id").ifBlank { "preset_$i" },
        name = o.optString("name").ifBlank { "Focus" },
        iconKey = o.optString("iconKey", "code"),
        accentHex = o.optLong("accentHex", 0xFF22C58B),
        allowApps = o.optJSONArray("allowApps").toStringList(),
        distractApps = o.optJSONArray("distractApps").toStringList(),
        blockApps = o.optJSONArray("blockApps").toStringList(),
        blockIps = o.optJSONArray("blockIps").toStringList(),
        blockMode = BlockMode.fromId(o.optString("blockMode")),
        // Missing in older files: those profiles get the honest default too.
        countOtherApps = o.optBoolean("countOtherApps", false)
    )

    private fun encodePet(pet: CustomPet) = JSONObject().apply {
        put("id", pet.id)
        put("name", pet.name)
        put("customFileName", pet.fileName)
    }

    private fun decodePet(i: Int, o: JSONObject): CustomPet? {
        // Only a plain file name: it is opened, and deleted, inside the folder of the pets.
        val file = o.optString("customFileName")
            .takeIf { it.isNotBlank() && '/' !in it && '\\' !in it && it != "." && it != ".." } ?: return null
        return CustomPet(o.optString("id").ifBlank { "custom_$i" }, o.optString("name").ifBlank { "Pet" }, file)
    }

    private fun encodeTask(t: DayTask) = JSONObject().apply {
        put("id", t.id)
        put("text", t.text)
        put("day", t.day)
        put("focusedMs", t.focusedMs)
        put("sessions", t.sessions)
        t.workedOn?.let {
            put("workedOn", it)
            put("workedMs", t.workedMs)
        }
        t.doneAtMs?.let { put("doneAt", it) }
        t.presetId?.let { put("presetId", it) }
        t.goalMin?.let { put("goalMin", it) }
    }

    @Suppress("UNUSED_PARAMETER")
    private fun decodeTask(i: Int, o: JSONObject) = DayTask(
        id = o.optString("id"),
        text = o.optString("text"),
        day = o.optString("day"),
        focusedMs = o.optLong("focusedMs", 0L),
        sessions = o.optInt("sessions", 0),
        workedOn = o.stringOrNull("workedOn"),
        workedMs = o.optLong("workedMs", 0L),
        doneAtMs = o.longOrNull("doneAt")?.takeIf { it > 0L },
        presetId = o.stringOrNull("presetId"),
        goalMin = o.longOrNull("goalMin")?.toInt()
    )

    private fun encodeDay(d: DailyStat) = JSONObject().apply {
        put("focusedSec", d.focusedSec)
        put("sessionsCompleted", d.sessionsCompleted)
        put("blocks", d.blocks)
        put("distractions", JSONObject().apply { d.distractions.forEach { (app, n) -> put(app, n) } })
    }

    private fun decodeDay(day: String, o: JSONObject) = DailyStat(
        dateKey = day,
        focusedSec = o.optInt("focusedSec", 0).coerceAtLeast(0),
        sessionsCompleted = o.optInt("sessionsCompleted", 0).coerceAtLeast(0),
        distractions = o.optJSONObject("distractions")?.counts()?.filterValues { it > 0 }.orEmpty(),
        blocks = o.optInt("blocks", 0).coerceAtLeast(0)
    )

    private fun encodeSummary(s: SessionSummary) = JSONObject().apply {
        put("task", s.task)
        put("presetId", s.presetId)
        put("focusedSec", s.focusedSec)
        put("goalSec", s.goalSec)
        put("distractCount", s.distractCount)
        put("blockedCount", s.blockedCount)
        put("completedAtMs", s.completedAtMs)
        put("reachedGoal", s.reachedGoal)
        put("untrackedSec", s.untrackedSec)
        s.taskId?.let { put("taskId", it) }
        put("timeline", encodeTimeline(s.timeline))
        put("answer", s.answer.id)
    }

    private fun decodeSummary(o: JSONObject, fallbackPresetId: String) = SessionSummary(
        task = o.optString("task"),
        presetId = o.optString("presetId", fallbackPresetId),
        focusedSec = o.optInt("focusedSec", 0).coerceAtLeast(0),
        goalSec = o.optInt("goalSec", 1500).coerceAtLeast(0),
        distractCount = o.optInt("distractCount", 0).coerceAtLeast(0),
        blockedCount = o.optInt("blockedCount", 0).coerceAtLeast(0),
        completedAtMs = o.optLong("completedAtMs", 0L),
        reachedGoal = o.optBoolean("reachedGoal", false),
        untrackedSec = o.optInt("untrackedSec", 0).coerceAtLeast(0),
        taskId = o.stringOrNull("taskId"),
        timeline = decodeTimeline(o.optJSONArray("timeline")),
        answer = FinishAnswer.fromId(o.optString("answer"))
    )

    private fun encodeTimeline(timeline: List<Stretch>) =
        timeline.toJson { JSONObject().put("kind", it.kind.id).put("ms", it.ms) }

    private fun decodeTimeline(a: JSONArray?): List<Stretch> = a.mapObjects { _, o ->
        val kind = StretchKind.entries.firstOrNull { it.id == o.optString("kind") }
        val ms = o.optLong("ms", 0L)
        if (kind == null || ms <= 0L) null else Stretch(kind, ms)
    }

    /**
     * Only what's needed to carry on after the app is killed: the task, the goal, the progress, the
     * clock anchors and what the person allowed. It goes when the session ends; no history of apps
     * is kept.
     */
    private fun encodeSession(s: FocusSession) = JSONObject().apply {
        put("task", s.task)
        put("presetId", s.presetId)
        put("durationSec", s.durationSec)
        put("startedAtMs", s.startedAtMs)
        put("focusedSec", s.focusedSec)
        put("focusCarryMs", s.focusCarryMs)
        put("focusedByDay", JSONObject().apply { s.focusedByDay.forEach { (day, sec) -> put(day, sec) } })
        put("lastTickElapsedMs", s.lastTickElapsedMs)
        put("lastTickWallMs", s.lastTickWallMs)
        s.unreadSinceElapsedMs?.let { put("unreadSinceElapsedMs", it) }
        if (s.away) put("away", true)
        if (s.lastSwitchWallMs > 0L) put("lastSwitchWallMs", s.lastSwitchWallMs)
        put("bootCount", s.bootCount)
        put("tracking", s.tracking)
        put("untrackedSec", s.untrackedSec)
        put("distractCount", s.distractCount)
        put("blockedCount", s.blockedCount)
        put("lastMilestone", s.lastMilestone)
        put("breakUntilElapsedMs", s.breakUntilElapsedMs)
        put("pausedSinceElapsedMs", s.pausedSinceElapsedMs)
        put("pauseReminded", s.pauseReminded)
        put("networkOff", s.networkOff)
        s.taskId?.let { put("taskId", it) }
        put("timeline", encodeTimeline(s.timeline))
        s.allowOncePkg?.let { put("allowOncePkg", it) }
        put("sessionAllowed", JSONArray(s.sessionAllowed.toList()))
        s.currentPkg?.let { put("currentPkg", it) }
        s.currentAppLabel?.let { put("currentAppLabel", it) }
        put("currentCategory", s.currentCategory.name)
        s.offTaskSinceElapsedMs?.let { put("offTaskSinceElapsedMs", it) }
        put("detour", encodeDetour(s))
    }

    private fun decodeSession(o: JSONObject): FocusSession? {
        val durationSec = o.optInt("durationSec", 0)
        if (durationSec <= 0) return null
        val focusedSec = o.optInt("focusedSec", 0).coerceIn(0, durationSec)
        val lastTickWallMs = o.optLong("lastTickWallMs", 0L)
        return FocusSession(
            active = true,
            task = o.optString("task"),
            presetId = o.optString("presetId", "code"),
            durationSec = durationSec,
            startedAtMs = o.optLong("startedAtMs", 0L),
            focusedSec = focusedSec,
            focusCarryMs = o.optInt("focusCarryMs", 0).coerceIn(0, 999),
            // Before this field existed, all of it went to the day of the last check.
            focusedByDay = (o.optJSONObject("focusedByDay")?.counts() ?: mapOf(FocusHistory.dateKeyFor(lastTickWallMs) to focusedSec))
                .filterValues { it > 0 },
            lastTickElapsedMs = o.optLong("lastTickElapsedMs", 0L),
            lastTickWallMs = lastTickWallMs,
            unreadSinceElapsedMs = o.longOrNull("unreadSinceElapsedMs"),
            away = o.optBoolean("away", false),
            lastSwitchWallMs = o.optLong("lastSwitchWallMs", 0L),
            bootCount = o.optInt("bootCount", -1),
            tracking = o.optBoolean("tracking", true),
            untrackedSec = o.optInt("untrackedSec", 0).coerceAtLeast(0),
            distractCount = o.optInt("distractCount", 0).coerceAtLeast(0),
            blockedCount = o.optInt("blockedCount", 0).coerceAtLeast(0),
            lastMilestone = o.optInt("lastMilestone", 0),
            breakUntilElapsedMs = o.optLong("breakUntilElapsedMs", 0L),
            pausedSinceElapsedMs = o.optLong("pausedSinceElapsedMs", 0L),
            pauseReminded = o.optBoolean("pauseReminded", false),
            networkOff = o.optBoolean("networkOff", false),
            taskId = o.stringOrNull("taskId"),
            timeline = decodeTimeline(o.optJSONArray("timeline")),
            allowOncePkg = o.stringOrNull("allowOncePkg"),
            sessionAllowed = o.optJSONArray("sessionAllowed").toStringList().toSet(),
            currentPkg = o.stringOrNull("currentPkg"),
            currentAppLabel = o.stringOrNull("currentAppLabel"),
            currentCategory = AppCategory.entries.firstOrNull { it.name == o.optString("currentCategory") } ?: AppCategory.SELF,
            offTaskSinceElapsedMs = o.longOrNull("offTaskSinceElapsedMs"),
            detour = decodeDetour(o.optJSONObject("detour"), o.stringOrNull("currentPkg"))
        )
    }

    /** The app's name isn't written: only the app in front is saved, so this just says if it's that one. */
    private fun encodeDetour(s: FocusSession) = JSONObject().apply {
        val d = s.detour
        val inFront = d.pkg != null && d.pkg == s.currentPkg
        put("driftMs", d.driftMs)
        put("workMs", d.workMs)
        put("listed", d.listed)
        put("nudges", d.nudges)
        d.lastNudgeElapsedMs?.let { put("lastNudgeElapsedMs", it) }
        put("inFront", inFront)
        put("counted", inFront && d.counted)
        put("asked", inFront && d.asked)
        put("welcomeDue", d.welcomeDue)
        put("shieldTries", d.shieldTries)
        d.lastShieldElapsedMs?.let { put("lastShieldElapsedMs", it) }
    }

    private fun decodeDetour(o: JSONObject?, currentPkg: String?): Detour {
        if (o == null) return Detour()
        return Detour(
            driftMs = o.optLong("driftMs", 0L).coerceAtLeast(0L),
            workMs = o.optLong("workMs", 0L).coerceAtLeast(0L),
            // Before this field existed, only listed distractions could start a detour.
            listed = o.optBoolean("listed", o.optLong("driftMs", 0L) > 0L),
            nudges = o.optInt("nudges", 0).coerceAtLeast(0),
            lastNudgeElapsedMs = o.longOrNull("lastNudgeElapsedMs"),
            pkg = currentPkg.takeIf { o.optBoolean("inFront", false) },
            counted = o.optBoolean("counted", false),
            // Before this field existed, every visit that was counted was in the diary.
            asked = o.optBoolean("asked", o.optBoolean("counted", false)),
            welcomeDue = o.optBoolean("welcomeDue", false),
            shieldTries = o.optInt("shieldTries", 0).coerceAtLeast(0),
            lastShieldElapsedMs = o.longOrNull("lastShieldElapsedMs")
        )
    }

    private fun JSONObject.stringOrNull(key: String): String? =
        if (has(key) && !isNull(key)) optString(key).takeIf { it.isNotEmpty() } else null

    private fun JSONObject.counts(): Map<String, Int> = keys().asSequence().associateWith { optInt(it, 0) }

    private fun JSONObject.longOrNull(key: String): Long? = (opt(key) as? Number)?.toLong()

    private fun <T> List<T>.toJson(encode: (T) -> JSONObject) = JSONArray().also { a -> forEach { a.put(encode(it)) } }

    private fun <T : Any> JSONArray?.mapObjects(decode: (Int, JSONObject) -> T?): List<T> =
        if (this == null) emptyList() else (0 until length()).mapNotNull { i -> optJSONObject(i)?.let { decode(i, it) } }

    private fun <T> JSONObject?.mapFields(decode: (String, JSONObject) -> T): Map<String, T> {
        val out = LinkedHashMap<String, T>()
        this?.keys()?.forEach { key -> optJSONObject(key)?.let { out[key] = decode(key, it) } }
        return out
    }

    private fun JSONArray?.toStringList(): List<String> =
        if (this == null) emptyList() else (0 until length()).map { optString(it, "").trim() }.filter { it.isNotEmpty() }
}
