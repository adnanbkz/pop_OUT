package io.github.adnanbkz.popout.data

import android.content.Context
import android.graphics.Bitmap
import io.github.adnanbkz.popout.core.FocusHistory
import io.github.adnanbkz.popout.core.SpriteImportRules
import io.github.adnanbkz.popout.model.CustomPet
import io.github.adnanbkz.popout.model.PersistedState
import java.io.File
import java.io.FileOutputStream
import java.nio.file.Files
import java.nio.file.StandardCopyOption.ATOMIC_MOVE
import java.nio.file.StandardCopyOption.REPLACE_EXISTING
import java.time.LocalDate
import java.util.UUID
import java.util.concurrent.TimeUnit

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
     * and pet pictures that no pet points to. A file that can't be read is set aside first, so the
     * next save never overwrites the only copy of someone's data.
     */
    @Synchronized
    fun load(today: LocalDate = LocalDate.now(), nowMs: Long = System.currentTimeMillis()): PersistedState {
        removeExpiredCopies(nowMs)
        val loaded = try {
            if (stateFile.exists()) StateCodec.decodeOrNull(stateFile.readText(Charsets.UTF_8)) else null
        } catch (_: Exception) {
            null
        }
        if (loaded == null && stateFile.exists()) {
            setAside(nowMs)
            return StateCodec.defaultState()
        }
        // The pets of a damaged copy may still need their pictures: they stay as long as it does.
        if (damagedCopies().isEmpty()) removeUnusedPetPictures(loaded?.customPets.orEmpty())
        if (loaded == null) return StateCodec.defaultState()
        val kept = FocusHistory.withoutExpired(loaded, today, nowMs)
        // Write it back right away so that what went is gone from the disk too.
        if (kept !== loaded) save(kept)
        return kept
    }

    /**
     * Writes [state] through a temporary file. Returns false if the disk refused (for example when
     * it's full); the app keeps working, but a caller that promised a deletion can say it failed.
     * The new file is all on the disk before it takes the place of the old one: a battery that dies
     * in the middle leaves one of the two, never half of one.
     */
    @Synchronized
    fun save(state: PersistedState): Boolean {
        val tmp = File(dir, "popout_state_v1.json.tmp")
        return try {
            FileOutputStream(tmp).use {
                it.write(StateCodec.encode(state).toByteArray(Charsets.UTF_8))
                it.fd.sync()
            }
            Files.move(tmp.toPath(), stateFile.toPath(), ATOMIC_MOVE, REPLACE_EXISTING)
            true
        } catch (_: Exception) {
            // Don't leave a half-written copy of the state behind.
            tmp.delete()
            false
        }
    }

    /** Damaged files set aside, oldest first. The number in the name is when (milliseconds). */
    private fun damagedCopies(): List<File> =
        dir.listFiles().orEmpty().filter { it.isFile && asideAtMs(it) != null }.sortedBy { asideAtMs(it) }

    private fun asideAtMs(file: File): Long? = file.name.takeIf { it.startsWith(DAMAGED_PREFIX) && it.endsWith(DAMAGED_END) }
        ?.removePrefix(DAMAGED_PREFIX)?.removeSuffix(DAMAGED_END)?.toLongOrNull()

    private fun setAside(nowMs: Long) {
        try {
            Files.move(stateFile.toPath(), File(dir, "$DAMAGED_PREFIX$nowMs$DAMAGED_END").toPath(), REPLACE_EXISTING)
        } catch (_: Exception) {
            return
        }
        // Only the newest few, so a file that keeps breaking can't fill the phone.
        damagedCopies().dropLast(DAMAGED_KEPT).forEach { it.delete() }
    }

    /** A copy holds a whole diary, so it isn't kept longer than the diary itself. */
    @Synchronized
    fun removeExpiredCopies(nowMs: Long) {
        val oldest = nowMs - TimeUnit.DAYS.toMillis(FocusHistory.HISTORY_DAYS.toLong())
        damagedCopies().filter { asideAtMs(it)!! < oldest }.forEach { it.delete() }
    }

    /**
     * Deletes every damaged copy. They hold the old diary, tasks, profiles and pets where nobody can
     * see them, so what the person deletes in the app must go from there too. False if one is left.
     */
    @Synchronized
    fun removeDamagedCopies(): Boolean {
        damagedCopies().forEach { it.delete() }
        return damagedCopies().isEmpty()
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

    private companion object {
        const val DAMAGED_PREFIX = "popout_state_v1.corrupt-"
        const val DAMAGED_END = ".json"
        const val DAMAGED_KEPT = 3
    }
}
