package io.github.adnanbkz.popout.data

import android.content.Context
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import androidx.annotation.WorkerThread
import io.github.adnanbkz.popout.core.SizedLruCache
import io.github.adnanbkz.popout.core.SpriteImportRules
import io.github.adnanbkz.popout.core.pets.Sheet
import io.github.adnanbkz.popout.core.pets.SheetSource
import java.io.File
import java.io.InputStream

/** All the drawings of a pet, decoded. [sharp]: pixel art, never to be smoothed. */
class PetPicture(val bitmap: Bitmap, columns: Int, rows: Int, val sharp: Boolean) {
    val frameWidth: Int = bitmap.width / columns
    val frameHeight: Int = bitmap.height / rows
}

/**
 * The pictures of the pets in use, shared by the screens and the floating pet. Each one is decoded
 * once, off the main thread, and the ones used longest ago make room for the rest.
 */
object PetPictures {
    // About eight of the pets that come with the app, and the one that is a photo (16 MB by itself).
    private const val MAX_BYTES = 32L * 1024 * 1024

    private val cache = SizedLruCache<SheetSource, PetPicture>(MAX_BYTES) { it.bitmap.allocationByteCount.toLong() }

    // One decode at a time keeps the memory peak low.
    private val decodeLock = Any()

    /** The picture if it is already decoded; never touches the disk. */
    fun cached(sheet: Sheet): PetPicture? = cache.get(sheet.source)

    /** Null instead of a crash on a missing, broken or huge file. */
    @WorkerThread
    fun load(context: Context, sheet: Sheet): PetPicture? = try {
        synchronized(decodeLock) {
            cached(sheet) ?: decode(context, sheet)?.also { cache.put(sheet.source, it) }
        }
    } catch (_: Throwable) {
        // OutOfMemoryError included: no pet drawn is better than a crash.
        null
    }

    private fun decode(context: Context, sheet: Sheet): PetPicture? = when (val source = sheet.source) {
        is SheetSource.Asset ->
            context.assets.open(source.path).use { BitmapFactory.decodeStream(it) }
                ?.let { PetPicture(it, sheet.columns, sheet.rows, sharp = !sheet.photo) }
        is SheetSource.File -> brought(File(source.path), sheet)
    }

    /** A pet of the person. Those saved by older versions also get their sharp squares back here. */
    private fun brought(file: File, sheet: Sheet): PetPicture? {
        fun read(options: BitmapFactory.Options): Bitmap? =
            file.inputStream().use { stream: InputStream -> BitmapFactory.decodeStream(stream, null, options) }

        val size = BitmapFactory.Options().apply { inJustDecodeBounds = true }
        read(size)
        if (size.outWidth <= 0 || size.outHeight <= 0) return null
        val sample = SpriteImportRules.sampleSize(
            size.outWidth, size.outHeight, SpriteImportRules.MAX_W, SpriteImportRules.MAX_H
        )
        val picture = read(BitmapFactory.Options().apply { inSampleSize = sample }) ?: return null
        // A damaged file can be smaller than its own grid.
        if (picture.width < sheet.columns || picture.height < sheet.rows) return null
        PixelPicture.reduced(picture, sheet.columns, sheet.rows)
            ?.let { return PetPicture(it, sheet.columns, sheet.rows, sharp = true) }
        return PetPicture(picture, sheet.columns, sheet.rows, sharp = PixelPicture.hasFewColours(picture))
    }

    internal fun clearForTests() = cache.removeIf { true }
}
