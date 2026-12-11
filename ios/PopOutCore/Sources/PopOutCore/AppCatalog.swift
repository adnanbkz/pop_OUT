import Foundation

public struct CatalogApp: Equatable, Sendable, Identifiable {
    public let bundleId: String
    public let name: String
    public let badgeColorHex: UInt32
    public let monogram: String
    public let category: String

    public var id: String { bundleId }

    public init(bundleId: String, name: String, badgeColorHex: UInt32, monogram: String, category: String) {
        self.bundleId = bundleId
        self.name = name
        self.badgeColorHex = badgeColorHex
        self.monogram = monogram
        self.category = category
    }
}

public enum AppCatalog {

    public static let builtInPets: [PetDescriptor] = [
        // Cozy Vector
        PetDescriptor(id: "pip", name: "Pip", taglineKey: "pet_pip_tag", bundleResourceName: "Pets/pip/sprites", isBuiltIn: true, style: .cozy),
        PetDescriptor(id: "miso", name: "Miso", taglineKey: "pet_miso_tag", bundleResourceName: "Pets/miso/sprites", isBuiltIn: true, style: .cozy),
        PetDescriptor(id: "ollie", name: "Ollie", taglineKey: "pet_ollie_tag", bundleResourceName: "Pets/ollie/sprites", isBuiltIn: true, style: .cozy),
        PetDescriptor(id: "boba", name: "Boba", taglineKey: "pet_boba_tag", bundleResourceName: "Pets/boba/sprites", isBuiltIn: true, style: .cozy),
        PetDescriptor(id: "kero", name: "Kero", taglineKey: "pet_kero_tag", bundleResourceName: "Pets/kero/sprites", isBuiltIn: true, style: .cozy),
        // Pixel 16-bit
        PetDescriptor(id: "bitty", name: "Bitty", taglineKey: "pet_bitty_tag", bundleResourceName: "Pets/bitty/sprites", isBuiltIn: true, style: .pixel, pixelated: true),
        PetDescriptor(id: "byte", name: "Byte", taglineKey: "pet_byte_tag", bundleResourceName: "Pets/byte/sprites", isBuiltIn: true, style: .pixel, pixelated: true),
        PetDescriptor(id: "nori", name: "Nori", taglineKey: "pet_nori_tag", bundleResourceName: "Pets/nori/sprites", isBuiltIn: true, style: .pixel, pixelated: true),
        // Studio 2D Illustration
        PetDescriptor(id: "kuma", name: "Kuma", taglineKey: "pet_kuma_tag", bundleResourceName: "Pets/kuma/sprites", isBuiltIn: true, style: .studio),
        PetDescriptor(id: "axo", name: "Axo", taglineKey: "pet_axo_tag", bundleResourceName: "Pets/axo/sprites", isBuiltIn: true, style: .studio)
    ]

    public static let popularApps: [CatalogApp] = [
        // Distractions / Social / Video
        CatalogApp(bundleId: "com.google.ios.youtube", name: "YouTube", badgeColorHex: 0xFF0033, monogram: "YT", category: "distract"),
        CatalogApp(bundleId: "com.zhiliaoapp.musically", name: "TikTok", badgeColorHex: 0x16181D, monogram: "TT", category: "distract"),
        CatalogApp(bundleId: "com.burbn.instagram", name: "Instagram", badgeColorHex: 0xE1306C, monogram: "IG", category: "distract"),
        CatalogApp(bundleId: "com.atebits.Tweetie2", name: "X", badgeColorHex: 0x14171A, monogram: "X", category: "distract"),
        CatalogApp(bundleId: "com.reddit.Reddit", name: "Reddit", badgeColorHex: 0xFF4500, monogram: "R", category: "distract"),
        CatalogApp(bundleId: "com.netflix.Netflix", name: "Netflix", badgeColorHex: 0xE50914, monogram: "N", category: "distract"),
        CatalogApp(bundleId: "tv.twitch", name: "Twitch", badgeColorHex: 0x9146FF, monogram: "Tw", category: "distract"),
        CatalogApp(bundleId: "com.facebook.Facebook", name: "Facebook", badgeColorHex: 0x1877F2, monogram: "f", category: "distract"),
        CatalogApp(bundleId: "com.toyopagroup.picaboo", name: "Snapchat", badgeColorHex: 0xD9B800, monogram: "Sc", category: "distract"),
        CatalogApp(bundleId: "pinterest", name: "Pinterest", badgeColorHex: 0xE60023, monogram: "P", category: "distract"),

        // Chat
        CatalogApp(bundleId: "net.whatsapp.WhatsApp", name: "WhatsApp", badgeColorHex: 0x25D366, monogram: "WA", category: "chat"),
        CatalogApp(bundleId: "ph.telegra.Telegraph", name: "Telegram", badgeColorHex: 0x26A5E4, monogram: "TG", category: "chat"),
        CatalogApp(bundleId: "com.hammerandchisel.discord", name: "Discord", badgeColorHex: 0x5865F2, monogram: "DC", category: "chat"),
        CatalogApp(bundleId: "com.tinyspeck.chatlyio", name: "Slack", badgeColorHex: 0x4A154B, monogram: "SL", category: "chat"),

        // Focus / Work / Study
        CatalogApp(bundleId: "com.github.stormcrow", name: "GitHub", badgeColorHex: 0x24292E, monogram: "GH", category: "focus"),
        CatalogApp(bundleId: "notion.id", name: "Notion", badgeColorHex: 0x222222, monogram: "N", category: "focus"),
        CatalogApp(bundleId: "md.obsidian", name: "Obsidian", badgeColorHex: 0x7C3AED, monogram: "Ob", category: "focus"),
        CatalogApp(bundleId: "com.apple.mobilenotes", name: "Notes", badgeColorHex: 0xEAB308, monogram: "No", category: "focus"),
        CatalogApp(bundleId: "com.apple.iBooks", name: "Books", badgeColorHex: 0xF97316, monogram: "Bk", category: "focus"),
        CatalogApp(bundleId: "com.google.Docs", name: "Docs", badgeColorHex: 0x4285F4, monogram: "Do", category: "focus"),
        CatalogApp(bundleId: "com.google.Gmail", name: "Gmail", badgeColorHex: 0xEA4335, monogram: "M", category: "focus"),
        CatalogApp(bundleId: "com.duolingo.DuolingoMobile", name: "Duolingo", badgeColorHex: 0x58CC02, monogram: "Du", category: "focus"),
        CatalogApp(bundleId: "net.ichi2.anki", name: "Anki", badgeColorHex: 0x0284C7, monogram: "An", category: "focus"),
        CatalogApp(bundleId: "com.spotify.client", name: "Spotify", badgeColorHex: 0x1DB954, monogram: "Sp", category: "focus"),
        CatalogApp(bundleId: "com.apple.mobilesafari", name: "Safari", badgeColorHex: 0x0A84FF, monogram: "Sf", category: "browser")
    ]

    private static let byBundle: [String: CatalogApp] = Dictionary(
        uniqueKeysWithValues: popularApps.map { ($0.bundleId.lowercased(), $0) }
    )

    public static func find(_ bundleId: String) -> CatalogApp? {
        byBundle[bundleId.lowercased()]
    }

    public static func labelFor(_ bundleId: String) -> String {
        if let found = find(bundleId) { return found.name }
        let tail = bundleId.split(separator: ".").last.map(String.init) ?? bundleId
        return tail.prefix(1).uppercased() + tail.dropFirst()
    }

    public static func defaultPresets() -> [Preset] {
        [
            Preset(
                id: "code",
                name: "Code",
                iconKey: "code",
                accentHex: 0x22C58B,
                allowApps: ["com.github.stormcrow", "md.obsidian", "notion.id", "com.spotify.client"],
                distractApps: ["com.google.ios.youtube", "com.reddit.Reddit", "com.atebits.Tweetie2", "com.burbn.instagram"],
                blockApps: ["com.zhiliaoapp.musically", "com.burbn.instagram"],
                blockIps: [],
                blockMode: .softApp
            ),
            Preset(
                id: "work",
                name: "Work",
                iconKey: "work",
                accentHex: 0x38BDF8,
                allowApps: ["com.google.Gmail", "com.google.Docs", "com.tinyspeck.chatlyio", "notion.id"],
                distractApps: ["com.google.ios.youtube", "com.burbn.instagram", "com.netflix.Netflix", "tv.twitch"],
                blockApps: ["com.zhiliaoapp.musically", "com.netflix.Netflix"],
                blockIps: [],
                blockMode: .softApp
            ),
            Preset(
                id: "study",
                name: "Study",
                iconKey: "study",
                accentHex: 0xF59E0B,
                allowApps: ["net.ichi2.anki", "com.duolingo.DuolingoMobile", "com.apple.iBooks", "md.obsidian"],
                distractApps: ["com.burbn.instagram", "com.zhiliaoapp.musically", "com.atebits.Tweetie2", "com.google.ios.youtube"],
                blockApps: ["com.burbn.instagram", "com.zhiliaoapp.musically", "com.toyopagroup.picaboo"],
                blockIps: [],
                blockMode: .strictShield
            ),
            Preset(
                id: "writing",
                name: "Writing",
                iconKey: "writing",
                accentHex: 0xEC4899,
                allowApps: ["md.obsidian", "com.apple.mobilenotes", "com.google.Docs", "notion.id"],
                distractApps: ["com.atebits.Tweetie2", "com.reddit.Reddit", "net.whatsapp.WhatsApp", "com.burbn.instagram"],
                blockApps: ["com.atebits.Tweetie2", "com.reddit.Reddit"],
                blockIps: [],
                blockMode: .gentle
            )
        ]
    }

    public static let spriteAiPrompt =
        "Create a 1024x1280 PNG sprite sheet with transparent background: 4 columns x 5 rows (each frame 256x256, crisp pixel art). " +
        "Row 1: calm idle breathing. Row 2: happy bouncing. Row 3: alert peeking. Row 4: firm arms-crossed nudge. Row 5: celebratory cheering. " +
        "Keep character centered and consistent across all 20 frames."
}
