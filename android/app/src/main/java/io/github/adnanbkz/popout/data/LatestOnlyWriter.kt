package io.github.adnanbkz.popout.data

import java.util.concurrent.Executor
import java.util.concurrent.atomic.AtomicReference

/**
 * Saves the newest value on a background executor, one write at a time.
 *
 * If several saves arrive while a write is running, only the latest one is written next. So an
 * older snapshot can never land on disk after a newer one, and a burst of saves (a dragged slider)
 * costs one or two writes instead of dozens. [executor] must run tasks one after another, in the
 * order they were given. [write] returns whether the value reached the disk.
 */
class LatestOnlyWriter<T : Any>(
    private val executor: Executor,
    private val write: (T) -> Boolean
) {
    private val pending = AtomicReference<T?>(null)

    // Whether the newest write worked. Set and read on the executor's thread.
    @Volatile
    private var lastWriteOk = true

    fun submit(value: T) {
        // Only schedule a drain when nothing was waiting; otherwise the queued drain picks this up.
        if (pending.getAndSet(value) == null) {
            executor.execute(::drain)
        }
    }

    /**
     * Runs [done] on the executor's thread once everything submitted so far has been written, with
     * whether the newest write reached the disk. Used when the screen must not claim something is
     * saved (or deleted) before it really is.
     */
    fun afterWrites(done: (Boolean) -> Unit) {
        // Queued behind the drain that writes the latest submit, because the executor keeps order.
        executor.execute { done(lastWriteOk) }
    }

    private fun drain() {
        val value = pending.getAndSet(null) ?: return
        lastWriteOk = write(value)
    }
}
