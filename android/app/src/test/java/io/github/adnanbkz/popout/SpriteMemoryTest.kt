package io.github.adnanbkz.popout

import io.github.adnanbkz.popout.core.SizedLruCache
import io.github.adnanbkz.popout.core.SpriteSampling
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

class SpriteMemoryTest {

    @Test
    fun smallPetViewsDecodeSmallerSheets() {
        // Bundled sheets are 1024 x 1280: 256 px frames.
        assertEquals(1, SpriteSampling.sampleSize(1024, 1280, framePx = 372)) // 124 dp on a 3x phone
        assertEquals(1, SpriteSampling.sampleSize(1024, 1280, framePx = 256))
        assertEquals(2, SpriteSampling.sampleSize(1024, 1280, framePx = 128))
        assertEquals(2, SpriteSampling.sampleSize(1024, 1280, framePx = 100))
        assertEquals(4, SpriteSampling.sampleSize(1024, 1280, framePx = 64))
        // Never below the frame size, and nonsense input falls back to full size.
        assertEquals(1, SpriteSampling.sampleSize(128, 160, framePx = 64))
        assertEquals(1, SpriteSampling.sampleSize(0, 0, framePx = 64))
    }

    @Test
    fun theCacheIsLimitedByTotalSizeAndDropsTheLeastRecentlyUsed() {
        val cache = SizedLruCache<String, Int>(maxSize = 10) { it.toLong() }
        cache.put("a", 4)
        cache.put("b", 4)
        cache.get("a") // "a" is now more recent than "b"
        cache.put("c", 4)
        assertNull(cache.get("b"))
        assertEquals(listOf("a", "c"), cache.keys())
        assertEquals(8L, cache.size)
    }

    @Test
    fun replacingAnEntryCountsOnlyTheNewSize() {
        val cache = SizedLruCache<String, Int>(maxSize = 10) { it.toLong() }
        cache.put("a", 6)
        cache.put("a", 3)
        assertEquals(3L, cache.size)
    }

    @Test
    fun anEntryBiggerThanTheLimitIsKeptAloneRatherThanDroppedAtOnce() {
        val cache = SizedLruCache<String, Int>(maxSize = 10) { it.toLong() }
        cache.put("a", 4)
        cache.put("huge", 30)
        assertEquals(listOf("huge"), cache.keys())
        cache.removeIf { it == "huge" }
        assertEquals(0L, cache.size)
    }
}
