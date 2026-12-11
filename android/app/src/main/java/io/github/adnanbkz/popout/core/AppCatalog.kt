package io.github.adnanbkz.popout.core

import io.github.adnanbkz.popout.model.BlockMode
import io.github.adnanbkz.popout.model.PetDescriptor
import io.github.adnanbkz.popout.model.PetStyle
import io.github.adnanbkz.popout.model.Preset

data class CatalogApp(
    val packageName: String,
    val name: String,
    val badgeColorHex: Long,
    val monogram: String,
    val category: String // "distract", "focus", "browser", "chat"
)

object AppCatalog {

    val builtInPets: List<PetDescriptor> = listOf(
        // Cozy Vector
        PetDescriptor(id = "pip", name = "Pip", taglineKey = "pet_pip_tag", assetPath = "pets/pip/sprites.png", isBuiltIn = true, style = PetStyle.COZY),
        PetDescriptor(id = "miso", name = "Miso", taglineKey = "pet_miso_tag", assetPath = "pets/miso/sprites.png", isBuiltIn = true, style = PetStyle.COZY),
        PetDescriptor(id = "ollie", name = "Ollie", taglineKey = "pet_ollie_tag", assetPath = "pets/ollie/sprites.png", isBuiltIn = true, style = PetStyle.COZY),
        PetDescriptor(id = "boba", name = "Boba", taglineKey = "pet_boba_tag", assetPath = "pets/boba/sprites.png", isBuiltIn = true, style = PetStyle.COZY),
        PetDescriptor(id = "kero", name = "Kero", taglineKey = "pet_kero_tag", assetPath = "pets/kero/sprites.png", isBuiltIn = true, style = PetStyle.COZY),
        // Pixel 16-bit
        PetDescriptor(id = "bitty", name = "Bitty", taglineKey = "pet_bitty_tag", assetPath = "pets/bitty/sprites.png", isBuiltIn = true, style = PetStyle.PIXEL, pixelated = true),
        PetDescriptor(id = "byte", name = "Byte", taglineKey = "pet_byte_tag", assetPath = "pets/byte/sprites.png", isBuiltIn = true, style = PetStyle.PIXEL, pixelated = true),
        PetDescriptor(id = "nori", name = "Nori", taglineKey = "pet_nori_tag", assetPath = "pets/nori/sprites.png", isBuiltIn = true, style = PetStyle.PIXEL, pixelated = true),
        // Studio 2D Illustration
        PetDescriptor(id = "kuma", name = "Kuma", taglineKey = "pet_kuma_tag", assetPath = "pets/kuma/sprites.png", isBuiltIn = true, style = PetStyle.STUDIO),
        PetDescriptor(id = "axo", name = "Axo", taglineKey = "pet_axo_tag", assetPath = "pets/axo/sprites.png", isBuiltIn = true, style = PetStyle.STUDIO)
    )

    val popularApps: List<CatalogApp> = listOf(
        // Distractions / Social / Video
        CatalogApp("com.google.android.youtube", "YouTube", 0xFFFF0033, "YT", "distract"),
        CatalogApp("com.zhiliaoapp.musically", "TikTok", 0xFF111111, "TT", "distract"),
        CatalogApp("com.instagram.android", "Instagram", 0xFFE1306C, "IG", "distract"),
        CatalogApp("com.twitter.android", "X", 0xFF14171A, "X", "distract"),
        CatalogApp("com.reddit.frontpage", "Reddit", 0xFFFF4500, "R", "distract"),
        CatalogApp("com.netflix.mediaclient", "Netflix", 0xFFE50914, "N", "distract"),
        CatalogApp("tv.twitch.android.app", "Twitch", 0xFF9146FF, "Tw", "distract"),
        CatalogApp("com.facebook.katana", "Facebook", 0xFF1877F2, "f", "distract"),
        CatalogApp("com.snapchat.android", "Snapchat", 0xFFE5C700, "Sc", "distract"),
        CatalogApp("com.pinterest", "Pinterest", 0xFFE60023, "P", "distract"),
        CatalogApp("com.ss.android.ugc.trill", "TikTok Lite", 0xFF181818, "TL", "distract"),
        CatalogApp("com.disney.disneyplus", "Disney+", 0xFF113CCF, "D+", "distract"),

        // Chat / Messaging
        CatalogApp("com.whatsapp", "WhatsApp", 0xFF25D366, "WA", "chat"),
        CatalogApp("org.telegram.messenger", "Telegram", 0xFF26A5E4, "TG", "chat"),
        CatalogApp("com.discord", "Discord", 0xFF5865F2, "DC", "chat"),
        CatalogApp("com.Slack", "Slack", 0xFF4A154B, "SL", "chat"),
        CatalogApp("com.microsoft.teams", "Teams", 0xFF505AC9, "TM", "chat"),

        // Focus / Work / Study / Code
        CatalogApp("com.github.android", "GitHub", 0xFF24292E, "GH", "focus"),
        CatalogApp("notion.id", "Notion", 0xFF222222, "N", "focus"),
        CatalogApp("md.obsidian", "Obsidian", 0xFF7C3AED, "Ob", "focus"),
        CatalogApp("com.google.android.apps.docs", "Drive", 0xFF1A73E8, "Dr", "focus"),
        CatalogApp("com.google.android.apps.docs.editors.docs", "Docs", 0xFF4285F4, "Do", "focus"),
        CatalogApp("com.google.android.apps.docs.editors.sheets", "Sheets", 0xFF0F9D58, "Sh", "focus"),
        CatalogApp("com.google.android.gm", "Gmail", 0xFFEA4335, "M", "focus"),
        CatalogApp("com.google.android.keep", "Keep", 0xFFFBBC04, "K", "focus"),
        CatalogApp("com.ichi2.anki", "AnkiDroid", 0xFF0284C7, "An", "focus"),
        CatalogApp("com.duolingo", "Duolingo", 0xFF58CC02, "Du", "focus"),
        CatalogApp("com.termux", "Termux", 0xFF1E293B, ">_", "focus"),
        CatalogApp("com.spotify.music", "Spotify", 0xFF1DB954, "Sp", "focus"),
        CatalogApp("com.amazon.kindle", "Kindle", 0xFF0EA5E9, "Ki", "focus"),

        // Browsers
        CatalogApp("com.android.chrome", "Chrome", 0xFF4285F4, "Cr", "browser"),
        CatalogApp("org.mozilla.firefox", "Firefox", 0xFFFF7139, "Ff", "browser"),
        CatalogApp("com.brave.browser", "Brave", 0xFFFB542B, "Br", "browser")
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
            blockDomains = listOf(
                "tiktok.com",
                "instagram.com",
                "reddit.com",
                "x.com"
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
            blockDomains = listOf(
                "youtube.com",
                "netflix.com",
                "tiktok.com"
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
            blockDomains = listOf(
                "instagram.com",
                "tiktok.com",
                "x.com",
                "twitch.tv"
            ),
            blockIps = emptyList(),
            blockMode = BlockMode.STRICT_SHIELD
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
            blockDomains = listOf(
                "x.com",
                "reddit.com"
            ),
            blockIps = emptyList(),
            blockMode = BlockMode.GENTLE
        )
    )

    const val SPRITE_AI_PROMPT =
        "Create a 1024x1280 PNG sprite sheet with transparent background: 4 columns x 5 rows (each frame 256x256, crisp pixel art). " +
            "Row 1: calm idle breathing. Row 2: happy bouncing. Row 3: alert peeking. Row 4: firm arms-crossed nudge. Row 5: celebratory cheering. " +
            "Keep character centered and consistent across all 20 frames."
}
