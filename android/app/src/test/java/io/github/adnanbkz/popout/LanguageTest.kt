package io.github.adnanbkz.popout

import io.github.adnanbkz.popout.core.FocusEngine
import io.github.adnanbkz.popout.core.LanguageResolver
import io.github.adnanbkz.popout.data.StateCodec
import io.github.adnanbkz.popout.model.Lang
import io.github.adnanbkz.popout.model.Settings
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import java.io.File
import java.time.DayOfWeek
import java.time.LocalDate

class LanguageTest {

    @Test
    fun localeTagsMapToTheLanguagesPopOutSpeaks() {
        assertEquals(Lang.FR, LanguageResolver.fromTag("fr-CA"))
        assertEquals(Lang.ZH, LanguageResolver.fromTag("zh-Hans-CN"))
        assertEquals(Lang.ZH, LanguageResolver.fromTag("zh-TW"))
        assertEquals(Lang.AR, LanguageResolver.fromTag("ar_EG"))
        assertEquals(Lang.ES, LanguageResolver.fromTag("es-419"))
        assertNull(LanguageResolver.fromTag("de-DE"))
        assertNull(LanguageResolver.fromTag(""))
        // The first supported language in the phone's list wins; nothing supported means English.
        assertEquals(Lang.ES, LanguageResolver.fromDeviceTags(listOf("de-DE", "es-MX", "fr-FR")))
        assertEquals(Lang.EN, LanguageResolver.fromDeviceTags(listOf("de-DE", "ja-JP")))
        assertEquals(Lang.EN, LanguageResolver.fromDeviceTags(emptyList()))
    }

    @Test
    fun aFreshInstallSpeaksThePhonesLanguage() {
        // Fresh install: nothing chosen yet, so the phone's language is used from the first screen.
        val fresh = StateCodec.defaultState().settings
        assertTrue(fresh.langAuto)
        val older = LanguageResolver.sync(fresh, platformTag = null, deviceTags = listOf("ar-MA"))
        assertEquals(Lang.AR, older.lang)
        val android13 = LanguageResolver.sync(fresh, platformTag = "", deviceTags = listOf("fr-FR"))
        assertEquals(Lang.FR, android13.lang)
        assertTrue(android13.langAuto)
    }

    @Test
    fun aLanguagePickedInTheAppStaysWhenThePhoneChanges() {
        val picked = LanguageResolver.choose(Settings(), Lang.ZH, listOf("en-US"), platformSupported = true)
        assertEquals(Lang.ZH, picked.lang)
        assertFalse(picked.langAuto)
        // On Android 13+ it is handed to Android's per-app setting.
        assertEquals("zh-Hans", picked.langSystemTag)
        // Android now reports that same choice; the phone's language moving to Spanish changes nothing.
        val later = LanguageResolver.sync(picked, platformTag = "zh-Hans", deviceTags = listOf("es-ES"))
        assertEquals(Lang.ZH, later.lang)
        // Older Android has no per-app setting: the pick is kept by the app alone.
        val old = LanguageResolver.choose(Settings(), Lang.FR, listOf("en-US"), platformSupported = false)
        assertEquals(Lang.FR, LanguageResolver.sync(old, platformTag = null, deviceTags = listOf("es-ES")).lang)
    }

    @Test
    fun pickingDeviceLanguageFollowsThePhoneAgain() {
        val pinned = LanguageResolver.choose(Settings(), Lang.FR, listOf("es-ES"), platformSupported = true)
        val auto = LanguageResolver.choose(pinned, null, listOf("es-ES"), platformSupported = true)
        assertTrue(auto.langAuto)
        assertEquals(Lang.ES, auto.lang)
        assertEquals("", auto.langSystemTag)
    }

    @Test
    fun aChangeInAndroidsLanguageSettingsWinsOverTheInAppChoice() {
        val pinned = LanguageResolver.choose(Settings(), Lang.FR, listOf("en-US"), platformSupported = true)
        // The user picked Arabic for pop_OUT in Android's settings.
        val viaSystem = LanguageResolver.sync(pinned, platformTag = "ar", deviceTags = listOf("en-US"))
        assertEquals(Lang.AR, viaSystem.lang)
        assertFalse(viaSystem.langAuto)
        assertEquals("ar", viaSystem.langSystemTag)
        // ... then set it back to "System default" there: follow the phone again.
        val reset = LanguageResolver.sync(viaSystem, platformTag = "", deviceTags = listOf("en-US"))
        assertTrue(reset.langAuto)
        assertEquals(Lang.EN, reset.lang)
    }

    @Test
    fun olderSaveFilesKeepAPickedLanguageAndOtherwiseFollowThePhone() {
        // English was the old default, so it means "never picked".
        val oldDefault = StateCodec.decode("""{"version":1,"settings":{"lang":"en","petId":"pip"}}""").settings
        assertTrue(oldDefault.langAuto)
        val oldPick = StateCodec.decode("""{"version":1,"settings":{"lang":"fr","petId":"pip"}}""").settings
        assertFalse(oldPick.langAuto)
        assertEquals(Lang.FR, LanguageResolver.sync(oldPick, platformTag = "", deviceTags = listOf("es-ES")).lang)
        // The new fields survive a save.
        val s = Settings(lang = Lang.AR, langAuto = false, langSystemTag = "ar")
        val back = StateCodec.decode(StateCodec.encode(StateCodec.defaultState().copy(settings = s))).settings
        assertEquals(s.lang, back.lang)
        assertEquals(s.langAuto, back.langAuto)
        assertEquals(s.langSystemTag, back.langSystemTag)
    }

    @Test
    fun chartDayLabelsAreInTheAppsLanguageAndShort() {
        val monday = DayOfWeek.MONDAY
        assertEquals("Mon", LanguageResolver.shortDay(monday, Lang.EN))
        for (lang in Lang.entries) {
            for (day in DayOfWeek.entries) {
                val label = LanguageResolver.shortDay(day, lang)
                assertTrue("$lang $day label '$label' too long", label.length in 1..4)
            }
        }
        // Not the English names any more.
        assertNotEquals("Mo", LanguageResolver.shortDay(monday, Lang.FR))
        assertTrue(LanguageResolver.shortDay(monday, Lang.FR).startsWith("lun"))
        assertTrue(LanguageResolver.shortDay(monday, Lang.ES).startsWith("lun"))
        assertTrue(LanguageResolver.fullDay(monday, Lang.ZH).contains("一"))
        // The chart carries dates, so the label is made in the language shown, not baked in.
        val bars = FocusEngine.computeInsights(emptyMap(), LocalDate.of(2026, 6, 14)).bars
        assertEquals(DayOfWeek.SUNDAY, bars.last().date.dayOfWeek)
        assertEquals(DayOfWeek.MONDAY, bars.first().date.dayOfWeek)
    }

    @Test
    fun androidsLanguageListAndTranslatedSystemTextMatchTheAppsLanguages() {
        // Unit tests run from the app module folder.
        val res = File("src/main/res")
        val config = File(res, "xml/locales_config.xml").readText()
        val listed = Regex("""android:name="([^"]+)"""").findAll(config).map { it.groupValues[1] }.toList()
        assertEquals(Lang.entries.map { it.localeTag }.sorted(), listed.sorted())

        fun names(dir: String): Set<String> =
            Regex("""<string name="([^"]+)"(?![^>]*translatable="false")""")
                .findAll(File(res, "$dir/strings.xml").readText()).map { it.groupValues[1] }.toSet()
        val base = names("values")
        assertTrue(base.contains("notif_channel_session"))
        for (lang in Lang.entries.filter { it != Lang.EN }) {
            assertEquals("values-${lang.code} must translate every system-facing string", base, names("values-${lang.code}"))
        }
    }
}
