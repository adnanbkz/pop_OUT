package io.github.adnanbkz.popout.data

import java.util.concurrent.Executor
import java.util.concurrent.atomic.AtomicReference

/**
 * Saves the newest value on a background executor, one write at a time.
 *
 * If several saves arrive while a write is running, only the latest one is written next. So an
 * older snapshot can never land on disk after a newer one, and a burst of saves (a dragged slider)
 * costs one or two writes instead of dozens. [executor] must run tasks one after another.
 */
class LatestOnlyWriter<T : Any>(
    private val executor: Executor,
    private val write: (T) -> Unit
) {
    private val pending = AtomicReference<T?>(null)

    fun submit(value: T) {
        // Only schedule a drain when nothing was waiting; otherwise the queued drain picks this up.
        if (pending.getAndSet(value) == null) {
            executor.execute(::drain)
        }
    }

    private fun drain() {
        val value = pending.getAndSet(null) ?: return
        write(value)
    }
}
