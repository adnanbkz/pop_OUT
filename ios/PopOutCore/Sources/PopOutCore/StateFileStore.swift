import Foundation

/// Reads and writes the one JSON file that holds everything the app saves.
/// It uses only Foundation, so its behaviour is tested on macOS with a temporary folder.
public struct StateFileStore: Sendable {
    public static let fileName = "popout_state_v1.json"
    static let backupPrefix = "popout_state_v1.corrupt-"
    static let backupsKept = 3

    public let directory: URL

    public init(directory: URL) {
        self.directory = directory
    }

    public var fileURL: URL {
        directory.appendingPathComponent(Self.fileName)
    }

    /// Loads the saved state, or `fresh()` when there is none yet.
    /// A file that exists but can't be read is moved aside as a backup first, so the next save
    /// never overwrites the only copy of someone's data.
    public func load(now: Date = Date(), fresh: () -> PersistedState) -> PersistedState {
        let fm = FileManager.default
        guard fm.fileExists(atPath: fileURL.path) else { return fresh() }
        if let data = try? Data(contentsOf: fileURL), let state = StateCodec.decodeIfReadable(data) {
            return state
        }
        backUpUnreadableFile(now: now)
        return fresh()
    }

    /// Returns whether the state reached the disk. It doesn't when the iPhone is full: the old file
    /// is then still whole, and the app has to say that the new data isn't saved.
    @discardableResult
    public func save(_ state: PersistedState) -> Bool {
        do {
            let data = try StateCodec.encode(state)
            try FileManager.default.createDirectory(at: directory, withIntermediateDirectories: true)
            try data.write(to: fileURL, options: [.atomic])
            return true
        } catch {
            return false
        }
    }

    /// Backups left by earlier failed loads, oldest first.
    public func backupURLs() -> [URL] {
        let names = (try? FileManager.default.contentsOfDirectory(atPath: directory.path)) ?? []
        return names
            .filter { $0.hasPrefix(Self.backupPrefix) }
            .sorted()
            .map { directory.appendingPathComponent($0) }
    }

    /// Deletes every backup. A backup is a whole old copy of the data (stats, task names,
    /// profiles, pets), so when the user erases something the copies must go too, or the
    /// erased data would stay on the phone where nobody can see or remove it.
    public func removeBackups() {
        for url in backupURLs() {
            try? FileManager.default.removeItem(at: url)
        }
    }

    private func backUpUnreadableFile(now: Date) {
        let fm = FileManager.default
        let formatter = DateFormatter()
        formatter.locale = Locale(identifier: "en_US_POSIX")
        formatter.timeZone = TimeZone(identifier: "UTC")
        formatter.dateFormat = "yyyyMMdd'T'HHmmss"
        let backup = directory.appendingPathComponent("\(Self.backupPrefix)\(formatter.string(from: now)).json")
        try? fm.removeItem(at: backup)
        try? fm.moveItem(at: fileURL, to: backup)
        // Keep only the newest few so a file that keeps breaking can't fill the disk.
        for old in backupURLs().dropLast(Self.backupsKept) {
            try? fm.removeItem(at: old)
        }
    }
}
