package io.github.adnanbkz.popout.core

/**
 * A small least-recently-used cache limited by total size (for example bytes of bitmaps) rather
 * than by count. Plain Kotlin so it can be unit-tested; safe to use from several threads.
 */
class SizedLruCache<K : Any, V : Any>(
    private val maxSize: Long,
    private val sizeOf: (V) -> Long
) {
    // accessOrder = true: iteration starts at the least recently used entry.
    private val map = LinkedHashMap<K, V>(16, 0.75f, true)

    var size: Long = 0
        @Synchronized get
        private set

    @Synchronized
    fun get(key: K): V? = map[key]

    @Synchronized
    fun put(key: K, value: V) {
        map.put(key, value)?.let { size -= sizeOf(it) }
        size += sizeOf(value)
        trim()
    }

    @Synchronized
    fun removeIf(predicate: (K) -> Boolean) {
        val it = map.entries.iterator()
        while (it.hasNext()) {
            val entry = it.next()
            if (predicate(entry.key)) {
                size -= sizeOf(entry.value)
                it.remove()
            }
        }
    }

    @Synchronized
    fun keys(): List<K> = map.keys.toList()

    // Drops the oldest entries until under the limit, but always keeps the newest one even if it
    // alone is bigger than the limit (it is on screen right now).
    private fun trim() {
        val it = map.entries.iterator()
        while (size > maxSize && map.size > 1 && it.hasNext()) {
            val entry = it.next()
            size -= sizeOf(entry.value)
            it.remove()
        }
    }
}
