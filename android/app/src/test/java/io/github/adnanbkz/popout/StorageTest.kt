package io.github.adnanbkz.popout

import io.github.adnanbkz.popout.data.LatestOnlyWriter
import io.github.adnanbkz.popout.data.LocalStore
import io.github.adnanbkz.popout.model.PersistedState
import io.github.adnanbkz.popout.model.Settings
import org.junit.Assert.assertEquals
import org.junit.Test
import java.nio.file.Files
import java.util.ArrayDeque
import java.util.concurrent.Executor

class StorageTest {

    /** Runs queued tasks only when the test says so, like a busy disk thread. */
    private class ManualExecutor : Executor {
        val queue = ArrayDeque<Runnable>()
        override fun execute(command: Runnable) {
            queue.add(command)
        }
        fun runAll() {
            while (queue.isNotEmpty()) queue.poll()!!.run()
        }
    }

    @Test
    fun quickSavesWriteOnlyTheNewestValueAndNeverAnOlderOneLast() {
        val executor = ManualExecutor()
        val written = mutableListOf<Int>()
        val writer = LatestOnlyWriter<Int>(executor) { written += it }

        // A dragged slider: many saves before the disk thread gets a turn.
        for (v in 1..30) writer.submit(v)
        assertEquals(1, executor.queue.size)
        executor.runAll()
        assertEquals(listOf(30), written)

        // Later saves are still written, in order.
        writer.submit(31)
        writer.submit(32)
        executor.runAll()
        assertEquals(listOf(30, 32), written)
    }

    @Test
    fun twoQuickSavesLeaveTheNewerStateOnDisk() {
        val dir = Files.createTempDirectory("popout-store").toFile()
        try {
            val store = LocalStore(dir, null)
            val executor = ManualExecutor()
            val writer = LatestOnlyWriter<PersistedState>(executor) { store.save(it) }
            val base = store.load()

            writer.submit(base.copy(settings = Settings(graceSec = 10)))
            writer.submit(base.copy(settings = Settings(graceSec = 20)))
            executor.runAll()

            assertEquals(20, LocalStore(dir, null).load().settings.graceSec)
        } finally {
            dir.deleteRecursively()
        }
    }
}
