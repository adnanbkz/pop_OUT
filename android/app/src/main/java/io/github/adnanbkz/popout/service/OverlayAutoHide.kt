package io.github.adnanbkz.popout.service

/**
 * Decides when the floating pet leaves the screen once nothing needs it: a few seconds after the
 * end-of-session celebration, or after a "Test pet" preview. Before this, the pet stayed on the
 * home screen forever (and kept animating) after a session ended.
 *
 * Pure apart from the injected timer, so the rules are unit-tested. Used from the main thread only.
 */
internal class OverlayAutoHide(
    private val timer: Timer,
    private val sessionActive: () -> Boolean,
    private val hide: () -> Unit
) {
    fun interface Timer {
        /** Runs [action] once after [delayMs]; returns a function that cancels it. */
        fun schedule(delayMs: Long, action: () -> Unit): () -> Unit
    }

    private var cancelPending: (() -> Unit)? = null

    /** True while a celebration or preview is showing and will leave by itself. */
    val isPending: Boolean get() = cancelPending != null

    /** A session started or came back: the pet stays for the whole session. */
    fun onSessionStarted() = cancel()

    /** The goal was reached: let the pet celebrate, then leave. */
    fun onSessionCompleted() = hideAfter(CELEBRATION_MS)

    /** "Test pet" outside a session: a short preview, then leave. During a session it just stays. */
    fun onPreviewShown() {
        if (!sessionActive()) hideAfter(PREVIEW_MS)
    }

    /** Stopped early or "New session" tapped: leave now (unless a session is running). */
    fun hideNow() {
        cancel()
        if (!sessionActive()) hide()
    }

    /** Safety net for when the session service goes away: hide unless something still needs the pet. */
    fun onServiceGone() {
        if (!isPending && !sessionActive()) hide()
    }

    fun cancel() {
        cancelPending?.invoke()
        cancelPending = null
    }

    private fun hideAfter(delayMs: Long) {
        cancel()
        cancelPending = timer.schedule(delayMs) {
            cancelPending = null
            // A new session may have started meanwhile; then the pet stays.
            if (!sessionActive()) hide()
        }
    }

    companion object {
        const val CELEBRATION_MS = 8_000L
        const val PREVIEW_MS = 6_000L
    }
}
