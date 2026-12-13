import XCTest
@testable import PopOutCore

final class PopOutCoreTests: XCTestCase {

    func testAllFiveLanguagesHaveCompleteKeyParity() {
        let baseKeys = I18n.allKeys()
        XCTAssertGreaterThan(baseKeys.count, 50)
        XCTAssertEqual(Lang.allCases.count, 5)
        for lang in Lang.allCases {
            XCTAssertEqual(I18n.keysFor(lang), baseKeys, "Missing keys for \(lang.rawValue)")
            for key in baseKeys {
                XCTAssertFalse(I18n.t(lang, key).trimmingCharacters(in: .whitespacesAndNewlines).isEmpty,
                               "Empty translation for \(lang.rawValue).\(key)")
            }
        }
        XCTAssertTrue(Lang.ar.isRtl)
        XCTAssertFalse(Lang.en.isRtl)
        XCTAssertFalse(Lang.es.isRtl)
        XCTAssertFalse(Lang.zh.isRtl)
        XCTAssertFalse(Lang.fr.isRtl)
    }

    // IOS-15: the app used to start in English whatever the iPhone's language was.
    func testLangFromPreferredLanguages() {
        XCTAssertEqual(Lang.fromPreferred(["es-ES"]), .es)
        XCTAssertEqual(Lang.fromPreferred(["zh-Hans-CN"]), .zh)
        XCTAssertEqual(Lang.fromPreferred(["zh-Hant-TW"]), .zh)
        XCTAssertEqual(Lang.fromPreferred(["ar-SA"]), .ar)
        XCTAssertEqual(Lang.fromPreferred(["fr_CA"]), .fr)
        XCTAssertEqual(Lang.fromPreferred(["EN-gb"]), .en)
        XCTAssertEqual(Lang.fromPreferred(["pt-BR", "fr-FR"]), .fr, "takes the first supported one")
        XCTAssertEqual(Lang.fromPreferred(["de"]), .en)
        XCTAssertEqual(Lang.fromPreferred([]), .en)
    }

    func testFirstLaunchStartsInTheSystemLanguage() {
        let settings = Settings.firstLaunch(systemLang: .ar)
        XCTAssertEqual(settings.lang, .ar)
        XCTAssertEqual(settings.adoptingSystemLanguage(.ar).lang, .ar)
    }

    func testInAppLanguageChoiceStaysUntilTheSystemLanguageChanges() {
        // A file from v0.3.0 has no record of the system language: keep the user's choice.
        var settings = Settings(lang: .fr).adoptingSystemLanguage(.es)
        XCTAssertEqual(settings.lang, .fr)
        XCTAssertEqual(settings.lastSystemLang, .es)

        // Picking a language in the app survives relaunches while the iPhone stays the same.
        settings.lang = .zh
        settings = settings.adoptingSystemLanguage(.es)
        XCTAssertEqual(settings.lang, .zh)

        // Changing the iPhone's language (or the app's language in iOS Settings) is followed.
        settings = settings.adoptingSystemLanguage(.en)
        XCTAssertEqual(settings.lang, .en)
        XCTAssertEqual(settings.lastSystemLang, .en)
    }

    func testCompanionBrainSubstitutesAllPlaceholdersAcrossLanguages() {
        for lang in Lang.allCases {
            for kind in CompanionBrain.EventKind.allCases {
                let line = CompanionBrain.react(
                    lang: lang,
                    kind: kind,
                    app: "YouTube",
                    task: "Ship iOS",
                    mins: 25,
                    pct: 50,
                    pet: "Pip",
                    variantSeed: 1
                )
                XCTAssertFalse(line.title.isEmpty)
                XCTAssertFalse(line.body.isEmpty)
                XCTAssertFalse(line.title.contains("{"), "Unreplaced placeholder in \(lang.rawValue)/\(kind): \(line.title)")
                XCTAssertFalse(line.body.contains("{"), "Unreplaced placeholder in \(lang.rawValue)/\(kind): \(line.body)")
            }
        }
    }

    // IOS-24: hours were always "h", giving "1h 30分" in Chinese.
    func testCompactMinutesUsesLocalizedHourSuffix() {
        XCTAssertEqual(FocusEngine.formatCompactMinutes(5400, lang: .zh), "1小时 30分")
        XCTAssertEqual(FocusEngine.formatCompactMinutes(5400, lang: .ar), "1س 30د")
        XCTAssertEqual(FocusEngine.formatCompactMinutes(5400, lang: .en), "1h 30min")
        XCTAssertEqual(FocusEngine.formatCompactMinutes(7200, lang: .zh), "2小时")
        XCTAssertEqual(FocusEngine.formatCompactMinutes(1500, lang: .es), "25min")
        XCTAssertEqual(FocusEngine.formatCompactMinutes(-5, lang: .fr), "0min")
    }

    func testNudgeWithoutAnAppNameUsesALocalizedWord() {
        let en = CompanionBrain.react(lang: .en, kind: .gentle, app: "", task: "", variantSeed: 0)
        XCTAssertEqual(en.body, "That app can wait. Back to Focus?")
        for lang in Lang.allCases {
            for kind in [CompanionBrain.EventKind.gentle, .firm, .blocked] {
                for seed in 0..<2 {
                    let line = CompanionBrain.react(lang: lang, kind: kind, app: "  ", task: "Essay", variantSeed: seed)
                    XCTAssertFalse(line.body.contains("App"), "English fallback in \(lang.rawValue): \(line.body)")
                }
            }
        }
        // Real app names keep their own spelling.
        let named = CompanionBrain.react(lang: .en, kind: .gentle, app: "iMovie", task: "Essay", variantSeed: 0)
        XCTAssertEqual(named.body, "iMovie can wait. Back to Essay?")
    }

    func testAnImportedPetGetsTheSmallestFreeNumber() {
        let template = "Pet {n}"
        XCTAssertEqual(PetDescriptor.nextImportedName(template: template, takenNames: []), "Pet 1")
        XCTAssertEqual(PetDescriptor.nextImportedName(template: template, takenNames: ["Pet 1", "Pet 2"]), "Pet 3")
        // Pets 1, 2 and 3 imported, then 2 deleted: the next one is Pet 2, not a second Pet 3.
        XCTAssertEqual(PetDescriptor.nextImportedName(template: template, takenNames: ["Pet 1", "Pet 3"]), "Pet 2")
        // Names from another language or renamed pets don't use up numbers.
        XCTAssertEqual(PetDescriptor.nextImportedName(template: "Mascota {n}", takenNames: ["Pet 1", "Kitsune"]), "Mascota 1")
        XCTAssertEqual(PetDescriptor.nextImportedName(template: "Pet", takenNames: ["Pet"]), "Pet", "no number to change")
    }

    func testDefaultNamesAreTranslatedAndNumbered() {
        for lang in Lang.allCases {
            XCTAssertTrue(I18n.t(lang, "pet_default_name").contains("{n}"), lang.rawValue)
        }
        XCTAssertEqual(I18n.t(.es, "pet_default_name"), "Mascota {n}")
        XCTAssertEqual(I18n.t(.es, "perm_live_activity"), "Actividades en directo")
        XCTAssertNotEqual(I18n.t(.zh, "preset_default_name"), I18n.t(.en, "preset_default_name"))
        for lang in Lang.allCases {
            XCTAssertFalse(I18n.t(lang, "focus_live_activity_on").contains("Dynamic Island"),
                           "not every iPhone with Live Activities has a Dynamic Island")
        }
    }

    func testShieldValidatorProtectsAppleSystemBundlesAndRejectsUnsafeIps() {
        XCTAssertTrue(ShieldValidator.isProtectedBundle(ShieldValidator.selfBundleId))
        XCTAssertTrue(ShieldValidator.isProtectedBundle("com.apple.Preferences"))
        XCTAssertTrue(ShieldValidator.isProtectedBundle("com.apple.mobilephone"))
        XCTAssertTrue(ShieldValidator.isProtectedBundle("com.apple.MobileSMS"))
        XCTAssertTrue(ShieldValidator.isProtectedBundle("com.apple.springboard"))
        XCTAssertFalse(ShieldValidator.isProtectedBundle("com.zhiliaoapp.musically"))
        XCTAssertFalse(ShieldValidator.isProtectedBundle("com.google.ios.youtube"))

        // Valid public IPv4 & CIDR
        let v4 = ShieldValidator.validatePublicIpOrCidr("203.0.113.10")
        XCTAssertEqual(v4?.canonical, "203.0.113.10")
        XCTAssertEqual(v4?.prefixLength, 32)

        let v4Cidr = ShieldValidator.validatePublicIpOrCidr("198.51.100.42/24")
        XCTAssertEqual(v4Cidr?.canonical, "198.51.100.0/24")

        // Valid public IPv6 & CIDR
        let v6 = ShieldValidator.validatePublicIpOrCidr("2606:4700:4700::1111")
        XCTAssertNotNil(v6)
        XCTAssertTrue(v6?.isIpv6 == true)

        let v6Cidr = ShieldValidator.validatePublicIpOrCidr("2001:4860:4860::1/48")
        XCTAssertEqual(v6Cidr?.prefixLength, 48)

        // Rejected unsafe / private / broad / malformed ranges
        let forbidden = [
            "127.0.0.1", "127.0.0.0/8", "10.0.0.1", "192.168.1.1", "172.16.0.1",
            "169.254.1.1", "0.0.0.0/0", "8.0.0.0/4", "192.160.0.0/12", "224.0.0.1",
            "::1", "::", "fe80::1", "fc00::1", "ff02::1", "2000::/16",
            "::ffff:192.168.1.1", "not-an-ip"
        ]
        for bad in forbidden {
            XCTAssertNil(ShieldValidator.validatePublicIpOrCidr(bad), "Expected \(bad) to be rejected")
        }
    }

    func testFocusEngineMilestonesBreakCompletionAndInsights() {
        let settings = Settings(idlePauseSec: 120)
        var session = FocusEngine.startSession(task: "Build iOS", presetId: "code", durationMin: 2, nowMs: 1_000)

        // Advance 35s (>25% of 120s)
        let r1 = FocusEngine.evaluateTick(session: session, settings: settings, petName: "Pip", nowMs: 36_000)
        session = r1.session
        XCTAssertEqual(session.focusedSec, 35)
        XCTAssertEqual(session.lastMilestone, 25)
        XCTAssertFalse(r1.effects.isEmpty)

        // Break suppresses focus credit
        session = FocusEngine.startBreak(session, nowMs: 36_000, breakMinutes: 5)
        let rBreak = FocusEngine.evaluateTick(session: session, settings: settings, petName: "Pip", nowMs: 60_000)
        XCTAssertEqual(rBreak.addedFocusedSec, 0)

        // Resume and complete remaining 85s
        session = FocusEngine.endBreak(rBreak.session, nowMs: 60_000)
        let rDone = FocusEngine.evaluateTick(session: session, settings: settings, petName: "Pip", nowMs: 145_000)
        XCTAssertFalse(rDone.session.active)
        XCTAssertTrue(rDone.session.completed)
        XCTAssertEqual(rDone.session.focusedSec, 120)
        XCTAssertTrue(rDone.effects.contains {
            if case .sessionCompleted = $0 { return true }
            return false
        })

        // Insights & streak calculation
        var cal = Calendar(identifier: .gregorian)
        cal.timeZone = TimeZone(secondsFromGMT: 0)!
        let today = cal.date(from: DateComponents(year: 2026, month: 6, day: 10, hour: 12))!
        let d0 = FocusEngine.dateKey(for: today, calendar: cal)
        let d1 = FocusEngine.dateKey(for: cal.date(byAdding: .day, value: -1, to: today)!, calendar: cal)
        let d2 = FocusEngine.dateKey(for: cal.date(byAdding: .day, value: -2, to: today)!, calendar: cal)

        let stats: [String: DailyStat] = [
            d0: DailyStat(dateKey: d0, focusedSec: 1500, sessionsCompleted: 1, distractions: ["YouTube": 2], blocks: 3,
                          endedSessions: 1, endedSessionsFocusedSec: 1500),
            d1: DailyStat(dateKey: d1, focusedSec: 1800, sessionsCompleted: 2, distractions: ["YouTube": 1], blocks: 1,
                          endedSessions: 2, endedSessionsFocusedSec: 1800),
            d2: DailyStat(dateKey: d2, focusedSec: 900, sessionsCompleted: 1, endedSessions: 1, endedSessionsFocusedSec: 900)
        ]
        let summary = FocusEngine.computeInsights(stats: stats, today: today, calendar: cal)
        XCTAssertEqual(summary.streakDays, 3)
        XCTAssertEqual(summary.todayFocusedSec, 1500)
        XCTAssertEqual(summary.weekFocusedSec, 4200)
        XCTAssertEqual(summary.weekBlocks, 4)
        XCTAssertEqual(summary.bars.count, 7)
        XCTAssertEqual(summary.topDistractions.first?.0, "YouTube")
        XCTAssertEqual(summary.topDistractions.first?.1, 3)
        XCTAssertEqual(summary.weekSessions, 4)
        XCTAssertEqual(summary.weekCompleted, 4)
        XCTAssertEqual(summary.averageSessionSec, 1050)
    }

    func testInsightsWithoutSessionsHaveNoAverage() {
        let summary = FocusEngine.computeInsights(stats: [:])
        XCTAssertEqual(summary.weekSessions, 0)
        XCTAssertNil(summary.averageSessionSec)
    }

    func testOlderStatsWithoutStoppedSessionsStillLoad() throws {
        let day = try JSONDecoder().decode(DailyStat.self, from: Data(#"{"focusedSec":600,"sessionsCompleted":2}"#.utf8))
        XCTAssertEqual(day.sessionsStopped, 0)
        XCTAssertEqual(day.sessionsCompleted, 2)
        XCTAssertEqual(day.endedSessions, 0)
        XCTAssertEqual(day.endedSessionsFocusedSec, 0)
    }

    // Days saved by an older version know their focus time but not how it split into sessions
    // (stopped ones weren't counted), so they stay out of the average instead of inflating it.
    func testDaysFromAnOlderVersionStayOutOfTheAverage() {
        var cal = Calendar(identifier: .gregorian)
        cal.timeZone = TimeZone(secondsFromGMT: 0)!
        let today = cal.date(from: DateComponents(year: 2026, month: 6, day: 10, hour: 12))!
        let d0 = FocusEngine.dateKey(for: today, calendar: cal)
        let d1 = FocusEngine.dateKey(for: cal.date(byAdding: .day, value: -1, to: today)!, calendar: cal)
        let stats: [String: DailyStat] = [
            d1: DailyStat(dateKey: d1, focusedSec: 5400, sessionsCompleted: 1),
            d0: DailyStat(dateKey: d0, focusedSec: 1200, sessionsCompleted: 1, endedSessions: 1, endedSessionsFocusedSec: 1200)
        ]
        let summary = FocusEngine.computeInsights(stats: stats, today: today, calendar: cal)
        XCTAssertEqual(summary.weekSessions, 2)
        XCTAssertEqual(summary.weekFocusedSec, 6600)
        XCTAssertEqual(summary.averageSessionSec, 1200)

        let onlyOld = FocusEngine.computeInsights(stats: [d1: stats[d1]!], today: today, calendar: cal)
        XCTAssertEqual(onlyOld.weekSessions, 1)
        XCTAssertNil(onlyOld.averageSessionSec, "no average rather than a wrong one")
    }

    func testStateCodecRoundTripsAndHandlesCorruption() throws {
        let state = PersistedState(
            settings: Settings(lang: .ar, theme: .sakura, petId: "ollie", graceSec: 12, liveActivityEnabled: true, hapticsEnabled: false),
            presets: AppCatalog.defaultPresets(),
            activePresetId: "study",
            customPets: [PetDescriptor(id: "c1", name: "Kitsune", taglineKey: "pet_custom_tag", customFileName: "c1.png", isBuiltIn: false)],
            stats: ["2026-06-10": DailyStat(dateKey: "2026-06-10", focusedSec: 1200, sessionsCompleted: 1, blocks: 2)],
            lastSessionSummary: SessionSummary(task: "Ship", presetId: "study", focusedSec: 1200, goalSec: 1500, distractCount: 0, blockedCount: 2, completedAtMs: 999, reachedGoal: false)
        )
        let data = try StateCodec.encode(state)
        let decoded = StateCodec.decode(data)
        XCTAssertEqual(decoded, state)

        let recovered = StateCodec.decode(Data("not-json".utf8))
        XCTAssertFalse(recovered.presets.isEmpty)
        XCTAssertEqual(recovered.settings.petId, "pip")
    }

    func testBuiltInPetsCoverAllThreeArtStyles() {
        let pets = AppCatalog.builtInPets
        XCTAssertEqual(pets.count, 10)
        XCTAssertEqual(pets.filter { $0.style == .cozy }.count, 5)
        XCTAssertEqual(pets.filter { $0.style == .pixel && $0.pixelated }.count, 3)
        XCTAssertEqual(pets.filter { $0.style == .studio }.count, 2)
    }
}
