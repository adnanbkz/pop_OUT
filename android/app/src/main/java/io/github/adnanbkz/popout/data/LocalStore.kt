package io.github.adnanbkz.popout.data

import android.content.Context
import android.graphics.Bitmap
import io.github.adnanbkz.popout.core.AppCatalog
import io.github.adnanbkz.popout.core.FocusEngine
import io.github.adnanbkz.popout.core.SpriteImportRules
import io.github.adnanbkz.popout.model.AppCategory
import io.github.adnanbkz.popout.model.AppThemeMode
import io.github.adnanbkz.popout.model.BlockMode
import io.github.adnanbkz.popout.model.DailyStat
import io.github.adnanbkz.popout.model.Detour
import io.github.adnanbkz.popout.model.FocusSession
import io.github.adnanbkz.popout.model.Lang
import io.github.adnanbkz.popout.model.PersistedState
import io.github.adnanbkz.popout.model.PetDescriptor
import io.github.adnanbkz.popout.model.PetSize
import io.github.adnanbkz.popout.model.Preset
import io.github.adnanbkz.popout.model.SessionSummary
import io.github.adnanbkz.popout.model.Settings
import java.time.LocalDate
import org.json.JSONArray
import org.json.JSONObject
import java.io.File
import java.io.FileOutputStream
import java.util.UUID

object StateCodec {

    fun encode(state: PersistedState): String {
        val root = JSONObject()
        root.put("version", 1)
        root.put("activePresetId", state.activePresetId)

        val s = state.settings
        root.put(
            "settings",
            JSONObject().apply {
                put("lang", s.lang.code)
                put("langAuto", s.langAuto)
                put("langSystemTag", s.langSystemTag)
                put("theme", s.theme.id)
                put("petId", s.petId)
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
            }
        )

        root.put(
            "presets",
            JSONArray().apply {
                state.presets.forEach { p ->
                    put(
                        JSONObject().apply {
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
                    )
                }
            }
        )

        root.put(
            "customPets",
            JSONArray().apply {
                state.customPets.forEach { pet ->
                    put(
                        JSONObject().apply {
                            put("id", pet.id)
                            put("name", pet.name)
                            put("taglineKey", pet.taglineKey)
                            put("customFileName", pet.customFileName ?: "")
                        }
                    )
                }
            }
        )

        val statsObj = JSONObject()
        state.stats.forEach { (dateKey, st) ->
            statsObj.put(
                dateKey,
                JSONObject().apply {
                    put("focusedSec", st.focusedSec)
                    put("sessionsCompleted", st.sessionsCompleted)
                    put("blocks", st.blocks)
                    val dObj = JSONObject()
                    st.distractions.forEach { (k, v) -> dObj.put(k, v) }
                    put("distractions", dObj)
                }
            )
        }
        root.put("stats", statsObj)

        state.lastSessionSummary?.let { sum ->
            root.put("lastSessionSummary", encodeSummary(sum))
        }

        state.runningSession?.takeIf { it.active }?.let { session ->
            root.put("runningSession", encodeSession(session))
        }

        return root.toString()
    }

    private fun encodeSummary(sum: SessionSummary): JSONObject = JSONObject().apply {
        put("task", sum.task)
        put("presetId", sum.presetId)
        put("focusedSec", sum.focusedSec)
        put("goalSec", sum.goalSec)
        put("distractCount", sum.distractCount)
        put("blockedCount", sum.blockedCount)
        put("completedAtMs", sum.completedAtMs)
        put("reachedGoal", sum.reachedGoal)
        put("untrackedSec", sum.untrackedSec)
    }

    private fun decodeSummary(o: JSONObject, fallbackPresetId: String): SessionSummary = SessionSummary(
        task = o.optString("task", ""),
        presetId = o.optString("presetId", fallbackPresetId),
        focusedSec = o.optInt("focusedSec", 0),
        goalSec = o.optInt("goalSec", 1500),
        distractCount = o.optInt("distractCount", 0),
        blockedCount = o.optInt("blockedCount", 0),
        completedAtMs = o.optLong("completedAtMs", 0L),
        reachedGoal = o.optBoolean("reachedGoal", false),
        untrackedSec = o.optInt("untrackedSec", 0)
    )

    // Only what's needed to carry on counting after the app is killed: the task, the goal,
    // the progress and the clock anchors. No history of apps is kept.
    private fun encodeSession(s: FocusSession): JSONObject = JSONObject().apply {
        put("task", s.task)
        put("presetId", s.presetId)
        put("durationSec", s.durationSec)
        put("startedAtMs", s.startedAtMs)
        put("focusedSec", s.focusedSec)
        put("focusCarryMs", s.focusCarryMs)
        put("lastTickElapsedMs", s.lastTickElapsedMs)
        put("lastTickWallMs", s.lastTickWallMs)
        put("bootCount", s.bootCount)
        put("tracking", s.tracking)
        put("untrackedSec", s.untrackedSec)
        put("distractCount", s.distractCount)
        put("blockedCount", s.blockedCount)
        put("lastMilestone", s.lastMilestone)
        put("breakUntilElapsedMs", s.breakUntilElapsedMs)
        s.allowOncePkg?.let { put("allowOncePkg", it) }
        s.currentPkg?.let { put("currentPkg", it) }
        s.currentAppLabel?.let { put("currentAppLabel", it) }
        put("currentCategory", s.currentCategory.name)
        s.offTaskSinceElapsedMs?.let { put("offTaskSinceElapsedMs", it) }
        put("detour", encodeDetour(s))
    }

    /** The app's name isn't written: only the app in front is saved, so this just says if it's that one. */
    private fun encodeDetour(s: FocusSession): JSONObject = JSONObject().apply {
        val d = s.detour
        put("driftMs", d.driftMs)
        put("workMs", d.workMs)
        put("nudges", d.nudges)
        d.lastNudgeElapsedMs?.let { put("lastNudgeElapsedMs", it) }
        val inFront = d.pkg != null && d.pkg == s.currentPkg
        put("inFront", inFront)
        put("counted", inFront && d.counted)
        put("welcomeDue", d.welcomeDue)
        put("shieldTries", d.shieldTries)
        d.lastShieldElapsedMs?.let { put("lastShieldElapsedMs", it) }
    }

    private fun decodeDetour(o: JSONObject?, currentPkg: String?): Detour {
        if (o == null) return Detour()
        return Detour(
            driftMs = o.optLong("driftMs", 0L).coerceAtLeast(0L),
            workMs = o.optLong("workMs", 0L).coerceAtLeast(0L),
            nudges = o.optInt("nudges", 0).coerceAtLeast(0),
            lastNudgeElapsedMs = if (o.has("lastNudgeElapsedMs")) o.optLong("lastNudgeElapsedMs") else null,
            pkg = currentPkg.takeIf { o.optBoolean("inFront", false) },
            counted = o.optBoolean("counted", false),
            welcomeDue = o.optBoolean("welcomeDue", false),
            shieldTries = o.optInt("shieldTries", 0).coerceAtLeast(0),
            lastShieldElapsedMs = if (o.has("lastShieldElapsedMs")) o.optLong("lastShieldElapsedMs") else null
        )
    }

    private fun decodeSession(o: JSONObject): FocusSession? {
        val durationSec = o.optInt("durationSec", 0)
        if (durationSec <= 0) return null
        return FocusSession(
            active = true,
            task = o.optString("task", ""),
            presetId = o.optString("presetId", "code"),
            durationSec = durationSec,
            startedAtMs = o.optLong("startedAtMs", 0L),
            focusedSec = o.optInt("focusedSec", 0).coerceIn(0, durationSec),
            focusCarryMs = o.optInt("focusCarryMs", 0).coerceIn(0, 999),
            lastTickElapsedMs = o.optLong("lastTickElapsedMs", 0L),
            lastTickWallMs = o.optLong("lastTickWallMs", 0L),
            bootCount = o.optInt("bootCount", -1),
            tracking = o.optBoolean("tracking", true),
            untrackedSec = o.optInt("untrackedSec", 0),
            distractCount = o.optInt("distractCount", 0),
            blockedCount = o.optInt("blockedCount", 0),
            lastMilestone = o.optInt("lastMilestone", 0),
            breakUntilElapsedMs = o.optLong("breakUntilElapsedMs", 0L),
            allowOncePkg = o.optStringOrNull("allowOncePkg"),
            currentPkg = o.optStringOrNull("currentPkg"),
            currentAppLabel = o.optStringOrNull("currentAppLabel"),
            currentCategory = AppCategory.entries.firstOrNull { it.name == o.optString("currentCategory") }
                ?: AppCategory.SELF,
            offTaskSinceElapsedMs = if (o.has("offTaskSinceElapsedMs")) o.optLong("offTaskSinceElapsedMs") else null,
            detour = decodeDetour(o.optJSONObject("detour"), o.optStringOrNull("currentPkg"))
        )
    }

    private fun JSONObject.optStringOrNull(key: String): String? =
        if (has(key) && !isNull(key)) optString(key).takeIf { it.isNotEmpty() } else null

    fun decode(raw: String): PersistedState = decodeOrNull(raw) ?: defaultState()

    /** Like [decode], but null when [raw] can't be read at all (a damaged file). */
    fun decodeOrNull(raw: String): PersistedState? {
        return try {
            val root = JSONObject(raw)
            val sObj = root.optJSONObject("settings")
            val settings = if (sObj != null) {
                val lang = Lang.fromCode(sObj.optString("lang", "en"))
                Settings(
                    lang = lang,
                    // Older files have no "langAuto". English was their default, so English means
                    // "never picked" and now follows the phone; any other language was picked.
                    langAuto = if (sObj.has("langAuto")) sObj.optBoolean("langAuto", true) else lang == Lang.EN,
                    langSystemTag = sObj.optString("langSystemTag", ""),
                    theme = AppThemeMode.fromId(sObj.optString("theme", "obsidian")),
                    petId = sObj.optString("petId", "pip").ifBlank { "pip" },
                    graceSec = sObj.optInt("graceSec", 8).coerceIn(2, 60),
                    repeatSec = sObj.optInt("repeatSec", 60).coerceIn(15, 300),
                    idlePauseSec = sObj.optInt("idlePauseSec", 120).coerceIn(30, 600),
                    floatingPetEnabled = sObj.optBoolean("floatingPetEnabled", true),
                    floatingPetSize = PetSize.fromId(sObj.optString("floatingPetSize", "M")),
                    floatingPetX = sObj.optInt("floatingPetX", 24),
                    floatingPetY = sObj.optInt("floatingPetY", 260),
                    floatingPetShowTimer = sObj.optBoolean("floatingPetShowTimer", true),
                    hapticsEnabled = sObj.optBoolean("hapticsEnabled", true),
                    calmPet = sObj.optBoolean("calmPet", false),
                    // Saved by a version without the intro: that person already uses the app.
                    onboardingDone = sObj.optBoolean("onboardingDone", true)
                )
            } else {
                Settings()
            }

            val presetsArr = root.optJSONArray("presets")
            val presets = mutableListOf<Preset>()
            if (presetsArr != null) {
                for (i in 0 until presetsArr.length()) {
                    val o = presetsArr.optJSONObject(i) ?: continue
                    // Files from 0.3.0 and earlier may also hold "blockDomains". Domain blocking
                    // was never enforced and is cut from the beta, so that list is simply ignored.
                    presets += Preset(
                        id = o.optString("id", "preset_$i"),
                        name = o.optString("name", "Focus"),
                        iconKey = o.optString("iconKey", "code"),
                        accentHex = o.optLong("accentHex", 0xFF22C58B),
                        allowApps = o.optJSONArray("allowApps").toStringList(),
                        distractApps = o.optJSONArray("distractApps").toStringList(),
                        blockApps = o.optJSONArray("blockApps").toStringList(),
                        blockIps = o.optJSONArray("blockIps").toStringList(),
                        blockMode = BlockMode.fromId(o.optString("blockMode", "soft_app")),
                        // Missing in older files: those profiles get the honest default too.
                        countOtherApps = o.optBoolean("countOtherApps", false)
                    )
                }
            }
            val finalPresets = presets.ifEmpty { AppCatalog.defaultPresets() }
            val activePresetId = root.optString("activePresetId", finalPresets.first().id)
                .takeIf { id -> finalPresets.any { it.id == id } } ?: finalPresets.first().id

            val customPets = mutableListOf<PetDescriptor>()
            val cpArr = root.optJSONArray("customPets")
            if (cpArr != null) {
                for (i in 0 until cpArr.length()) {
                    val o = cpArr.optJSONObject(i) ?: continue
                    val fileName = o.optString("customFileName", "")
                    if (fileName.isNotBlank()) {
                        customPets += PetDescriptor(
                            id = o.optString("id", "custom_$i"),
                            name = o.optString("name", "Custom"),
                            taglineKey = o.optString("taglineKey", "pet_custom_tag"),
                            assetPath = null,
                            customFileName = fileName,
                            isBuiltIn = false
                        )
                    }
                }
            }

            val stats = mutableMapOf<String, DailyStat>()
            val statsObj = root.optJSONObject("stats")
            if (statsObj != null) {
                val keys = statsObj.keys()
                while (keys.hasNext()) {
                    val dateKey = keys.next()
                    val o = statsObj.optJSONObject(dateKey) ?: continue
                    val distMap = mutableMapOf<String, Int>()
                    val dObj = o.optJSONObject("distractions")
                    if (dObj != null) {
                        val dk = dObj.keys()
                        while (dk.hasNext()) {
                            val app = dk.next()
                            distMap[app] = dObj.optInt(app, 0)
                        }
                    }
                    stats[dateKey] = DailyStat(
                        dateKey = dateKey,
                        focusedSec = o.optInt("focusedSec", 0),
                        sessionsCompleted = o.optInt("sessionsCompleted", 0),
                        distractions = distMap,
                        blocks = o.optInt("blocks", 0)
                    )
                }
            }

            val lastSum = root.optJSONObject("lastSessionSummary")?.let { decodeSummary(it, activePresetId) }
            val running = root.optJSONObject("runningSession")?.let { decodeSession(it) }

            PersistedState(
                settings = settings,
                presets = finalPresets,
                activePresetId = activePresetId,
                customPets = customPets,
                stats = stats,
                lastSessionSummary = lastSum,
                runningSession = running
            )
        } catch (_: Exception) {
            null
        }
    }

    fun defaultState(): PersistedState = PersistedState(
        settings = Settings(),
        presets = AppCatalog.defaultPresets(),
        activePresetId = "code",
        customPets = emptyList(),
        stats = emptyMap(),
        lastSessionSummary = null
    )

    private fun JSONArray?.toStringList(): List<String> {
        if (this == null) return emptyList()
        val out = ArrayList<String>(length())
        for (i in 0 until length()) {
            val v = optString(i, "").trim()
            if (v.isNotEmpty()) out.add(v)
        }
        return out
    }
}

/**
 * Reads and writes the app's single state file. [dir] is the app's private files folder; tests pass
 * a temporary folder instead.
 */
class LocalStore internal constructor(private val dir: File) {
    constructor(context: Context) : this(context.filesDir)

    private val stateFile: File get() = File(dir, "popout_state_v1.json")
    private val customPetsRoot: File get() = File(dir, "custom_pets")
    private val customPetsDir: File get() = customPetsRoot.apply { mkdirs() }

    /**
     * Reads the saved state, deleting focus history older than [FocusEngine.HISTORY_DAYS] days and
     * pet pictures that no pet points to.
     */
    @Synchronized
    fun load(today: LocalDate = LocalDate.now()): PersistedState {
        if (!stateFile.exists()) {
            // Nothing was ever saved, so no pet can point to a picture.
            removeUnusedPetPictures(emptyList())
            return StateCodec.defaultState()
        }
        val loaded = try {
            StateCodec.decodeOrNull(stateFile.readText(Charsets.UTF_8))
        } catch (_: Exception) {
            null
        }
        // Unreadable: start fresh, but don't guess which pictures are unused.
        if (loaded == null) return StateCodec.defaultState()
        removeUnusedPetPictures(loaded.customPets)
        val pruned = FocusEngine.pruneStats(loaded.stats, today)
        if (pruned === loaded.stats) return loaded
        // Write it back right away so the old days are gone from the disk too.
        return loaded.copy(stats = pruned).also { save(it) }
    }

    /**
     * Writes [state] through a temporary file. Returns false if the disk refused (for example when
     * it's full); the app keeps working, but a caller that promised a deletion can say it failed.
     */
    @Synchronized
    fun save(state: PersistedState): Boolean {
        val tmp = File(dir, "popout_state_v1.json.tmp")
        return try {
            val text = StateCodec.encode(state)
            tmp.writeText(text, Charsets.UTF_8)
            if (!tmp.renameTo(stateFile)) {
                stateFile.writeText(text, Charsets.UTF_8)
                tmp.delete()
            }
            true
        } catch (_: Exception) {
            // Don't leave a half-written copy of the state behind.
            tmp.delete()
            false
        }
    }

    fun customSpriteFile(fileName: String): File = File(customPetsDir, fileName)

    /** Deletes the picture of a pet that was never added (an import cancelled while saving). */
    fun deleteCustomSprite(fileName: String) {
        File(customPetsRoot, fileName).delete()
    }

    /**
     * A picture whose pet was never recorded (the app was closed while it saved) would otherwise
     * stay until uninstall, and it can be a personal photo. Nothing points to it, so it goes.
     */
    private fun removeUnusedPetPictures(pets: List<PetDescriptor>) {
        val used = pets.mapNotNullTo(HashSet()) { it.customFileName }
        customPetsRoot.listFiles()?.forEach { file ->
            if (file.isFile && file.name !in used) file.delete()
        }
    }

    /**
     * Saves an already prepared 4 × 5 sheet (see SpriteImporter) as a new custom pet.
     * Runs on a background thread; returns null (and leaves no half-written file) if it fails.
     */
    fun saveCustomSprite(sheet: Bitmap, name: String): PetDescriptor? {
        val id = "custom_${UUID.randomUUID().toString().take(8)}"
        val fileName = "$id.png"
        val outFile = customSpriteFile(fileName)
        return try {
            val written = FileOutputStream(outFile).use { fos ->
                sheet.compress(Bitmap.CompressFormat.PNG, 100, fos)
            }
            if (!written) {
                outFile.delete()
                return null
            }
            PetDescriptor(
                id = id,
                name = name.trim().ifEmpty { "Custom" }.take(SpriteImportRules.MAX_NAME),
                taglineKey = "pet_custom_tag",
                assetPath = null,
                customFileName = fileName,
                isBuiltIn = false
            )
        } catch (_: Throwable) {
            outFile.delete()
            null
        }
    }
}
