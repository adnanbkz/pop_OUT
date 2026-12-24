package io.github.adnanbkz.popout

import io.github.adnanbkz.popout.core.Confirmations
import org.junit.Assert.assertTrue
import org.junit.Test

class ConfirmationsTest {

    @Test
    fun thereIsTimeForASecondTapAndTheButtonDoesNotStayArmed() {
        // The review's repro: one stray tap on "End Session" ended and recorded the session. In the
        // app the pet now asks first (see TodayUiTest); a notification asks for a second tap.
        assertTrue(Confirmations.NOTIFICATION_END_WINDOW_MS in 3_000L..10_000L)
        // A double tap on Android is two within 300 ms; nobody should have to wait for a button either.
        assertTrue(Confirmations.NOTIFICATION_END_LEAST_MS in 400L..1_000L)
    }
}
