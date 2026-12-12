package io.github.adnanbkz.popout.core

import io.github.adnanbkz.popout.model.Lang
import io.github.adnanbkz.popout.model.Settings
import java.time.DayOfWeek
import java.time.LocalDate
import java.time.format.DateTimeFormatter
import java.time.format.FormatStyle
import java.time.format.TextStyle
import java.util.Locale

/**
 * Works out which language pop_OUT shows. Pure (plain strings in, settings out), so every rule
 * is unit-tested.
 *
 * - By default the app follows the phone's languages: the first one pop_OUT speaks wins,
 *   otherwise English.
 * - Picking a language in the app pins it. On Android 13+ the choice is also handed to Android's
 *   own per-app language setting, so both places always show the same thing.
 * - Changing the per-app language in Android's settings wins over the in-app choice; setting it
 *   back to "System default" there means "follow the phone" again.
 */
object LanguageResolver {

    /** The language for a locale tag like "fr-CA", "zh-Hans-CN" or "ar_EG", or null if unsupported. */
    fun fromTag(tag: String?): Lang? {
        val primary = tag?.trim()?.substringBefore('-')?.substringBefore('_')?.lowercase()
        if (primary.isNullOrEmpty()) return null
        return Lang.entries.firstOrNull { it.code == primary }
    }

    /** The first of the phone's languages that pop_OUT speaks, in the phone's order of preference. */
    fun fromDeviceTags(deviceTags: List<String>): Lang =
        deviceTags.firstNotNullOfOrNull { fromTag(it) } ?: Lang.EN

    /**
     * Brings [settings] in line with the phone. [platformTag] is the per-app language Android holds
     * ("" for none), or null on phones without that setting (before Android 13).
     */
    fun sync(settings: Settings, platformTag: String?, deviceTags: List<String>): Settings {
        val deviceLang = fromDeviceTags(deviceTags)
        if (platformTag == null) {
            return if (settings.langAuto) settings.copy(lang = deviceLang) else settings
        }
        if (platformTag != settings.langSystemTag) {
            // Changed in Android's settings since we last looked: that is the user's latest word.
            val picked = fromTag(platformTag)
            return if (picked == null) {
                settings.copy(lang = deviceLang, langAuto = true, langSystemTag = platformTag)
            } else {
                settings.copy(lang = picked, langAuto = false, langSystemTag = platformTag)
            }
        }
        return if (settings.langAuto) settings.copy(lang = deviceLang) else settings
    }

    /**
     * The user picked [choice] in the app (null = follow the phone). Returns the new settings; when
     * [platformSupported], their [Settings.langSystemTag] is what to hand to Android.
     */
    fun choose(settings: Settings, choice: Lang?, deviceTags: List<String>, platformSupported: Boolean): Settings {
        val tag = if (platformSupported) choice?.localeTag.orEmpty() else settings.langSystemTag
        return settings.copy(
            lang = choice ?: fromDeviceTags(deviceTags),
            langAuto = choice == null,
            langSystemTag = tag
        )
    }

    fun locale(lang: Lang): Locale = Locale.forLanguageTag(lang.localeTag)

    /** A short weekday name for chart labels ("Mon", "lun.", "周一"), at most 4 characters. */
    fun shortDay(day: DayOfWeek, lang: Lang): String {
        val loc = locale(lang)
        val short = day.getDisplayName(TextStyle.SHORT, loc)
        // Some languages (Arabic) have no short form; fall back to the one-letter form.
        return if (short.length <= 4) short else day.getDisplayName(TextStyle.NARROW, loc)
    }

    /** The full weekday name, for screen readers ("Monday", "lundi", "星期一"). */
    fun fullDay(day: DayOfWeek, lang: Lang): String = day.getDisplayName(TextStyle.FULL, locale(lang))

    /** A date the way the language writes it ("Jun 3, 2026", "3 jun 2026", "2026年6月3日"). */
    fun mediumDate(date: LocalDate, lang: Lang): String =
        DateTimeFormatter.ofLocalizedDate(FormatStyle.MEDIUM).withLocale(locale(lang)).format(date)
}
