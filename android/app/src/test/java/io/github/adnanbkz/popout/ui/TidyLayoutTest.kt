package io.github.adnanbkz.popout.ui

import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.Color
import android.view.View
import androidx.activity.compose.LocalOnBackPressedDispatcherOwner
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Rect
import androidx.compose.ui.platform.LocalView
import androidx.compose.ui.semantics.SemanticsActions
import androidx.compose.ui.semantics.SemanticsProperties
import androidx.compose.ui.test.SemanticsMatcher
import androidx.compose.ui.test.SemanticsNodeInteraction
import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.assertIsFocused
import androidx.compose.ui.test.hasAnyAncestor
import androidx.compose.ui.test.hasAnyDescendant
import androidx.compose.ui.test.hasClickAction
import androidx.compose.ui.test.hasScrollAction
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.isDisplayed
import androidx.compose.ui.test.isSelected
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.test.onNodeWithContentDescription
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performScrollTo
import androidx.compose.ui.test.performScrollToNode
import androidx.compose.ui.test.performTextInput
import androidx.compose.ui.text.TextLayoutResult
import androidx.compose.ui.unit.dp
import androidx.core.graphics.Insets
import androidx.core.view.ViewCompat
import androidx.core.view.WindowInsetsCompat
import io.github.adnanbkz.popout.core.I18n
import io.github.adnanbkz.popout.core.pets.Pet
import io.github.adnanbkz.popout.core.pets.PetBook
import io.github.adnanbkz.popout.core.voice.PetEvent
import io.github.adnanbkz.popout.data.StateCodec
import io.github.adnanbkz.popout.model.AppCategory
import io.github.adnanbkz.popout.model.AppThemeMode
import io.github.adnanbkz.popout.model.FocusSession
import io.github.adnanbkz.popout.model.Lang
import io.github.adnanbkz.popout.model.PetAnswer
import io.github.adnanbkz.popout.model.PetMessage
import io.github.adnanbkz.popout.model.ShieldRuntimeStatus
import io.github.adnanbkz.popout.service.PermissionSnapshot
import io.github.adnanbkz.popout.ui.kit.RetroTheme
import io.github.adnanbkz.popout.ui.onboarding.Onboarding
import io.github.adnanbkz.popout.ui.pets.PetsScreen
import io.github.adnanbkz.popout.ui.settings.SettingsScreen
import io.github.adnanbkz.popout.ui.today.ClockBox
import io.github.adnanbkz.popout.ui.today.PetPart
import io.github.adnanbkz.popout.ui.today.PetScene
import io.github.adnanbkz.popout.ui.today.TodayScreen
import java.io.File
import java.time.LocalDate
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.RuntimeEnvironment
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode

/**
 * Things that were on top of something else, cut or out of line on the emulator. A phone of 411 x 891 dp,
 * and the real letters: without them every text is one line long.
 */
@RunWith(RobolectricTestRunner::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
@Config(sdk = [35], qualifiers = "w411dp-h891dp-420dpi")
class TidyLayoutTest {

    @get:Rule
    val rule = createComposeRule()

    private val state = StateCodec.defaultState()
    private val allowed = PermissionSnapshot(overlay = true, usageStats = true, notifications = true, vpnAllowed = false)
    private val book = PetBook.parse(File("../../pets/atlas/pets.json").readText())
    private val longTask = "Write the whole long report about the third quarter for the meeting with everybody there"
    private val running = FocusSession(
        active = true, task = longTask, presetId = "study", durationSec = 1_500, focusedSec = 300,
        tracking = true, currentCategory = AppCategory.ALLOW, lastTickElapsedMs = android.os.SystemClock.elapsedRealtime()
    )

    private fun SemanticsNodeInteraction.bounds(): Rect = fetchSemanticsNode().boundsInRoot

    private fun SemanticsNodeInteraction.laidOut(): TextLayoutResult {
        val found = mutableListOf<TextLayoutResult>()
        fetchSemanticsNode().config[SemanticsActions.GetTextLayoutResult].action!!(found)
        return found.single()
    }

    /** The phone's own clock and icons, over the top of the app. */
    private val statusBar get() = with(rule.density) { 24.dp.roundToPx() }

    private lateinit var view: View

    /** A test only measures and places: what goes wrong while drawing needs this. */
    private fun draw() = rule.runOnIdle { view.draw(Canvas(Bitmap.createBitmap(view.width, view.height, Bitmap.Config.ARGB_8888))) }

    /** What the tabs, or the keyboard in their place, take of the screen. */
    private var below by mutableStateOf(84.dp)

    /** What the pet says. */
    private var said by mutableStateOf<PetMessage?>(null)

    /** Today with the status bar over it and the room of the tabs left out. */
    private fun showToday(session: FocusSession, line: String, message: PetMessage? = null) {
        said = message
        rule.setContent {
            view = LocalView.current
            RetroTheme(AppThemeMode.PAPER, Lang.EN) {
                Box(Modifier.padding(bottom = below)) {
                    TodayScreen(
                        state, session, said, book.first, emptyList(), LocalDate.of(2026, 12, 23), allowed, ShieldRuntimeStatus(),
                        object : AppActions { override fun line(event: PetEvent) = line }
                    )
                }
            }
        }
        rule.runOnIdle {
            val bars = WindowInsetsCompat.Builder().setInsets(WindowInsetsCompat.Type.statusBars(), Insets.of(0, statusBar, 0, 0)).build()
            ViewCompat.dispatchApplyWindowInsets(view, bars)
        }
        rule.waitForIdle()
    }

    private fun assertBubbleBelowTheStatusBarAndApartFromTheClock() {
        val clock = rule.onNodeWithContentDescription("20:00", substring = true).bounds()
        val bubble = rule.onNode(SemanticsMatcher.keyIsDefined(SemanticsProperties.LiveRegion)).bounds()
        assertFalse("$clock and $bubble", clock.overlaps(bubble))
        assertTrue("$bubble under $statusBar", bubble.top >= statusBar)
        val pet = rule.onNodeWithContentDescription("Mofle", substring = true).bounds()
        assertTrue("$bubble and $pet", bubble.bottom <= pet.center.y && pet.height > 0f)
    }

    @Test
    fun aLongLineOfThePetLeavesTheClockAlone() {
        showToday(running, "Sound the trumpets, but quietly. We have “$longTask” to do.")
        assertBubbleBelowTheStatusBarAndApartFromTheClock()
    }

    @Test
    @Config(qualifiers = "w360dp-h640dp-320dpi")
    fun norDoesItCoverTheStatusBarOfASmallPhone() {
        showToday(running, "And the spotlight finds “$longTask” again. Goosebumps!")
        assertBubbleBelowTheStatusBarAndApartFromTheClock()
        rule.onNodeWithText("I’m stopping").performScrollTo().performClick()
        assertBubbleBelowTheStatusBarAndApartFromTheClock()
        rule.onNodeWithText("No, carry on").performScrollTo().assertIsDisplayed()
    }

    @Test
    fun norDoesAReminderInBigLetters() {
        // Found in the review with a short task: "YouTube, 17 s off task" was over the phone's clock.
        RuntimeEnvironment.setFontScale(2f)
        val reminder = PetMessage(
            text = "Ooh, YouTube! But “Essay one” was first in line, remember?", clip = "tap", about = "YouTube, 17 s off task",
            answers = setOf(PetAnswer.TAKE_ME_BACK, PetAnswer.FIVE_MINUTES, PetAnswer.FOR_THE_TASK, PetAnswer.ALWAYS_ALLOW),
            pkg = "com.google.android.youtube"
        )
        showToday(running.copy(task = "Essay one"), "Hello", reminder)
        assertBubbleBelowTheStatusBarAndApartFromTheClock()
        rule.onNodeWithText("Take me back").assertIsDisplayed()
    }

    @Test
    @Config(qualifiers = "w640dp-h360dp-land-320dpi")
    fun wordsThatFitNowhereCanBeScrolledInTheirBubble() {
        // On its side the scene cannot grow.
        RuntimeEnvironment.setFontScale(2f)
        val line = "And the spotlight finds “$longTask” again. Goosebumps!"
        showToday(running, line)
        val bubble = rule.onNode(SemanticsMatcher.keyIsDefined(SemanticsProperties.LiveRegion)).bounds()
        assertTrue("$bubble under $statusBar", bubble.top >= statusBar)
        rule.onNode(hasScrollAction() and hasAnyDescendant(hasText(line)), useUnmergedTree = true).assertExists()
    }

    private fun assertThePetDoesNotCoverTheClockNextToIt() {
        showToday(running, "Hello")
        val clock = rule.onNodeWithContentDescription("20:00", substring = true).bounds()
        val pet = rule.onNodeWithContentDescription("Mofle", substring = true).bounds()
        // A pet takes about 30 squares of the 48 it can move in.
        assertTrue("$pet and $clock", pet.center.x + pet.width * 15 / 48 <= clock.left)
        assertEquals(1, rule.onNodeWithText("20:00", useUnmergedTree = true).laidOut().lineCount)
    }

    @Test
    @Config(qualifiers = "w640dp-h360dp-land-320dpi")
    fun thePetDoesNotCoverTheClockNextToIt() {
        assertThePetDoesNotCoverTheClockNextToIt()
        // It is what one looks for: the pet gets smaller before the time is as small as the rest.
        fun letters(of: String) = rule.onNodeWithText(of, useUnmergedTree = true).laidOut().layoutInput.style.fontSize.value
        assertTrue(letters("20:00") > letters("On track"))
    }

    @Test
    @Config(qualifiers = "w640dp-h360dp-land-320dpi")
    fun norWithBigLetters() {
        // Found on the emulator: of 24:25 one could read 4:25.
        RuntimeEnvironment.setFontScale(2f)
        assertThePetDoesNotCoverTheClockNextToIt()
    }

    @Test
    fun aShorterLineDoesNotBringTheRoomNearer() {
        // Found in the review: at 25% the pet, its rug and the window behind it all grew at once.
        var said by mutableStateOf(PetMessage("Fired up. We have “Write the report for the Monday meeting” ahead, a whole minute of it.", "cheer"))
        var high by mutableStateOf(440.dp)
        rule.setContent {
            RetroTheme(AppThemeMode.PAPER, Lang.EN) {
                PetScene(book.first, PetPart("start", pose = "work") { "" }, said, 24.dp, {}, Modifier.size(411.dp, high)) { room ->
                    ClockBox(leftSec = 60, breakLeftSec = null, goalMin = 1, paused = false, stopped = false, room = room)
                }
            }
        }
        val pet = rule.onNodeWithContentDescription("Mofle", substring = true)
        val before = pet.bounds().height
        said = PetMessage("Wow, 25%.", "cheer")
        assertEquals(before, pet.bounds().height, 0f)
        // Another matter is when the scene itself changes: then it takes the room there is.
        high = 520.dp
        assertTrue(pet.bounds().height > before)
    }

    private val bubble get() = rule.onNode(SemanticsMatcher.keyIsDefined(SemanticsProperties.LiveRegion))

    @Test
    @Config(qualifiers = "w360dp-h640dp-320dpi")
    fun aTaskCanBeWrittenOnASmallPhone() {
        // Found on the emulator: over the keyboard the screen is wider than high, and it was laid out as on its
        // side. The field was a new one, without the focus, so the keyboard closed as soon as it opened.
        showToday(FocusSession(), "Oh good, you’re here! What’s the one thing we do first?")
        val field = rule.onNodeWithContentDescription("What are you going to work on?")
        field.performClick()
        for (keyboard in intArrayOf(150, 265, 299, 330)) {
            below = keyboard.dp
            // With 265, a bubble squeezed into the 12 dp over the pet closed the app.
            draw()
            field.assertIsFocused().assertIsDisplayed()
        }
        field.performTextInput("Essay one")
        rule.onNodeWithText("Essay one").assertIsFocused()
        // Nothing can be read in so little, so there is no bubble.
        bubble.assertDoesNotExist()
        rule.onNodeWithContentDescription("Mofle", substring = true).assertIsDisplayed()
    }

    @Test
    @Config(qualifiers = "w360dp-h640dp-320dpi")
    fun theFieldAsksItsWholeQuestionOnASmallPhone() {
        // It said "What are you goi…".
        var lang by mutableStateOf(Lang.EN)
        rule.setContent {
            RetroTheme(AppThemeMode.PAPER, lang) {
                TodayScreen(
                    state, FocusSession(), null, book.first, emptyList(), LocalDate.of(2026, 12, 23), allowed, ShieldRuntimeStatus(),
                    object : AppActions {}
                )
            }
        }
        for (one in Lang.entries) {
            lang = one
            val question = I18n.t(one, "taskPlaceholder")
            val asked = rule.onNodeWithText(question, useUnmergedTree = true).laidOut()
            assertFalse(question, asked.isLineEllipsized(asked.lineCount - 1))
        }
        // Writing takes its place, and nothing below moves.
        lang = Lang.EN
        val start = rule.onNodeWithText("Start").bounds()
        rule.onNodeWithContentDescription("What are you going to work on?").performTextInput("Essay")
        assertEquals(start, rule.onNodeWithText("Start").bounds())
    }

    @Test
    @Config(qualifiers = "w360dp-h640dp-320dpi")
    fun theButtonsStayWhereTheyAreWhenThePetSaysSomethingElse() {
        // Where the panel is full, the place of the pet grew and shrank with every line.
        showToday(running, "", PetMessage("Hee hee, that tickles!", "pat"))
        val before = rule.onNodeWithText("On track").bounds()
        said = PetMessage("Oh good, you’re here! What’s the one thing we do first?", "wave")
        assertEquals(before, rule.onNodeWithText("On track").bounds())
    }

    @Test
    fun atAnyHeightTheBubbleHasALineOrIsNotThere() {
        var high by mutableStateOf(400.dp)
        rule.setContent {
            view = LocalView.current
            RetroTheme(AppThemeMode.PAPER, Lang.EN) {
                PetScene(book.first, PetPart("hello", pose = "idle") { "Hello" }, null, 24.dp, {}, Modifier.size(360.dp, high))
            }
        }
        val whole = bubble.bounds().height
        var without = 0
        for (dp in 400 downTo 4 step 4) {
            high = dp.dp
            draw()
            if (bubble.isDisplayed()) assertEquals("$dp dp", whole, bubble.bounds().height, 1f) else without++
        }
        assertTrue("$without", without in 1..60)
    }

    @Test
    fun aSliverOfAWindowIsNoReasonToCrash() {
        // Narrower than the edges of the bubble, as a window can be for a moment while it is resized.
        rule.setContent {
            RetroTheme(AppThemeMode.PAPER, Lang.EN) {
                PetScene(book.first, PetPart("hello", pose = "idle") { "Hello" }, null, 0.dp, {}, Modifier.size(60.dp, 400.dp))
            }
        }
        rule.onNodeWithContentDescription("Mofle", substring = true).assertExists()
    }

    @Test
    fun backClosesTheQuestionAboutStopping() {
        // It left the app, and the question was still there afterwards.
        lateinit var back: () -> Unit
        rule.setContent {
            val dispatcher = LocalOnBackPressedDispatcherOwner.current!!.onBackPressedDispatcher
            back = { dispatcher.onBackPressed() }
            RetroTheme(AppThemeMode.PAPER, Lang.EN) {
                TodayScreen(
                    state, running, null, book.first, emptyList(), LocalDate.of(2026, 12, 23), allowed, ShieldRuntimeStatus(),
                    object : AppActions {}
                )
            }
        }
        rule.onNodeWithText("I’m stopping").performScrollTo().performClick()
        rule.onNodeWithText("Shall we leave it here?").assertExists()
        rule.runOnIdle { back() }
        rule.onNodeWithText("Shall we leave it here?").assertDoesNotExist()
        rule.onNodeWithText("I’m stopping").assertExists()
    }

    @Test
    fun aLongTaskDoesNotFillTheStripOfTheOtherTabs() {
        rule.setContent {
            RetroTheme(AppThemeMode.PAPER, Lang.EN) {
                SessionStrip(running, state.presets.first(), null, 180, object : AppActions {}) {}
            }
        }
        val strip = rule.onNode(hasText(longTask)).bounds()
        val words = rule.onNodeWithText(longTask, useUnmergedTree = true)
        assertEquals(2, words.laidOut().lineCount)
        assertTrue("it has air above and below", words.bounds().top - strip.top >= 8f && strip.bottom - words.bounds().bottom >= 8f)
    }

    @Test
    fun choosingAPetDoesNotMoveItsName() {
        // The check pushed the name of the pet onto the line of its box.
        var mine: Pet by mutableStateOf(book.first)
        rule.setContent {
            RetroTheme(AppThemeMode.PAPER, Lang.EN) {
                Onboarding(book.pets, mine, book.facesPerRow, null, allowed, object : AppActions {}) {}
            }
        }
        repeat(2) {
            rule.onNodeWithText("Next").performScrollTo().performClick()
            // Without hurry: a double tap doesn't skip a step (see DoubleTapTest).
            rule.mainClock.advanceTimeBy(500)
        }
        val offered = book.pets.groupBy { it.kind }.values.map { it.first() }.take(8)
        for (pet in offered) {
            mine = offered.first { it != pet }
            val before = rule.onNodeWithText(pet.name).bounds()
            mine = pet
            val box = rule.onNodeWithText(pet.name).bounds()
            assertEquals(pet.name, before.width, box.width, 0f)
            val name = rule.onNodeWithText(pet.name, useUnmergedTree = true).bounds()
            assertTrue("${pet.name}: $name in $box", name.left - box.left >= 8f && box.right - name.right >= 8f)
        }
    }

    private fun showSettings() = rule.setContent {
        RetroTheme(AppThemeMode.PAPER, Lang.EN) { SettingsScreen(state.settings, allowed, ShieldRuntimeStatus(), object : AppActions {}) }
    }

    @Test
    fun aLongHintHasTheWholeWidth() {
        // It was a column of five short lines next to the buttons.
        showSettings()
        val hint = rule.onNodeWithText("In case you only went in", substring = true).performScrollTo()
        val more = rule.onNodeWithContentDescription("More: Time before the first reminder")
        assertTrue(hint.bounds().top >= more.bounds().bottom)
        assertTrue(hint.laidOut().lineCount <= 3)
    }

    @Test
    fun theLanguagesOfARowAreEquallyTall() {
        showSettings()
        val languages = Lang.entries.map { rule.onNodeWithText(it.nativeName).performScrollTo().bounds() }
        for (row in languages.groupBy { it.top }.values) assertEquals("$row", 1, row.map { it.height }.toSet().size)
        // Each one whole, in one line, and none on top of another.
        for (lang in Lang.entries) {
            val name = rule.onNodeWithText(lang.nativeName, useUnmergedTree = true)
            val laidOut = name.laidOut()
            assertEquals(lang.nativeName, 1, laidOut.lineCount)
            val needs = laidOut.getLineRight(0) - laidOut.getLineLeft(0)
            assertTrue("${lang.nativeName}: ${name.bounds()} for $needs", name.bounds().width >= needs - 1f)
        }
        for ((i, one) in languages.withIndex()) for (other in languages.drop(i + 1)) assertFalse("$one and $other", one.overlaps(other))
    }

    @Test
    fun theNameOfThePetWithYouIsApartFromItsBox() {
        // "Temblique" ran into the round corners of the box around the chosen pet.
        var mine by mutableStateOf(book.first)
        rule.setContent {
            view = LocalView.current
            RetroTheme(AppThemeMode.PAPER, Lang.EN) { PetsScreen(book.pets, mine, book.facesPerRow, object : AppActions {}) }
        }
        val square = with(rule.density) { 3.dp.roundToPx() }
        for (pet in book.pets.sortedByDescending { it.name.length }.take(12)) {
            mine = pet
            rule.onNode(hasScrollAction() and SemanticsMatcher.keyIsDefined(SemanticsProperties.VerticalScrollAxisRange))
                .performScrollToNode(hasText(pet.name) and hasClickAction())
            val box = rule.onNode(hasText(pet.name) and isSelected()).bounds()
            val name = rule.onNode(hasText(pet.name) and hasAnyAncestor(isSelected()), useUnmergedTree = true)
            val words = name.laidOut()
            val baseline = (name.bounds().top + words.firstBaseline).toInt()
            val image = Bitmap.createBitmap(view.width, view.height, Bitmap.Config.ARGB_8888)
            rule.runOnIdle { view.draw(Canvas(image)) }
            fun dark(x: Int, y: Int) = image.getPixel(x, y).let { Color.luminance(it) < 0.2f }
            for (y in baseline - words.layoutInput.style.fontSize.let { with(rule.density) { it.toPx() } }.toInt() / 2 until baseline) {
                val line = generateSequence(box.left.toInt()) { it + 1 }.first { dark(it, y) }
                val inside = generateSequence(line) { it + 1 }.first { !dark(it, y) }
                val letter = generateSequence(inside) { it + 1 }.first { it > box.right || dark(it, y) }
                assertTrue("${pet.name}, a line of ${inside - line} px", inside - line <= square * 2)
                assertTrue("${pet.name}, ${letter - inside} px apart", letter - inside >= square / 2)
            }
        }
    }

    @Test
    fun withBigLettersTheNamesOfThePetsAreWhole() {
        RuntimeEnvironment.setFontScale(2f)
        rule.setContent {
            RetroTheme(AppThemeMode.PAPER, Lang.EN) { PetsScreen(book.pets, book.first, book.facesPerRow, object : AppActions {}) }
        }
        for (pet in book.pets.drop(1)) {
            rule.onNode(hasScrollAction() and SemanticsMatcher.keyIsDefined(SemanticsProperties.VerticalScrollAxisRange))
                .performScrollToNode(hasText(pet.name))
            assertFalse(pet.name, rule.onNodeWithText(pet.name, useUnmergedTree = true).laidOut().isLineEllipsized(0))
        }
    }

    /** Every word of [text] on one line, or broken only between words. */
    private fun assertWholeWords(text: String) {
        val laid = rule.onNodeWithText(text, useUnmergedTree = true).laidOut()
        val words = laid.layoutInput.text.text
        for (line in 0 until laid.lineCount) {
            assertFalse("$words ends in …", laid.isLineEllipsized(line))
            val end = laid.getLineEnd(line)
            if (line < laid.lineCount - 1) {
                assertFalse("$words is cut inside a word", words[end - 1].isLetterOrDigit() && words[end].isLetterOrDigit())
            }
        }
    }

    @Test
    @Config(qualifiers = "w360dp-h740dp-420dpi")
    fun `on a narrow phone with large letters no word of a session's buttons is cut in two`() {
        RuntimeEnvironment.setFontScale(1.3f)
        rule.mainClock.autoAdvance = false
        rule.setContent {
            RetroTheme(AppThemeMode.PAPER, Lang.ES, true) {
                TodayScreen(
                    state, running, null, book.first, emptyList(), LocalDate.of(2026, 9, 14), allowed, ShieldRuntimeStatus(),
                    object : AppActions { override fun line(event: PetEvent) = "Hola." }
                )
            }
        }
        rule.mainClock.advanceTimeBy(500)
        listOf("pause", "break5", "stop", "finished").forEach { assertWholeWords(I18n.t(Lang.ES, it)) }
    }

    @Test
    @Config(qualifiers = "w360dp-h740dp-420dpi")
    fun `when the time runs out on another tab the task has room for its words`() {
        val task = "Preparar las diapositivas del lunes"
        rule.setContent { RetroTheme(AppThemeMode.PAPER, Lang.ES, true) { FinishedStrip(task) {} } }
        assertWholeWords(task)
    }
}
