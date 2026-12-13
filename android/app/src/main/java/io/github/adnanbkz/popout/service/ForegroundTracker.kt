package io.github.adnanbkz.popout.service

import android.app.usage.UsageEvents
import android.app.usage.UsageStatsManager
import android.content.Context
import android.provider.Settings
import io.github.adnanbkz.popout.core.ForegroundChange

/** Reads which app came to the front, and when, from Android's on-device usage events. */
object ForegroundTracker {

    /** The longest stretch read in one go while looking further back (see [switchesSince]). */
    private const val MAX_STEP_MS = 60 * 60_000L

    /** How far back to look for the app in front at most (see [switchesSince]). */
    private const val MAX_LOOKBACK_MS = 24 * 60 * 60_000L

    /**
     * The app switches since the last check at [lastCheckWallMs], oldest first, for the engine to
     * split that time by. Returns null when Usage Access is missing or was revoked.
     */
    fun switchesSince(context: Context, lastCheckWallMs: Long, nowWallMs: Long, recentMs: Long): List<ForegroundChange>? =
        switchesSince(lastCheckWallMs, nowWallMs, recentMs) { from, to -> changesBetween(context, from, to) }

    /**
     * Only the last [recentMs] are read in full. A longer stretch since the last check is a break
     * or a gap pop_OUT couldn't watch, and the time before those last minutes earns nothing either
     * way. But which app was in front when they began still matters: someone who opens YouTube
     * early in a 5-minute break and stays there must not be counted as still in pop_OUT. So that
     * app is looked up too: the latest switch before the recent part, never before the last check
     * and at most a day back. Longer gaps are rare (pop_OUT is normally restarted within moments,
     * and opening it is itself a switch); past a day the app last seen stays the best guess.
     */
    internal fun switchesSince(
        lastCheckWallMs: Long,
        nowWallMs: Long,
        recentMs: Long,
        query: (fromWallMs: Long, toWallMs: Long) -> List<ForegroundChange>?
    ): List<ForegroundChange>? {
        val recentFrom = maxOf(lastCheckWallMs, nowWallMs - recentMs)
        val recent = query(recentFrom, nowWallMs) ?: return null
        if (recentFrom <= lastCheckWallMs) return recent
        val searchFrom = maxOf(lastCheckWallMs, recentFrom - MAX_LOOKBACK_MS)
        val before = lastSwitchBetween(searchFrom, recentFrom, recentMs, query) ?: return recent
        val merged = arrayListOf(before)
        for (change in recent) if (change.pkg != merged.last().pkg) merged += change
        return merged
    }

    /**
     * The latest switch between [fromWallMs] and [toWallMs], read backwards in steps that start at
     * [firstStepMs] and double (up to an hour), so a recent switch costs one small read, ten hours
     * about fifteen and a whole day under thirty. That happens only after a break or a gap, never
     * on a normal check.
     */
    private fun lastSwitchBetween(
        fromWallMs: Long,
        toWallMs: Long,
        firstStepMs: Long,
        query: (fromWallMs: Long, toWallMs: Long) -> List<ForegroundChange>?
    ): ForegroundChange? {
        var end = toWallMs
        var step = firstStepMs.coerceIn(1L, MAX_STEP_MS)
        while (end > fromWallMs) {
            val start = maxOf(fromWallMs, end - step)
            // Null means Usage Access is gone: stop looking.
            val switches = query(start, end) ?: return null
            switches.lastOrNull()?.let { return it }
            end = start
            step = minOf(step * 2, MAX_STEP_MS)
        }
        return null
    }

    /**
     * App switches from [fromWallMs] (inclusive) to [toWallMs] (exclusive), oldest first, with
     * repeats of the same app removed. Returns null when Usage Access is missing or was revoked.
     * Nothing is stored: the engine only uses these to split the time since the last check.
     */
    fun changesBetween(context: Context, fromWallMs: Long, toWallMs: Long): List<ForegroundChange>? {
        if (toWallMs <= fromWallMs) return emptyList()
        val usm = context.getSystemService(Context.USAGE_STATS_SERVICE) as? UsageStatsManager ?: return null
        return try {
            val events = usm.queryEvents(fromWallMs, toWallMs) ?: return emptyList()
            val ev = UsageEvents.Event()
            val out = ArrayList<ForegroundChange>()
            while (events.hasNextEvent()) {
                events.getNextEvent(ev)
                // MOVE_TO_FOREGROUND has the same value as ACTIVITY_RESUMED (its API 29 name), so
                // this one check works on every Android version the app supports.
                @Suppress("DEPRECATION")
                val toFront = ev.eventType == UsageEvents.Event.MOVE_TO_FOREGROUND
                val pkg = ev.packageName
                if (toFront && !pkg.isNullOrBlank() && out.lastOrNull()?.pkg != pkg) {
                    out += ForegroundChange(pkg, ev.timeStamp)
                }
            }
            out
        } catch (_: SecurityException) {
            null
        } catch (_: Exception) {
            emptyList()
        }
    }

    /** Android's boot counter, used to tell an app restart from a phone reboot (-1 if unknown). */
    fun bootCount(context: Context): Int = try {
        Settings.Global.getInt(context.contentResolver, Settings.Global.BOOT_COUNT, -1)
    } catch (_: Exception) {
        -1
    }
}
