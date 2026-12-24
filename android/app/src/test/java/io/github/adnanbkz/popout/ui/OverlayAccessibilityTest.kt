package io.github.adnanbkz.popout.ui

import android.view.View
import android.view.accessibility.AccessibilityNodeInfo
import android.widget.TextView
import androidx.test.core.app.ApplicationProvider
import io.github.adnanbkz.popout.model.AppThemeMode
import io.github.adnanbkz.popout.model.Lang
import io.github.adnanbkz.popout.service.OverlayViews
import io.github.adnanbkz.popout.ui.kit.Palette
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config

/** The floating pet's bubble buttons and the pet itself, as a screen reader and a finger meet them. */
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [35])
class OverlayAccessibilityTest {

    private val context = ApplicationProvider.getApplicationContext<android.content.Context>()
    private val density = context.resources.displayMetrics.density

    private fun answer(label: String, main: Boolean = false, onClick: () -> Unit = {}): TextView {
        val button = OverlayViews.answerButton(context, label, Lang.EN, Palette.of(AppThemeMode.PAPER, false), main, onClick)
        val unspecified = View.MeasureSpec.makeMeasureSpec(0, View.MeasureSpec.UNSPECIFIED)
        button.measure(unspecified, unspecified)
        return button
    }

    @Test
    fun bubbleAnswersAre48dpButtons() {
        for (main in listOf(true, false)) {
            var clicked = false
            val button = answer("OK", main) { clicked = true }
            assertTrue("${button.measuredHeight / density}dp tall", button.measuredHeight >= (48 * density).toInt())
            assertTrue("${button.measuredWidth / density}dp wide", button.measuredWidth >= (48 * density).toInt())
            assertEquals("android.widget.Button", button.createAccessibilityNodeInfo().className)
            button.performClick()
            assertTrue(clicked)
        }
    }

    @Test
    fun bubbleAnswersKeepTheirSidePadding() {
        // The review's repro: setting the background after the padding wiped the sides to 0dp, and
        // the text touched the edges of the button.
        val button = answer("Take me back", main = true)
        assertTrue("left padding ${button.paddingLeft / density}dp", button.paddingLeft >= (8 * density).toInt())
        assertTrue("right padding ${button.paddingRight / density}dp", button.paddingRight >= (8 * density).toInt())
        val textWidth = button.paint.measureText("Take me back").toInt()
        assertTrue(button.measuredWidth >= textWidth + button.paddingLeft + button.paddingRight)
    }

    @Test
    fun theFloatingPetHasANameAndOpensPopOutForScreenReaders() {
        val pet = View(context)
        var opened = false
        var patted = false
        OverlayViews.describePet(
            view = pet,
            petName = "Mofle",
            timerText = "12 min",
            lang = Lang.EN,
            previousPatActionId = View.NO_ID,
            onOpen = { opened = true },
            onPat = { patted = true }
        )
        assertEquals("Mofle, 12 min", pet.contentDescription)
        val info = pet.createAccessibilityNodeInfo()
        val labels = info.actionList.map { it.id to it.label?.toString() }
        assertTrue(labels.contains(AccessibilityNodeInfo.ACTION_CLICK to "Open pop_OUT"))
        assertTrue(labels.any { it.second == "Pet it" })
        pet.performAccessibilityAction(AccessibilityNodeInfo.ACTION_CLICK, null)
        assertTrue(opened)
        val patId = info.actionList.first { it.label?.toString() == "Pet it" }.id
        pet.performAccessibilityAction(patId, null)
        assertTrue(patted)
    }
}
