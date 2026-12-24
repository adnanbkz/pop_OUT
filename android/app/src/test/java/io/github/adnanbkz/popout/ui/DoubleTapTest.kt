package io.github.adnanbkz.popout.ui

import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateListOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Rect
import androidx.compose.ui.semantics.SemanticsActions
import androidx.compose.ui.test.SemanticsNodeInteraction
import androidx.compose.ui.test.isRoot
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.test.onAllNodesWithText
import androidx.compose.ui.test.onFirst
import androidx.compose.ui.test.onNodeWithContentDescription
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performSemanticsAction
import androidx.compose.ui.test.performTextInput
import androidx.compose.ui.test.performTouchInput
import androidx.compose.ui.unit.toSize
import io.github.adnanbkz.popout.core.pets.PetBook
import io.github.adnanbkz.popout.data.StateCodec
import io.github.adnanbkz.popout.model.AppCategory
import io.github.adnanbkz.popout.model.AppThemeMode
import io.github.adnanbkz.popout.model.DayTask
import io.github.adnanbkz.popout.model.FocusSession
import io.github.adnanbkz.popout.model.Lang
import io.github.adnanbkz.popout.model.ShieldRuntimeStatus
import io.github.adnanbkz.popout.service.PermissionSnapshot
import io.github.adnanbkz.popout.ui.kit.AskFirst
import io.github.adnanbkz.popout.ui.kit.IconButton
import io.github.adnanbkz.popout.ui.kit.PixelButton
import io.github.adnanbkz.popout.ui.kit.PixelIcon
import io.github.adnanbkz.popout.ui.kit.RetroTheme
import io.github.adnanbkz.popout.ui.onboarding.Onboarding
import io.github.adnanbkz.popout.ui.today.TodayScreen
import java.io.File
import java.time.LocalDate
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config

/**
 * Found on Android 16, tapping twice as people do without thinking: the second tap fell on what had come
 * up under the finger meanwhile. "Start" twice began with a break, and "I'm stopping" twice ended the
 * session with a reason nobody had chosen.
 */
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [35], qualifiers = "w411dp-h891dp-420dpi")
class DoubleTapTest {

    @get:Rule
    val rule = createComposeRule()

    private val allowed = PermissionSnapshot(overlay = true, usageStats = true, notifications = true, vpnAllowed = false)
    private val pets = PetBook.parse(File("../../pets/atlas/pets.json").readText())
    private val did = mutableListOf<String>()
    private var session by mutableStateOf(FocusSession())
    private val tasks = mutableStateListOf<DayTask>()

    /** Like the app: what they do changes the screen at once. */
    private val actions = object : AppActions {
        override fun start(task: String, minutes: Int) {
            did += "start"
            session = running()
        }

        override fun takeBreak(minutes: Int?) {
            did += "break $minutes"
            session = session.copy(breakUntilElapsedMs = FocusSession.OPEN_PAUSE)
        }

        override fun carryOn() { did += "carry on" }
        override fun finish() { did += "finish" }
        override fun stop(reply: String?) { did += "stop $reply" }

        override fun tickTask(id: String, done: Boolean) {
            did += "tick $id"
            val task = tasks.first { it.id == id }
            tasks -= task
            tasks += task.copy(doneAtMs = 1L)
        }
    }

    private fun running() = FocusSession(
        active = true, task = "Essay", presetId = "study", durationSec = 1_500, focusedSec = 300,
        tracking = true, currentCategory = AppCategory.ALLOW, lastTickElapsedMs = android.os.SystemClock.elapsedRealtime()
    )

    private fun showToday() = rule.setContent {
        RetroTheme(AppThemeMode.PAPER, Lang.EN, still = true) {
            TodayScreen(
                StateCodec.defaultState(), session, null, pets.first, tasks, LocalDate.of(2026, 12, 23), allowed,
                ShieldRuntimeStatus(), actions
            )
        }
    }

    private fun SemanticsNodeInteraction.place(): Rect = fetchSemanticsNode().run { Rect(positionOnScreen, size.toSize()) }

    private fun SemanticsNodeInteraction.middle(): Offset = place().center

    private fun place(text: String) = rule.onNodeWithText(text).place()

    /** Where a finger on [this] would also be on one of [others], which come up there later. */
    private fun Rect.alsoOn(others: List<Rect>): List<Offset> {
        val shared = others.filter(::overlaps).map { intersect(it).center }
        assertTrue("nothing comes up there: this test proves nothing", shared.isNotEmpty())
        return shared
    }

    /** A finger that touches the screen at [place], [after] so many milliseconds. A dialog is on top of the rest. */
    private fun touch(place: Offset, after: Long = 0) {
        val roots = rule.onAllNodes(isRoot())
        val top = roots[roots.fetchSemanticsNodes().lastIndex]
        val corner = top.fetchSemanticsNode().positionOnScreen
        top.performTouchInput {
            advanceEventTime(after)
            down(place - corner)
            advanceEventTime(40)
            up()
        }
        rule.waitForIdle()
    }

    private fun touchTwice(place: Offset, apart: Long = 120) {
        touch(place)
        touch(place, after = apart)
    }

    @Test
    fun startDoesNotBeginWithABreak() {
        session = running()
        showToday()
        val later = listOf("Pause", "5 min break", "I’m stopping", "I’m done").map(::place)
        session = FocusSession()
        rule.waitForIdle()
        for (finger in place("Start").alsoOn(later)) {
            did.clear()
            session = FocusSession()
            rule.onNodeWithContentDescription("What are you going to work on?").performTextInput("Essay")
            touch(finger, after = 1_000)
            touch(finger, after = 120)
            assertEquals(listOf("start"), did)
            rule.onNodeWithText("No, carry on").assertDoesNotExist()
        }
    }

    @Test
    fun askingToStopDoesNotAnswerForThem() {
        session = running()
        showToday()
        val button = place("I’m stopping")
        touch(button.center)
        val reasons = listOf("I’m tired", "Something came up", "It’s too big", "Just because").map(::place)
        for (finger in button.alsoOn(reasons)) {
            touch(rule.onNodeWithText("No, carry on").middle(), after = 1_000)
            touch(finger, after = 1_000)
            touch(finger, after = 120)
            assertEquals(emptyList<String>(), did)
            rule.onNodeWithText("No, carry on").assertExists()
        }
        // They read it and choose: that one is meant.
        touch(rule.onNodeWithText("I’m tired").middle(), after = 1_000)
        assertEquals(listOf("stop replyTired"), did)
    }

    @Test
    fun pausingStaysPaused() {
        session = running()
        showToday()
        touchTwice(rule.onNodeWithText("Pause").middle())
        assertEquals(listOf("break null"), did)
    }

    @Test
    fun aTaskDoneIsOnlyThatOne() {
        tasks += listOf(DayTask("a", "Read", "2026-12-23"), DayTask("b", "Write", "2026-12-23"), DayTask("c", "Draw", "2026-12-23"))
        showToday()
        touchTwice(rule.onNodeWithContentDescription("Read: done").middle())
        assertEquals(listOf("tick a"), did)
    }

    @Test
    fun removingOneAppLeavesTheNextOne() {
        val apps = mutableStateListOf("Gmail", "Drive", "Slack")
        rule.setContent {
            RetroTheme(AppThemeMode.PAPER, Lang.EN) {
                Column { apps.forEach { IconButton(PixelIcon.CLOSE, "Remove $it", { apps.remove(it) }) } }
            }
        }
        val place = rule.onNodeWithContentDescription("Remove Gmail").middle()
        touchTwice(place)
        assertEquals(listOf("Drive", "Slack"), apps.toList())
        // Without hurry each tap counts.
        touch(place, after = 500)
        assertEquals(listOf("Slack"), apps.toList())
    }

    @Test
    fun theSameButtonCanBePressedAsFastAsTheyLike() {
        var minutes by mutableIntStateOf(25)
        rule.setContent { RetroTheme(AppThemeMode.PAPER, Lang.EN) { IconButton(PixelIcon.PLUS, "More", { minutes += 5 }) } }
        val place = rule.onNodeWithContentDescription("More").middle()
        touchTwice(place, apart = 60)
        touchTwice(place, apart = 60)
        assertEquals(45, minutes)
    }

    @Test
    fun theOneBesideItCountsIfItWasAlreadyThere() {
        // Found in the review: two that are touched one after the other, quick and on purpose.
        rule.setContent {
            RetroTheme(AppThemeMode.PAPER, Lang.EN) {
                Column { for (name in listOf("One", "Two")) IconButton(PixelIcon.CHECK, name, { did += name }) }
            }
        }
        val one = rule.onNodeWithContentDescription("One").place()
        val two = rule.onNodeWithContentDescription("Two").place()
        touch(Offset(one.center.x, one.bottom - 4))
        touch(Offset(two.center.x, two.top + 4), after = 120)
        assertEquals(listOf("One", "Two"), did)
    }

    @Test
    fun aQuestionThatComesUpIsNotAnsweredEither() {
        var asking by mutableStateOf(false)
        rule.setContent {
            RetroTheme(AppThemeMode.PAPER, Lang.EN) {
                PixelButton("Delete", { asking = true }, Modifier.fillMaxSize())
                if (asking) AskFirst("Sure?", "It can't be undone.", "Delete", "Keep it", { did += "deleted" }, { asking = false })
            }
        }
        touch(Offset(20f, 20f))
        val yes = rule.onAllNodesWithText("Delete")[1].middle()
        touch(rule.onNodeWithText("Keep it").middle(), after = 1_000)
        rule.onNodeWithText("Keep it").assertDoesNotExist()
        touch(yes, after = 1_000)
        touch(yes, after = 120)
        rule.onNodeWithText("Keep it").assertExists()
        assertEquals(emptyList<String>(), did)
        touch(yes, after = 1_000)
        assertEquals(listOf("deleted"), did)
    }

    @Test
    fun whatTheFirstStepsNeedToSayIsNotSkipped() {
        rule.setContent {
            RetroTheme(AppThemeMode.PAPER, Lang.EN, still = true) {
                Onboarding(listOf(pets.first), pets.first, pets.facesPerRow, null, allowed, actions) { did += "done" }
            }
        }
        // It is in the same place on the first two steps, and the second one is about what pop_OUT may see.
        touchTwice(rule.onNodeWithText("Next").middle())
        rule.onNodeWithText("Step 2 of 3").assertExists()
    }

    @Test
    fun aScreenReaderIsNotInAHurry() {
        // Its taps come without a finger, so nothing of the last touch may count against them.
        session = running()
        showToday()
        touch(rule.onNodeWithText("I’m stopping").middle())
        rule.onAllNodesWithText("I’m tired").onFirst().performSemanticsAction(SemanticsActions.OnClick)
        assertEquals(listOf("stop replyTired"), did)
    }
}
