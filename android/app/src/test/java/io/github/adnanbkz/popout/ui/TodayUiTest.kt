package io.github.adnanbkz.popout.ui

import androidx.compose.ui.test.assertHasClickAction
import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.test.onNodeWithContentDescription
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performScrollTo
import androidx.compose.ui.test.performTextInput
import io.github.adnanbkz.popout.core.FocusEngine
import io.github.adnanbkz.popout.core.TimePoint
import io.github.adnanbkz.popout.core.pets.PetBook
import io.github.adnanbkz.popout.core.voice.PetEvent
import io.github.adnanbkz.popout.data.StateCodec
import io.github.adnanbkz.popout.model.AppCategory
import io.github.adnanbkz.popout.model.AppThemeMode
import io.github.adnanbkz.popout.model.DayTask
import io.github.adnanbkz.popout.model.FinishAnswer
import io.github.adnanbkz.popout.model.FocusSession
import io.github.adnanbkz.popout.model.Lang
import io.github.adnanbkz.popout.model.PetAnswer
import io.github.adnanbkz.popout.model.PetMessage
import io.github.adnanbkz.popout.model.SessionSummary
import io.github.adnanbkz.popout.model.ShieldRuntimeStatus
import io.github.adnanbkz.popout.model.Stretch
import io.github.adnanbkz.popout.model.StretchKind
import io.github.adnanbkz.popout.service.PermissionSnapshot
import io.github.adnanbkz.popout.ui.kit.RetroTheme
import io.github.adnanbkz.popout.ui.today.TodayScreen
import java.io.File
import java.time.LocalDate
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config

/** The day on the screen, before, during and after a session. A phone of 411 x 891 dp. */
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [35], qualifiers = "w411dp-h891dp-420dpi")
class TodayUiTest {

    @get:Rule
    val rule = createComposeRule()

    private val state = StateCodec.defaultState()
    private val allowed = PermissionSnapshot(overlay = true, usageStats = true, notifications = true, vpnAllowed = false)
    private val mofle = PetBook.parse(File("../../pets/atlas/pets.json").readText()).first
    private val said = mutableListOf<String>()
    private val told = mutableListOf<PetEvent>()

    private val actions = object : AppActions {
        override fun line(event: PetEvent): String {
            told += event
            return "A line of the pet that is long enough to need two of them, or even three."
        }

        override fun start(task: String, minutes: Int) { said += "start $task $minutes" }
        override fun tickTask(id: String, done: Boolean) { said += "tick $id $done" }
        override fun takeBreak(minutes: Int?) { said += "break $minutes" }
        override fun carryOn() { said += "carry on" }
        override fun stop(reply: String?) { said += "stop $reply" }
        override fun finish() { said += "finish" }
        override fun answer(answer: PetAnswer) { said += "answer $answer" }
        override fun answerFinish(answer: FinishAnswer) { said += "finished $answer" }
        override fun carryOnFor(minutes: Int) { said += "more $minutes" }
    }

    private fun show(session: FocusSession = FocusSession(), message: PetMessage? = null, tasks: List<DayTask> = emptyList()) = rule.setContent {
        RetroTheme(AppThemeMode.PAPER, Lang.EN) {
            TodayScreen(state, session, message, mofle, tasks, LocalDate.of(2026, 12, 23), allowed, ShieldRuntimeStatus(), actions)
        }
    }

    private fun session(change: (FocusSession) -> FocusSession = { it }) = change(
        FocusSession(
            active = true, task = "Essay", presetId = "study", durationSec = 1_500, focusedSec = 300,
            tracking = true, currentCategory = AppCategory.ALLOW, lastTickElapsedMs = android.os.SystemClock.elapsedRealtime()
        )
    )

    private fun press(text: String) = rule.onNodeWithText(text).performScrollTo().performClick()

    @Test
    fun startIsOnTheScreenWithoutScrollingEvenWithAListOfTasks() {
        // Found on the emulator: the button to start was below the fold.
        show(tasks = listOf(DayTask("a", "Read", "2026-12-23"), DayTask("b", "Write", "2026-12-23")))
        rule.onNodeWithText("Start").assertIsDisplayed().assertHasClickAction()
    }

    @Test
    fun aTypedTaskStartsWithTheMinutesOnTheDial() {
        show()
        rule.onNodeWithContentDescription("More minutes").performClick()
        rule.onNodeWithContentDescription("What are you going to work on?").performTextInput("Essay")
        rule.onNodeWithText("Start").performClick()
        assertEquals(listOf("start Essay 30"), said)
    }

    @Test
    fun stoppingAsksFirstAndOnlyTheReplyLeavesTheScreen() {
        show(session())
        press("I’m stopping")
        assertEquals("it only asked", emptyList<String>(), said)
        press("No, carry on")
        rule.onNodeWithText("No, carry on").assertDoesNotExist()
        press("I’m stopping")
        press("I’m tired")
        assertEquals(listOf("stop replyTired"), said)
    }

    @Test
    fun withoutUsageAccessItDoesNotSayTheyAreOnTrack() {
        show(session { it.copy(tracking = false) })
        rule.onNodeWithText("On track").assertDoesNotExist()
        rule.onNodeWithText("Just the clock").assertIsDisplayed()
    }

    @Test
    fun justTheClockDoesNotOfferToCutTheNetwork() {
        // The Study profile has Full Shield, and nobody has allowed the VPN yet.
        show(session { it.copy(tracking = false) })
        rule.onNodeWithText("Allow").assertDoesNotExist()
    }

    @Test
    fun theButtonsOfASessionDoWhatTheySay() {
        show(session())
        press("Pause")
        press("5 min break")
        press("I’m done")
        assertEquals(listOf("break null", "break 5", "finish"), said)
    }

    @Test
    fun aBreakSaysHowMuchIsLeftAndOffersToGoOn() {
        show(session { it.copy(breakUntilElapsedMs = android.os.SystemClock.elapsedRealtime() + 299_000L) })
        rule.onNodeWithContentDescription("4:59", substring = true).assertExists()
        rule.onNodeWithText("5 min break").assertDoesNotExist()
        press("Carry on")
        assertEquals(listOf("carry on"), said)
    }

    @Test
    @Config(qualifiers = "w891dp-h411dp-land-420dpi")
    fun onItsSideNothingCoversTheClock() {
        // Found on the emulator: the pet's bubble was drawn over the time left.
        show(session())
        val clock = rule.onNodeWithContentDescription("20:00", substring = true).assertIsDisplayed().fetchSemanticsNode().boundsInRoot
        val bubble = rule.onNode(androidx.compose.ui.test.SemanticsMatcher.keyIsDefined(androidx.compose.ui.semantics.SemanticsProperties.LiveRegion))
            .fetchSemanticsNode().boundsInRoot
        assertFalse("$clock and $bubble", clock.overlaps(bubble))
        rule.onNodeWithText("Pause").assertIsDisplayed()
    }

    @Test
    fun aForgottenPauseDoesNotRepeatTheButtonsOfTheScreen() {
        val asks = PetMessage(
            text = "16 min on pause.", clip = "ask",
            answers = setOf(PetAnswer.CARRY_ON, PetAnswer.STAY_PAUSED, PetAnswer.STOP)
        )
        show(session { FocusEngine.startBreak(it, now = TimePoint(0L, it.lastTickElapsedMs), breakMinutes = null) }, message = asks)
        press("A bit longer")
        // One of each: with two, this would not find a single button.
        press("Carry on")
        press("I’m stopping")
        assertEquals("answer STAY_PAUSED", said.first())
    }

    @Test
    fun offTheTaskItSaysWhereAndThatTheClockWaits() {
        show(session { it.copy(currentCategory = AppCategory.UNLISTED, currentAppLabel = "Maps", currentPkg = "maps") })
        rule.onNodeWithText("Maps · The clock is stopped").assertExists()
    }

    @Test
    fun aFinishedTaskCanBeTickedOffCarriedOnOrLeft() {
        val summary = SessionSummary(
            task = "Essay", taskId = "a", presetId = "study", goalSec = 1_500, focusedSec = 1_500, distractCount = 2,
            blockedCount = 0, completedAtMs = 1L, reachedGoal = true,
            timeline = listOf(Stretch(StretchKind.FOCUS, 1_500_000L), Stretch(StretchKind.OFF, 90_000L)), answer = FinishAnswer.PENDING
        )
        show(FocusSession(completedSummary = summary))
        rule.onNodeWithText("Did you finish “Essay”?").assertExists()
        press("Yes, done")
        press("Nearly, 10 min more")
        press("No, later")
        assertEquals(listOf("finished YES", "more 10", "finished LATER"), said)
    }

    @Test
    fun afterTheWholeTimeThePetDoesNotSayThereWasTimeToSpare() {
        val summary = SessionSummary(
            task = "Essay", taskId = "a", presetId = "study", goalSec = 1_500, focusedSec = 1_500, distractCount = 0,
            blockedCount = 0, completedAtMs = 1L, reachedGoal = true,
            timeline = listOf(Stretch(StretchKind.FOCUS, 1_500_000L)), answer = FinishAnswer.YES
        )
        assertEquals(PetEvent.Done(25), PetEvent.finished(summary))
        assertEquals(PetEvent.Finished, PetEvent.finished(summary.copy(reachedGoal = false, focusedSec = 600)))
        show(FocusSession(completedSummary = summary))
        rule.waitForIdle()
        assertEquals(PetEvent.Done(25), told.last())
    }

    @Test
    fun stoppingEarlyIsNotACelebrationAndShowsTheHonestNumbers() {
        // Found on the emulator: 3 of 25 minutes were celebrated, and the detours were hidden.
        val summary = SessionSummary(
            task = "Essay", presetId = "study", goalSec = 1_500, focusedSec = 180, distractCount = 2,
            blockedCount = 0, completedAtMs = 1L, reachedGoal = false,
            timeline = listOf(Stretch(StretchKind.FOCUS, 180_000L), Stretch(StretchKind.OFF, 60_000L)), answer = FinishAnswer.NONE
        )
        show(FocusSession(completedSummary = summary))
        rule.onNodeWithText("That’s it for now").assertExists()
        rule.onNodeWithText("Essay").assertExists()
        rule.onNodeWithText("2 times", substring = true).assertExists()
    }

    @Test
    fun aSessionNobodyCouldWatchHasNoPercentages() {
        val summary = SessionSummary(
            task = "Essay", presetId = "study", goalSec = 1_500, focusedSec = 600, untrackedSec = 600, distractCount = 0,
            blockedCount = 0, completedAtMs = 1L, reachedGoal = false,
            timeline = listOf(Stretch(StretchKind.FOCUS, 600_000L)), answer = FinishAnswer.NONE
        )
        show(FocusSession(completedSummary = summary))
        rule.onNodeWithText("100%", substring = true).assertDoesNotExist()
        rule.onNodeWithText("just the clock", substring = true).assertExists()
    }
}
