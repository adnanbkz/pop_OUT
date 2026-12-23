package io.github.adnanbkz.popout.core

import io.github.adnanbkz.popout.model.AppCategory
import io.github.adnanbkz.popout.model.BlockMode
import io.github.adnanbkz.popout.model.DailyStat
import io.github.adnanbkz.popout.model.Detour
import io.github.adnanbkz.popout.model.FocusSession
import io.github.adnanbkz.popout.model.OverlayMessage
import io.github.adnanbkz.popout.model.PersistedState
import io.github.adnanbkz.popout.model.Preset
import io.github.adnanbkz.popout.model.SessionSummary
import io.github.adnanbkz.popout.model.Settings
import java.time.Instant
import java.time.LocalDate
import java.time.ZoneId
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
    data class ShowOverlay(val message: OverlayMessage) : TickEffect
    data class EnforceAppShield(
        val packageName: String,
        val appLabel: String,
        val message: OverlayMessage
    ) : TickEffect

    data class SessionCompleted(
        val summary: SessionSummary,
        val message: OverlayMessage
    ) : TickEffect

    /** The break ran out by itself (not said when the user ends it). */
    data class BreakOver(val message: OverlayMessage) : TickEffect

    data class RecordDistraction(val appLabel: String) : TickEffect
    data object RecordBlock : TickEffect
    data object ClearOverlay : TickEffect
}

data class TickResult(
    val session: FocusSession,
    val effects: List<TickEffect>,
    val addedFocusedSec: Int
)

/** One day of the chart. The weekday name is formatted by the UI, in the app's language. */
data class DayBarPoint(
    val dateKey: String,
    val date: LocalDate,
    val focusedSec: Int,
    val sessions: Int
)

data class InsightsSummary(
    val todayFocusedSec: Int,
    val todaySessions: Int,
    val streakDays: Int,
    val weekFocusedSec: Int,
    val weekBlocks: Int,
    val bars: List<DayBarPoint>,
    val topDistractions: List<Pair<String, Int>>,
    /** The day with the most focus in the kept history (at least a minute), or null. */
    val bestDay: DayBarPoint? = null,
    /** How many of the last 7 days had at least a minute of focus. */
    val activeDaysThisWeek: Int = 0
)

object FocusEngine {

    /** How often to look at the foreground app while on task. Shield modes react faster. */
    const val GENTLE_CHECK_MS = 10_000L
    const val SHIELD_CHECK_MS = 5_000L
    /** While off task (or on a blocked app) check often enough to notice the user coming back. */
    const val OFF_TASK_CHECK_MS = 5_000L

    // The same rules as the Windows app (windows/src/shared/engine.ts).
    /** Real work needed to end a detour. Less than this is a peek between two distractions. */
    const val BACK_ON_TRACK_MS = 20_000L
    /** After this many unanswered nudges the pet waits quietly: nobody is there, or it isn't helping. */
    const val MAX_NUDGES = 3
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
        tracking: Boolean = true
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
        val summary = summaryOf(session, session.focusedSec, now, session.focusedSec >= session.durationSec)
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
        petName: String,
        now: TimePoint,
        changes: List<ForegroundChange> = emptyList(),
        tracking: Boolean = session.tracking,
        screenInteractive: Boolean = true
    ): TickResult {
        if (!session.active) return TickResult(session, emptyList(), 0)
        val banked = evaluateTick(
            session, preset, settings, petName, null, null, screenInteractive, now,
            changes = changes, tracking = tracking, quiet = true
        )
        if (!banked.session.active) return banked
        return TickResult(stopSessionEarly(banked.session, now), banked.effects, banked.addedFocusedSec)
    }

    /** Starts a break on a session whose time was just banked (see [beginBreak]). */
    fun startBreak(session: FocusSession, now: TimePoint, breakMinutes: Int = 5): FocusSession =
        session.copy(
            breakUntilElapsedMs = now.elapsedMs + breakMinutes * 60_000L,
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
        petName: String,
        now: TimePoint,
        changes: List<ForegroundChange> = emptyList(),
        tracking: Boolean = session.tracking,
        breakMinutes: Int = 5
    ): TickResult {
        if (!session.active) return TickResult(session, emptyList(), 0)
        val banked = evaluateTick(
            session, preset, settings, petName, null, null, true, now,
            changes = changes, tracking = tracking, quiet = true
        )
        if (!banked.session.active) return banked
        return TickResult(startBreak(banked.session, now, breakMinutes), banked.effects, banked.addedFocusedSec)
    }

    /** Ends a break early. The break itself is never focus time. */
    fun endBreak(session: FocusSession, now: TimePoint): FocusSession =
        session.copy(
            breakUntilElapsedMs = 0L,
            lastTickElapsedMs = max(session.lastTickElapsedMs, now.elapsedMs),
            lastTickWallMs = now.wallMs,
            focusCarryMs = 0
        )

    /** Lets [packageName] count as allowed until the user has opened it and then left it. */
    fun allowOnce(session: FocusSession, packageName: String): FocusSession =
        session.copy(
            allowOncePkg = packageName.lowercase(),
            offTaskSinceElapsedMs = null,
            detour = Detour()
        )

    /**
     * The screen was off (or we otherwise couldn't watch): start counting again from [now] without
     * crediting the time in between. A real absence also ends the detour; switching the screen off
     * and on doesn't, or it would be a way to dodge the nudges.
     */
    fun pauseForGap(session: FocusSession, now: TimePoint): FocusSession =
        if (!session.active) session else session.copy(
            lastTickElapsedMs = now.elapsedMs,
            lastTickWallMs = now.wallMs,
            focusCarryMs = 0,
            offTaskSinceElapsedMs = null,
            detour = if (now.elapsedMs - session.lastTickElapsedMs in 0L until AWAY_MS) session.detour else Detour()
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
     * the idle pause are never credited). After a reboot the monotonic clock restarted, so the time
     * the phone was off is never credited and a running break keeps its real end time.
     */
    fun restoreSession(saved: FocusSession, now: TimePoint, sameBoot: Boolean): FocusSession {
        if (!saved.active || sameBoot) return saved
        val wallGap = max(0L, now.wallMs - saved.lastTickWallMs)
        val shift = now.elapsedMs - (saved.lastTickElapsedMs + wallGap)
        val breakUntil = if (saved.breakUntilElapsedMs > 0L) saved.breakUntilElapsedMs + shift else 0L
        return saved.copy(
            lastTickElapsedMs = now.elapsedMs,
            lastTickWallMs = now.wallMs,
            focusCarryMs = 0,
            breakUntilElapsedMs = if (breakUntil > now.elapsedMs) breakUntil else 0L,
            offTaskSinceElapsedMs = null,
            detour = Detour()
        )
    }

    fun classifyPackage(
        packageName: String?,
        preset: Preset,
        allowOncePkg: String?
    ): AppCategory {
        val pkg = packageName?.trim()?.lowercase()
        if (pkg.isNullOrEmpty() || pkg == ShieldValidator.SELF_PACKAGE) return AppCategory.SELF
        if (allowOncePkg != null && pkg == allowOncePkg.lowercase()) return AppCategory.ALLOW
        if (ShieldValidator.isProtectedPackage(pkg)) return AppCategory.NEUTRAL

        val inBlocked = matchesAny(pkg, preset.blockApps)
        if (inBlocked && preset.blockMode != BlockMode.GENTLE) return AppCategory.BLOCKED
        if (matchesAny(pkg, preset.allowApps)) return AppCategory.ALLOW
        if (inBlocked || matchesAny(pkg, preset.distractApps)) return AppCategory.DISTRACT
        return AppCategory.NEUTRAL
    }

    /**
     * Whether time on an app of [category] moves the timer. Allowed apps and pop_OUT always do.
     * An app that isn't in the profile (NEUTRAL, which includes the launcher, system screens,
     * calls and keyboards) only counts when the profile opts in with [Preset.countOtherApps];
     * otherwise it pauses the timer, without a nudge. Distractions and blocked apps never count.
     */
    fun earnsCredit(category: AppCategory, preset: Preset): Boolean = when (category) {
        AppCategory.SELF, AppCategory.ALLOW -> true
        AppCategory.NEUTRAL -> preset.countOtherApps
        AppCategory.DISTRACT, AppCategory.BLOCKED -> false
    }

    /**
     * Whether the user is really back on task in [pkg]. The home screen and system screens never
     * count, not even in a profile where other apps do: passing through them isn't work.
     */
    private fun isRealWork(pkg: String?, category: AppCategory, preset: Preset): Boolean = when (category) {
        AppCategory.SELF, AppCategory.ALLOW -> true
        AppCategory.NEUTRAL -> preset.countOtherApps && !ShieldValidator.isProtectedPackage(pkg)
        AppCategory.DISTRACT, AppCategory.BLOCKED -> false
    }

    private fun isOffTask(category: AppCategory): Boolean =
        category == AppCategory.DISTRACT || category == AppCategory.BLOCKED

    /** Adds [spentMs] with [pkg] in front to the detour. */
    private fun follow(detour: Detour, pkg: String?, category: AppCategory, preset: Preset, spentMs: Long): Detour = when {
        isOffTask(category) -> detour.copy(
            driftMs = detour.driftMs + spentMs,
            workMs = 0L,
            pkg = pkg,
            counted = detour.counted && detour.pkg == pkg
        )
        isRealWork(pkg, category, preset) -> {
            val workMs = detour.workMs + spentMs
            if (workMs >= BACK_ON_TRACK_MS) Detour(welcomeDue = detour.welcomeDue)
            else detour.copy(workMs = workMs, pkg = null, counted = false)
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
        if (detour.nudges >= MAX_NUDGES) return null
        val lastNudge = detour.lastNudgeElapsedMs
            ?: return graceMs(settings) - detour.driftMs - max(0L, nowElapsedMs - countedUntil)
        val repeatMs = max(10, settings.repeatSec) * 1_000L
        return max(lastNudge + repeatMs, offSince + HOP_SETTLE_MS) - nowElapsedMs
    }

    private fun graceMs(settings: Settings): Long = max(1, settings.graceSec) * 1_000L

    /**
     * A profile entry matches whole parts of a package name, so "com.google.android.apps.docs"
     * covers "com.google.android.apps.docs.editors.sheets" and "youtube" covers
     * "com.google.android.youtube", but "docs" no longer matches "com.example.googledocs".
     */
    internal fun matchesPackage(pkg: String, token: String): Boolean =
        pkg == token || pkg.startsWith("$token.") || pkg.endsWith(".$token") || pkg.contains(".$token.")

    /** Whether the profile entry [entry] covers the app [packageName]. */
    internal fun covers(entry: String, packageName: String): Boolean {
        val token = packageToken(entry)
        return token.isNotEmpty() && matchesPackage(packageName.trim().lowercase(), token)
    }

    private fun matchesAny(pkg: String, patterns: List<String>): Boolean = patterns.any { covers(it, pkg) }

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
     * often doesn't make the timer less accurate. Without [changes], [foregroundPkg] is taken as the
     * app in front for the whole window.
     *
     * [tracking] false means pop_OUT can't see apps (no Usage Access): every screen-on second counts
     * and is remembered as unverified. [quiet] banks time without nudging (used right before a stop
     * or a break).
     */
    fun evaluateTick(
        session: FocusSession,
        preset: Preset,
        settings: Settings,
        petName: String,
        foregroundPkg: String?,
        foregroundLabel: String?,
        screenInteractive: Boolean,
        now: TimePoint,
        changes: List<ForegroundChange> = emptyList(),
        tracking: Boolean = session.tracking,
        quiet: Boolean = false
    ): TickResult {
        if (!session.active) {
            return TickResult(session = session, effects = emptyList(), addedFocusedSec = 0)
        }

        val windowStart = session.lastTickElapsedMs
        val windowEnd = now.elapsedMs
        // A break is never focus time, even when it ended somewhere inside this window.
        val creditFrom = max(windowStart, session.breakUntilElapsedMs)
        val watchedMs = windowEnd - creditFrom

        // The break ran out. A quiet tick leaves it for the next one to announce.
        val breakEnded = !quiet && session.breakUntilElapsedMs in 1L..windowEnd
        val breakOver = if (breakEnded && windowEnd - session.breakUntilElapsedMs <= BREAK_OVER_FRESH_MS) {
            breakOverMessage(session, settings, petName, now)
        } else {
            null
        }
        val breakUntil = if (breakEnded) 0L else session.breakUntilElapsedMs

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
                    currentCategory = classifyPackage(latest, preset, allowOnce),
                    allowOncePkg = allowOnce
                )
            }
            return TickResult(
                session = paused.copy(
                    tracking = tracking,
                    allowOncePkg = paused.allowOncePkg.takeIf { tracking }
                ),
                effects = listOfNotNull(breakOver?.let { TickEffect.BreakOver(it) }),
                addedFocusedSec = 0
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
        var onTaskMs = 0L

        if (!tracking) {
            onTaskMs = max(0L, watchedMs)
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
                val category = classifyPackage(pkg, preset, allowOnce)
                val spentMs = max(0L, until - max(segStart, creditFrom))
                if (earnsCredit(category, preset)) onTaskMs += spentMs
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
        val totalMs = session.focusCarryMs + onTaskMs
        val creditSec = min((totalMs / 1000L).toInt(), remainingSec)
        val carryMs = if (creditSec < remainingSec) (totalMs - creditSec * 1000L).toInt() else 0
        val newFocusedSec = session.focusedSec + creditSec

        val category = if (tracking) classifyPackage(pkg, preset, allowOnce) else session.currentCategory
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
            untrackedSec = session.untrackedSec + if (tracking) 0 else creditSec,
            lastTickElapsedMs = windowEnd,
            lastTickWallMs = now.wallMs,
            tracking = tracking,
            allowOncePkg = allowOnce,
            currentPkg = pkg,
            currentAppLabel = label,
            currentCategory = category,
            breakUntilElapsedMs = breakUntil,
            offTaskSinceElapsedMs = openedAt,
            detour = detour
        )
        val effects = mutableListOf<TickEffect>()

        // 3. Goal reached: completion wins over everything else.
        if (newFocusedSec >= session.durationSec) {
            val summary = summaryOf(base, newFocusedSec, now, reachedGoal = true)
            val doneLine = CompanionBrain.react(
                lang = settings.lang,
                kind = CompanionBrain.EventKind.DONE,
                task = session.task,
                mins = max(1, newFocusedSec / 60),
                pct = 100,
                pet = petName,
                variantSeed = (now.wallMs / 1000L).toInt()
            )
            val doneMsg = OverlayMessage(
                mood = doneLine.mood,
                title = doneLine.title,
                body = doneLine.body,
                showActions = false,
                createdAtMs = now.wallMs
            )
            effects += TickEffect.SessionCompleted(summary, doneMsg)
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
            return TickResult(session = completedSession, effects = effects, addedFocusedSec = creditSec)
        }

        val pct = if (session.durationSec > 0) (newFocusedSec * 100) / session.durationSec else 0
        val milestoneTarget = when {
            pct >= 75 && session.lastMilestone < 75 -> 75
            pct >= 50 && session.lastMilestone < 50 -> 50
            pct >= 25 && session.lastMilestone < 25 -> 25
            else -> session.lastMilestone
        }

        // 4. On a break: no nudges, no blocks.
        if (session.isOnBreak(nowEl)) {
            val next = base.copy(offTaskSinceElapsedMs = null, detour = Detour(), lastMilestone = milestoneTarget)
            return TickResult(session = next, effects = emptyList(), addedFocusedSec = creditSec)
        }

        // 5. Blocked app enforcement (SOFT_APP or STRICT_SHIELD). One visit is one block in the
        // stats, however many tries it takes, and the tries stop: without the overlay permission
        // pop_OUT can't come to the front, and a notice every few seconds wouldn't change that.
        if (tracking && category == AppCategory.BLOCKED && pkg != null) {
            val lastTry = detour.lastShieldElapsedMs
            val throttled = lastTry != null && nowEl - lastTry < SHIELD_THROTTLE_MS
            if (quiet || throttled || detour.shieldTries >= MAX_NUDGES) {
                return TickResult(base.copy(lastMilestone = milestoneTarget), withBreakOver(effects, breakOver), creditSec)
            }
            val line = CompanionBrain.react(
                lang = settings.lang,
                kind = CompanionBrain.EventKind.BLOCKED,
                app = label,
                task = session.task,
                pet = petName,
                variantSeed = session.blockedCount
            )
            val msg = OverlayMessage(
                mood = line.mood,
                // Right after a break the user needs both facts, and there is room for one bubble.
                title = breakOver?.title ?: line.title,
                body = line.body,
                pkg = pkg,
                showActions = true,
                createdAtMs = now.wallMs
            )
            val newVisit = detour.shieldTries == 0
            if (newVisit) effects += TickEffect.RecordBlock
            effects += TickEffect.EnforceAppShield(packageName = pkg, appLabel = label, message = msg)
            val next = base.copy(
                blockedCount = session.blockedCount + if (newVisit) 1 else 0,
                // The user is about to be sent to pop_OUT; that isn't coming back by choice.
                detour = detour.copy(shieldTries = detour.shieldTries + 1, lastShieldElapsedMs = nowEl, welcomeDue = false),
                lastMilestone = milestoneTarget
            )
            return TickResult(session = next, effects = effects, addedFocusedSec = creditSec)
        }

        // 6. Distracting app -> grace delay + repeat nudges, shared by the whole detour
        if (tracking && category == AppCategory.DISTRACT && pkg != null) {
            var distractCount = session.distractCount
            val untilNudge = msUntilNudge(detour, nowEl, openedAt ?: nowEl, settings, nowEl)
            if (!quiet && untilNudge != null && untilNudge <= 0L) {
                val kind = when (detour.nudges) {
                    0 -> CompanionBrain.EventKind.GENTLE
                    1 -> CompanionBrain.EventKind.FIRM
                    else -> CompanionBrain.EventKind.REPEAT
                }
                val line = CompanionBrain.react(
                    lang = settings.lang,
                    kind = kind,
                    app = label,
                    task = session.task,
                    pet = petName,
                    variantSeed = distractCount + detour.nudges
                )
                effects += TickEffect.ShowOverlay(
                    OverlayMessage(
                        mood = line.mood,
                        title = line.title,
                        body = line.body,
                        pkg = pkg,
                        showActions = true,
                        createdAtMs = now.wallMs
                    )
                )
                detour = detour.copy(nudges = detour.nudges + 1, lastNudgeElapsedMs = nowEl, welcomeDue = true)
            }
            // Once the grace period is used up, each distraction the user opens counts once.
            if (!quiet && !detour.counted && detour.driftMs >= graceMs(settings)) {
                distractCount += 1
                effects += TickEffect.RecordDistraction(label)
                detour = detour.copy(counted = true)
            }
            val next = base.copy(distractCount = distractCount, detour = detour, lastMilestone = milestoneTarget)
            return TickResult(session = next, effects = withBreakOver(effects, breakOver), addedFocusedSec = creditSec)
        }

        // 7. On task, or paused on an app outside the profile (NEUTRAL): no nudge either way. The
        // pet welcomes the user back once per nudge, and only when they really are back.
        if (!quiet && tracking && detour.welcomeDue && isRealWork(pkg, category, preset)) {
            val backLine = CompanionBrain.react(
                lang = settings.lang,
                kind = CompanionBrain.EventKind.BACK,
                task = session.task,
                mins = max(1, newFocusedSec / 60),
                pet = petName,
                variantSeed = session.distractCount
            )
            effects += TickEffect.ShowOverlay(
                OverlayMessage(
                    mood = backLine.mood,
                    title = backLine.title,
                    body = backLine.body,
                    showActions = false,
                    createdAtMs = now.wallMs
                )
            )
            detour = detour.copy(welcomeDue = false)
        }

        if (!quiet && milestoneTarget > session.lastMilestone) {
            val line = CompanionBrain.react(
                lang = settings.lang,
                kind = CompanionBrain.EventKind.MILESTONE,
                task = session.task,
                mins = max(1, newFocusedSec / 60),
                pct = milestoneTarget,
                pet = petName,
                variantSeed = milestoneTarget
            )
            effects += TickEffect.ShowOverlay(
                OverlayMessage(
                    mood = line.mood,
                    title = line.title,
                    body = line.body,
                    showActions = false,
                    createdAtMs = now.wallMs
                )
            )
        }

        val next = base.copy(detour = detour, lastMilestone = milestoneTarget)
        return TickResult(session = next, effects = withBreakOver(effects, breakOver), addedFocusedSec = creditSec)
    }

    private fun withBreakOver(effects: List<TickEffect>, breakOver: OverlayMessage?): List<TickEffect> =
        if (breakOver == null) effects else effects + TickEffect.BreakOver(breakOver)

    private fun breakOverMessage(session: FocusSession, settings: Settings, petName: String, now: TimePoint): OverlayMessage {
        val line = CompanionBrain.react(
            lang = settings.lang,
            kind = CompanionBrain.EventKind.BREAK_OVER,
            task = session.task,
            mins = max(1, (session.durationSec - session.focusedSec + 59) / 60),
            pet = petName,
            variantSeed = session.focusedSec
        )
        return OverlayMessage(
            mood = line.mood,
            title = line.title,
            body = line.body,
            showActions = false,
            createdAtMs = now.wallMs
        )
    }

    private fun summaryOf(
        session: FocusSession,
        focusedSec: Int,
        now: TimePoint,
        reachedGoal: Boolean
    ) = SessionSummary(
        task = session.task,
        presetId = session.presetId,
        focusedSec = focusedSec,
        goalSec = session.durationSec,
        distractCount = session.distractCount,
        blockedCount = session.blockedCount,
        completedAtMs = now.wallMs,
        reachedGoal = reachedGoal,
        untrackedSec = session.untrackedSec
    )

    /**
     * How long the session service may sleep before the next check (monotonic milliseconds).
     * It wakes exactly at break ends, nudge deadlines, milestones, the goal and the moment the
     * "N min left" text changes; otherwise it waits a few seconds between app checks. Accuracy
     * doesn't depend on this, because each tick credits the window app by app.
     */
    fun nextWakeDelayMs(
        session: FocusSession,
        preset: Preset,
        settings: Settings,
        nowElapsedMs: Long
    ): Long {
        if (!session.active) return 0L

        // During a timed break, sleep straight until the break ends (breaks are never credited).
        if (session.isOnBreak(nowElapsedMs)) {
            return max(1_000L, session.breakUntilElapsedMs - nowElapsedMs)
        }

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
        val milestoneDelayMs = max(1_000L, (milestoneTargetSec - session.focusedSec) * 1_000L - session.focusCarryMs)
        // The notification shows whole minutes left; wake when that number changes.
        val minuteChangeMs = max(1_000L, (((remainingSec - 1) % 60) + 1) * 1_000L - session.focusCarryMs)
        val deadlineMs = min(min(remainingGoalMs, milestoneDelayMs), minuteChangeMs)

        // Timer only: there are no apps to watch, so only the deadlines matter.
        if (!session.tracking) return deadlineMs

        if (session.currentCategory == AppCategory.DISTRACT) {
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
        // Paused on an app outside the profile: no time moves, so only watch for the next switch.
        if (!earnsCredit(session.currentCategory, preset)) return appCheckMs
        return min(deadlineMs, appCheckMs)
    }

    fun dateKeyFor(nowMs: Long, zoneId: ZoneId = ZoneId.systemDefault()): String =
        Instant.ofEpochMilli(nowMs).atZone(zoneId).toLocalDate().toString()

    /** Days of focus history kept on the phone, today included. Older days are deleted. */
    const val HISTORY_DAYS = 90

    /**
     * Drops days older than [HISTORY_DAYS] (and unreadable keys). The history includes which
     * distracting apps were opened each day, so it shouldn't grow forever. Returns the same map
     * when nothing is dropped, so callers can tell whether to save.
     */
    fun pruneStats(stats: Map<String, DailyStat>, today: LocalDate): Map<String, DailyStat> {
        val oldest = today.minusDays((HISTORY_DAYS - 1).toLong())
        val kept = stats.filterKeys { key ->
            val date = runCatching { LocalDate.parse(key) }.getOrNull()
            date != null && !date.isBefore(oldest)
        }
        return if (kept.size == stats.size) stats else kept
    }

    /** "Delete focus history": daily totals, streak, distractions and the last summary go; the rest stays. */
    fun withoutHistory(state: PersistedState): PersistedState =
        state.copy(stats = emptyMap(), lastSessionSummary = null)

    fun addFocusToStats(
        stats: Map<String, DailyStat>,
        dateKey: String,
        addedSec: Int
    ): Map<String, DailyStat> {
        if (addedSec <= 0) return stats
        val cur = stats[dateKey] ?: DailyStat(dateKey = dateKey)
        return stats + (dateKey to cur.copy(focusedSec = cur.focusedSec + addedSec))
    }

    fun recordSessionCompleted(
        stats: Map<String, DailyStat>,
        dateKey: String
    ): Map<String, DailyStat> {
        val cur = stats[dateKey] ?: DailyStat(dateKey = dateKey)
        return stats + (dateKey to cur.copy(sessionsCompleted = cur.sessionsCompleted + 1))
    }

    fun recordDistraction(
        stats: Map<String, DailyStat>,
        dateKey: String,
        appLabel: String
    ): Map<String, DailyStat> {
        val cur = stats[dateKey] ?: DailyStat(dateKey = dateKey)
        val count = (cur.distractions[appLabel] ?: 0) + 1
        return stats + (dateKey to cur.copy(distractions = cur.distractions + (appLabel to count)))
    }

    fun recordBlock(
        stats: Map<String, DailyStat>,
        dateKey: String
    ): Map<String, DailyStat> {
        val cur = stats[dateKey] ?: DailyStat(dateKey = dateKey)
        return stats + (dateKey to cur.copy(blocks = cur.blocks + 1))
    }

    fun computeInsights(
        stats: Map<String, DailyStat>,
        today: LocalDate = LocalDate.now()
    ): InsightsSummary {
        val todayKey = today.toString()
        val todayStat = stats[todayKey]

        // Consecutive day streak ending today (or yesterday if today not started yet)
        var streak = 0
        var cursor = if ((todayStat?.focusedSec ?: 0) >= 60) today else today.minusDays(1)
        while ((stats[cursor.toString()]?.focusedSec ?: 0) >= 60) {
            streak += 1
            cursor = cursor.minusDays(1)
            if (streak > 365) break
        }

        val bars = mutableListOf<DayBarPoint>()
        var weekFocused = 0
        var weekBlocks = 0
        val distractAgg = mutableMapOf<String, Int>()

        for (offset in 6 downTo 0) {
            val d = today.minusDays(offset.toLong())
            val key = d.toString()
            val st = stats[key]
            val sec = st?.focusedSec ?: 0
            weekFocused += sec
            weekBlocks += st?.blocks ?: 0
            st?.distractions?.forEach { (app, c) ->
                distractAgg[app] = (distractAgg[app] ?: 0) + c
            }
            bars += DayBarPoint(
                dateKey = key,
                date = d,
                focusedSec = sec,
                sessions = st?.sessionsCompleted ?: 0
            )
        }

        val topDistractions = distractAgg.entries
            .sortedByDescending { it.value }
            .take(5)
            .map { it.key to it.value }

        val best = stats.values
            .filter { it.focusedSec >= 60 }
            .maxWithOrNull(compareBy<DailyStat> { it.focusedSec }.thenBy { it.dateKey })
            ?.let { st ->
                runCatching { LocalDate.parse(st.dateKey) }.getOrNull()?.let { date ->
                    DayBarPoint(st.dateKey, date, st.focusedSec, st.sessionsCompleted)
                }
            }

        return InsightsSummary(
            todayFocusedSec = todayStat?.focusedSec ?: 0,
            todaySessions = todayStat?.sessionsCompleted ?: 0,
            streakDays = streak,
            weekFocusedSec = weekFocused,
            weekBlocks = weekBlocks,
            bars = bars,
            topDistractions = topDistractions,
            bestDay = best,
            activeDaysThisWeek = bars.count { it.focusedSec >= 60 }
        )
    }

    /**
     * The floating pet's pill: whole minutes left, rounded up, like the notification. The service
     * wakes exactly when this changes, so the pill is always right without ticking every second
     * (a mm:ss pill only refreshed every 10-60 s looked frozen).
     */
    fun formatPillMinutes(remainingSec: Int, minSuffix: String): String =
        "${(remainingSec.coerceAtLeast(0) + 59) / 60} $minSuffix"

    fun formatDurationMmSs(totalSec: Int): String {
        val clamped = max(0, totalSec)
        val m = clamped / 60
        val s = clamped % 60
        return "%02d:%02d".format(m, s)
    }

    fun formatCompactMinutes(totalSec: Int, minSuffix: String): String {
        val mins = max(0, totalSec) / 60
        return if (mins >= 60) {
            val h = mins / 60
            val rem = mins % 60
            if (rem == 0) "${h}h" else "${h}h ${rem}$minSuffix"
        } else {
            "$mins$minSuffix"
        }
    }
}
