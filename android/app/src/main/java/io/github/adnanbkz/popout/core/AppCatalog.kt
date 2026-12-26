package io.github.adnanbkz.popout.core

import io.github.adnanbkz.popout.model.BlockMode
import io.github.adnanbkz.popout.model.Lang
import io.github.adnanbkz.popout.model.Preset

/** An app we know the name of even when it is not on the phone. */
data class CatalogApp(val packageName: String, val name: String, val kind: AppKind)

enum class AppKind { DISTRACTING, CHAT, WORK, BROWSER }

object AppCatalog {

    val popularApps: List<CatalogApp> = listOf(
        // Distractions / Social / Video
        CatalogApp("com.google.android.youtube", "YouTube", AppKind.DISTRACTING),
        CatalogApp("com.zhiliaoapp.musically", "TikTok", AppKind.DISTRACTING),
        CatalogApp("com.instagram.android", "Instagram", AppKind.DISTRACTING),
        CatalogApp("com.twitter.android", "X", AppKind.DISTRACTING),
        CatalogApp("com.reddit.frontpage", "Reddit", AppKind.DISTRACTING),
        CatalogApp("com.netflix.mediaclient", "Netflix", AppKind.DISTRACTING),
        CatalogApp("tv.twitch.android.app", "Twitch", AppKind.DISTRACTING),
        CatalogApp("com.facebook.katana", "Facebook", AppKind.DISTRACTING),
        CatalogApp("com.snapchat.android", "Snapchat", AppKind.DISTRACTING),
        CatalogApp("com.pinterest", "Pinterest", AppKind.DISTRACTING),
        CatalogApp("com.ss.android.ugc.trill", "TikTok Lite", AppKind.DISTRACTING),
        CatalogApp("com.disney.disneyplus", "Disney+", AppKind.DISTRACTING),

        // Chat / Messaging
        CatalogApp("com.whatsapp", "WhatsApp", AppKind.CHAT),
        CatalogApp("org.telegram.messenger", "Telegram", AppKind.CHAT),
        CatalogApp("com.discord", "Discord", AppKind.CHAT),
        CatalogApp("com.Slack", "Slack", AppKind.CHAT),
        CatalogApp("com.microsoft.teams", "Teams", AppKind.CHAT),

        // Focus / Work / Study / Code
        CatalogApp("com.github.android", "GitHub", AppKind.WORK),
        CatalogApp("notion.id", "Notion", AppKind.WORK),
        CatalogApp("md.obsidian", "Obsidian", AppKind.WORK),
        CatalogApp("com.google.android.apps.docs", "Drive", AppKind.WORK),
        CatalogApp("com.google.android.apps.docs.editors.docs", "Docs", AppKind.WORK),
        CatalogApp("com.google.android.apps.docs.editors.sheets", "Sheets", AppKind.WORK),
        CatalogApp("com.google.android.gm", "Gmail", AppKind.WORK),
        CatalogApp("com.google.android.keep", "Keep", AppKind.WORK),
        CatalogApp("com.ichi2.anki", "AnkiDroid", AppKind.WORK),
        CatalogApp("com.duolingo", "Duolingo", AppKind.WORK),
        CatalogApp("com.termux", "Termux", AppKind.WORK),
        CatalogApp("com.spotify.music", "Spotify", AppKind.WORK),
        CatalogApp("com.amazon.kindle", "Kindle", AppKind.WORK),

        // Browsers
        CatalogApp("com.android.chrome", "Chrome", AppKind.BROWSER),
        CatalogApp("org.mozilla.firefox", "Firefox", AppKind.BROWSER),
        CatalogApp("com.brave.browser", "Brave", AppKind.BROWSER)
    )

    private val byPackage: Map<String, CatalogApp> = popularApps.associateBy { it.packageName.lowercase() }

    fun find(packageName: String): CatalogApp? = byPackage[packageName.lowercase()]

    fun labelFor(packageName: String): String {
        byPackage[packageName.lowercase()]?.let { return it.name }
        val tail = packageName.substringAfterLast('.').ifEmpty { packageName }
        return tail.replaceFirstChar { it.uppercaseChar() }
    }

    fun defaultPresets(): List<Preset> = listOf(
        Preset(
            id = "code",
            name = "Code",
            iconKey = "code",
            accentHex = 0xFF22C58B,
            allowApps = listOf(
                "com.github.android",
                "com.termux",
                "md.obsidian",
                "notion.id",
                "com.spotify.music"
            ),
            distractApps = listOf(
                "com.google.android.youtube",
                "com.reddit.frontpage",
                "com.twitter.android",
                "com.instagram.android",
                "com.zhiliaoapp.musically"
            ),
            blockApps = listOf(
                "com.zhiliaoapp.musically",
                "com.instagram.android"
            ),
            blockIps = emptyList(),
            blockMode = BlockMode.SOFT_APP
        ),
        Preset(
            id = "work",
            name = "Work",
            iconKey = "work",
            accentHex = 0xFF38BDF8,
            allowApps = listOf(
                "com.google.android.gm",
                "com.google.android.apps.docs",
                "com.google.android.apps.docs.editors.docs",
                "com.Slack",
                "notion.id"
            ),
            distractApps = listOf(
                "com.google.android.youtube",
                "com.instagram.android",
                "com.zhiliaoapp.musically",
                "com.netflix.mediaclient",
                "tv.twitch.android.app"
            ),
            blockApps = listOf(
                "com.zhiliaoapp.musically",
                "com.netflix.mediaclient"
            ),
            blockIps = emptyList(),
            blockMode = BlockMode.SOFT_APP
        ),
        Preset(
            id = "study",
            name = "Study",
            iconKey = "study",
            accentHex = 0xFFF59E0B,
            allowApps = listOf(
                "com.ichi2.anki",
                "com.duolingo",
                "notion.id",
                "md.obsidian",
                "com.amazon.kindle"
            ),
            distractApps = listOf(
                "com.instagram.android",
                "com.zhiliaoapp.musically",
                "com.twitter.android",
                "com.snapchat.android",
                "com.google.android.youtube"
            ),
            blockApps = listOf(
                "com.instagram.android",
                "com.zhiliaoapp.musically",
                "com.snapchat.android"
            ),
            blockIps = emptyList(),
            // Where there is no network block, it brings the person back.
            blockMode = BlockMode.fromId(BlockMode.STRICT_SHIELD.id)
        ),
        Preset(
            id = "writing",
            name = "Writing",
            iconKey = "writing",
            accentHex = 0xFFEC4899,
            allowApps = listOf(
                "md.obsidian",
                "com.google.android.apps.docs.editors.docs",
                "com.google.android.keep",
                "notion.id"
            ),
            distractApps = listOf(
                "com.twitter.android",
                "com.reddit.frontpage",
                "com.google.android.youtube",
                "com.whatsapp",
                "com.instagram.android"
            ),
            blockApps = listOf(
                "com.twitter.android",
                "com.reddit.frontpage"
            ),
            blockIps = emptyList(),
            blockMode = BlockMode.GENTLE
        )
    )

    private val builtInNames = mapOf(
        "code" to ("Code" to "presetProject"),
        "work" to ("Work" to "presetWork"),
        "study" to ("Study" to "presetStudy"),
        "writing" to ("Writing" to "presetWriting")
    )

    /** A profile to start from: nothing for the task yet, and what distracts almost everybody. */
    fun newPreset(id: String, name: String): Preset = Preset(
        id = id,
        name = name.trim().ifEmpty { "Focus" }.take(MAX_PROFILE_NAME),
        iconKey = "star",
        accentHex = 0xFF22C58B,
        allowApps = emptyList(),
        distractApps = listOf("com.google.android.youtube", "com.instagram.android", "com.zhiliaoapp.musically"),
        blockApps = emptyList(),
        blockIps = emptyList()
    )

    const val MAX_PROFILE_NAME = 24

    /** The profile's name; the four that come with the app speak the app's language until renamed. */
    fun profileName(preset: Preset, lang: Lang): String {
        val (original, key) = builtInNames[preset.id] ?: return preset.name
        return if (preset.name == original) I18n.t(lang, key) else preset.name
    }
}
