package io.github.adnanbkz.popout

import io.github.adnanbkz.popout.core.AppCatalog
import io.github.adnanbkz.popout.core.FocusEngine
import io.github.adnanbkz.popout.core.ForegroundChange
import io.github.adnanbkz.popout.core.ShieldValidator
import io.github.adnanbkz.popout.core.TickEffect
import io.github.adnanbkz.popout.core.TickResult
import io.github.adnanbkz.popout.core.TimePoint
import io.github.adnanbkz.popout.core.voice.PetEvent
import io.github.adnanbkz.popout.model.BlockMode
import io.github.adnanbkz.popout.model.FocusSession
import io.github.adnanbkz.popout.model.Preset
import io.github.adnanbkz.popout.model.Settings
import io.github.adnanbkz.popout.model.Tone
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

/**
 * One detour covers every distraction the user hops through (the same rules as the Windows app):
 * the grace period and the nudges are shared, and only real work, a break or time away ends it.
 */
class DetourTest {

    private val work = "com.github.android"
    private val chat = "com.discord"
    private val video = "com.google.android.youtube"
    private val blocked = "com.zhiliaoapp.musically"
    private val launcher = "com.google.android.apps.nexuslauncher"
    private val systemUi = "com.android.systemui"
    private val unlisted = "com.google.android.apps.photos"
    private val popOut = ShieldValidator.SELF_PACKAGE

    private val preset = AppCatalog.defaultPresets().first().copy(
        blockMode = BlockMode.SOFT_APP,
        allowApps = listOf(work),
        distractApps = listOf(chat, video),
        blockApps = listOf(blocked)
    )

    private fun settings(grace: Int, repeat: Int = 60) = Settings(graceSec = grace, repeatSec = repeat, idlePauseSec = 120)

    private fun at(sec: Int) = TimePoint(wallMs = sec * 1_000L, elapsedMs = sec * 1_000L)

    private fun start() = FocusEngine.startSession("Report", preset.id, durationMin = 90, now = at(0))

    private class Played(val session: FocusSession, val said: List<Pair<Int, String>>, val effects: List<TickEffect>)

    /** Names what the pet says, so a test reads like the conversation. */
    private fun nameOf(effect: TickEffect): String? = when (effect) {
        is TickEffect.Say -> when (effect.event) {
            is PetEvent.Back -> "back"
            is PetEvent.Astray -> "nudge"
            else -> null
        }
        is TickEffect.EnforceAppShield -> "shield"
        else -> null
    }

    /** Plays (second, app in front from then on): each app is opened and checked at that second. */
    private fun play(session: FocusSession, settings: Settings, preset: Preset, vararg steps: Pair<Int, String>): Played {
        var s = session
        val said = mutableListOf<Pair<Int, String>>()
        val effects = mutableListOf<TickEffect>()
        for ((sec, app) in steps) {
            val r = tick(s, settings, preset, sec, listOf(ForegroundChange(app, sec * 1_000L)))
            s = r.session
            effects += r.effects
            r.effects.forEach { e -> nameOf(e)?.let { said += sec to it } }
        }
        return Played(s, said, effects)
    }

    private fun play(session: FocusSession, settings: Settings, vararg steps: Pair<Int, String>) =
        play(session, settings, preset, *steps)

    private fun tick(
        s: FocusSession,
        settings: Settings,
        preset: Preset,
        sec: Int,
        changes: List<ForegroundChange> = emptyList(),
        screenOn: Boolean = true
    ): TickResult = FocusEngine.evaluateTick(
        s, preset, settings, null, null, screenOn, at(sec), changes = changes, tracking = true
    )

    // --- Hopping doesn't dodge the nudge ---

    @Test
    fun hoppingBetweenDistractionsStillGetsTheNudge() {
        // A new distraction every 10 s, never 30 s in the same one.
        val r = play(start(), settings(grace = 30), 0 to work, 60 to chat, 70 to video, 80 to chat, 90 to video)
        assertEquals(listOf(90 to "nudge"), r.said)
        assertEquals(1, r.session.distractCount)
    }

    @Test
    fun hopsBetweenTwoChecksCountToo() {
        // pop_OUT looks every few seconds, so several hops can sit inside one check.
        val s = play(start(), settings(grace = 8), 0 to work).session
        val r = tick(
            s, settings(grace = 8), preset, 10,
            listOf(ForegroundChange(chat, 1_000L), ForegroundChange(video, 4_000L), ForegroundChange(chat, 7_000L))
        )
        assertEquals(listOf("nudge"), r.effects.mapNotNull(::nameOf))
        assertEquals(1, r.session.focusedSec)
    }

    @Test
    fun theNextCheckComesWhenTheSharedGracePeriodRunsOut() {
        val s = play(start(), settings(grace = 8), 0 to chat, 6 to video).session
        assertEquals(2_000L, FocusEngine.nextWakeDelayMs(s, preset, settings(grace = 8), 6_000L))
    }

    @Test
    fun aPeekAtAWorkAppDoesNotResetTheGracePeriodButTwentySecondsOfWorkDo() {
        val peek = play(start(), settings(grace = 30), 0 to chat, 25 to work, 30 to chat, 35 to chat)
        assertEquals(listOf(35 to "nudge"), peek.said)

        val worked = play(start(), settings(grace = 30), 0 to chat, 25 to work, 45 to chat, 50 to chat, 74 to chat)
        assertTrue(worked.said.isEmpty())

        // Work split by the home screen still adds up to 20 s.
        val split = play(start(), settings(grace = 30), 0 to chat, 25 to work, 36 to launcher, 37 to work, 47 to chat, 70 to chat)
        assertTrue(split.said.isEmpty())
    }

    @Test
    fun goingThroughTheHomeScreenIsNotANewVisitAndDoesNotRestartTheNudges() {
        for (inBetween in listOf(launcher, systemUi)) {
            val r = play(
                start(), settings(grace = 10, repeat = 60),
                0 to chat, 10 to chat, 20 to inBetween, 21 to chat, 31 to chat, 69 to chat, 70 to chat
            )
            assertEquals(inBetween, listOf(10 to "nudge", 70 to "nudge"), r.said)
            assertEquals(1, r.session.distractCount)
            assertEquals(1, r.effects.count { it is TickEffect.RecordDistraction })
        }
    }

    @Test
    fun aSecondDistractionInTheSameDetourIsCountedAsItsOwnVisit() {
        val r = play(start(), settings(grace = 10, repeat = 60), 0 to chat, 10 to chat, 20 to video, 25 to video, 40 to video)
        assertEquals(2, r.session.distractCount)
        // It doesn't bring a nudge of its own before the next one is due.
        assertEquals(listOf(10 to "nudge"), r.said)
    }

    private fun named(r: Played) = r.effects.filterIsInstance<TickEffect.RecordDistraction>().map { it.appLabel }

    @Test
    fun theDiaryNamesAnAppOnlyWhenThePetAskedAboutIt() {
        // Review P2: every app opened after the first question was written down, asked about or not.
        val s = settings(grace = 10, repeat = 60)
        val quiet = play(start(), s, 0 to chat, 10 to chat, 20 to video, 25 to video, 40 to video)
        assertEquals(listOf(AppCatalog.labelFor(chat)), named(quiet))

        val asked = play(quiet.session, s, 70 to video, 130 to video)
        assertEquals(listOf(70 to "nudge", 130 to "nudge"), asked.said)
        assertEquals("once a visit", listOf(AppCatalog.labelFor(video)), named(asked))

        // It has asked three times: it is quiet now, and what comes next is nobody's business.
        val after = play(asked.session, s, 140 to unlisted, 260 to unlisted, 270 to chat, 380 to chat)
        assertEquals(emptyList<Pair<Int, String>>(), after.said)
        assertEquals(emptyList<String>(), named(after))
        assertEquals("still counted", 4, after.session.distractCount)
    }

    @Test
    fun aNudgeThatIsAlreadyDueWaitsAMomentAfterAHop() {
        val r = play(
            start(), settings(grace = 10, repeat = 15),
            0 to chat, 10 to chat, 12 to work, 27 to video, 31 to video, 32 to video
        )
        assertEquals(listOf(10 to "nudge", 12 to "back", 32 to "nudge"), r.said)
    }

    // --- Three nudges, then the pet waits ---

    @Test
    fun afterThreeUnansweredNudgesThePetWaitsQuietlyAndStartsAgainAfterRealWork() {
        // Also the empty room: the screen stays on with a video and nobody touches the phone.
        val s = settings(grace = 10, repeat = 60)
        val long = play(start(), s, *(0..1200 step 10).map { it to chat }.toTypedArray())
        assertEquals(listOf(10 to "nudge", 70 to "nudge", 130 to "nudge"), long.said)
        assertEquals(1, long.session.distractCount)
        // Nothing is due any more: only the calm look for the user coming back.
        assertEquals(FocusEngine.OFF_TASK_CHECK_MS, FocusEngine.nextWakeDelayMs(long.session, preset, s, 1_200_000L))

        val again = play(long.session, s, 1201 to work, 1230 to chat, 1240 to chat)
        assertEquals(listOf(1201 to "back", 1240 to "nudge"), again.said)
    }

    @Test
    fun aBlockedAppThatStaysInFrontIsOneBlockAndStopsAskingAfterThree() {
        // Without the overlay permission App Shield can't come to the front, only post a notice.
        // Seen on the phone: 45 s in one blocked app was saved as nine blocks.
        val r = play(start(), settings(grace = 8), *(1..60 step 5).map { it to blocked }.toTypedArray())
        assertEquals(listOf(1 to "shield", 6 to "shield", 11 to "shield"), r.said)
        assertEquals(1, r.session.blockedCount)
        assertEquals(1, r.effects.count { it is TickEffect.RecordBlock })

        // Opening it again is a new visit: the shield steps in again.
        val again = play(r.session, settings(grace = 8), 70 to launcher, 75 to blocked)
        assertEquals(listOf(75 to "shield"), again.said)
        assertEquals(2, again.session.blockedCount)
    }

    // --- What ends a detour ---

    @Test
    fun timeAwayStartsANewDetourButAQuickScreenOffDoesNot() {
        val s = settings(grace = 10, repeat = 60)
        val nudged = play(start(), s, 0 to chat, 10 to chat, 70 to chat, 130 to chat).session
        assertEquals(3, nudged.detour.nudges)

        // Screen off and straight back on in the same app: still the same detour, still quiet.
        val blink = FocusEngine.pauseForGap(nudged, at(132))
        assertTrue(play(blink, s, 140 to chat, 200 to chat, 260 to chat).said.isEmpty())

        // Away for five minutes: a new one, with the full grace period.
        val away = FocusEngine.pauseForGap(nudged, at(430))
        assertEquals(listOf(440 to "nudge"), play(away, s, 439 to chat, 440 to chat).said)

        // The same when nobody could watch (the app was killed): the gap is longer than the idle pause.
        val gap = tick(nudged, s, preset, 430).session
        assertEquals(listOf(440 to "nudge"), play(gap, s, 439 to chat, 440 to chat).said)
    }

    @Test
    fun aBreakEndsTheDetourAndTheGracePeriodStartsWhenTheBreakEnds() {
        // Seen on the phone: YouTube opened during the break got "drifting?" the moment the break ended.
        val s = settings(grace = 8)
        val nudged = play(start(), s, 0 to chat, 8 to chat).session
        assertEquals(1, nudged.detour.nudges)

        val onBreak = FocusEngine.startBreak(nudged, at(10), breakMinutes = 5)
        val end = tick(onBreak, s, preset, 310, listOf(ForegroundChange(video, 100_000L)))
        assertFalse(end.effects.mapNotNull(::nameOf).contains("nudge"))
        assertEquals(nudged.distractCount, end.session.distractCount)
        assertEquals(310_000L, end.session.offTaskSinceElapsedMs)
        assertEquals(0L, end.session.detour.driftMs)

        assertEquals(listOf(318 to "nudge"), play(end.session, s, 317 to video, 318 to video).said)
    }

    @Test
    fun aRebootStartsANewDetour() {
        val nudged = play(start(), settings(grace = 8), 0 to chat, 8 to chat).session
        val restored = FocusEngine.restoreSession(nudged, TimePoint(60_000L, 5_000L), sameBoot = false)
        assertEquals(0, restored.detour.nudges)
        assertNull(restored.detour.lastNudgeElapsedMs)
        // Android killing and restarting the app isn't an answer to the pet.
        assertEquals(nudged, FocusEngine.restoreSession(nudged, at(9), sameBoot = true))
    }

    // --- "Welcome back" is only said when the user really is ---

    @Test
    fun welcomeBackIsSaidOnlyOnAWorkAppAndOncePerNudge() {
        // Seen on the phone: pressing Home on YouTube got "Welcome back. Back in flow on Essay."
        val s = settings(grace = 10, repeat = 60)
        val r = play(
            start(), s,
            0 to video, 10 to video, 12 to launcher, 14 to unlisted, 16 to systemUi, 20 to work, 25 to launcher, 27 to work
        )
        assertEquals(listOf(10 to "nudge", 20 to "back"), r.said)

        // pop_OUT itself counts as being back.
        val self = play(start(), s, 0 to video, 10 to video, 12 to launcher, 14 to popOut)
        assertEquals(listOf(10 to "nudge", 14 to "back"), self.said)
    }

    @Test
    fun withoutANudgeThereIsNoWelcomeBack() {
        val r = play(start(), settings(grace = 10), 0 to video, 5 to work, 9 to launcher, 12 to work)
        assertTrue(r.said.isEmpty())
    }

    @Test
    fun whenOtherAppsCountTheyAreWorkButTheHomeScreenNeverIs() {
        val lenient = preset.copy(countOtherApps = true)
        val r = play(start(), settings(grace = 10), lenient, 0 to video, 10 to video, 12 to launcher, 15 to unlisted)
        assertEquals(listOf(10 to "nudge", 15 to "back"), r.said)
    }

    @Test
    fun beingSentBackByAppShieldIsNotWelcomedAsAReturn() {
        val r = play(start(), settings(grace = 10), 0 to video, 10 to video, 12 to blocked, 13 to popOut, 20 to work)
        assertEquals(listOf(10 to "nudge", 12 to "shield"), r.said)
    }

    @Test
    fun allowOnceAnswersTheNudge() {
        val nudged = play(start(), settings(grace = 10), 0 to video, 10 to video).session
        val allowed = FocusEngine.allowOnce(nudged, video)
        assertEquals(0, allowed.detour.nudges)
        assertTrue(play(allowed, settings(grace = 10), 15 to video, 40 to video, 45 to work).said.isEmpty())
    }

    // --- The end of a break ---

    private fun breakOvers(r: TickResult) = r.effects.filterIsInstance<TickEffect.BreakOver>()

    private fun onBreakFrom(sec: Int) = FocusEngine.startBreak(start(), at(sec), breakMinutes = 5)

    @Test
    fun theEndOfABreakIsAnnouncedOnceWhereverTheUserIs() {
        for (app in listOf(work, popOut, launcher, unlisted, video)) {
            val during = tick(onBreakFrom(0), settings(grace = 8), preset, 100, listOf(ForegroundChange(app, 50_000L)))
            assertTrue(app, breakOvers(during).isEmpty())

            val end = tick(during.session, settings(grace = 8), preset, 300)
            assertEquals(app, 1, breakOvers(end).size)
            assertEquals(end.session.leftMin, breakOvers(end).single().event.leftMin)
            assertEquals(0L, end.session.breakUntilElapsedMs)
            assertTrue(app, breakOvers(tick(end.session, settings(grace = 8), preset, 303)).isEmpty())
        }
    }

    @Test
    fun theEndOfABreakIsAnnouncedWithTheScreenOff() {
        // On a break people put the phone down, so this is the usual case.
        val end = tick(onBreakFrom(0), settings(grace = 8), preset, 300, screenOn = false)
        assertEquals(1, breakOvers(end).size)
        assertEquals(0, end.addedFocusedSec)
        // Picking the phone up later doesn't say it again.
        val back = FocusEngine.pauseForGap(end.session, at(330))
        assertTrue(breakOvers(tick(back, settings(grace = 8), preset, 331)).isEmpty())
    }

    @Test
    fun aBreakEndedByHandOrLongAgoIsNotAnnounced() {
        val byHand = FocusEngine.endBreak(onBreakFrom(0), preset, settings(grace = 8), at(60)).session
        assertTrue(breakOvers(tick(byHand, settings(grace = 8), preset, 65)).isEmpty())

        // The phone was asleep or the app was killed: saying it ten minutes late helps nobody.
        val late = tick(onBreakFrom(0), settings(grace = 8), preset, 900)
        assertTrue(breakOvers(late).isEmpty())
        assertEquals(0L, late.session.breakUntilElapsedMs)
    }

    @Test
    fun bankingTimeRightAfterABreakDoesNotSwallowTheAnnouncement() {
        // The screen goes off (which banks the time quietly) just as the break runs out.
        val banked = FocusEngine.evaluateTick(
            onBreakFrom(0), preset, settings(grace = 8), null, null, true, at(300), tracking = true, quiet = true
        )
        assertTrue(breakOvers(banked).isEmpty())
        assertEquals(1, breakOvers(tick(banked.session, settings(grace = 8), preset, 301, screenOn = false)).size)
    }

    @Test
    fun aBlockedAppAtTheEndOfABreakSaysWhyInTheShieldsMessage() {
        // One bubble, not two that replace each other: the break is over, and what the shield did.
        val end = tick(onBreakFrom(0), settings(grace = 8), preset, 300, listOf(ForegroundChange(blocked, 50_000L)))
        val shield = end.effects.filterIsInstance<TickEffect.EnforceAppShield>().single()
        assertTrue(shield.event.breakJustEnded)
        assertEquals(AppCatalog.labelFor(blocked), shield.event.target)
        assertTrue(breakOvers(end).isEmpty())
    }

    @Test
    fun aTimerOnlySessionHearsAboutTheEndOfTheBreakToo() {
        val session = FocusEngine.startSession("Read", preset.id, durationMin = 25, now = at(0), tracking = false)
        val end = FocusEngine.evaluateTick(
            FocusEngine.startBreak(session, at(0)), preset, settings(grace = 8), null, null, true, at(300), tracking = false
        )
        assertEquals(1, breakOvers(end).size)
    }

    // --- How the pet reminds ---

    @Test
    fun theSoftToneAsksTwiceAtMostAndTheOthersThreeTimes() {
        for ((tone, times) in mapOf(Tone.SOFT to 2, Tone.NORMAL to 3, Tone.FIRM to 3)) {
            val s = settings(grace = 10, repeat = 60).copy(tone = tone)
            val r = play(start(), s, *(0..600 step 10).map { it to chat }.toTypedArray())
            assertEquals("$tone", times, r.said.size)
        }
    }

    @Test
    fun anAppOnNeitherListGetsTwiceTheTimeUnlessTheDetourWentThroughADistraction() {
        val s = settings(grace = 10)
        val asked = play(start(), s, 0 to unlisted, 10 to unlisted, 19 to unlisted, 20 to unlisted)
        assertEquals(listOf(20 to "nudge"), asked.said)
        // Hopping from a distraction to an unlisted app doesn't buy more time.
        val hopped = play(start(), s, 0 to chat, 5 to unlisted, 10 to unlisted)
        assertEquals(listOf(10 to "nudge"), hopped.said)
    }

    @Test
    fun screensWithoutAnIconOfTheirOwnAreNotAPlaceToGetLostIn() {
        // The share sheet or the file picker, opened from a work app.
        val picker = "com.android.intentresolver"
        val r = FocusEngine.evaluateTick(
            start(), preset, settings(grace = 8), null, null, true, at(60),
            changes = listOf(ForegroundChange(picker, 1_000L)), tracking = true, helpers = setOf(picker)
        )
        assertTrue(r.effects.isEmpty())
        assertEquals(1, r.session.focusedSec)
    }
}
