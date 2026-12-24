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
    fun changesSince(session: FocusSession): List<ForegroundChange> {
        val fromWall = now.wallMs - (now.elapsedMs - session.readFromElapsedMs).coerceAtLeast(0L)
        return changes.filter { it.atWallMs >= fromWall }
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
                ForegroundTracker.switchesSince(context, now.wallMs - sinceMs, now.wallMs, recentMs)
            } else {
                null
            }
            // Nobody opened anything, or the permission is gone: only asking tells which.
            if (changes == null || changes.isEmpty() && !refreshPermission(context)) {
                allowed = false
                return@withContext AppWindow(now, emptyList(), false, null, emptySet())
            }
            val label = changes.lastOrNull()?.let { PermissionsHelper.loadAppLabel(context, it.pkg) }
            val seen = changes.mapTo(mutableSetOf()) { it.pkg.lowercase() }
            session.currentPkg?.let { seen += it }
            val helpers = seen.filterNotTo(mutableSetOf()) { pkg ->
                opensByItself.getOrPut(pkg) { PermissionsHelper.launchIntent(context, pkg) != null }
            }
            AppWindow(now, changes, true, label, helpers)
        }
}
