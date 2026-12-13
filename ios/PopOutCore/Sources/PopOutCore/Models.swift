import Foundation

public enum Lang: String, CaseIterable, Codable, Sendable, Identifiable {
    case en
    case zh
    case es
    case ar
    case fr

    public var id: String { rawValue }

    public var nativeName: String {
        switch self {
        case .en: return "English"
        case .zh: return "中文"
        case .es: return "Español"
        case .ar: return "العربية"
        case .fr: return "Français"
        }
    }

    public var isRtl: Bool { self == .ar }

    public static func fromCode(_ code: String?) -> Lang {
        guard let c = code?.lowercased() else { return .en }
        return Lang(rawValue: c) ?? .en
    }

    /// The first language the app supports from a preferred-languages list such as
    /// `Locale.preferredLanguages` ("es-ES", "zh-Hans-CN", "fr_CA"), or English when none match.
    public static func fromPreferred(_ identifiers: [String]) -> Lang {
        for id in identifiers {
            let base = id.lowercased().split(whereSeparator: { $0 == "-" || $0 == "_" }).first.map(String.init) ?? ""
            if let lang = Lang(rawValue: base) { return lang }
        }
        return .en
    }
}

public enum AppThemeMode: String, CaseIterable, Codable, Sendable, Identifiable {
    case auto
    case obsidian
    case paper
    case forest
    case sakura

    public var id: String { rawValue }
}

public enum BlockMode: String, CaseIterable, Codable, Sendable, Identifiable {
    case gentle
    case softApp = "soft_app"
    case strictShield = "strict_shield"

    public var id: String { rawValue }
}

public enum Mood: Int, CaseIterable, Codable, Sendable, Identifiable {
    case idle = 0
    case happy = 1
    case alert = 2
    case annoyed = 3
    case celebrate = 4

    public var id: Int { rawValue }
}

public enum PetSize: String, CaseIterable, Codable, Sendable, Identifiable {
    case small = "S"
    case medium = "M"
    case large = "L"

    public var id: String { rawValue }

    public var points: Double {
        switch self {
        case .small: return 88
        case .medium: return 112
        case .large: return 138
        }
    }
}

public enum AppCategory: String, Codable, Sendable {
    case allow
    case distract
    case blocked
    case neutral
    case selfApp = "self"
}

public struct Preset: Codable, Equatable, Sendable, Identifiable {
    public var id: String
    public var name: String
    public var iconKey: String
    public var accentHex: UInt32
    public var allowApps: [String]
    public var distractApps: [String]
    public var blockApps: [String]
    public var blockIps: [String]
    public var blockMode: BlockMode

    public init(
        id: String,
        name: String,
        iconKey: String,
        accentHex: UInt32,
        allowApps: [String],
        distractApps: [String],
        blockApps: [String],
        blockIps: [String],
        blockMode: BlockMode = .softApp
    ) {
        self.id = id
        self.name = name
        self.iconKey = iconKey
        self.accentHex = accentHex
        self.allowApps = allowApps
        self.distractApps = distractApps
        self.blockApps = blockApps
        self.blockIps = blockIps
        self.blockMode = blockMode
    }

    // A preset without an id can't be referenced, so it fails and is dropped; anything else
    // missing gets a safe default.
    public init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        id = try c.decode(String.self, forKey: .id)
        name = c.lenient(.name, id)
        iconKey = c.lenient(.iconKey, "code")
        accentHex = c.lenient(.accentHex, 0x22C58B)
        allowApps = c.lenient(.allowApps, [])
        distractApps = c.lenient(.distractApps, [])
        blockApps = c.lenient(.blockApps, [])
        blockIps = c.lenient(.blockIps, [])
        blockMode = c.lenient(.blockMode, .softApp)
    }
}

extension Preset {
    /// The built-in profiles are shown in the app's language; the user's own keep their name.
    public func localizedTitle(_ lang: Lang) -> String {
        switch id {
        case "code", "work", "study", "writing": return I18n.t(lang, "preset_\(id)")
        default: return name
        }
    }
}

public enum PetArtStyle: String, CaseIterable, Codable, Sendable, Identifiable {
    case cozy
    case pixel
    case studio
    case custom

    public var id: String { rawValue }
}

public struct PetDescriptor: Codable, Equatable, Sendable, Identifiable {
    public var id: String
    public var name: String
    public var taglineKey: String
    public var bundleResourceName: String?
    public var customFileName: String?
    public var isBuiltIn: Bool
    public var style: PetArtStyle
    public var pixelated: Bool

    public init(
        id: String,
        name: String,
        taglineKey: String,
        bundleResourceName: String? = nil,
        customFileName: String? = nil,
        isBuiltIn: Bool = true,
        style: PetArtStyle = .cozy,
        pixelated: Bool = false
    ) {
        self.id = id
        self.name = name
        self.taglineKey = taglineKey
        self.bundleResourceName = bundleResourceName
        self.customFileName = customFileName
        self.isBuiltIn = isBuiltIn
        self.style = style
        self.pixelated = pixelated
    }

    public init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        id = try c.decode(String.self, forKey: .id)
        name = try c.decode(String.self, forKey: .name)
        taglineKey = try c.decode(String.self, forKey: .taglineKey)
        bundleResourceName = try c.decodeIfPresent(String.self, forKey: .bundleResourceName)
        customFileName = try c.decodeIfPresent(String.self, forKey: .customFileName)
        isBuiltIn = try c.decodeIfPresent(Bool.self, forKey: .isBuiltIn) ?? true
        style = try c.decodeIfPresent(PetArtStyle.self, forKey: .style) ?? (isBuiltIn ? .cozy : .custom)
        pixelated = try c.decodeIfPresent(Bool.self, forKey: .pixelated) ?? false
    }
}

extension PetDescriptor {
    /// The name for a newly imported pet: the template ("Pet {n}") with the smallest number no
    /// pet uses yet. Counting pets instead gave two "Pet 3" after deleting "Pet 2".
    public static func nextImportedName(template: String, takenNames: [String]) -> String {
        let taken = Set(takenNames)
        // One of the first taken.count + 1 numbers is always free.
        for n in 1...(taken.count + 1) {
            let name = template.replacingOccurrences(of: "{n}", with: String(n))
            if !taken.contains(name) { return name }
        }
        return template.replacingOccurrences(of: "{n}", with: String(taken.count + 1))
    }
}

public struct Settings: Codable, Equatable, Sendable {
    public var lang: Lang
    public var theme: AppThemeMode
    public var petId: String
    public var graceSec: Int
    public var repeatSec: Int
    public var idlePauseSec: Int
    public var liveActivityEnabled: Bool
    public var floatingPetEnabled: Bool
    public var floatingPetSize: PetSize
    public var hapticsEnabled: Bool
    /// The iPhone's language at the last launch. Lets the app notice when the user changes it.
    public var lastSystemLang: Lang?
    /// The welcome sheet (what pop_OUT does on iPhone, and its permissions) was seen and closed.
    public var onboardingDone: Bool
    /// The length of the last session started, offered again next time.
    public var lastDurationMin: Int

    public init(
        lang: Lang = .en,
        theme: AppThemeMode = .obsidian,
        petId: String = "pip",
        graceSec: Int = 8,
        repeatSec: Int = 60,
        idlePauseSec: Int = 120,
        liveActivityEnabled: Bool = true,
        floatingPetEnabled: Bool = true,
        floatingPetSize: PetSize = .medium,
        hapticsEnabled: Bool = true,
        lastSystemLang: Lang? = nil,
        onboardingDone: Bool = false,
        lastDurationMin: Int = FocusDuration.defaultMinutes
    ) {
        self.lang = lang
        self.theme = theme
        self.petId = petId
        self.graceSec = graceSec
        self.repeatSec = repeatSec
        self.idlePauseSec = idlePauseSec
        self.liveActivityEnabled = liveActivityEnabled
        self.floatingPetEnabled = floatingPetEnabled
        self.floatingPetSize = floatingPetSize
        self.hapticsEnabled = hapticsEnabled
        self.lastSystemLang = lastSystemLang
        self.onboardingDone = onboardingDone
        self.lastDurationMin = lastDurationMin
    }

    /// Settings for a first launch: the app starts in the iPhone's language.
    public static func firstLaunch(systemLang: Lang) -> Settings {
        Settings(lang: systemLang, lastSystemLang: systemLang)
    }

    /// Keeps the language picked in the app, but follows the iPhone when its language (or this
    /// app's language in iOS Settings) changed since the last launch. Without a record of the
    /// last launch (files from v0.3.0) it only takes note, so nobody's choice is overridden.
    public func adoptingSystemLanguage(_ systemLang: Lang) -> Settings {
        var next = self
        if let last = lastSystemLang, last != systemLang {
            next.lang = systemLang
        }
        next.lastSystemLang = systemLang
        return next
    }

    // Every setting falls back to its default, so a file written before a setting existed
    // (or after one was removed) still loads with the user's other choices intact.
    public init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        let d = Settings()
        lang = c.lenient(.lang, d.lang)
        theme = c.lenient(.theme, d.theme)
        petId = c.lenient(.petId, d.petId)
        graceSec = c.lenient(.graceSec, d.graceSec)
        repeatSec = c.lenient(.repeatSec, d.repeatSec)
        idlePauseSec = c.lenient(.idlePauseSec, d.idlePauseSec)
        liveActivityEnabled = c.lenient(.liveActivityEnabled, d.liveActivityEnabled)
        floatingPetEnabled = c.lenient(.floatingPetEnabled, d.floatingPetEnabled)
        floatingPetSize = c.lenient(.floatingPetSize, d.floatingPetSize)
        hapticsEnabled = c.lenient(.hapticsEnabled, d.hapticsEnabled)
        lastSystemLang = c.lenient(.lastSystemLang, nil)
        // Missing in older files: people updating see the welcome once, with the honest
        // description of what iOS lets pop_OUT do.
        onboardingDone = c.lenient(.onboardingDone, d.onboardingDone)
        lastDurationMin = FocusDuration.clamped(c.lenient(.lastDurationMin, d.lastDurationMin))
    }
}

public struct SessionSummary: Codable, Equatable, Sendable {
    public var task: String
    public var presetId: String
    public var focusedSec: Int
    public var goalSec: Int
    public var distractCount: Int
    public var blockedCount: Int
    public var completedAtMs: Int64
    public var reachedGoal: Bool

    public init(
        task: String,
        presetId: String,
        focusedSec: Int,
        goalSec: Int,
        distractCount: Int,
        blockedCount: Int,
        completedAtMs: Int64,
        reachedGoal: Bool
    ) {
        self.task = task
        self.presetId = presetId
        self.focusedSec = focusedSec
        self.goalSec = goalSec
        self.distractCount = distractCount
        self.blockedCount = blockedCount
        self.completedAtMs = completedAtMs
        self.reachedGoal = reachedGoal
    }

    public init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        task = c.lenient(.task, "")
        presetId = c.lenient(.presetId, "")
        focusedSec = c.lenient(.focusedSec, 0)
        goalSec = c.lenient(.goalSec, 0)
        distractCount = c.lenient(.distractCount, 0)
        blockedCount = c.lenient(.blockedCount, 0)
        completedAtMs = c.lenient(.completedAtMs, 0)
        reachedGoal = c.lenient(.reachedGoal, false)
    }
}

public struct FocusSession: Codable, Equatable, Sendable {
    public var active: Bool
    public var task: String
    public var presetId: String
    public var durationSec: Int
    public var startedAtMs: Int64
    public var focusedSec: Int
    public var lastTickAtMs: Int64
    public var distractCount: Int
    public var blockedCount: Int
    public var lastMilestone: Int
    public var breakUntilMs: Int64
    public var completed: Bool
    public var completedSummary: SessionSummary?
    /// The focus time this session had when the statistics were reset during it. The stats
    /// leave it out when the session ends, so the reset really starts from zero.
    public var focusSecBeforeStatsReset: Int

    public init(
        active: Bool = false,
        task: String = "",
        presetId: String = "code",
        durationSec: Int = 25 * 60,
        startedAtMs: Int64 = 0,
        focusedSec: Int = 0,
        lastTickAtMs: Int64 = 0,
        distractCount: Int = 0,
        blockedCount: Int = 0,
        lastMilestone: Int = 0,
        breakUntilMs: Int64 = 0,
        completed: Bool = false,
        completedSummary: SessionSummary? = nil,
        focusSecBeforeStatsReset: Int = 0
    ) {
        self.active = active
        self.task = task
        self.presetId = presetId
        self.durationSec = durationSec
        self.startedAtMs = startedAtMs
        self.focusedSec = focusedSec
        self.lastTickAtMs = lastTickAtMs
        self.distractCount = distractCount
        self.blockedCount = blockedCount
        self.lastMilestone = lastMilestone
        self.breakUntilMs = breakUntilMs
        self.completed = completed
        self.completedSummary = completedSummary
        self.focusSecBeforeStatsReset = focusSecBeforeStatsReset
    }

    public init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        let d = FocusSession()
        active = c.lenient(.active, d.active)
        task = c.lenient(.task, d.task)
        presetId = c.lenient(.presetId, d.presetId)
        durationSec = c.lenient(.durationSec, d.durationSec)
        startedAtMs = c.lenient(.startedAtMs, d.startedAtMs)
        focusedSec = c.lenient(.focusedSec, d.focusedSec)
        lastTickAtMs = c.lenient(.lastTickAtMs, d.lastTickAtMs)
        distractCount = c.lenient(.distractCount, d.distractCount)
        blockedCount = c.lenient(.blockedCount, d.blockedCount)
        lastMilestone = c.lenient(.lastMilestone, d.lastMilestone)
        breakUntilMs = c.lenient(.breakUntilMs, d.breakUntilMs)
        completed = c.lenient(.completed, d.completed)
        completedSummary = c.lenient(.completedSummary, nil)
        focusSecBeforeStatsReset = c.lenient(.focusSecBeforeStatsReset, d.focusSecBeforeStatsReset)
    }
}

public struct DailyStat: Codable, Equatable, Sendable {
    public var dateKey: String
    public var focusedSec: Int
    public var sessionsCompleted: Int
    public var distractions: [String: Int]
    public var blocks: Int
    /// Sessions ended before their goal (with at least a minute of focus).
    public var sessionsStopped: Int
    /// Sessions that ended this day (reached or stopped) and their whole focus time, for the
    /// average session length. `focusedSec` can't be used for that: it also holds the running
    /// session's time and the time of sessions stopped within a minute, which aren't counted.
    /// Days saved before these existed have 0 here and are left out of the average.
    public var endedSessions: Int
    public var endedSessionsFocusedSec: Int

    public init(
        dateKey: String,
        focusedSec: Int = 0,
        sessionsCompleted: Int = 0,
        distractions: [String: Int] = [:],
        blocks: Int = 0,
        sessionsStopped: Int = 0,
        endedSessions: Int = 0,
        endedSessionsFocusedSec: Int = 0
    ) {
        self.dateKey = dateKey
        self.focusedSec = focusedSec
        self.sessionsCompleted = sessionsCompleted
        self.distractions = distractions
        self.blocks = blocks
        self.sessionsStopped = sessionsStopped
        self.endedSessions = endedSessions
        self.endedSessionsFocusedSec = endedSessionsFocusedSec
    }

    // dateKey may be empty here; PersistedState fills it from the dictionary key.
    public init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        dateKey = c.lenient(.dateKey, "")
        focusedSec = c.lenient(.focusedSec, 0)
        sessionsCompleted = c.lenient(.sessionsCompleted, 0)
        distractions = c.lenient(.distractions, [:])
        blocks = c.lenient(.blocks, 0)
        sessionsStopped = c.lenient(.sessionsStopped, 0)
        endedSessions = c.lenient(.endedSessions, 0)
        endedSessionsFocusedSec = c.lenient(.endedSessionsFocusedSec, 0)
    }
}

public struct PersistedState: Codable, Equatable, Sendable {
    /// Bumped when the file layout changes in a way that needs a migration.
    /// Files written before this field existed are version 1.
    public static let currentSchemaVersion = 1

    public var schemaVersion: Int = PersistedState.currentSchemaVersion
    public var settings: Settings
    public var presets: [Preset]
    public var activePresetId: String
    public var customPets: [PetDescriptor]
    public var stats: [String: DailyStat]
    public var lastSessionSummary: SessionSummary?
    /// The running session, so it survives iOS ending the app in the background. Nil when idle.
    /// Optional, so files written before it existed still load.
    public var activeSession: FocusSession?

    public init(
        settings: Settings = Settings(),
        presets: [Preset] = AppCatalog.defaultPresets(),
        activePresetId: String = "code",
        customPets: [PetDescriptor] = [],
        stats: [String: DailyStat] = [:],
        lastSessionSummary: SessionSummary? = nil,
        activeSession: FocusSession? = nil
    ) {
        self.settings = settings
        self.presets = presets
        self.activePresetId = activePresetId
        self.customPets = customPets
        self.stats = stats
        self.lastSessionSummary = lastSessionSummary
        self.activeSession = activeSession
    }

    // Reads whatever it can. A missing or broken part falls back to its default, and one broken
    // preset, pet or day of stats is dropped on its own instead of taking every other one with it.
    public init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        let d = PersistedState()
        schemaVersion = c.lenient(.schemaVersion, 1)
        settings = c.lenient(.settings, d.settings)
        // The app needs at least one profile, so a list with none readable gets the defaults.
        let readablePresets: [Preset] = c.lenientList(.presets) ?? []
        presets = readablePresets.isEmpty ? d.presets : readablePresets
        activePresetId = c.lenient(.activePresetId, d.activePresetId)
        customPets = c.lenientList(.customPets) ?? []
        var days: [String: DailyStat] = [:]
        for (key, box) in (try? c.decodeIfPresent([String: Lossy<DailyStat>].self, forKey: .stats)) ?? [:] {
            guard var stat = box.value else { continue }
            if stat.dateKey.isEmpty { stat.dateKey = key }
            days[key] = stat
        }
        stats = days
        lastSessionSummary = c.lenient(.lastSessionSummary, nil)
        // Only a session that is still running is worth restoring.
        let saved: FocusSession? = c.lenient(.activeSession, nil)
        activeSession = (saved?.active == true) ? saved : nil
    }
}

/// Holds one decoded element, or nil when that element is broken.
struct Lossy<T: Decodable>: Decodable {
    let value: T?

    init(from decoder: Decoder) throws {
        value = try? T(from: decoder)
    }
}

extension KeyedDecodingContainer {
    /// The value for `key`, or `fallback` when the key is missing or its value can't be read
    /// (wrong type, or an enum case from a newer version).
    func lenient<T: Decodable>(_ key: Key, _ fallback: @autoclosure () -> T) -> T {
        (try? decodeIfPresent(T.self, forKey: key)) ?? fallback()
    }

    /// The readable elements of the array at `key`, or nil when there is no array there.
    func lenientList<T: Decodable>(_ key: Key) -> [T]? {
        guard let boxes = try? decodeIfPresent([Lossy<T>].self, forKey: key) else { return nil }
        return boxes.compactMap(\.value)
    }
}

public struct ValidatedIpRoute: Equatable, Sendable {
    public let address: String
    public let prefixLength: Int
    public let isIpv6: Bool
    public let canonical: String

    public init(address: String, prefixLength: Int, isIpv6: Bool, canonical: String) {
        self.address = address
        self.prefixLength = prefixLength
        self.isIpv6 = isIpv6
        self.canonical = canonical
    }
}

public struct OverlayNotice: Equatable, Sendable {
    public let mood: Mood
    public let title: String
    public let body: String
    public let createdAtMs: Int64

    public init(mood: Mood, title: String, body: String, createdAtMs: Int64) {
        self.mood = mood
        self.title = title
        self.body = body
        self.createdAtMs = createdAtMs
    }
}
