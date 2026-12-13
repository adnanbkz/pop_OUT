package io.github.adnanbkz.popout

import io.github.adnanbkz.popout.service.OverlayAutoHide
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class OverlayAutoHideTest {

    /** A hand-driven clock: nothing runs until the test advances time. */
    private class FakeTimer : OverlayAutoHide.Timer {
        var now = 0L
        private val pending = mutableListOf<Pair<Long, () -> Unit>>()
        override fun schedule(delayMs: Long, action: () -> Unit): () -> Unit {
            val entry = (now + delayMs) to action
            pending += entry
            return { pending.remove(entry) }
        }
        fun advance(ms: Long) {
            now += ms
            val due = pending.filter { it.first <= now }
            pending.removeAll(due)
            due.forEach { it.second() }
        }
    }

    private val timer = FakeTimer()
    private var sessionActive = false
    private var hides = 0
    private val autoHide = OverlayAutoHide(timer, { sessionActive }, { hides++ })

    @Test
    fun afterTheGoalThePetCelebratesThenLeaves() {
        autoHide.onSessionCompleted()
        timer.advance(OverlayAutoHide.CELEBRATION_MS - 1)
        assertEquals(0, hides)
        assertTrue(autoHide.isPending)
        timer.advance(1)
        assertEquals(1, hides)
        assertFalse(autoHide.isPending)
    }

    @Test
    fun aNewSessionKeepsThePetOnScreen() {
        autoHide.onSessionCompleted()
        sessionActive = true
        autoHide.onSessionStarted()
        timer.advance(60_000L)
        assertEquals(0, hides)
    }

    @Test
    fun theTestPetPreviewLeavesByItselfOutsideASession() {
        autoHide.onPreviewShown()
        timer.advance(OverlayAutoHide.PREVIEW_MS)
        assertEquals(1, hides)

        // During a session the preview just stays with the running pet.
        sessionActive = true
        autoHide.onPreviewShown()
        timer.advance(60_000L)
        assertEquals(1, hides)
    }

    @Test
    fun stoppingEarlyOrTappingNewSessionHidesRightAway() {
        autoHide.onSessionCompleted()
        autoHide.hideNow()
        assertEquals(1, hides)
        // The cancelled celebration timer must not hide a second time.
        timer.advance(60_000L)
        assertEquals(1, hides)
    }

    @Test
    fun theServiceGoingAwayNeverCutsACelebrationShortButCleansUpOtherwise() {
        autoHide.onSessionCompleted()
        autoHide.onServiceGone()
        assertEquals(0, hides)
        timer.advance(OverlayAutoHide.CELEBRATION_MS)
        assertEquals(1, hides)

        autoHide.onServiceGone()
        assertEquals(2, hides)
    }
}
