import Foundation
import PopOutCore
import UIKit

final class LocalStore {
    private let fm = FileManager.default
    private let directory: URL?

    /// `directory` is for tests, which keep their data apart from the app's real file.
    init(directory: URL? = nil) {
        self.directory = directory
    }

    private var baseDirectory: URL {
        let appSupport = fm.urls(for: .applicationSupportDirectory, in: .userDomainMask).first
            ?? fm.temporaryDirectory
        let dir = directory ?? appSupport.appendingPathComponent("pop_OUT", isDirectory: true)
        if !fm.fileExists(atPath: dir.path) {
            try? fm.createDirectory(at: dir, withIntermediateDirectories: true)
        }
        return dir
    }

    private var stateFile: StateFileStore {
        StateFileStore(directory: baseDirectory)
    }

    private var customPetsDirectory: URL {
        let dir = baseDirectory.appendingPathComponent("custom_pets", isDirectory: true)
        if !fm.fileExists(atPath: dir.path) {
            try? fm.createDirectory(at: dir, withIntermediateDirectories: true)
        }
        return dir
    }

    /// Loads the saved state. A first launch starts in the iPhone's language, and a later
    /// change of the iPhone's language is followed (see Settings.adoptingSystemLanguage).
    func load(systemLang: Lang) -> PersistedState {
        var state = stateFile.load { PersistedState(settings: .firstLaunch(systemLang: systemLang)) }
        state.settings = state.settings.adoptingSystemLanguage(systemLang)
        return state
    }

    func save(_ state: PersistedState) {
        stateFile.save(state)
    }

    /// Each profile's Screen Time picks (opaque tokens from Apple's picker), kept next to the
    /// rest of the app's data.
    private var shieldPicksURL: URL {
        baseDirectory.appendingPathComponent("shield_picks.plist")
    }

    func loadShieldPicks() -> Data? {
        try? Data(contentsOf: shieldPicksURL)
    }

    func saveShieldPicks(_ data: Data) {
        try? data.write(to: shieldPicksURL, options: [.atomic])
    }

    func customSpriteURL(fileName: String) -> URL {
        customPetsDirectory.appendingPathComponent(fileName)
    }

    func importCustomSprite(data: Data, name: String) -> PetDescriptor? {
        guard let image = UIImage(data: data) else { return nil }
        let maxW: CGFloat = 1024
        let maxH: CGFloat = 1280
        let finalImage: UIImage
        if image.size.width > maxW || image.size.height > maxH {
            let scale = min(maxW / image.size.width, maxH / image.size.height)
            let newSize = CGSize(width: floor(image.size.width * scale), height: floor(image.size.height * scale))
            let renderer = UIGraphicsImageRenderer(size: newSize)
            finalImage = renderer.image { _ in
                image.draw(in: CGRect(origin: .zero, size: newSize))
            }
        } else {
            finalImage = image
        }

        guard let pngData = finalImage.pngData() else { return nil }
        let id = "custom_\(UUID().uuidString.prefix(8).lowercased())"
        let fileName = "\(id).png"
        let dst = customSpriteURL(fileName: fileName)
        do {
            try pngData.write(to: dst, options: [.atomic])
            // The caller always passes a localized name, so there is no English fallback here.
            return PetDescriptor(
                id: id,
                name: String(name.trimmingCharacters(in: .whitespacesAndNewlines).prefix(18)),
                taglineKey: "pet_custom_tag",
                bundleResourceName: nil,
                customFileName: fileName,
                isBuiltIn: false
            )
        } catch {
            return nil
        }
    }
}
