package io.github.adnanbkz.popout.service

import android.app.LocaleManager
import android.content.Context
import android.content.res.Configuration
import android.os.Build
import android.os.LocaleList
import androidx.core.app.LocaleManagerCompat
import io.github.adnanbkz.popout.core.LanguageResolver
import io.github.adnanbkz.popout.model.Lang

/**
 * The Android side of [LanguageResolver]: reads the phone's languages and Android 13's per-app
 * language setting, and hands the in-app choice back to it. All calls are quick local lookups.
 */
object AppLanguage {

    /** True on phones with a per-app language setting (Android 13+). */
    val platformSupported: Boolean get() = Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU

    /** The phone's languages in order of preference (not pop_OUT's own per-app choice). */
    fun deviceTags(context: Context): List<String> {
        val list = LocaleManagerCompat.getSystemLocales(context)
        return (0 until list.size()).mapNotNull { list.get(it)?.toLanguageTag() }
    }

    /** The per-app language Android holds for pop_OUT ("" for none), or null before Android 13. */
    fun platformTag(context: Context): String? {
        if (!platformSupported) return null
        return try {
            context.getSystemService(LocaleManager::class.java)?.applicationLocales?.toLanguageTags().orEmpty()
        } catch (_: Exception) {
            null
        }
    }

    /** Hands the in-app choice to Android ("" = follow the phone). No-op before Android 13. */
    fun pushToPlatform(context: Context, tag: String) {
        if (!platformSupported) return
        try {
            val manager = context.getSystemService(LocaleManager::class.java) ?: return
            if (manager.applicationLocales.toLanguageTags() != tag) {
                manager.applicationLocales = LocaleList.forLanguageTags(tag)
            }
        } catch (_: Exception) {
            // The app still shows the chosen language; only Android's settings page lags behind.
        }
    }

    /**
     * A context whose resources speak [lang], for text Android shows outside the app (notification
     * channel names, the VPN label, the Quick Settings tile). Needed before Android 13, and when the
     * choice was never handed to Android.
     */
    fun localized(context: Context, lang: Lang): Context {
        val config = Configuration(context.resources.configuration)
        config.setLocale(LanguageResolver.locale(lang))
        return context.createConfigurationContext(config)
    }
}
