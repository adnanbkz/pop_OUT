package io.github.adnanbkz.popout.data

import android.content.Context
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import androidx.annotation.WorkerThread
import io.github.adnanbkz.popout.core.SizedLruCache
import io.github.adnanbkz.popout.core.SpriteSampling
import io.github.adnanbkz.popout.model.PetDescriptor
import java.io.File
import java.io.InputStream
import java.util.concurrent.ConcurrentHashMap

/** Where a pet's sprite sheet comes from: a bundled asset or an imported file. */
data class SpriteSource(val assetPath: String?, val file: File?) {
    val key: String = if (assetPath != null) "asset:$assetPath" else "file:${file?.absolutePath}"

    companion object {
        val DEFAULT = SpriteSource("pets/pip/sprites.png", null)

        fun of(pet: PetDescriptor, customFile: File?): SpriteSource? = when {
            pet.isBuiltIn && pet.assetPath != null -> SpriteSource(pet.assetPath, null)
            customFile != null -> SpriteSource(null, customFile)
            else -> null
        }
    }
}

/**
 * One shared, size-limited cache of decoded sprite sheets for the app screens and the floating
 * pet. Before, every pet view decoded its own full-size copy on the main thread (about 5 MB each),
 * so the Pets tab alone added ~45 MB and could stutter while opening.
 */
object SpriteSheets {
    // About six full-size sheets; enough for the screens in use, freed in least-recently-used order.
    private const val MAX_BYTES = 32L * 1024 * 1024

    private val cache = SizedLruCache<String, Bitmap>(MAX_BYTES) { it.allocationByteCount.toLong() }
    private val sheetSizes = ConcurrentHashMap<String, IntArray>()
    // One decode at a time keeps the memory peak low when a screen asks for many pets at once.
    private val decodeLock = Any()

    private fun cacheKey(source: SpriteSource, sample: Int) = "${source.key}@$sample"

    /** The sheet if it is already decoded for this size; never touches the disk (main-thread safe). */
    fun cached(source: SpriteSource, framePx: Int): Bitmap? {
        val dims = sheetSizes[source.key] ?: return null
        return cache.get(cacheKey(source, SpriteSampling.sampleSize(dims[0], dims[1], framePx)))
    }

    /**
     * Decodes the sheet just big enough for frames of [framePx], or reuses a cached copy.
     * Call off the main thread. Returns null instead of crashing on a missing, broken or huge file.
     */
    @WorkerThread
    fun load(context: Context, source: SpriteSource, framePx: Int): Bitmap? = try {
        synchronized(decodeLock) {
            val dims = sheetSizes[source.key] ?: readSize(context, source)?.also { sheetSizes[source.key] = it }
            if (dims == null) {
                null
            } else {
                val sample = SpriteSampling.sampleSize(dims[0], dims[1], framePx)
                val key = cacheKey(source, sample)
                cache.get(key) ?: open(context, source)?.use { stream ->
                    BitmapFactory.decodeStream(stream, null, BitmapFactory.Options().apply { inSampleSize = sample })
                }?.also { cache.put(key, it) }
            }
        }
    } catch (_: Throwable) {
        // OutOfMemoryError included: no pet drawn is better than a crash.
        null
    }

    internal fun cachedKeys(): List<String> = cache.keys()

    internal fun clearForTests() {
        sheetSizes.clear()
        cache.removeIf { true }
    }

    private fun readSize(context: Context, source: SpriteSource): IntArray? {
        val opts = BitmapFactory.Options().apply { inJustDecodeBounds = true }
        open(context, source)?.use { BitmapFactory.decodeStream(it, null, opts) }
        return if (opts.outWidth > 0 && opts.outHeight > 0) intArrayOf(opts.outWidth, opts.outHeight) else null
    }

    private fun open(context: Context, source: SpriteSource): InputStream? = when {
        source.assetPath != null -> context.assets.open(source.assetPath)
        source.file != null && source.file.exists() -> source.file.inputStream()
        else -> null
    }
}
