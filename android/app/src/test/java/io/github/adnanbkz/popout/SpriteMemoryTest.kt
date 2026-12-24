package io.github.adnanbkz.popout

import io.github.adnanbkz.popout.core.SizedLruCache
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

/** Pictures of pets already decoded are kept up to a limit. */
class SpriteMemoryTest {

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
