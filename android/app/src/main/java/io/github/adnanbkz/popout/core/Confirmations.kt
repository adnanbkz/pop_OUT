package io.github.adnanbkz.popout.core

/** Guards for the actions that can't be taken back. */
object Confirmations {

    /**
     * The app asks before it stops a session. A notification can't, and its button is easy to hit by
     * accident, so there it takes two taps: the first turns it into "Tap again to stop" for this
     * long, then it goes back.
     */
    const val NOTIFICATION_END_WINDOW_MS = 5_000L

    /** Sooner than this it is still the first tap: a quick double one, before anybody could read the button. */
    const val NOTIFICATION_END_LEAST_MS = 600L
}
