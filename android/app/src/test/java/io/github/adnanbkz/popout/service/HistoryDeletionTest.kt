package io.github.adnanbkz.popout.service

import android.content.Context
import android.os.Looper
import androidx.test.core.app.ApplicationProvider
import io.github.adnanbkz.popout.data.LocalStore
import io.github.adnanbkz.popout.data.StateCodec
import io.github.adnanbkz.popout.model.DailyStat
import io.github.adnanbkz.popout.model.SessionSummary
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.Shadows.shadowOf
import org.robolectric.annotation.Config
import java.io.File
import java.time.LocalDate

/** Settings → "Delete focus history", checked on the real files in the app's storage. */
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [35])
class HistoryDeletionTest {

    private val context = ApplicationProvider.getApplicationContext<Context>()

    @Before
    fun freshProcess() = AppRuntime.resetForTest()

    @After
    fun cleanUp() = AppRuntime.resetForTest()

    private fun seedHistory() {
        val today = LocalDate.now().toString()
        LocalStore(context).save(
            StateCodec.defaultState().copy(
                stats = mapOf(today to DailyStat(today, focusedSec = 1500, distractions = mapOf("YouTube" to 3))),
                lastSessionSummary = SessionSummary("Essay", "code", 1500, 1500, 3, 0, 1L, reachedGoal = true)
            )
        )
    }

    /** Asks for the deletion and waits (briefly) for the answer the Settings screen gets. */
    private fun deleteAndWait(): Boolean {
        var result: Boolean? = null
        AppRuntime.deleteHistory { result = it }
        val deadline = System.currentTimeMillis() + 5_000
        while (result == null) {
            check(System.currentTimeMillis() < deadline) { "no answer from the deletion" }
            shadowOf(Looper.getMainLooper()).idle()
            Thread.sleep(10)
        }
        return result!!
    }

    @Test
    fun theHistoryIsOffTheDiskBeforeTheScreenSaysItIsDeleted() {
        seedHistory()
        AppRuntime.ensureInit(context)

        assertTrue(deleteAndWait())

        val onDisk = LocalStore(context).load()
        assertTrue(onDisk.stats.isEmpty())
        assertNull(onDisk.lastSessionSummary)
    }

    @Test
    fun aDeletionTheDiskRefusesIsReportedAndCanBeTriedAgain() {
        // The review's case: storage full, the old file keeps the history, yet the screen said
        // "Focus history deleted" and the history came back on the next start.
        seedHistory()
        AppRuntime.ensureInit(context)
        val blocker = File(context.filesDir, "popout_state_v1.json.tmp").apply { mkdirs() }
        File(blocker, "x").writeText("x")

        assertFalse(deleteAndWait())
        assertEquals("still on disk, so it must not be called deleted", 1, LocalStore(context).load().stats.size)

        blocker.deleteRecursively()
        assertTrue(deleteAndWait())
        assertTrue(LocalStore(context).load().stats.isEmpty())
    }
}
