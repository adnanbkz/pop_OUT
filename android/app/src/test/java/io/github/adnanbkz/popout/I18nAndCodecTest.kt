package io.github.adnanbkz.popout

import io.github.adnanbkz.popout.core.AppCatalog
import io.github.adnanbkz.popout.core.CompanionBrain
import io.github.adnanbkz.popout.core.I18n
import io.github.adnanbkz.popout.data.StateCodec
import io.github.adnanbkz.popout.model.AppThemeMode
import io.github.adnanbkz.popout.model.BlockMode
import io.github.adnanbkz.popout.model.DailyStat
import io.github.adnanbkz.popout.model.Lang
import io.github.adnanbkz.popout.model.PersistedState
import io.github.adnanbkz.popout.model.PetDescriptor
import io.github.adnanbkz.popout.model.PetSize
import io.github.adnanbkz.popout.model.SessionSummary
import io.github.adnanbkz.popout.model.Settings
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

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
    fun companionBrainSubstitutesAllPlaceholdersInAllLanguages() {
        for (lang in Lang.entries) {
            for (kind in CompanionBrain.EventKind.entries) {
                val line = CompanionBrain.react(
                    lang = lang,
                    kind = kind,
                    app = "YouTube",
                    task = "Android App",
                    mins = 25,
                    pct = 50,
                    pet = "Pip",
                    variantSeed = 1
                )
                assertTrue(line.title.isNotBlank())
                assertTrue(line.body.isNotBlank())
                assertFalse("Unreplaced placeholder in title (${lang.code}/$kind): ${line.title}", line.title.contains('{'))
                assertFalse("Unreplaced placeholder in body (${lang.code}/$kind): ${line.body}", line.body.contains('{'))
            }
        }
    }

    @Test
    fun stateCodecRoundTripsPersistedStateAndSurvivesCorruption() {
        val original = PersistedState(
            settings = Settings(
                lang = Lang.AR,
                theme = AppThemeMode.SAKURA,
                petId = "ollie",
                graceSec = 12,
                repeatSec = 45,
                idlePauseSec = 180,
                floatingPetEnabled = true,
                floatingPetSize = PetSize.L,
                floatingPetX = 110,
                floatingPetY = 420,
                floatingPetShowTimer = false,
                hapticsEnabled = false,
                onboardingDone = true
            ),
            presets = AppCatalog.defaultPresets().mapIndexed { i, p ->
                if (i == 0) p.copy(blockMode = BlockMode.STRICT_SHIELD, blockIps = listOf("203.0.113.10"), countOtherApps = true) else p
            },
            activePresetId = "study",
            customPets = listOf(
                PetDescriptor(
                    id = "custom_1",
                    name = "Kitsune",
                    taglineKey = "pet_custom_tag",
                    customFileName = "custom_1.png",
                    isBuiltIn = false
                )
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
                reachedGoal = true
            )
        )

        val encoded = StateCodec.encode(original)
        val decoded = StateCodec.decode(encoded)
        assertEquals(original, decoded)

        // Corrupt JSON gracefully returns defaults
        val fallback = StateCodec.decode("{not-valid-json")
        assertTrue(fallback.presets.isNotEmpty())
        assertEquals("pip", fallback.settings.petId)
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
}
