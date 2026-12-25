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
        // The pets of a damaged copy may still need their pictures: they stay as long as it does.
        if stateFile.backupURLs().isEmpty { removeUnusedPetPictures(keeping: state.customPets) }
        return state
    }

    /// Returns whether the state reached the disk (see StateFileStore).
    func save(_ state: PersistedState) -> Bool {
        stateFile.save(state)
    }

    /// Deletes the copies kept aside when the data file was damaged (see StateFileStore).
    /// They hold the old stats, task names, profiles and pets, so every erase in the app
    /// calls this: otherwise the erased data would stay on the phone until uninstall. The
    /// pictures that were only kept for them, and that none of `pets` uses, go too.
    func removeDamagedCopies(keeping pets: [PetDescriptor]) {
        guard !stateFile.backupURLs().isEmpty else { return }
        stateFile.removeBackups()
        removeUnusedPetPictures(keeping: pets)
    }

    /// Deletes pet pictures that no saved pet uses. That happens when a pet's entry in the data
    /// file was damaged and dropped, when the copy of a damaged file is erased, or when the app
    /// stopped between saving a picture and saving the pet. Pets doesn't list such a picture, so the
    /// user could never delete it.
    private func removeUnusedPetPictures(keeping pets: [PetDescriptor]) {
        let dir = baseDirectory.appendingPathComponent("custom_pets", isDirectory: true)
        guard let names = try? fm.contentsOfDirectory(atPath: dir.path) else { return }
        let used = Set(pets.compactMap(\.customFileName))
        for name in names where !used.contains(name) {
            try? fm.removeItem(at: dir.appendingPathComponent(name))
        }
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

    enum SpriteImportError: Error, Equatable {
        case unreadable
        case tooSmall
        case wrongShape
        case saveFailed

        var messageKey: String {
            switch self {
            case .unreadable, .saveFailed: return "pets_err_unreadable"
            case .tooSmall: return "pets_err_small"
            case .wrongShape: return "pets_err_shape"
            }
        }
    }

    /// Saves a picked picture as a pet if it is a 4 × 5 sprite sheet, scaled down to at most
    /// 1024 × 1280 pixels.
    func importCustomSprite(data: Data, name: String) -> Result<PetDescriptor, SpriteImportError> {
        guard let image = UIImage(data: data) else { return .failure(.unreadable) }
        // Pixels, with the photo's orientation applied.
        let width = Int(image.size.width * image.scale)
        let height = Int(image.size.height * image.scale)
        switch SpriteSheetSpec.problem(width: width, height: height) {
        case .tooSmall: return .failure(.tooSmall)
        case .wrongShape: return .failure(.wrongShape)
        case nil: break
        }

        let target = SpriteSheetSpec.storedSize(width: width, height: height)
        let size = CGSize(width: target.width, height: target.height)
        // Scale 1: one point is one pixel. The default format uses the screen's scale (3x on
        // most iPhones), which saved a sheet 9 times bigger than intended.
        let format = UIGraphicsImageRendererFormat()
        format.scale = 1
        let renderer = UIGraphicsImageRenderer(size: size, format: format)
        let pngData = renderer.pngData { _ in
            image.draw(in: CGRect(origin: .zero, size: size))
        }

        let id = "custom_\(UUID().uuidString.prefix(8).lowercased())"
        let fileName = "\(id).png"
        do {
            try pngData.write(to: customSpriteURL(fileName: fileName), options: [.atomic])
        } catch {
            return .failure(.saveFailed)
        }
        // The caller always passes a localized name, so there is no English fallback here.
        return .success(PetDescriptor(
            id: id,
            name: String(name.trimmingCharacters(in: .whitespacesAndNewlines).prefix(18)),
            taglineKey: "pet_custom_tag",
            bundleResourceName: nil,
            customFileName: fileName,
            isBuiltIn: false
        ))
    }

    /// Removes an imported pet's picture from the phone.
    func deleteCustomSprite(fileName: String) {
        try? FileManager.default.removeItem(at: customSpriteURL(fileName: fileName))
    }
}
