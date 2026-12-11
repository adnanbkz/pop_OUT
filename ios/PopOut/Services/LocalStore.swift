import Foundation
import PopOutCore
import UIKit

final class LocalStore {
    private let fm = FileManager.default

    private var baseDirectory: URL {
        let appSupport = fm.urls(for: .applicationSupportDirectory, in: .userDomainMask).first
            ?? fm.temporaryDirectory
        let dir = appSupport.appendingPathComponent("pop_OUT", isDirectory: true)
        if !fm.fileExists(atPath: dir.path) {
            try? fm.createDirectory(at: dir, withIntermediateDirectories: true)
        }
        return dir
    }

    private var stateFileURL: URL {
        baseDirectory.appendingPathComponent("popout_state_v1.json")
    }

    private var customPetsDirectory: URL {
        let dir = baseDirectory.appendingPathComponent("custom_pets", isDirectory: true)
        if !fm.fileExists(atPath: dir.path) {
            try? fm.createDirectory(at: dir, withIntermediateDirectories: true)
        }
        return dir
    }

    func load() -> PersistedState {
        guard let data = try? Data(contentsOf: stateFileURL) else {
            return PersistedState()
        }
        return StateCodec.decode(data)
    }

    func save(_ state: PersistedState) {
        guard let data = try? StateCodec.encode(state) else { return }
        try? data.write(to: stateFileURL, options: [.atomic])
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
            let cleanName = name.trimmingCharacters(in: .whitespacesAndNewlines)
            return PetDescriptor(
                id: id,
                name: cleanName.isEmpty ? "Custom" : String(cleanName.prefix(18)),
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
