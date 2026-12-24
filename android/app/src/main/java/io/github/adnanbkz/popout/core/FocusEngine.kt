package io.github.adnanbkz.popout.core

import io.github.adnanbkz.popout.model.AppCategory
import io.github.adnanbkz.popout.model.BlockMode
import io.github.adnanbkz.popout.core.voice.PetEvent
import io.github.adnanbkz.popout.model.Detour
import io.github.adnanbkz.popout.model.FocusSession
import io.github.adnanbkz.popout.model.FinishAnswer
import io.github.adnanbkz.popout.model.Preset
import io.github.adnanbkz.popout.model.SessionSummary
import io.github.adnanbkz.popout.model.Settings
import io.github.adnanbkz.popout.model.StretchKind
import io.github.adnanbkz.popout.model.Tone
import kotlin.math.abs
import kotlin.math.max
import kotlin.math.min

/**
 * One reading of the two clocks. [wallMs] is the normal clock (dates, summaries, Android's usage
 * events). [elapsedMs] is the monotonic clock: it never jumps when the user changes the time, so
 * every duration in the engine is measured with it.
 */
data class TimePoint(val wallMs: Long, val elapsedMs: Long)

/** The user brought [pkg] to the front at [atWallMs] (from Android's usage events). */
data class ForegroundChange(val pkg: String, val atWallMs: Long)

sealed interface TickEffect {
    /** The pet has something to say. */
    data class Say(val event: PetEvent) : TickEffect

    /** A blocked app is in front: pop_OUT steps in. */
    data class EnforceAppShield(
        val packageName: String,
        val appLabel: String,
        val event: PetEvent.Blocked
    ) : TickEffect

    data class SessionCompleted(val summary: SessionSummary) : TickEffect

    /** The break ran out by itself (not said when the user ends it). */
    data class BreakOver(val event: PetEvent.BreakOver) : TickEffect

    data class RecordDistraction(val appLabel: String) : TickEffect
    data object RecordBlock : TickEffect
}

data class TickResult(
    val session: FocusSession,
    val effects: List<TickEffect>,
    /** The focus seconds of this check, by the local day they were worked in. */
    val addedByDay: Map<String, Int> = emptyMap()
) {
    val addedFocusedSec: Int get() = addedByDay.values.sum()
}

object FocusEngine {

    /** How often to look at the foreground app while on task. Shield modes react faster. */
    const val GENTLE_CHECK_MS = 10_000L
    const val SHIELD_CHECK_MS = 5_000L
    /** While off task (or on a blocked app) check often enough to notice the user coming back. */
    const val OFF_TASK_CHECK_MS = 5_000L

    // The same rules as the Windows app (desktop/src/shared/engine.ts).
    /** Real work needed to end a detour. Less than this is a peek between two distractions. */
    const val BACK_ON_TRACK_MS = 20_000L
    /** After this many unanswered nudges the pet waits quietly: nobody is there, or it isn't helping. */
    const val MAX_NUDGES = 3
    const val MAX_NUDGES_SOFT = 2
    /** An app on neither list gets this many grace periods before the pet asks about it. */
    const val UNLISTED_GRACE = 2
    /** A pause this long was probably forgotten: the pet asks about it, once. */
    const val PAUSE_REMINDER_MS = 15 * 60_000L
    /** Nothing to wait for: only the person can move things on. */
    const val NO_DEADLINE = Long.MAX_VALUE
    /** At the lock screen: only in case the news of the unlock never comes. */
    const val LOCKED_CHECK_MS = 30_000L
    /** A repeat nudge that is already due waits this long after a hop, so it doesn't jump on the user. */
    const val HOP_SETTLE_MS = 5_000L
    /** The screen was off (or nobody could watch) for this long: the user went away, so start afresh. */
    const val AWAY_MS = 60_000L
    /** News that a break ended is only useful for a moment. */
    const val BREAK_OVER_FRESH_MS = 120_000L
    /** Don't call App Shield again while it's still bringing pop_OUT to the front. */
    private const val SHIELD_THROTTLE_MS = 3_500L

    fun startSession(
        task: String,
        presetId: String,
        durationMin: Int,
        now: TimePoint,
        tracking: Boolean = true,
        taskId: String? = null
    ): FocusSession = FocusSession(
        active = true,
        task = task.trim(),
        presetId = presetId,
        durationSec = max(1, durationMin) * 60,
        startedAtMs = now.wallMs,
        focusedSec = 0,
        lastTickElapsedMs = now.elapsedMs,
        lastTickWallMs = now.wallMs,
        tracking = tracking,
        taskId = taskId,
        currentPkg = ShieldValidator.SELF_PACKAGE,
        currentAppLabel = "pop_OUT",
        currentCategory = AppCategory.SELF,
        completed = false,
        completedSummary = null
    )

    /**
     * Ends the session without reaching the goal. Call it on a session whose time was just banked
     * (see [stopSession]); otherwise the seconds since the last tick would be lost.
     */
    fun stopSessionEarly(session: FocusSession, now: TimePoint): FocusSession {
        val summary = summaryOf(session, now, reachedGoal = session.focusedSec >= session.durationSec)
        return session.copy(
            active = false,
            completed = true,
            completedSummary = summary,
            offTaskSinceElapsedMs = null,
            detour = Detour(),
            allowOncePkg = null,
            breakUntilElapsedMs = 0L
        )
    }

    /**
     * Banks the time since the last tick, then ends the session. If that last bit of time reaches
     * the goal, the session counts as completed (the result then carries [TickEffect.SessionCompleted]).
     */
    fun stopSession(
        session: FocusSession,
        preset: Preset,
        settings: Settings,
        now: TimePoint,
        changes: List<ForegroundChange> = emptyList(),
        tracking: Boolean = session.tracking,
        screenInteractive: Boolean = true,
        helpers: Set<String> = emptySet()
    ): TickResult {
        if (!session.active) return TickResult(session, emptyList())
        val banked = evaluateTick(
            session, preset, settings, null, null, screenInteractive, now,
            changes = changes, tracking = tracking, quiet = true, helpers = helpers
        )
        if (!banked.session.active) return banked
        return TickResult(stopSessionEarly(banked.session, now), banked.effects, banked.addedByDay)
    }

    /** Starts a break on a session whose time was just banked; without [breakMinutes] it is a pause with no end. */
    fun startBreak(session: FocusSession, now: TimePoint, breakMinutes: Int? = 5): FocusSession =
        session.copy(
            breakUntilElapsedMs = breakMinutes?.let { now.elapsedMs + it * 60_000L } ?: FocusSession.OPEN_PAUSE,
            pausedSinceElapsedMs = now.elapsedMs,
            pauseReminded = false,
            lastTickElapsedMs = now.elapsedMs,
            lastTickWallMs = now.wallMs,
            offTaskSinceElapsedMs = null,
            detour = Detour()
        )

    /** Banks the focus time before the break, then starts it. */
    fun beginBreak(
        session: FocusSession,
        preset: Preset,
        settings: Settings,
        now: TimePoint,
        changes: List<ForegroundChange> = emptyList(),
        tracking: Boolean = session.tracking,
        screenInteractive: Boolean = true,
        breakMinutes: Int? = 5,
        helpers: Set<String> = emptySet()
    ): TickResult {
        if (!session.active) return TickResult(session, emptyList())
        val banked = evaluateTick(
            session, preset, settings, null, null, screenInteractive, now,
            changes = changes, tracking = tracking, quiet = true, helpers = helpers
        )
        if (!banked.session.active) return banked
        return TickResult(startBreak(banked.session, now, breakMinutes), banked.effects, banked.addedByDay)
    }

    /**
     * When the phone has to wake up to say that a break is over, or null. A pause without an end has
     * no such moment: asking Android for an alarm at the end of time is pointless at best.
     */
    fun breakAlarmAt(session: FocusSession, nowElapsedMs: Long): Long? =
        session.breakUntilElapsedMs.takeIf { session.active && !session.isPaused && it > nowElapsedMs }

    /**
     * Ends a break or a pause early. It is never focus time, but the app switches made meanwhile
     * are applied, or the session would go on as if the app from before it were still in front.
     */
    fun endBreak(
        session: FocusSession,
        preset: Preset,
        settings: Settings,
        now: TimePoint,
        changes: List<ForegroundChange> = emptyList(),
        tracking: Boolean = session.tracking,
        helpers: Set<String> = emptySet()
    ): TickResult {
        if (!session.active || session.breakUntilElapsedMs == 0L) return TickResult(session, emptyList())
        val endingNow = session.copy(breakUntilElapsedMs = min(session.breakUntilElapsedMs, now.elapsedMs))
        val upToNow = evaluateTick(
            endingNow, preset, settings, null, null, true, now,
            changes = changes, tracking = tracking, quiet = true, helpers = helpers
        )
        return upToNow.copy(session = upToNow.session.copy(breakUntilElapsedMs = 0L))
    }

    /** "Delete my diary" in the middle of a session: what it had so far is forgotten, and its clock goes on. */
    fun forgetSoFar(session: FocusSession): FocusSession =
        session.copy(
            focusedByDay = emptyMap(),
            untrackedSec = 0,
            distractCount = 0,
            blockedCount = 0,
            timeline = emptyList(),
            visits = emptyMap()
        )

    /** Lets [packageName] count as allowed until the user has opened it and then left it. */
    fun allowOnce(session: FocusSession, packageName: String): FocusSession =
        session.copy(
            allowOncePkg = packageName.lowercase(),
            offTaskSinceElapsedMs = null,
            detour = Detour()
        )

    /**
     * "It's for the task": [packageName] counts as work until the session ends. A blocked app never
     * gets this (see [classifyPackage]); for that there is [allowOnce]. If this visit was already
     * counted as a distraction, it wasn't one.
     */
    fun allowForSession(session: FocusSession, packageName: String): FocusSession {
        val pkg = packageName.lowercase()
        val counted = session.detour.counted && session.detour.pkg == pkg
        return session.copy(
            sessionAllowed = session.sessionAllowed + pkg,
            // The count may have been deleted with the diary since then.
            distractCount = max(0, session.distractCount - if (counted) 1 else 0),
            currentCategory = if (session.currentPkg == pkg) AppCategory.ALLOW else session.currentCategory,
            offTaskSinceElapsedMs = null,
            detour = Detour()
        )
    }

    /** Whether the visit to [packageName] going on now is already in the diary. */
    fun visitInDiary(session: FocusSession, packageName: String): Boolean =
        session.detour.asked && session.detour.pkg == packageName.lowercase()

    /**
     * The screen was off (or we otherwise couldn't watch): start counting again from [now] without
     * crediting the time in between. A real absence also ends the detour; switching the screen off
     * and on doesn't, or it would be a way to dodge the nudges. The app switches in between are left for
     * the next check: an app opened from the lock screen comes to the front before Android says "unlocked".
     */
    fun pauseForGap(session: FocusSession, now: TimePoint): FocusSession =
        if (!session.active) session else session.copy(
            lastTickElapsedMs = now.elapsedMs,
            lastTickWallMs = now.wallMs,
            unreadSinceElapsedMs = session.readFromElapsedMs,
            away = false,
            focusCarryMs = 0,
            offTaskSinceElapsedMs = null,
            detour = if (now.elapsedMs - session.lastTickElapsedMs in 0L until AWAY_MS) session.detour else Detour(),
            timeline = Timeline.add(session.timeline, StretchKind.AWAY, now.elapsedMs - session.lastTickElapsedMs)
        )

    /**
     * True when a saved session was written during the current boot, so its monotonic timestamps
     * are still meaningful. Uses Android's boot counter when known, else compares the two clocks.
     */
    fun isSameBoot(saved: FocusSession, now: TimePoint, currentBootCount: Int): Boolean {
        if (saved.bootCount >= 0 && currentBootCount >= 0) return saved.bootCount == currentBootCount
        if (now.elapsedMs < saved.lastTickElapsedMs) return false
        val elapsedGap = now.elapsedMs - saved.lastTickElapsedMs
        val wallGap = now.wallMs - saved.lastTickWallMs
        return abs(wallGap - elapsedGap) < 60_000L
    }

    /**
     * Brings back a session saved to disk after the app was killed or the phone restarted.
     * Same boot: keep it as is; the next tick works out what the gap was worth (gaps longer than
     * the idle pause are never credited, nor one that began with the screen off). After a reboot the
     * monotonic clock restarted, so the time the phone was off is never credited and a running break
     * keeps its real end time.
     */
    fun restoreSession(saved: FocusSession, now: TimePoint, sameBoot: Boolean): FocusSession {
        if (!saved.active) return saved
        if (sameBoot) return if (saved.away) pauseForGap(saved, now) else saved
        val wallGap = max(0L, now.wallMs - saved.lastTickWallMs)
        val shift = now.elapsedMs - (saved.lastTickElapsedMs + wallGap)
        val breakUntil = when {
            saved.isPaused -> FocusSession.OPEN_PAUSE
            saved.breakUntilElapsedMs > 0L -> saved.breakUntilElapsedMs + shift
            else -> 0L
        }
        return saved.copy(
            lastTickElapsedMs = now.elapsedMs,
            lastTickWallMs = now.wallMs,
            unreadSinceElapsedMs = null,
            away = false,
            focusCarryMs = 0,
            breakUntilElapsedMs = if (breakUntil > now.elapsedMs) breakUntil else 0L,
            pausedSinceElapsedMs = saved.pausedSinceElapsedMs + shift,
            offTaskSinceElapsedMs = null,
            detour = Detour(),
            timeline = Timeline.add(saved.timeline, StretchKind.AWAY, wallGap)
        )
    }

    /**
     * [sessionAllowed] are apps the person said are for the task. [helpers] are packages without an
     * icon of their own (share sheets, pickers): part of using the phone, not a place to get lost in.
     */
    fun classifyPackage(
        packageName: String?,
        preset: Preset,
        allowOncePkg: String?,
        sessionAllowed: Set<String> = emptySet(),
        helpers: Set<String> = emptySet()
    ): AppCategory {
        val pkg = packageName?.trim()?.lowercase()
        if (pkg.isNullOrEmpty() || pkg == ShieldValidator.SELF_PACKAGE) return AppCategory.SELF
        if (allowOncePkg != null && pkg == allowOncePkg.lowercase()) return AppCategory.ALLOW
        if (ShieldValidator.isProtectedPackage(pkg)) return AppCategory.NEUTRAL

        val decides = entriesFor(pkg, preset)
        val inBlocked = preset.blockApps.any(decides)
        if (inBlocked && preset.blockMode != BlockMode.GENTLE) return AppCategory.BLOCKED
        if (pkg in sessionAllowed || preset.allowApps.any(decides)) return AppCategory.ALLOW
        if (inBlocked || preset.distractApps.any(decides)) return AppCategory.DISTRACT
        return if (preset.countOtherApps || pkg in helpers) AppCategory.NEUTRAL else AppCategory.UNLISTED
    }

    /**
     * Whether time on an app of [category] moves the timer. Allowed apps and pop_OUT always do.
     * NEUTRAL (the launcher, system screens, calls and keyboards) only counts when the profile opts
     * in with [Preset.countOtherApps]; otherwise it stops the timer, without a nudge. Distractions,
     * blocked apps and apps on neither list never count.
     */
    fun earnsCredit(category: AppCategory, preset: Preset): Boolean = when (category) {
        AppCategory.SELF, AppCategory.ALLOW -> true
        AppCategory.NEUTRAL -> preset.countOtherApps
        AppCategory.DISTRACT, AppCategory.BLOCKED, AppCategory.UNLISTED -> false
    }

    /**
     * Whether the user is really back on task in [pkg]. The home screen and system screens never
     * count, not even in a profile where other apps do: passing through them isn't work.
     */
    private fun isRealWork(pkg: String?, category: AppCategory, preset: Preset): Boolean = when (category) {
        AppCategory.SELF, AppCategory.ALLOW -> true
        AppCategory.NEUTRAL -> preset.countOtherApps && !ShieldValidator.isProtectedPackage(pkg)
        AppCategory.DISTRACT, AppCategory.BLOCKED, AppCategory.UNLISTED -> false
    }

    private fun isOffTask(category: AppCategory): Boolean =
        category == AppCategory.DISTRACT || category == AppCategory.BLOCKED || category == AppCategory.UNLISTED

    /** Adds [spentMs] with [pkg] in front to the detour. */
    private fun follow(detour: Detour, pkg: String?, category: AppCategory, preset: Preset, spentMs: Long): Detour = when {
        isOffTask(category) -> detour.copy(
            driftMs = detour.driftMs + spentMs,
            workMs = 0L,
            listed = detour.listed || category != AppCategory.UNLISTED,
            pkg = pkg,
            counted = detour.counted && detour.pkg == pkg,
            asked = detour.asked && detour.pkg == pkg
        )
        isRealWork(pkg, category, preset) -> {
            val workMs = detour.workMs + spentMs
            if (workMs >= BACK_ON_TRACK_MS) Detour(welcomeDue = detour.welcomeDue)
            else detour.copy(workMs = workMs, pkg = null, counted = false, asked = false)
        }
        // The home screen, system screens and apps outside the profile neither help nor hurt.
        else -> detour
    }

    /**
     * Time left until the next nudge, or null when the pet has asked enough times. The grace period
     * belongs to the whole detour; [detour] holds the drift up to [countedUntil].
     */
    private fun msUntilNudge(
        detour: Detour,
        countedUntil: Long,
        offSince: Long,
        settings: Settings,
        nowElapsedMs: Long
    ): Long? {
        if (detour.nudges >= maxNudges(settings)) return null
        val lastNudge = detour.lastNudgeElapsedMs
            ?: return graceMs(detour, settings) - detour.driftMs - max(0L, nowElapsedMs - countedUntil)
        val repeatMs = max(10, settings.repeatSec) * 1_000L
        return max(lastNudge + repeatMs, offSince + HOP_SETTLE_MS) - nowElapsedMs
    }

    /** Twice as long while the detour has only been through apps on neither list: they may be for the task. */
    private fun graceMs(detour: Detour, settings: Settings): Long =
        max(1, settings.graceSec) * 1_000L * if (detour.listed) 1 else UNLISTED_GRACE

    private fun maxNudges(settings: Settings): Int = if (settings.tone == Tone.SOFT) MAX_NUDGES_SOFT else MAX_NUDGES

    /**
     * Which entries of [preset] decide about the app [packageName]: its own, on whichever list it is,
     * and only without one the entries that cover it. Google Drive's name is how the one of Google
     * Sheets begins, so Sheets goes where Drive is until the person puts it on a list.
     */
    internal fun entriesFor(packageName: String, preset: Preset): (String) -> Boolean {
        val own = (preset.blockApps + preset.allowApps + preset.distractApps).any { isEntryOf(it, packageName) }
        return { entry -> if (own) isEntryOf(entry, packageName) else covers(entry, packageName) }
    }

    /** Whether the profile entry [entry] is the app [packageName] itself. */
    internal fun isEntryOf(entry: String, packageName: String): Boolean = packageToken(entry) == packageToken(packageName)

    /**
     * An entry covers the apps with those whole parts in their name, so "com.king" and "youtube"
     * cover "com.king.candycrushsaga" and "com.google.android.youtube", but "docs" doesn't cover
     * "com.example.googledocs".
     */
    internal fun covers(entry: String, packageName: String): Boolean {
        val token = packageToken(entry)
        return token.isNotEmpty() && ".${packageToken(packageName)}.".contains(".$token.")
    }

    private fun packageToken(raw: String): String = raw.trim().lowercase().trim('.')

    /**
     * Whether App Shield has anything to send the user back from: the profile blocks (not just
     * nudges) and lists at least one app. With an empty list no app is ever [AppCategory.BLOCKED].
     */
    fun blocksAnyApp(preset: Preset): Boolean =
        preset.blockMode != BlockMode.GENTLE && preset.blockApps.any { packageToken(it).isNotEmpty() }

    private fun normalize(pkg: String?): String? = pkg?.trim()?.lowercase()?.takeIf { it.isNotEmpty() }

    /**
     * Advances the session to [now].
     *
     * The time since the last tick is split at every app switch in [changes] (from Android's usage
     * events), and only the parts that [earnsCredit] are credited. So checking less
     * often doesn't make the timer less accurate. A switch from before the last tick (see [pauseForGap])
     * only says which app was in front when the window began. Without [changes], [foregroundPkg] is taken as the
     * app in front for the whole window.
     *
     * [tracking] false means pop_OUT can't see apps (no Usage Access): every screen-on second counts
     * and is remembered as unverified. [quiet] banks time without nudging (used right before a stop
     * or a break). [helpers]: see [classifyPackage].
     */
    fun evaluateTick(
        session: FocusSession,
        preset: Preset,
        settings: Settings,
        foregroundPkg: String?,
        foregroundLabel: String?,
        screenInteractive: Boolean,
        now: TimePoint,
        changes: List<ForegroundChange> = emptyList(),
        tracking: Boolean = session.tracking,
        quiet: Boolean = false,
        helpers: Set<String> = emptySet()
    ): TickResult {
        if (!session.active) {
            return TickResult(session = session, effects = emptyList())
        }

        fun classify(pkg: String?, allowOnce: String?) =
            classifyPackage(pkg, preset, allowOnce, session.sessionAllowed, helpers)

        val windowStart = session.lastTickElapsedMs
        val windowEnd = now.elapsedMs
        // A break is never focus time, even when it ended somewhere inside this window.
        val creditFrom = max(windowStart, session.breakUntilElapsedMs)
        val watchedMs = windowEnd - creditFrom

        // The break ran out. A quiet tick leaves it for the next one to announce.
        val breakEnded = !quiet && session.breakUntilElapsedMs in 1L..windowEnd
        val breakOver = if (breakEnded && windowEnd - session.breakUntilElapsedMs <= BREAK_OVER_FRESH_MS) {
            PetEvent.BreakOver(session.leftMin)
        } else {
            null
        }
        val breakUntil = if (breakEnded) 0L else session.breakUntilElapsedMs
        val lastSwitch = changes.lastOrNull()?.atWallMs ?: session.lastSwitchWallMs

        // Screen off, a clock that ran backwards, or an unwatched gap longer than the idle pause
        // (deep sleep, the app was killed): we can't know what happened, so none of it counts.
        if (!screenInteractive || windowEnd < windowStart || watchedMs > settings.idlePauseSec * 1000L) {
            var paused = pauseForGap(session, now).copy(breakUntilElapsedMs = breakUntil)
            val latest = normalize(changes.lastOrNull()?.pkg)
            if (tracking && latest != null && latest != normalize(session.currentPkg)) {
                // "Allow once" stays only if the user is in that app now; anywhere else they may
                // have used it while we weren't watching.
                val allowOnce = session.allowOncePkg?.lowercase()?.takeIf { it == latest }
                paused = paused.copy(
                    currentPkg = latest,
                    currentAppLabel = foregroundLabel?.takeIf { it.isNotBlank() } ?: AppCatalog.labelFor(latest),
                    currentCategory = classify(latest, allowOnce),
                    allowOncePkg = allowOnce
                )
            }
            return TickResult(
                session = paused.copy(
                    unreadSinceElapsedMs = null,
                    lastSwitchWallMs = lastSwitch,
                    tracking = tracking,
                    allowOncePkg = paused.allowOncePkg.takeIf { tracking }
                ),
                effects = listOfNotNull(breakOver?.let { TickEffect.BreakOver(it) })
            )
        }

        // 1. Walk the window app by app: add up the on-task time and follow the detour. Both start
        // after a break, so opening a video during it doesn't use up the grace period.
        var pkg = normalize(session.currentPkg)
        // "Allow once" can be granted while another app is in front (the pet's button over pop_OUT,
        // where App Shield sent the user), so it waits for the user to open that app. It ends only
        // when they leave it, below.
        // Without Usage Access nobody would see them leave: it ends now, or the network shield
        // would leave that app out for the rest of the session.
        var allowOnce = session.allowOncePkg?.lowercase()?.takeIf { tracking }
        var offSince = session.offTaskSinceElapsedMs
        var detour = if (tracking) session.detour else Detour()
        // The time that counts, by the local day it was worked in.
        val worked = mutableListOf<Pair<String, Long>>()
        fun work(fromElapsedMs: Long, ms: Long) {
            if (ms > 0L) worked += FocusHistory.splitAcrossDays(now.wallMs - (windowEnd - fromElapsedMs), ms)
        }
        // The part of the window that was still the break.
        var timeline = Timeline.add(session.timeline, StretchKind.AWAY, min(creditFrom, windowEnd) - windowStart)

        if (!tracking) {
            work(creditFrom, watchedMs)
            timeline = Timeline.add(timeline, StretchKind.FOCUS, watchedMs)
        } else {
            val points: List<Pair<String?, Long>> = when {
                changes.isNotEmpty() -> changes.map { c ->
                    normalize(c.pkg) to windowEnd - (now.wallMs - c.atWallMs)
                }
                foregroundPkg != null -> listOf(normalize(foregroundPkg) to windowStart)
                else -> emptyList()
            }
            var segStart = windowStart
            fun spend(until: Long) {
                val category = classify(pkg, allowOnce)
                val from = max(segStart, creditFrom)
                val spentMs = max(0L, until - from)
                if (earnsCredit(category, preset)) work(from, spentMs)
                timeline = Timeline.add(timeline, stretchOf(category, preset), spentMs)
                detour = follow(detour, pkg, category, preset, spentMs)
            }
            for ((p, rawAt) in points) {
                if (p == null || p == pkg) continue
                val at = rawAt.coerceIn(segStart, windowEnd)
                spend(at)
                // Leaving the app that was allowed once ends that permission.
                if (allowOnce != null && pkg == allowOnce) allowOnce = null
                pkg = p
                segStart = at
                offSince = max(at, creditFrom)
                detour = detour.copy(shieldTries = 0, lastShieldElapsedMs = null)
            }
            spend(windowEnd)
        }

        // 2. Turn it into whole seconds, carrying the remainder to the next tick.
        val remainingSec = max(0, session.durationSec - session.focusedSec)
        val totalMs = session.focusCarryMs + worked.sumOf { it.second }
        val addedByDay = wholeSeconds(worked, session.focusCarryMs, remainingSec)
        val creditSec = addedByDay.values.sum()
        val carryMs = if (creditSec < remainingSec) (totalMs - creditSec * 1000L).toInt() else 0
        val newFocusedSec = session.focusedSec + creditSec

        val category = if (tracking) classify(pkg, allowOnce) else session.currentCategory
        val label = foregroundLabel?.takeIf { it.isNotBlank() }
            ?: session.currentAppLabel.takeIf { pkg == normalize(session.currentPkg) }
            ?: pkg?.let { AppCatalog.labelFor(it) }
            ?: "pop_OUT"
        val nowEl = now.elapsedMs
        // The user hears that the break is over now, so the grace period starts now.
        if (breakOver != null) {
            detour = Detour()
            offSince = nowEl
        }
        val openedAt = if (isOffTask(category)) (offSince ?: max(windowStart, creditFrom)) else null

        val base = session.copy(
            focusedSec = newFocusedSec,
            focusCarryMs = carryMs,
            focusedByDay = addedByDay.entries.fold(session.focusedByDay) { days, (day, sec) ->
                days + (day to (days[day] ?: 0) + sec)
            },
            untrackedSec = session.untrackedSec + if (tracking) 0 else creditSec,
            lastTickElapsedMs = windowEnd,
            lastTickWallMs = now.wallMs,
            unreadSinceElapsedMs = null,
            lastSwitchWallMs = lastSwitch,
            tracking = tracking,
            allowOncePkg = allowOnce,
            currentPkg = pkg,
            currentAppLabel = label,
            currentCategory = category,
            breakUntilElapsedMs = breakUntil,
            offTaskSinceElapsedMs = openedAt,
            detour = detour,
            timeline = timeline
        )
        val effects = mutableListOf<TickEffect>()

        // 3. Goal reached: completion wins over everything else.
        if (newFocusedSec >= session.durationSec) {
            val summary = summaryOf(base, now, reachedGoal = true)
            effects += TickEffect.SessionCompleted(summary)
            val completedSession = base.copy(
                active = false,
                allowOncePkg = null,
                offTaskSinceElapsedMs = null,
                detour = Detour(),
                lastMilestone = 100,
                breakUntilElapsedMs = 0L,
                completed = true,
                completedSummary = summary
            )
            return TickResult(session = completedSession, effects = effects, addedByDay = addedByDay)
        }

        val pct = if (session.durationSec > 0) (newFocusedSec * 100) / session.durationSec else 0
        val milestoneTarget = when {
            pct >= 75 && session.lastMilestone < 75 -> 75
            pct >= 50 && session.lastMilestone < 50 -> 50
            pct >= 25 && session.lastMilestone < 25 -> 25
            else -> session.lastMilestone
        }

        // 4. On a break: no nudges, no blocks. A pause that looks forgotten gets one question.
        if (session.isOnBreak(nowEl)) {
            val pausedMs = nowEl - session.pausedSinceElapsedMs
            val remind = !quiet && session.isPaused && !session.pauseReminded && pausedMs >= PAUSE_REMINDER_MS
            if (remind) effects += TickEffect.Say(PetEvent.PauseReminder((pausedMs / 60_000L).toInt()))
            val next = base.copy(offTaskSinceElapsedMs = null, detour = Detour(), pauseReminded = session.pauseReminded || remind)
            return TickResult(session = next, effects = effects, addedByDay = addedByDay)
        }

        // 5. Blocked app enforcement (SOFT_APP or STRICT_SHIELD). One visit is one block in the
        // stats, however many tries it takes, and the tries stop: without the overlay permission
        // pop_OUT can't come to the front, and a notice every few seconds wouldn't change that.
        if (tracking && category == AppCategory.BLOCKED && pkg != null) {
            val lastTry = detour.lastShieldElapsedMs
            val throttled = lastTry != null && nowEl - lastTry < SHIELD_THROTTLE_MS
            if (quiet || throttled || detour.shieldTries >= MAX_NUDGES) {
                return TickResult(base, withBreakOver(effects, breakOver), addedByDay)
            }
            val newVisit = detour.shieldTries == 0
            if (newVisit) effects += TickEffect.RecordBlock
            // Right after a break the person needs both facts, and there is room for one bubble.
            effects += TickEffect.EnforceAppShield(pkg, label, PetEvent.Blocked(label, pkg, breakJustEnded = breakOver != null))
            val next = base.copy(
                blockedCount = session.blockedCount + if (newVisit) 1 else 0,
                // The user is about to be sent to pop_OUT; that isn't coming back by choice.
                detour = detour.copy(shieldTries = detour.shieldTries + 1, lastShieldElapsedMs = nowEl, welcomeDue = false)
            )
            return TickResult(session = next, effects = effects, addedByDay = addedByDay)
        }

        // 6. Off task -> grace delay + repeat nudges, shared by the whole detour
        if (tracking && isOffTask(category) && pkg != null) {
            var distractCount = session.distractCount
            var visits = session.visits
            val untilNudge = msUntilNudge(detour, nowEl, openedAt ?: nowEl, settings, nowEl)
            if (!quiet && untilNudge != null && untilNudge <= 0L) {
                effects += TickEffect.Say(
                    PetEvent.Astray(
                        target = label,
                        pkg = pkg,
                        asks = settings.tone == Tone.SOFT || (detour.nudges == 0 && !detour.listed),
                        reminders = detour.nudges,
                        visits = (visits[pkg] ?: 0) + if (detour.counted) 0 else 1,
                        focusedMin = newFocusedSec / 60,
                        awaySec = (detour.driftMs / 1_000L).toInt()
                    )
                )
                // Only what the pet asked about gets its name in the diary, once a visit.
                if (!detour.asked) effects += TickEffect.RecordDistraction(label)
                detour = detour.copy(nudges = detour.nudges + 1, lastNudgeElapsedMs = nowEl, welcomeDue = true, asked = true)
            }
            // Once the grace period is used up, each distraction the user opens counts once.
            if (!quiet && !detour.counted && detour.driftMs >= graceMs(detour, settings)) {
                distractCount += 1
                visits = visits + (pkg to (visits[pkg] ?: 0) + 1)
                detour = detour.copy(counted = true)
            }
            val next = base.copy(distractCount = distractCount, visits = visits, detour = detour)
            return TickResult(session = next, effects = withBreakOver(effects, breakOver), addedByDay = addedByDay)
        }

        // 7. On task, or stopped on the home screen or a system screen: no nudge either way. The pet
        // welcomes the user back once per nudge, and only when they really are back. A milestone
        // reached meanwhile waits for that too, and the pet says one thing at a time.
        val working = !tracking || isRealWork(pkg, category, preset)
        val leftMin = (session.durationSec - newFocusedSec + 59) / 60
        var lastMilestone = session.lastMilestone
        if (!quiet && working && detour.welcomeDue) {
            effects += TickEffect.Say(PetEvent.Back(leftMin))
            detour = detour.copy(welcomeDue = false)
        } else if (!quiet && working && breakOver == null && milestoneTarget > lastMilestone) {
            effects += TickEffect.Say(PetEvent.Milestone(milestoneTarget, leftMin))
            lastMilestone = milestoneTarget
        }

        val next = base.copy(detour = detour, lastMilestone = lastMilestone)
        return TickResult(session = next, effects = withBreakOver(effects, breakOver), addedByDay = addedByDay)
    }

    /**
     * The whole seconds in [worked] after the [carryMs] of the last check, at most [limit]. One
     * that is under way at midnight goes to the day it is completed in.
     */
    private fun wholeSeconds(worked: List<Pair<String, Long>>, carryMs: Int, limit: Int): Map<String, Int> {
        val byDay = LinkedHashMap<String, Int>()
        var ms = carryMs.toLong()
        var given = 0
        for ((day, part) in worked) {
            ms += part
            val upTo = min((ms / 1000L).toInt(), limit)
            if (upTo > given) byDay[day] = (byDay[day] ?: 0) + upTo - given
            given = max(given, upTo)
        }
        return byDay
    }

    private fun stretchOf(category: AppCategory, preset: Preset): StretchKind = when {
        earnsCredit(category, preset) -> StretchKind.FOCUS
        isOffTask(category) -> StretchKind.OFF
        else -> StretchKind.AWAY
    }

    private fun withBreakOver(effects: List<TickEffect>, breakOver: PetEvent.BreakOver?): List<TickEffect> =
        if (breakOver == null) effects else effects + TickEffect.BreakOver(breakOver)

    private fun summaryOf(
        session: FocusSession,
        now: TimePoint,
        reachedGoal: Boolean
    ) = SessionSummary(
        task = session.task,
        presetId = session.presetId,
        focusedSec = session.focusedByDay.values.sum(),
        goalSec = session.durationSec,
        distractCount = session.distractCount,
        blockedCount = session.blockedCount,
        completedAtMs = now.wallMs,
        reachedGoal = reachedGoal,
        untrackedSec = session.untrackedSec,
        taskId = session.taskId,
        timeline = session.timeline,
        answer = if (reachedGoal) FinishAnswer.PENDING else FinishAnswer.NONE
    )

    /**
     * How long the session service may sleep before the next check (monotonic milliseconds).
     * It wakes exactly at break ends, nudge deadlines, milestones, the goal and the moment the
     * "N min left" text changes; otherwise it waits a few seconds between app checks. Accuracy
     * doesn't depend on this, because each tick credits the window app by app.
     *
     * While the phone is [locked] nothing counts and nothing is asked, however due it is: that waits
     * for the unlock, which Android tells. Only the end of a break is worth waking for.
     */
    fun nextWakeDelayMs(
        session: FocusSession,
        preset: Preset,
        settings: Settings,
        nowElapsedMs: Long,
        locked: Boolean = false
    ): Long {
        if (!session.active) return 0L

        // During a timed break, sleep straight until the break ends (breaks are never credited).
        if (session.isPaused) {
            if (session.pauseReminded) return NO_DEADLINE
            if (locked) return LOCKED_CHECK_MS
            return max(1_000L, session.pausedSinceElapsedMs + PAUSE_REMINDER_MS - nowElapsedMs)
        }
        if (session.isOnBreak(nowElapsedMs)) {
            return max(1_000L, session.breakUntilElapsedMs - nowElapsedMs)
        }
        if (locked) return LOCKED_CHECK_MS

        // A window longer than the idle pause counts as a gap and earns nothing, so while time is
        // being counted never sleep anywhere near that long.
        val maxWatchedMs = max(1_000L, settings.idlePauseSec * 1_000L / 2)
        return min(countingWakeDelayMs(session, preset, settings, nowElapsedMs), maxWatchedMs)
    }

    private fun countingWakeDelayMs(
        session: FocusSession,
        preset: Preset,
        settings: Settings,
        nowElapsedMs: Long
    ): Long {

        val remainingSec = max(0, session.durationSec - session.focusedSec)
        val remainingGoalMs = max(1_000L, remainingSec * 1_000L - session.focusCarryMs)
        val nextMilestonePct = when {
            session.lastMilestone < 25 -> 25
            session.lastMilestone < 50 -> 50
            session.lastMilestone < 75 -> 75
            else -> 100
        }
        val milestoneTargetSec = ((session.durationSec * nextMilestonePct) + 99) / 100
        // One that was already reached is said at the next check, whenever that is.
        val milestoneDelayMs = ((milestoneTargetSec - session.focusedSec) * 1_000L - session.focusCarryMs)
            .takeIf { it > 0L }?.coerceAtLeast(1_000L) ?: Long.MAX_VALUE
        // The notification shows whole minutes left; wake when that number changes.
        val minuteChangeMs = max(1_000L, (((remainingSec - 1) % 60) + 1) * 1_000L - session.focusCarryMs)
        val deadlineMs = min(min(remainingGoalMs, milestoneDelayMs), minuteChangeMs)

        // Timer only: there are no apps to watch, so only the deadlines matter.
        if (!session.tracking) return deadlineMs

        if (session.currentCategory == AppCategory.DISTRACT || session.currentCategory == AppCategory.UNLISTED) {
            val offSince = session.offTaskSinceElapsedMs ?: nowElapsedMs
            val untilNudge = msUntilNudge(session.detour, session.lastTickElapsedMs, offSince, settings, nowElapsedMs)
            // Time doesn't move while off task, so the minute/goal deadlines don't apply.
            return min(max(500L, untilNudge ?: OFF_TASK_CHECK_MS), OFF_TASK_CHECK_MS)
        }
        if (session.currentCategory == AppCategory.BLOCKED) return OFF_TASK_CHECK_MS

        val appCheckMs = when (preset.blockMode) {
            BlockMode.GENTLE -> GENTLE_CHECK_MS
            BlockMode.SOFT_APP, BlockMode.STRICT_SHIELD -> SHIELD_CHECK_MS
        }
        // Stopped on the home screen or a system screen: no time moves, so only watch for the next switch.
        if (!earnsCredit(session.currentCategory, preset)) return appCheckMs
        return min(deadlineMs, appCheckMs)
    }
}
