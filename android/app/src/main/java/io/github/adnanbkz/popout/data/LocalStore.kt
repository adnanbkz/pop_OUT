package io.github.adnanbkz.popout.data

import android.content.Context
import android.graphics.Bitmap
import io.github.adnanbkz.popout.core.FocusHistory
import io.github.adnanbkz.popout.core.SpriteImportRules
import io.github.adnanbkz.popout.model.CustomPet
import io.github.adnanbkz.popout.model.PersistedState
import java.io.File
import java.io.FileOutputStream
import java.time.LocalDate
import java.util.UUID

/**
 * Reads and writes the app's single state file. [dir] is the app's private files folder; tests pass
 * a temporary folder instead.
 */
class LocalStore internal constructor(private val dir: File) {
    constructor(context: Context) : this(context.filesDir)

    private val stateFile: File get() = File(dir, "popout_state_v1.json")
    private val customPetsRoot: File get() = File(dir, "custom_pets")
    private val customPetsDir: File get() = customPetsRoot.apply { mkdirs() }

    /**
     * Reads the saved state, deleting what was kept long enough (see [FocusHistory.withoutExpired])
     * and pet pictures that no pet points to.
     */
    @Synchronized
    fun load(today: LocalDate = LocalDate.now(), nowMs: Long = System.currentTimeMillis()): PersistedState {
        if (!stateFile.exists()) {
            // Nothing was ever saved, so no pet can point to a picture.
            removeUnusedPetPictures(emptyList())
            return StateCodec.defaultState()
        }
        val loaded = try {
            StateCodec.decodeOrNull(stateFile.readText(Charsets.UTF_8))
        } catch (_: Exception) {
            null
        }
        // Unreadable: start fresh, but don't guess which pictures are unused.
        if (loaded == null) return StateCodec.defaultState()
        removeUnusedPetPictures(loaded.customPets)
        val kept = FocusHistory.withoutExpired(loaded, today, nowMs)
        // Write it back right away so that what went is gone from the disk too.
        if (kept !== loaded) save(kept)
        return kept
    }

    /**
     * Writes [state] through a temporary file. Returns false if the disk refused (for example when
     * it's full); the app keeps working, but a caller that promised a deletion can say it failed.
     */
    @Synchronized
    fun save(state: PersistedState): Boolean {
        val tmp = File(dir, "popout_state_v1.json.tmp")
        return try {
            val text = StateCodec.encode(state)
            tmp.writeText(text, Charsets.UTF_8)
            if (!tmp.renameTo(stateFile)) {
                stateFile.writeText(text, Charsets.UTF_8)
                tmp.delete()
            }
            true
        } catch (_: Exception) {
            // Don't leave a half-written copy of the state behind.
            tmp.delete()
            false
        }
    }

    fun customSpriteFile(fileName: String): File = File(customPetsDir, fileName)

    /** Deletes the picture of a pet that was never added (an import cancelled while saving). */
    fun deleteCustomSprite(fileName: String) {
        File(customPetsRoot, fileName).delete()
    }

    /**
     * A picture whose pet was never recorded (the app was closed while it saved) would otherwise
     * stay until uninstall, and it can be a personal photo. Nothing points to it, so it goes.
     */
    private fun removeUnusedPetPictures(pets: List<CustomPet>) {
        val used = pets.mapTo(HashSet()) { it.fileName }
        customPetsRoot.listFiles()?.forEach { file ->
            if (file.isFile && file.name !in used) file.delete()
        }
    }

    /**
     * Saves an already prepared 4 × 5 sheet (see SpriteImporter) as a new pet of the person.
     * Runs on a background thread; returns null (and leaves no half-written file) if it fails.
     */
    fun saveCustomSprite(sheet: Bitmap, name: String): CustomPet? {
        val id = "custom_${UUID.randomUUID().toString().take(8)}"
        val fileName = "$id.png"
        val outFile = customSpriteFile(fileName)
        return try {
            val written = FileOutputStream(outFile).use { fos ->
                sheet.compress(Bitmap.CompressFormat.PNG, 100, fos)
            }
            if (!written) {
                outFile.delete()
                return null
            }
            CustomPet(id, name.trim().ifEmpty { "Pet" }.take(SpriteImportRules.MAX_NAME), fileName)
        } catch (_: Throwable) {
            outFile.delete()
            null
        }
    }
}
