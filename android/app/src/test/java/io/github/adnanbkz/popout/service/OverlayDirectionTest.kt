package io.github.adnanbkz.popout.service

import android.content.Context
import android.os.Looper
import android.text.Layout
import android.view.View
import android.view.ViewGroup
import android.view.WindowManager
import android.widget.TextView
import androidx.test.core.app.ApplicationProvider
import io.github.adnanbkz.popout.core.I18n
import io.github.adnanbkz.popout.data.PetLibrary
import io.github.adnanbkz.popout.model.AppThemeMode
import io.github.adnanbkz.popout.model.Lang
import io.github.adnanbkz.popout.model.PetAnswer
import io.github.adnanbkz.popout.model.PetMessage
import io.github.adnanbkz.popout.model.PetSize
import io.github.adnanbkz.popout.ui.kit.Palette
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.Shadows.shadowOf
import org.robolectric.annotation.Config
import org.robolectric.shadow.api.Shadow
import org.robolectric.shadows.ShadowSettings
import org.robolectric.shadows.ShadowWindowManagerImpl
import java.time.Duration

/**
 * The floating pet's bubble reads in pop_OUT's own language, not the phone's. Before Android 13 a
 * language picked inside pop_OUT never reaches the system, so the two can differ.
 */
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [35])
class OverlayDirectionTest {

    private val context = ApplicationProvider.getApplicationContext<Context>()
    private var overlay: FloatingPetOverlay? = null

    @Before
    fun allowOverlay() = ShadowSettings.setCanDrawOverlays(true)

    @After
    fun removeOverlay() {
        overlay?.hide()
        shadowOf(Looper.getMainLooper()).idle()
    }

    /** Shows the real overlay asking about an app, and lays it out. */
    private fun nudge(lang: Lang, inTheMiddle: Boolean = false): ViewGroup {
        showPet(lang, question, inTheMiddle)
        // Runs the window's first layout pass too.
        shadowOf(Looper.getMainLooper()).idle()
        val wm = context.getSystemService(WindowManager::class.java)
        val root = Shadow.extract<ShadowWindowManagerImpl>(wm).views.single() as ViewGroup
        val unspecified = View.MeasureSpec.makeMeasureSpec(0, View.MeasureSpec.UNSPECIFIED)
        root.measure(unspecified, unspecified)
        root.layout(0, 0, root.measuredWidth, root.measuredHeight)
        return root
    }

    private val question = PetMessage(
        text = "…", clip = "tap", about = "YouTube",
        answers = setOf(PetAnswer.TAKE_ME_BACK, PetAnswer.FIVE_MINUTES), pkg = "com.google.android.youtube"
    )

    private fun showPet(lang: Lang, words: PetMessage? = null, inTheMiddle: Boolean = false) {
        // An answer ends the question, as in the app.
        val o = overlay ?: FloatingPetOverlay(context, { showPet(lang) }, {}, { _, _ -> }).also { overlay = it }
        o.show(
            FloatingPetOverlay.Look(
                pet = PetLibrary(context).book.first, size = PetSize.M, x = 0, y = 300, lang = lang,
                palette = Palette.of(AppThemeMode.PAPER, systemDark = false), pose = "work", time = "12 min",
                stillPet = true, haptics = false, inTheMiddle = inTheMiddle, profile = "Code"
            ),
            words
        )
    }

    private fun View.texts(): List<TextView> = when (this) {
        is TextView -> listOf(this)
        is ViewGroup -> (0 until childCount).flatMap { getChildAt(it).texts() }
        else -> emptyList()
    }

    /** What is said, then the answers one below the other; none of them cut. */
    private fun assertReads(root: ViewGroup, lang: Lang, direction: Int) {
        val answers = root.texts().filter { it.isClickable }
        assertEquals(listOf("takeBack", "giveMe5").map { I18n.t(lang, it) }, answers.map { it.text.toString() })
        for (view in root.texts()) assertEquals(view.text.toString(), direction, view.layoutDirection)
        // Also what begins with the name of an app: by itself, Android goes by the first letter.
        val about = root.texts().single { it.text.toString() == question.about }
        val reads = if (direction == View.LAYOUT_DIRECTION_RTL) Layout.DIR_RIGHT_TO_LEFT else Layout.DIR_LEFT_TO_RIGHT
        assertEquals(reads, about.layout.getParagraphDirection(0))
        assertTrue(answers[1].top >= answers[0].bottom)
        assertEquals("equally wide", answers[0].width, answers[1].width)
        for (answer in answers) {
            assertTrue(answer.text.toString(), answer.layout.getLineWidth(0) <= answer.width - answer.paddingLeft - answer.paddingRight)
        }
    }

    @Test
    fun theTimeUnderThePetStaysInTheMiddleWhenItNeedsTwoLines() {
        val time = nudge(Lang.EN).texts().single { it.text.toString() == "12 min" }
        assertEquals(Layout.Alignment.ALIGN_CENTER, time.layout.getParagraphAlignment(0))
    }

    @Test
    fun arabicChosenInTheAppGivesARightToLeftBubbleOnAnEnglishPhone() {
        // The review's case: Android 8-12, phone in English, Arabic picked in pop_OUT. The app was
        // right-to-left but the bubble wasn't.
        assertEquals(View.LAYOUT_DIRECTION_LTR, context.resources.configuration.layoutDirection)
        assertReads(nudge(Lang.AR), Lang.AR, View.LAYOUT_DIRECTION_RTL)
    }

    @Test
    @Config(qualifiers = "ar-ldrtl")
    fun englishChosenInTheAppGivesALeftToRightBubbleOnAnArabicPhone() {
        assertEquals(View.LAYOUT_DIRECTION_RTL, context.resources.configuration.layoutDirection)
        assertReads(nudge(Lang.EN), Lang.EN, View.LAYOUT_DIRECTION_LTR)
    }

    @Test
    fun theSecondTapOfADoubleOneOnAnAnswerDoesNotReachTheAppBelow() {
        // Found on Android 16: the bubble was gone at once, and the second tap pressed what was under it.
        val root = nudge(Lang.EN)
        val answer = root.texts().first { it.isClickable }
        val bubble = answer.parent.parent as View
        fun size() = View.MeasureSpec.makeMeasureSpec(0, View.MeasureSpec.UNSPECIFIED).let { root.measure(it, it) }
            .let { root.measuredWidth to root.measuredHeight }
        val asking = size()
        answer.performClick()
        shadowOf(Looper.getMainLooper()).idleFor(Duration.ofMillis(200))
        assertFalse("it isn't seen any more, and can't be answered again", bubble.isShown)
        assertEquals("but its place is still the pet's", asking, size())
        shadowOf(Looper.getMainLooper()).idleFor(Duration.ofMillis(200))
        assertTrue("then only the pet is left", size().second < asking.second)
    }

    @Test
    fun norWhenThePetHadComeToTheMiddle() {
        // Found in the review: it went home with the answer, and took the place that stops the tap with it.
        val root = nudge(Lang.EN)
        val window = root.layoutParams as WindowManager.LayoutParams
        fun place() = window.x to window.y
        showPet(Lang.EN)
        val home = place()
        nudge(Lang.EN, inTheMiddle = true)
        val asking = place()
        root.texts().first { it.isClickable }.performClick()
        shadowOf(Looper.getMainLooper()).idleFor(Duration.ofMillis(200))
        assertEquals(asking, place())
        shadowOf(Looper.getMainLooper()).idleFor(Duration.ofMillis(200))
        assertEquals("then it goes home", home, place())
    }

    @Test
    fun aBubbleThatLeavesByItselfLeavesAtOnce() {
        val root = nudge(Lang.EN)
        val bubble = root.texts().first { it.isClickable }.parent.parent as View
        showPet(Lang.EN)
        assertEquals(View.GONE, bubble.visibility)
    }

    @Test
    fun switchingToArabicWhileThePetIsOutFlipsTheNextBubble() {
        // The pet is already on screen (and laid out) in English when Arabic is picked in pop_OUT.
        showPet(Lang.EN)
        shadowOf(Looper.getMainLooper()).idle()
        assertReads(nudge(Lang.AR), Lang.AR, View.LAYOUT_DIRECTION_RTL)
    }
}
