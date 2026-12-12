package io.github.adnanbkz.popout.service

import android.app.usage.UsageEvents
import android.app.usage.UsageStatsManager
import android.content.Context
import android.provider.Settings
import io.github.adnanbkz.popout.core.ForegroundChange

/** Reads which app came to the front, and when, from Android's on-device usage events. */
object ForegroundTracker {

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
