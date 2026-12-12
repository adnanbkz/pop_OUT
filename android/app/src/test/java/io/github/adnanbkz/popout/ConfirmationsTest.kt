package io.github.adnanbkz.popout

import io.github.adnanbkz.popout.core.Confirmations
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class ConfirmationsTest {

    @Test
    fun aQuickTapDoesNotEndTheSession() {
        // The review's repro: one stray tap on "End Session" ended and recorded the session.
        assertFalse(Confirmations.holdConfirmed(0))
        assertFalse(Confirmations.holdConfirmed(120))
        assertFalse(Confirmations.holdConfirmed(Confirmations.HOLD_TO_END_MS - 1))
        assertTrue(Confirmations.holdConfirmed(Confirmations.HOLD_TO_END_MS))
    }

    @Test
    fun holdProgressFillsEvenlyAndStaysInRange() {
        assertEquals(0f, Confirmations.holdProgress(-50), 0f)
        assertEquals(0.5f, Confirmations.holdProgress(Confirmations.HOLD_TO_END_MS / 2), 0.001f)
        assertEquals(1f, Confirmations.holdProgress(Confirmations.HOLD_TO_END_MS * 3), 0f)
    }

    @Test
    fun restoreAsksFirstOnlyWhenItWouldEndASession() {
        assertTrue(Confirmations.restoreNeedsConfirm(sessionActive = true))
        assertFalse(Confirmations.restoreNeedsConfirm(sessionActive = false))
    }
}
