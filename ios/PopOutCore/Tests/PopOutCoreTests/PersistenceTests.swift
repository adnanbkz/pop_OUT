import XCTest
@testable import PopOutCore

final class PersistenceTests: XCTestCase {

    private func sampleState() -> PersistedState {
        PersistedState(
            settings: Settings(lang: .es, theme: .forest, petId: "miso", graceSec: 15, hapticsEnabled: false),
            presets: AppCatalog.defaultPresets(),
            activePresetId: "study",
            customPets: [PetDescriptor(id: "c1", name: "Kitsune", taglineKey: "pet_custom_tag", customFileName: "c1.png", isBuiltIn: false)],
            stats: [
                "2026-06-09": DailyStat(dateKey: "2026-06-09", focusedSec: 900, sessionsCompleted: 1),
                "2026-06-10": DailyStat(dateKey: "2026-06-10", focusedSec: 1200, sessionsCompleted: 1, blocks: 2)
            ],
            lastSessionSummary: SessionSummary(task: "Ship", presetId: "study", focusedSec: 1200, goalSec: 1500, distractCount: 0, blockedCount: 2, completedAtMs: 999, reachedGoal: false)
        )
    }

    /// Encodes the state, lets `edit` change the raw JSON object, and decodes it again.
    private func roundTrip(_ state: PersistedState, edit: (inout [String: Any]) -> Void) throws -> PersistedState {
        var json = try XCTUnwrap(JSONSerialization.jsonObject(with: StateCodec.encode(state)) as? [String: Any])
        edit(&json)
        return StateCodec.decode(try JSONSerialization.data(withJSONObject: json))
    }

    // IOS-16: removing one setting used to reset the whole file, stats included.
    func testDecodingOlderFileMissingSettingsKeyKeepsStats() throws {
        let decoded = try roundTrip(sampleState()) { json in
            var settings = json["settings"] as! [String: Any]
            settings.removeValue(forKey: "hapticsEnabled")
            json["settings"] = settings
        }
        XCTAssertEqual(decoded.stats.count, 2)
        XCTAssertEqual(decoded.settings.lang, .es)
        XCTAssertEqual(decoded.settings.theme, .forest)
        XCTAssertEqual(decoded.settings.graceSec, 15)
        XCTAssertTrue(decoded.settings.hapticsEnabled, "a missing setting takes its default")
        XCTAssertEqual(decoded.activePresetId, "study")
        XCTAssertEqual(decoded.customPets.count, 1)
    }

    func testDecodingKeepsGoodPartsWhenOthersAreMissingOrBroken() throws {
        let decoded = try roundTrip(sampleState()) { json in
            var settings = json["settings"] as! [String: Any]
            settings["theme"] = "matcha"          // a theme this version doesn't know
            settings["graceSec"] = "soon"         // wrong type
            json["settings"] = settings

            var presets = json["presets"] as! [[String: Any]]
            presets[0].removeValue(forKey: "id")  // can't be referenced, so it is dropped
            presets[1].removeValue(forKey: "blockMode")
            json["presets"] = presets

            var stats = json["stats"] as! [String: Any]
            stats["2026-06-09"] = "garbage"       // one broken day
            var day = stats["2026-06-10"] as! [String: Any]
            day.removeValue(forKey: "dateKey")
            stats["2026-06-10"] = day
            json["stats"] = stats

            json.removeValue(forKey: "lastSessionSummary")
            json.removeValue(forKey: "schemaVersion")
        }
        XCTAssertEqual(decoded.settings.theme, .obsidian)
        XCTAssertEqual(decoded.settings.graceSec, Settings().graceSec)
        XCTAssertEqual(decoded.settings.lang, .es)
        XCTAssertEqual(decoded.presets.count, AppCatalog.defaultPresets().count - 1)
        XCTAssertEqual(decoded.presets[0].blockMode, .softApp)
        XCTAssertEqual(decoded.stats.count, 1)
        XCTAssertEqual(decoded.stats["2026-06-10"]?.focusedSec, 1200)
        XCTAssertEqual(decoded.stats["2026-06-10"]?.dateKey, "2026-06-10", "filled from the dictionary key")
        XCTAssertNil(decoded.lastSessionSummary)
        XCTAssertEqual(decoded.schemaVersion, 1)
    }

    // The exact shape v0.3.0 wrote, before schemaVersion existed.
    func testDecodesTheV030FileFormat() throws {
        let v030 = """
        {"activePresetId":"code","customPets":[],"lastSessionSummary":null,
         "presets":[{"accentHex":2278795,"allowApps":[],"blockApps":[],"blockIps":[],"blockMode":"soft_app",
                     "distractApps":[],"iconKey":"code","id":"code","name":"Code"}],
         "settings":{"floatingPetEnabled":true,"floatingPetSize":"M","graceSec":8,"hapticsEnabled":true,
                     "idlePauseSec":120,"lang":"fr","liveActivityEnabled":true,"petId":"ollie","repeatSec":60,"theme":"paper"},
         "stats":{"2026-11-30":{"blocks":0,"dateKey":"2026-11-30","distractions":{},"focusedSec":3000,"sessionsCompleted":2}}}
        """
        let decoded = try XCTUnwrap(StateCodec.decodeIfReadable(Data(v030.utf8)))
        XCTAssertEqual(decoded.settings.lang, .fr)
        XCTAssertEqual(decoded.settings.theme, .paper)
        XCTAssertEqual(decoded.settings.petId, "ollie")
        XCTAssertEqual(decoded.stats["2026-11-30"]?.sessionsCompleted, 2)
        XCTAssertEqual(decoded.schemaVersion, 1)

        // Saving writes the schema version so later releases can migrate.
        let saved = try XCTUnwrap(JSONSerialization.jsonObject(with: StateCodec.encode(decoded)) as? [String: Any])
        XCTAssertEqual(saved["schemaVersion"] as? Int, PersistedState.currentSchemaVersion)
    }

    // Every profile broken (or none at all) must not leave the app without one: the screens
    // pick the first profile when the selected one is missing.
    func testAFileWhoseProfilesAreAllBrokenGetsTheDefaults() throws {
        for broken: Any in [[["name": 1], "garbage", 42], [] as [Any]] {
            let data = try JSONSerialization.data(withJSONObject: ["presets": broken, "activePresetId": "gone"])
            let direct = try JSONDecoder().decode(PersistedState.self, from: data)
            XCTAssertEqual(direct.presets, AppCatalog.defaultPresets(), "the decoder alone already falls back")
            let decoded = try XCTUnwrap(StateCodec.decodeIfReadable(data))
            XCTAssertEqual(decoded.presets, AppCatalog.defaultPresets())
            XCTAssertEqual(decoded.activePresetId, AppCatalog.defaultPresets()[0].id)
        }
    }

    func testDecodeIfReadableIsNilOnlyForNonStateData() {
        XCTAssertNil(StateCodec.decodeIfReadable(Data("not-json".utf8)))
        XCTAssertNil(StateCodec.decodeIfReadable(Data("[1,2,3]".utf8)))
        let empty = StateCodec.decodeIfReadable(Data("{}".utf8))
        XCTAssertEqual(empty?.presets, AppCatalog.defaultPresets())
        XCTAssertEqual(empty?.settings, Settings())
    }

    // MARK: - StateFileStore

    private func makeTempDirectory() throws -> URL {
        let dir = FileManager.default.temporaryDirectory
            .appendingPathComponent("popout-tests-\(UUID().uuidString)", isDirectory: true)
        try FileManager.default.createDirectory(at: dir, withIntermediateDirectories: true)
        addTeardownBlock { try? FileManager.default.removeItem(at: dir) }
        return dir
    }

    func testStoreReturnsFreshStateWhenNoFileAndRoundTrips() throws {
        let store = StateFileStore(directory: try makeTempDirectory())
        var fresh = PersistedState()
        fresh.settings.lang = .zh
        XCTAssertEqual(store.load { fresh }, fresh)
        XCTAssertTrue(store.backupURLs().isEmpty)

        store.save(sampleState())
        XCTAssertEqual(store.load { PersistedState() }, sampleState())
    }

    // IOS-16: an unreadable file is kept as a backup instead of being overwritten by the next save.
    func testStoreBacksUpUnreadableFileInsteadOfOverwritingIt() throws {
        let dir = try makeTempDirectory()
        let store = StateFileStore(directory: dir)
        let broken = Data("{ this is not json".utf8)
        try broken.write(to: store.fileURL)

        let now = Date(timeIntervalSince1970: 1_765_550_000)
        let loaded = store.load(now: now) { PersistedState() }
        XCTAssertEqual(loaded, PersistedState())

        let backups = store.backupURLs()
        XCTAssertEqual(backups.count, 1)
        XCTAssertEqual(backups[0].lastPathComponent, "popout_state_v1.corrupt-20251212T143320.json")
        XCTAssertEqual(try Data(contentsOf: backups[0]), broken)
        XCTAssertFalse(FileManager.default.fileExists(atPath: store.fileURL.path))

        store.save(loaded)
        XCTAssertEqual(try Data(contentsOf: store.backupURLs()[0]), broken, "the backup survives the next save")
    }

    // A full iPhone used to look like a save that worked.
    func testASaveThatFailsSaysSo() throws {
        let place = try makeTempDirectory().appendingPathComponent("data")
        let store = StateFileStore(directory: place)
        try Data("in the way".utf8).write(to: place)  // a file where the folder should be
        XCTAssertFalse(store.save(sampleState()))

        try FileManager.default.removeItem(at: place)
        XCTAssertTrue(store.save(sampleState()))
        XCTAssertEqual(store.load { PersistedState() }, sampleState())
    }

    func testStoreKeepsOnlyTheNewestBackups() throws {
        let store = StateFileStore(directory: try makeTempDirectory())
        for i in 0..<5 {
            try Data("broken \(i)".utf8).write(to: store.fileURL)
            _ = store.load(now: Date(timeIntervalSince1970: 1_765_550_000 + Double(i) * 60)) { PersistedState() }
        }
        let backups = store.backupURLs()
        XCTAssertEqual(backups.count, StateFileStore.backupsKept)
        XCTAssertEqual(try Data(contentsOf: backups.last!), Data("broken 4".utf8))
        XCTAssertEqual(try Data(contentsOf: backups.first!), Data("broken 2".utf8))
    }

    // An erase in the app (statistics, a profile, a pet) deletes the old copies too: they hold
    // the same data in plain text, and nobody can open the app's folder on an iPhone.
    func testRemovingBackupsDeletesEveryOldCopyAndKeepsTheFile() throws {
        let store = StateFileStore(directory: try makeTempDirectory())
        var secret = sampleState()
        secret.lastSessionSummary = SessionSummary(
            task: "SECRET TASK NAME", presetId: "code", focusedSec: 1_500, goalSec: 1_500,
            distractCount: 0, blockedCount: 0, completedAtMs: 1, reachedGoal: true
        )
        let cutShort = try StateCodec.encode(secret).prefix(200)
        for i in 0..<2 {
            try cutShort.write(to: store.fileURL)
            _ = store.load(now: Date(timeIntervalSince1970: 1_765_550_000 + Double(i) * 60)) { PersistedState() }
        }
        XCTAssertEqual(store.backupURLs().count, 2)
        store.save(PersistedState())

        store.removeBackups()
        XCTAssertTrue(store.backupURLs().isEmpty)
        let left = try FileManager.default.contentsOfDirectory(atPath: store.directory.path)
        XCTAssertEqual(left, [StateFileStore.fileName], "only the current file is left")
        XCTAssertEqual(store.load { sampleState() }, PersistedState())
    }

    func testStoreLoadsFileMissingKeysWithoutBackingItUp() throws {
        let store = StateFileStore(directory: try makeTempDirectory())
        var json = try XCTUnwrap(JSONSerialization.jsonObject(with: StateCodec.encode(sampleState())) as? [String: Any])
        json.removeValue(forKey: "customPets")
        try JSONSerialization.data(withJSONObject: json).write(to: store.fileURL)

        let loaded = store.load { PersistedState() }
        XCTAssertEqual(loaded.stats.count, 2)
        XCTAssertTrue(loaded.customPets.isEmpty)
        XCTAssertTrue(store.backupURLs().isEmpty)
    }

    // L1-5: the privacy policy promises a kept-aside copy only for a file that can't be read at
    // all. This pins what happens to a file with one damaged part, so the policy and the code
    // change together: the readable parts load, no copy is kept, and the next save drops the
    // damaged part from the phone.
    func testAPartlyDamagedFileKeepsItsReadablePartsAndNoCopyOfTheRest() throws {
        let store = StateFileStore(directory: try makeTempDirectory())
        var json = try XCTUnwrap(JSONSerialization.jsonObject(with: StateCodec.encode(sampleState())) as? [String: Any])
        var presets = try XCTUnwrap(json["presets"] as? [[String: Any]])
        presets.append(["name": "SECRET PROFILE", "iconKey": "code"])  // no id, so it can't be read
        json["presets"] = presets
        json["lastSessionSummary"] = ["SECRET TASK"]  // a list where a summary should be
        try JSONSerialization.data(withJSONObject: json).write(to: store.fileURL)

        let loaded = store.load { PersistedState() }
        XCTAssertEqual(loaded.stats, sampleState().stats, "the readable parts are kept")
        XCTAssertEqual(loaded.settings, sampleState().settings)
        XCTAssertEqual(loaded.presets, AppCatalog.defaultPresets())
        XCTAssertEqual(loaded.customPets, sampleState().customPets)
        XCTAssertNil(loaded.lastSessionSummary)
        XCTAssertTrue(store.backupURLs().isEmpty, "no copy is kept aside")

        store.save(loaded)
        let left = try FileManager.default.contentsOfDirectory(atPath: store.directory.path)
        XCTAssertEqual(left, [StateFileStore.fileName], "nothing else is written next to the file")
        let saved = try String(contentsOf: store.fileURL, encoding: .utf8)
        XCTAssertFalse(saved.contains("SECRET PROFILE"), "the damaged part is gone after the save")
        XCTAssertFalse(saved.contains("SECRET TASK"))
        XCTAssertTrue(saved.contains("Kitsune"), "and the readable parts are still there")
    }
}
