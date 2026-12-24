package io.github.adnanbkz.popout.service

import android.content.Context
import io.github.adnanbkz.popout.core.ForegroundChange
import io.github.adnanbkz.popout.core.TimePoint
import io.github.adnanbkz.popout.model.FocusSession
import io.github.adnanbkz.popout.model.Settings
import java.util.concurrent.ConcurrentHashMap
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext

/** Which apps came to the front since the last check, read at [now]. */
internal class AppWindow(
    val now: TimePoint,
    private val changes: List<ForegroundChange>,
    /** False when pop_OUT can't see apps: the session is a plain timer. */
    val tracking: Boolean,
    val lastLabel: String?,
    /** The ones without an icon of their own (see FocusEngine.classifyPackage). */
    val helpers: Set<String>
) {
    /** Only the switches [session] hasn't read yet; earlier ones were already counted. */
    fun changesSince(session: FocusSession): List<ForegroundChange> = newFor(session, now, changes)

    companion object {
        /**
         * Android writes the app switches down with a clock of its own, a moment after they happen, and
         * only puts it right when it is more than two seconds off. So a switch can seem older than the
         * last check, which didn't see it, or still to come: the reading goes this far past both ends.
         */
        const val RECORDS_OFF_MS = 3_000L

        fun newFor(session: FocusSession, now: TimePoint, changes: List<ForegroundChange>): List<ForegroundChange> {
            val fromWall = now.wallMs - (now.elapsedMs - session.readFromElapsedMs).coerceAtLeast(0L) - RECORDS_OFF_MS
            // One still to come after that is from before the phone's clock was put back.
            val known = session.lastSwitchWallMs.takeIf { it <= now.wallMs + RECORDS_OFF_MS } ?: 0L
            return changes.filter { it.atWallMs >= fromWall && it.atWallMs > known }
        }
    }
}

/** Asks Android for the app switches, off the main thread. */
internal class AppWindowReader {

    // Cached Usage Access check; refreshed when the session (re)starts watching, on resume, and by every
    // reading that finds no app switches: an empty list is all Android gives once the permission is gone.
    @Volatile
    private var allowed = false

    /** Whether each app seen in this session has an icon to open it with. */
    private val opensByItself = ConcurrentHashMap<String, Boolean>()

    fun refreshPermission(context: Context): Boolean {
        allowed = PermissionsHelper.hasUsageStatsPermission(context)
        return allowed
    }

    fun forgetHelpers() = opensByItself.clear()

    suspend fun read(context: Context, session: FocusSession, settings: Settings, clock: () -> TimePoint): AppWindow =
        withContext(Dispatchers.IO) {
            val now = clock()
            // Map the last reading onto the wall clock through the monotonic clock, so a changed
            // phone clock can't make us read the wrong stretch of events.
            val sinceMs = (now.elapsedMs - session.readFromElapsedMs).coerceAtLeast(0L)
            // Longer than this is a break or a gap: only the app in front matters before it.
            val recentMs = (settings.idlePauseSec + 60) * 1_000L
            val changes = if (allowed) {
                ForegroundTracker.switchesSince(
                    context, now.wallMs - sinceMs - AppWindow.RECORDS_OFF_MS, now.wallMs + AppWindow.RECORDS_OFF_MS, recentMs
                )
            } else {
                null
            }
            // Nobody opened anything, or the permission is gone: only asking tells which.
            if (changes == null || changes.isEmpty() && !refreshPermission(context)) {
                allowed = false
                return@withContext AppWindow(now, emptyList(), false, null, emptySet())
            }
            val label = AppWindow.newFor(session, now, changes).lastOrNull()?.let { PermissionsHelper.loadAppLabel(context, it.pkg) }
            val seen = changes.mapTo(mutableSetOf()) { it.pkg.lowercase() }
            session.currentPkg?.let { seen += it }
            val helpers = seen.filterNotTo(mutableSetOf()) { pkg ->
                opensByItself.getOrPut(pkg) { PermissionsHelper.launchIntent(context, pkg) != null }
            }
            AppWindow(now, changes, true, label, helpers)
        }
}
