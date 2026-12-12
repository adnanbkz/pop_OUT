package io.github.adnanbkz.popout.ui

import android.view.View
import android.view.accessibility.AccessibilityNodeInfo
import android.widget.LinearLayout
import androidx.test.core.app.ApplicationProvider
import io.github.adnanbkz.popout.model.Lang
import io.github.adnanbkz.popout.service.OverlayViews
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

    @Test
    fun bubbleActionsAre48dpTallButtons() {
        var clicked = false
        val chip = OverlayViews.actionChip(context, "Got it", primary = true) { clicked = true }
        LinearLayout(context).addView(chip)
        val unspecified = View.MeasureSpec.makeMeasureSpec(0, View.MeasureSpec.UNSPECIFIED)
        chip.measure(unspecified, unspecified)
        assertTrue("chip is ${chip.measuredHeight / density}dp tall", chip.measuredHeight >= (48 * density).toInt())
        val info = chip.createAccessibilityNodeInfo()
        assertEquals("android.widget.Button", info.className)
        chip.performClick()
        assertTrue(clicked)
    }

    @Test
    fun theFloatingPetHasANameAndOpensPopOutForScreenReaders() {
        val pet = View(context)
        var opened = false
        var patted = false
        OverlayViews.describePet(
            view = pet,
            petName = "Pip",
            timerText = "12 min",
            lang = Lang.EN,
            previousPatActionId = View.NO_ID,
            onOpen = { opened = true },
            onPat = { patted = true }
        )
        assertEquals("Pip, 12 min", pet.contentDescription)
        val info = pet.createAccessibilityNodeInfo()
        val labels = info.actionList.map { it.id to it.label?.toString() }
        assertTrue(labels.contains(AccessibilityNodeInfo.ACTION_CLICK to "Open pop_OUT"))
        assertTrue(labels.any { it.second == "Pat" })
        pet.performAccessibilityAction(AccessibilityNodeInfo.ACTION_CLICK, null)
        assertTrue(opened)
        val patId = info.actionList.first { it.label?.toString() == "Pat" }.id
        pet.performAccessibilityAction(patId, null)
        assertTrue(patted)
    }
}
