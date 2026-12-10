package io.github.adnanbkz.popout.core

import io.github.adnanbkz.popout.model.AppCategory
import io.github.adnanbkz.popout.model.BlockMode
import io.github.adnanbkz.popout.model.DailyStat
import io.github.adnanbkz.popout.model.FocusSession
import io.github.adnanbkz.popout.model.OverlayMessage
import io.github.adnanbkz.popout.model.Preset
import io.github.adnanbkz.popout.model.SessionSummary
import io.github.adnanbkz.popout.model.Settings
import java.time.Instant
import java.time.LocalDate
import java.time.ZoneId
import kotlin.math.max
import kotlin.math.min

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

    data class RecordDistraction(val appLabel: String) : TickEffect
    data object RecordBlock : TickEffect
    data object ClearOverlay : TickEffect
}

data class TickResult(
    val session: FocusSession,
    val effects: List<TickEffect>,
    val addedFocusedSec: Int
)

data class DayBarPoint(
    val dateKey: String,
    val dayShort: String,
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
    val topDistractions: List<Pair<String, Int>>
)

object FocusEngine {

    fun startSession(
        task: String,
        presetId: String,
        durationMin: Int,
        nowMs: Long
    ): FocusSession = FocusSession(
        active = true,
        task = task.trim(),
        presetId = presetId,
        durationSec = max(1, durationMin) * 60,
        startedAtMs = nowMs,
        focusedSec = 0,
        lastTickAtMs = nowMs,
        currentPkg = ShieldValidator.SELF_PACKAGE,
        currentAppLabel = "pop_OUT",
        currentCategory = AppCategory.SELF,
        completed = false,
        completedSummary = null
    )

    fun stopSessionEarly(session: FocusSession, nowMs: Long): FocusSession {
        val summary = SessionSummary(
            task = session.task,
            presetId = session.presetId,
            focusedSec = session.focusedSec,
            goalSec = session.durationSec,
            distractCount = session.distractCount,
            blockedCount = session.blockedCount,
            completedAtMs = nowMs,
            reachedGoal = session.focusedSec >= session.durationSec
        )
        return session.copy(
            active = false,
            completed = true,
            completedSummary = summary,
            offTaskSinceMs = null,
            allowOncePkg = null,
            breakUntilMs = 0L
        )
    }

    fun startBreak(session: FocusSession, nowMs: Long, breakMinutes: Int = 5): FocusSession =
        session.copy(
            breakUntilMs = nowMs + breakMinutes * 60_000L,
            offTaskSinceMs = null,
            lastNudgeAtMs = null,
            nudgeCountForCurrentPkg = 0
        )

    fun endBreak(session: FocusSession, nowMs: Long): FocusSession =
        session.copy(breakUntilMs = 0L, lastTickAtMs = nowMs)

    fun allowOnce(session: FocusSession, packageName: String): FocusSession =
        session.copy(
            allowOncePkg = packageName.lowercase(),
            offTaskSinceMs = null,
            lastNudgeAtMs = null,
            nudgeCountForCurrentPkg = 0
        )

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

    private fun matchesAny(pkg: String, patterns: List<String>): Boolean {
        for (raw in patterns) {
            val token = raw.trim().lowercase()
            if (token.isEmpty()) continue
            if (pkg == token || pkg.contains(token)) return true
        }
        return false
    }

    fun evaluateTick(
        session: FocusSession,
        preset: Preset,
        settings: Settings,
        petName: String,
        foregroundPkg: String?,
        foregroundLabel: String?,
        screenInteractive: Boolean,
        nowMs: Long
    ): TickResult {
        if (!session.active) {
            return TickResult(session = session, effects = emptyList(), addedFocusedSec = 0)
        }

        val effects = mutableListOf<TickEffect>()
        val rawDeltaMs = max(0L, nowMs - session.lastTickAtMs)
        val rawDeltaSec = (rawDeltaMs / 1000L).toInt()
        val effectiveTickAt = if (rawDeltaSec > 0) session.lastTickAtMs + rawDeltaSec * 1000L else session.lastTickAtMs

        // Screen off or huge sleep/doze gap -> never bank idle/sleep time or fire nudges
        if (!screenInteractive || rawDeltaSec > settings.idlePauseSec) {
            val next = session.copy(
                lastTickAtMs = nowMs,
                offTaskSinceMs = null
            )
            return TickResult(session = next, effects = emptyList(), addedFocusedSec = 0)
        }

        val normalizedPkg = foregroundPkg?.trim()?.lowercase() ?: session.currentPkg
        val label = foregroundLabel?.takeIf { it.isNotBlank() }
            ?: normalizedPkg?.let { AppCatalog.labelFor(it) }
            ?: "pop_OUT"

        // Clear allowOnce as soon as user leaves the temporarily allowed package
        val activeAllowOnce = if (
            session.allowOncePkg != null &&
            normalizedPkg != null &&
            normalizedPkg != session.allowOncePkg.lowercase()
        ) {
            null
        } else {
            session.allowOncePkg
        }

        val onBreak = session.breakUntilMs > nowMs
        val category = classifyPackage(normalizedPkg, preset, activeAllowOnce)
        val pkgChanged = normalizedPkg != session.currentPkg

        // 1. Break mode: no focus credit, no nudges, no blocks
        if (onBreak) {
            val next = session.copy(
                lastTickAtMs = effectiveTickAt,
                allowOncePkg = activeAllowOnce,
                currentPkg = normalizedPkg,
                currentAppLabel = label,
                currentCategory = category,
                offTaskSinceMs = null
            )
            return TickResult(session = next, effects = emptyList(), addedFocusedSec = 0)
        }

        // 2. Blocked app enforcement (SOFT_APP or STRICT_SHIELD)
        if (category == AppCategory.BLOCKED && normalizedPkg != null) {
            val shouldThrottle = !pkgChanged &&
                session.lastNudgeAtMs != null &&
                (nowMs - session.lastNudgeAtMs) < 3_500L

            if (!shouldThrottle) {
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
                    title = line.title,
                    body = line.body,
                    pkg = normalizedPkg,
                    showActions = true,
                    createdAtMs = nowMs
                )
                effects += TickEffect.RecordBlock
                effects += TickEffect.EnforceAppShield(
                    packageName = normalizedPkg,
                    appLabel = label,
                    message = msg
                )
                val next = session.copy(
                    lastTickAtMs = effectiveTickAt,
                    allowOncePkg = activeAllowOnce,
                    currentPkg = normalizedPkg,
                    currentAppLabel = label,
                    currentCategory = category,
                    blockedCount = session.blockedCount + 1,
                    offTaskSinceMs = nowMs,
                    lastNudgeAtMs = nowMs,
                    nudgeCountForCurrentPkg = session.nudgeCountForCurrentPkg + 1
                )
                return TickResult(session = next, effects = effects, addedFocusedSec = 0)
            }

            val next = session.copy(
                lastTickAtMs = effectiveTickAt,
                allowOncePkg = activeAllowOnce,
                currentPkg = normalizedPkg,
                currentAppLabel = label,
                currentCategory = category
            )
            return TickResult(session = next, effects = emptyList(), addedFocusedSec = 0)
        }

        // 3. Distracting app -> grace delay + repeat nudges
        if (category == AppCategory.DISTRACT && normalizedPkg != null) {
            val offSince = if (pkgChanged || session.offTaskSinceMs == null) nowMs else session.offTaskSinceMs
            val elapsedOffMs = nowMs - offSince
            val graceMs = max(1, settings.graceSec) * 1000L
            val repeatMs = max(10, settings.repeatSec) * 1000L

            var nextDistractCount = session.distractCount
            var nextLastNudge = if (pkgChanged) null else session.lastNudgeAtMs
            var nextNudgeCount = if (pkgChanged) 0 else session.nudgeCountForCurrentPkg

            val shouldFireFirst = nextNudgeCount == 0 && elapsedOffMs >= graceMs
            val shouldFireRepeat = nextNudgeCount > 0 &&
                nextLastNudge != null &&
                (nowMs - nextLastNudge) >= repeatMs

            if (shouldFireFirst || shouldFireRepeat) {
                val kind = when (nextNudgeCount) {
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
                    variantSeed = nextDistractCount + nextNudgeCount
                )
                effects += TickEffect.ShowOverlay(
                    OverlayMessage(
                        mood = line.mood,
                        title = line.title,
                        body = line.body,
                        pkg = normalizedPkg,
                        showActions = true,
                        createdAtMs = nowMs
                    )
                )
                if (shouldFireFirst) {
                    nextDistractCount += 1
                    effects += TickEffect.RecordDistraction(label)
                }
                nextLastNudge = nowMs
                nextNudgeCount += 1
            }

            val next = session.copy(
                lastTickAtMs = effectiveTickAt,
                allowOncePkg = activeAllowOnce,
                currentPkg = normalizedPkg,
                currentAppLabel = label,
                currentCategory = category,
                offTaskSinceMs = offSince,
                lastNudgeAtMs = nextLastNudge,
                nudgeCountForCurrentPkg = nextNudgeCount,
                distractCount = nextDistractCount
            )
            return TickResult(session = next, effects = effects, addedFocusedSec = 0)
        }

        // 4. On-task (SELF, ALLOW, or NEUTRAL): credit focused time
        val wasOffTaskWithNudge = session.currentCategory == AppCategory.DISTRACT &&
            session.nudgeCountForCurrentPkg > 0

        val creditSec = min(rawDeltaSec, max(0, session.durationSec - session.focusedSec))
        val newFocusedSec = session.focusedSec + creditSec

        if (wasOffTaskWithNudge) {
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
                    createdAtMs = nowMs
                )
            )
        }

        // Check goal completion
        if (newFocusedSec >= session.durationSec) {
            val summary = SessionSummary(
                task = session.task,
                presetId = session.presetId,
                focusedSec = newFocusedSec,
                goalSec = session.durationSec,
                distractCount = session.distractCount,
                blockedCount = session.blockedCount,
                completedAtMs = nowMs,
                reachedGoal = true
            )
            val doneLine = CompanionBrain.react(
                lang = settings.lang,
                kind = CompanionBrain.EventKind.DONE,
                task = session.task,
                mins = max(1, newFocusedSec / 60),
                pct = 100,
                pet = petName,
                variantSeed = (nowMs / 1000L).toInt()
            )
            val doneMsg = OverlayMessage(
                mood = doneLine.mood,
                title = doneLine.title,
                body = doneLine.body,
                showActions = false,
                createdAtMs = nowMs
            )
            effects += TickEffect.SessionCompleted(summary, doneMsg)
            val completedSession = session.copy(
                active = false,
                focusedSec = newFocusedSec,
                lastTickAtMs = effectiveTickAt,
                allowOncePkg = null,
                currentPkg = normalizedPkg,
                currentAppLabel = label,
                currentCategory = category,
                offTaskSinceMs = null,
                nudgeCountForCurrentPkg = 0,
                lastMilestone = 100,
                completed = true,
                completedSummary = summary
            )
            return TickResult(session = completedSession, effects = effects, addedFocusedSec = creditSec)
        }

        // Check 25 / 50 / 75% milestones
        val pct = if (session.durationSec > 0) (newFocusedSec * 100) / session.durationSec else 0
        val milestoneTarget = when {
            pct >= 75 && session.lastMilestone < 75 -> 75
            pct >= 50 && session.lastMilestone < 50 -> 50
            pct >= 25 && session.lastMilestone < 25 -> 25
            else -> session.lastMilestone
        }
        if (milestoneTarget > session.lastMilestone) {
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
                    createdAtMs = nowMs
                )
            )
        }

        val next = session.copy(
            focusedSec = newFocusedSec,
            lastTickAtMs = effectiveTickAt,
            allowOncePkg = activeAllowOnce,
            currentPkg = normalizedPkg,
            currentAppLabel = label,
            currentCategory = category,
            offTaskSinceMs = null,
            nudgeCountForCurrentPkg = 0,
            lastMilestone = milestoneTarget
        )
        return TickResult(session = next, effects = effects, addedFocusedSec = creditSec)
    }

    /**
     * Computes the exact next wake-up delay (in milliseconds) for the deadline-driven
     * session service so it avoids wasteful 1-second polling while still hitting grace,
     * repeat-nudge, break, milestone, and session-completion deadlines precisely.
     */
    fun nextWakeDelayMs(
        session: FocusSession,
        preset: Preset,
        settings: Settings,
        hasUsageStatsPermission: Boolean,
        nowMs: Long
    ): Long {
        if (!session.active) return 0L

        val remainingGoalMs = max(1_000L, (session.durationSec - session.focusedSec) * 1_000L)

        // During a timed break, sleep straight until the break ends
        if (session.breakUntilMs > nowMs) {
            return max(1_000L, session.breakUntilMs - nowMs)
        }

        // Compute exact next milestone or goal deadline
        val nextMilestonePct = when {
            session.lastMilestone < 25 -> 25
            session.lastMilestone < 50 -> 50
            session.lastMilestone < 75 -> 75
            else -> 100
        }
        val milestoneTargetSec = ((session.durationSec * nextMilestonePct) + 99) / 100
        val milestoneDelayMs = max(1_000L, (milestoneTargetSec - session.focusedSec) * 1_000L)
        var deadlineMs = min(remainingGoalMs, milestoneDelayMs)

        // Without UsageStats access, no foreground app switches can be read — wake strictly on goal/milestone deadline!
        if (!hasUsageStatsPermission) {
            return min(deadlineMs, max(15_000L, settings.idlePauseSec * 500L))
        }

        // If currently on a distracting app, wake at the exact grace or repeat-nudge deadline
        if (session.currentCategory == AppCategory.DISTRACT && session.offTaskSinceMs != null) {
            val graceMs = max(1, settings.graceSec) * 1_000L
            val repeatMs = max(10, settings.repeatSec) * 1_000L
            val nudgeDeadline = if (session.nudgeCountForCurrentPkg == 0) {
                max(500L, (session.offTaskSinceMs + graceMs) - nowMs)
            } else {
                val last = session.lastNudgeAtMs ?: nowMs
                max(1_000L, (last + repeatMs) - nowMs)
            }
            return min(deadlineMs, min(nudgeDeadline, 3_000L))
        }

        // On-task with UsageStats enabled: use a low-power adaptive ceiling (no 1s busy loop)
        val appCheckCeilingMs = when (preset.blockMode) {
            BlockMode.GENTLE -> 6_000L
            BlockMode.SOFT_APP, BlockMode.STRICT_SHIELD -> 3_000L
        }
        return min(deadlineMs, appCheckCeilingMs)
    }

    fun dateKeyFor(nowMs: Long, zoneId: ZoneId = ZoneId.systemDefault()): String =
        Instant.ofEpochMilli(nowMs).atZone(zoneId).toLocalDate().toString()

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
            val shortLabel = d.dayOfWeek.name.take(2).lowercase().replaceFirstChar { it.uppercaseChar() }
            bars += DayBarPoint(
                dateKey = key,
                dayShort = shortLabel,
                focusedSec = sec,
                sessions = st?.sessionsCompleted ?: 0
            )
        }

        val topDistractions = distractAgg.entries
            .sortedByDescending { it.value }
            .take(5)
            .map { it.key to it.value }

        return InsightsSummary(
            todayFocusedSec = todayStat?.focusedSec ?: 0,
            todaySessions = todayStat?.sessionsCompleted ?: 0,
            streakDays = streak,
            weekFocusedSec = weekFocused,
            weekBlocks = weekBlocks,
            bars = bars,
            topDistractions = topDistractions
        )
    }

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
