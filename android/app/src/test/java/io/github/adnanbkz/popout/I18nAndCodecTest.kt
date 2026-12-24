package io.github.adnanbkz.popout

import io.github.adnanbkz.popout.core.AppCatalog
import io.github.adnanbkz.popout.core.FocusEngine
import io.github.adnanbkz.popout.core.FocusHistory
import io.github.adnanbkz.popout.core.I18n
import io.github.adnanbkz.popout.core.SensitivePermission
import io.github.adnanbkz.popout.core.TimePoint
import io.github.adnanbkz.popout.data.StateCodec
import io.github.adnanbkz.popout.model.AppThemeMode
import io.github.adnanbkz.popout.model.BlockMode
import io.github.adnanbkz.popout.model.DailyStat
import io.github.adnanbkz.popout.model.Lang
import io.github.adnanbkz.popout.model.PersistedState
import io.github.adnanbkz.popout.model.CustomPet
import io.github.adnanbkz.popout.model.DayTask
import io.github.adnanbkz.popout.model.FinishAnswer
import io.github.adnanbkz.popout.model.PetSize
import io.github.adnanbkz.popout.model.SessionSummary
import io.github.adnanbkz.popout.model.Settings
import io.github.adnanbkz.popout.model.Stretch
import io.github.adnanbkz.popout.model.StretchKind
import io.github.adnanbkz.popout.model.Tone
import io.github.adnanbkz.popout.service.SessionBook
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test
import java.io.File

class I18nAndCodecTest {

    @Test
    fun allFiveLanguagesHaveCompleteKeyParity() {
        val baseKeys = I18n.allKeys()
        assertTrue(baseKeys.size > 60)
        assertEquals(5, Lang.entries.size)
        for (lang in Lang.entries) {
            val langKeys = I18n.keysFor(lang)
            assertEquals("Missing keys for ${lang.code}", baseKeys, langKeys)
            for (k in baseKeys) {
                val value = I18n.t(lang, k)
                assertTrue("Blank key $k in ${lang.code}", value.isNotBlank())
            }
        }
        assertTrue(Lang.AR.isRtl)
        assertFalse(Lang.EN.isRtl)
        assertFalse(Lang.ES.isRtl)
        assertFalse(Lang.ZH.isRtl)
        assertFalse(Lang.FR.isRtl)
    }

    @Test
    fun everyTextHasTheSameHolesInEveryLanguage() {
        val hole = Regex("""\{(\w+)\}""")
        fun holes(lang: Lang, key: String) = hole.findAll(I18n.t(lang, key)).map { it.groupValues[1] }.toSet()
        for (key in I18n.allKeys()) for (lang in Lang.entries) {
            assertEquals("$key in ${lang.code}", holes(Lang.EN, key), holes(lang, key))
        }
        assertEquals("“{task}” is done", I18n.t(Lang.EN, "endDone", "task" to "{task}"))
    }

    @Test
    fun theEndOfAShortSessionDoesNotDenyWhatTheDiaryKeeps() {
        // Found in the review: "there is nothing to save", with the task and its 47 seconds in the diary.
        val start = TimePoint(wallMs = 1_800_000_000_000L, elapsedMs = 50_000_000L)
        val end = TimePoint(start.wallMs + 47_000L, start.elapsedMs + 47_000L)
        val day = FocusHistory.dateKeyFor(start.wallMs)
        val state = StateCodec.defaultState().copy(tasks = listOf(DayTask("t1", "Essay", day)))
        val session = FocusEngine.startSession("Essay", "code", durationMin = 10, now = start, tracking = false, taskId = "t1")
        val stopped = FocusEngine.stopSession(session, state.presets.first { it.id == "code" }, state.settings, end, tracking = false)
        val kept = SessionBook.enter(state, stopped, end)
        assertEquals(47_000L, kept.tasks.single().focusedMs)
        assertEquals(47, kept.stats.getValue(day).focusedSec)

        val saving = mapOf(Lang.EN to "save", Lang.ES to "guard", Lang.FR to "enregistr", Lang.AR to "حفظ", Lang.ZH to "保存")
        for ((lang, word) in saving) assertFalse(I18n.t(lang, "endTooShort"), word in I18n.t(lang, "endTooShort"))
    }

    @Test
    fun justTheClockSaysThatALockedPhoneDoesNotCount() {
        // The screen being on is not enough since the time at the lock screen stopped counting.
        val unlocked = mapOf(Lang.EN to "unlocked", Lang.ES to "desbloqueada", Lang.FR to "déverrouillé", Lang.AR to "غير مقفلة", Lang.ZH to "解锁")
        assertEquals(Lang.entries.toSet(), unlocked.keys)
        for ((lang, word) in unlocked) assertTrue(I18n.t(lang, "timerOnlyHint"), word in I18n.t(lang, "timerOnlyHint"))
    }

    @Test
    fun theFrenchSaysTuAndItsSpacesAreOnesTheFontHas() {
        // The pets say "tu", so the app does too. Jersey has U+00A0 but not the narrow U+202F.
        val french = I18n.allKeys().associateWith { I18n.t(Lang.FR, it) }.toMutableMap()
        french["strings.xml"] = File("src/main/res/values-fr/strings.xml").readText().replace(Regex("<[^>]*>"), " ")
        val formal = Regex("""\b(vous|votre|vos)\b""", RegexOption.IGNORE_CASE)
        for ((key, text) in french) {
            assertFalse("$key: $text", formal.containsMatchIn(text))
            assertFalse("$key: $text", '\u202F' in text)
            assertFalse("$key: $text", Regex("""\S [:;!?%»]|« """).containsMatchIn(text))
        }
    }

    @Test
    fun everyTextTheCodeAsksForExistsAndEveryTextIsUsed() {
        // A key with a typo would show up on screen as the key itself.
        val code = File("src/main/java").walkTopDown().filter { it.extension == "kt" && "i18n" !in it.parent }
            .joinToString("\n") { it.readText() }
        val quoted = Regex(""""([A-Za-z][A-Za-z0-9_]*)"""").findAll(code).map { it.groupValues[1] }.toSet()
        val asked = Regex("""\b(?:tr|I18n\.t)\((?:\w+(?:\.\w+)*, )?"(\w+)"""").findAll(code).map { it.groupValues[1] }.toSet()
        assertTrue("found the texts in the code", asked.size > 150)
        assertEquals(emptySet<String>(), asked - I18n.allKeys())
        // These are put together in the code, from the permission or from the reason for stopping.
        val built = SensitivePermission.entries.flatMap { it.textKeys } +
            listOf("permUsage", "permOverlay", "permNotif", "permVpn").map { "${it}Hint" } +
            listOf("Tired", "Busy", "TooBig", "Just").flatMap { listOf("stop$it", "reply$it") }
        assertTrue(I18n.allKeys().containsAll(built))
        assertEquals(emptySet<String>(), I18n.allKeys() - quoted - built.toSet())
    }

    @Test
    fun stateCodecRoundTripsPersistedStateAndSurvivesCorruption() {
        val original = PersistedState(
            settings = Settings(
                lang = Lang.AR,
                theme = AppThemeMode.SAKURA,
                petId = "ollie",
                tone = Tone.FIRM,
                graceSec = 12,
                repeatSec = 45,
                idlePauseSec = 180,
                floatingPetEnabled = true,
                floatingPetSize = PetSize.L,
                floatingPetX = 110,
                floatingPetY = 420,
                floatingPetShowTimer = false,
                hapticsEnabled = false,
                calmPet = true,
                onboardingDone = true,
                metNewPets = false
            ),
            presets = AppCatalog.defaultPresets().mapIndexed { i, p ->
                if (i == 0) p.copy(blockMode = BlockMode.STRICT_SHIELD, blockIps = listOf("203.0.113.10"), countOtherApps = true) else p
            },
            activePresetId = "study",
            customPets = listOf(
                CustomPet(id = "custom_1", name = "Kitsune", fileName = "custom_1.png")
            ),
            tasks = listOf(
                DayTask("t1", "Write tests", "2026-12-23", focusedMs = 90_000L, sessions = 1, workedOn = "2026-12-23", workedMs = 60_000L, presetId = "code", goalMin = 25),
                DayTask("t2", "Mail to Marta", "2026-12-20", doneAtMs = System.currentTimeMillis())
            ),
            stats = mapOf(
                "2026-06-10" to DailyStat("2026-06-10", focusedSec = 1500, sessionsCompleted = 1, distractions = mapOf("TikTok" to 2), blocks = 4)
            ),
            lastSessionSummary = SessionSummary(
                task = "Write tests",
                presetId = "code",
                focusedSec = 1500,
                goalSec = 1500,
                distractCount = 1,
                blockedCount = 2,
                completedAtMs = 123456789L,
                reachedGoal = true,
                untrackedSec = 20,
                taskId = "t1",
                timeline = listOf(Stretch(StretchKind.FOCUS, 1_400_000L), Stretch(StretchKind.OFF, 9_000L), Stretch(StretchKind.AWAY, 60_000L)),
                answer = FinishAnswer.LATER
            )
        )

        val encoded = StateCodec.encode(original)
        val decoded = StateCodec.decode(encoded)
        assertEquals(original, decoded)

        // Corrupt JSON gracefully returns defaults
        val fallback = StateCodec.decode("{not-valid-json")
        assertTrue(fallback.presets.isNotEmpty())
        assertEquals("mofle", fallback.settings.petId)
    }

    @Test
    fun stateFromOlderVersionsWithDomainListsStillLoads() {
        // 0.3.0 saved a never-enforced "blockDomains" list in each profile. Domain blocking is
        // cut from the beta; old files must still load with every other field intact.
        val legacy = """
            {"version":1,"activePresetId":"mine","presets":[{"id":"mine","name":"Mine","iconKey":"code",
            "accentHex":4280468875,"allowApps":["com.github.android"],"distractApps":[],
            "blockApps":["com.zhiliaoapp.musically"],"blockDomains":["tiktok.com","x.com"],
            "blockIps":["203.0.113.10"],"blockMode":"strict_shield"}]}
        """.trimIndent()
        val state = StateCodec.decode(legacy)
        assertEquals(1, state.presets.size)
        val p = state.presets.first()
        assertEquals("mine", p.id)
        assertEquals(listOf("com.github.android"), p.allowApps)
        assertEquals(listOf("com.zhiliaoapp.musically"), p.blockApps)
        assertEquals(listOf("203.0.113.10"), p.blockIps)
        assertEquals(BlockMode.STRICT_SHIELD, p.blockMode)
        // Older profiles get the honest default: apps outside the profile don't count.
        assertFalse(p.countOtherApps)
        // Saving again no longer writes the dead field.
        assertFalse(StateCodec.encode(state).contains("blockDomains"))
    }

    @Test
    fun theFirstRunIntroShowsOnlyOnAFreshInstall() {
        // Fresh install: nothing saved yet, so the intro shows.
        assertFalse(StateCodec.defaultState().settings.onboardingDone)
        // Upgrading from a version without the intro: that person already uses the app.
        val upgraded = StateCodec.decode("""{"version":1,"settings":{"lang":"fr","petId":"pip"}}""")
        assertTrue(upgraded.settings.onboardingDone)
        // Both answers survive a save, so skipping or finishing sticks.
        for (done in listOf(false, true)) {
            val state = StateCodec.defaultState().let { it.copy(settings = it.settings.copy(onboardingDone = done)) }
            assertEquals(done, StateCodec.decode(StateCodec.encode(state)).settings.onboardingDone)
        }
    }

    /** The file as version 0.3.0 wrote it: ten pets, no tone, no tasks, no story of the session. */
    private val from030 = """
        {"version":1,"activePresetId":"study",
         "settings":{"lang":"es","langAuto":false,"langSystemTag":"es","theme":"paper","petId":"ollie","graceSec":15,"repeatSec":90,
          "idlePauseSec":180,"floatingPetEnabled":true,"floatingPetSize":"L","floatingPetX":40,"floatingPetY":700,
          "floatingPetShowTimer":false,"hapticsEnabled":false,"calmPet":true,"onboardingDone":true},
         "presets":[{"id":"study","name":"Study & Exam","iconKey":"book","accentHex":4283215696,"allowApps":["com.android.chrome"],
          "distractApps":["com.google.android.youtube"],"blockApps":["com.zhiliaoapp.musically"],"blockIps":[],
          "blockMode":"soft_app","countOtherApps":true}],
         "customPets":[{"id":"custom_aa","name":"Kitsune","taglineKey":"pet_custom_tag","customFileName":"custom_aa.png","isBuiltIn":false}],
         "stats":{"2026-12-20":{"focusedSec":1500,"sessionsCompleted":1,"blocks":2,"distractions":{"YouTube":3}}},
         "lastSessionSummary":{"task":"Essay","presetId":"study","focusedSec":1500,"goalSec":1500,"distractCount":3,"blockedCount":2,
          "completedAtMs":1797900000000,"reachedGoal":true,"untrackedSec":0},
         "runningSession":{"task":"Maths","presetId":"study","durationSec":1500,"startedAtMs":1,"focusedSec":300,"focusCarryMs":10,
          "lastTickElapsedMs":5000,"lastTickWallMs":6000,"bootCount":4,"tracking":true,"untrackedSec":0,"distractCount":1,
          "blockedCount":0,"lastMilestone":0,"breakUntilElapsedMs":0,"currentPkg":"com.google.android.youtube",
          "currentAppLabel":"YouTube","currentCategory":"DISTRACT","offTaskSinceElapsedMs":4000,
          "detour":{"driftMs":9000,"workMs":0,"nudges":1,"lastNudgeElapsedMs":4500,"inFront":true,"counted":true,"welcomeDue":true,"shieldTries":0}}}
    """.trimIndent()

    @Test
    fun aFileFromVersion030OpensWithoutLosingAnything() {
        val state = StateCodec.decodeOrNull(from030)!!
        with(state.settings) {
            assertEquals(Lang.ES, lang)
            assertEquals(AppThemeMode.PAPER, theme)
            assertEquals("ollie", petId)
            assertEquals(listOf(15, 90, 180), listOf(graceSec, repeatSec, idlePauseSec))
            assertEquals(listOf(40, 700), listOf(floatingPetX, floatingPetY))
            assertEquals(PetSize.L, floatingPetSize)
            assertTrue(calmPet && onboardingDone && !hapticsEnabled && !floatingPetShowTimer)
            // What didn't exist yet: the usual reminders, and the news about the new pets, once.
            assertEquals(Tone.NORMAL, tone)
            assertFalse(metNewPets)
        }
        assertTrue(state.presets.single().countOtherApps)
        assertEquals(CustomPet("custom_aa", "Kitsune", "custom_aa.png"), state.customPets.single())
        assertEquals(mapOf("YouTube" to 3), state.stats.getValue("2026-12-20").distractions)
        assertTrue(state.tasks.isEmpty())
        // A session that ended before the question existed isn't asked about now.
        assertEquals(FinishAnswer.NONE, state.lastSessionSummary!!.answer)

        val session = state.runningSession!!
        assertEquals(300, session.focusedSec)
        assertEquals(1, session.detour.nudges)
        assertTrue("that detour went through a distraction", session.detour.listed)
        assertTrue("and it is in the diary", session.detour.asked)
        assertEquals("all of it is of the day of its last check", listOf(300), session.focusedByDay.values.toList())
        assertFalse(session.networkOff || session.pauseReminded)
        assertTrue(session.sessionAllowed.isEmpty() && session.timeline.isEmpty())
        // And it is still the same after saving it with this version.
        assertEquals(state, StateCodec.decode(StateCodec.encode(state)))
    }

    @Test
    fun settingsWithNothingInThemStillOpen() {
        for (raw in listOf("{}", """{"settings":{}}""", """{"version":1,"settings":{"theme":"unheard of","tone":7,"graceSec":"soon"}}""")) {
            val state = StateCodec.decodeOrNull(raw)!!
            assertEquals(AppThemeMode.AUTO, state.settings.theme)
            assertEquals(Tone.NORMAL, state.settings.tone)
            assertEquals(8, state.settings.graceSec)
            assertEquals("mofle", state.settings.petId)
            assertTrue(state.presets.isNotEmpty() && state.tasks.isEmpty() && state.stats.isEmpty())
        }
    }

    @Test
    fun damagedFieldsGoBackToTheirDefaultsAndTheRestStays() {
        val damaged = """
            {"activePresetId":"gone","settings":{"lang":"xx","graceSec":-5,"repeatSec":99999,"petId":""},
             "presets":[5,null,{"id":"mine","name":"","allowApps":"no list","blockApps":[null,""," com.a "],"blockMode":3},{"id":"mine","name":"Twice"}],
             "customPets":[{"id":"a","name":"Up","customFileName":".."},{"id":"b","name":"Out","customFileName":"../state.json"},
              {"id":"c","name":"","customFileName":"c.png"},7],
             "tasks":[{"id":"t","text":"  Read   this ","day":"2026-12-23","focusedMs":-1,"goalMin":9999},{"id":"t","text":"same id","day":"2026-12-23"},
              {"id":"u","text":"","day":"2026-12-23"},{"id":"v","text":"no day","day":"soon"}],
             "stats":{"2026-12-20":{"focusedSec":-9,"distractions":{"YouTube":-1,"Chess":2}},"2026-12-21":5},
             "lastSessionSummary":[],"runningSession":{"durationSec":0}}
        """.trimIndent()
        val state = StateCodec.decodeOrNull(damaged)!!
        assertEquals(Lang.EN, state.settings.lang)
        assertEquals(listOf(2, 300), listOf(state.settings.graceSec, state.settings.repeatSec))
        assertEquals("mofle", state.settings.petId)
        val preset = state.presets.single()
        assertEquals("mine", state.activePresetId)
        assertEquals(listOf("com.a"), preset.blockApps)
        assertEquals(BlockMode.SOFT_APP, preset.blockMode)
        // A pet's file is opened and deleted by name: never anything outside its folder.
        assertEquals(listOf(CustomPet("c", "Pet", "c.png")), state.customPets)
        assertEquals(listOf(DayTask("t", "Read this", "2026-12-23")), state.tasks)
        assertEquals(DailyStat("2026-12-20", distractions = mapOf("Chess" to 2)), state.stats.values.single())
        assertEquals(null, state.lastSessionSummary)
        assertEquals(null, state.runningSession)
    }
}
