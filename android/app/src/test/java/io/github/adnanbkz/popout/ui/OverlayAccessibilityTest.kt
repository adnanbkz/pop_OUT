package io.github.adnanbkz.popout.ui

import android.view.View
import android.view.ViewGroup
import android.view.accessibility.AccessibilityNodeInfo
import androidx.test.core.app.ApplicationProvider
import io.github.adnanbkz.popout.model.Lang
import io.github.adnanbkz.popout.service.ActionsRow
import io.github.adnanbkz.popout.service.OverlayViews
import io.github.adnanbkz.popout.service.RowWrap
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
        ActionsRow(context).addView(chip)
        val unspecified = View.MeasureSpec.makeMeasureSpec(0, View.MeasureSpec.UNSPECIFIED)
        chip.measure(unspecified, unspecified)
        assertTrue("chip is ${chip.measuredHeight / density}dp tall", chip.measuredHeight >= (48 * density).toInt())
        val info = chip.createAccessibilityNodeInfo()
        assertEquals("android.widget.Button", info.className)
        chip.performClick()
        assertTrue(clicked)
    }

    @Test
    fun bubbleActionsKeepTheirSidePaddingAndAre48dpWide() {
        // The review's repro: setting the background after the padding wiped the sides to 0dp, so
        // "Got it" became a 27dp-wide squashed oval with the text touching its edges.
        val chip = OverlayViews.actionChip(context, "Got it", primary = true) {}
        ActionsRow(context).addView(chip)
        val unspecified = View.MeasureSpec.makeMeasureSpec(0, View.MeasureSpec.UNSPECIFIED)
        chip.measure(unspecified, unspecified)
        assertTrue("left padding ${chip.paddingLeft / density}dp", chip.paddingLeft >= (8 * density).toInt())
        assertTrue("right padding ${chip.paddingRight / density}dp", chip.paddingRight >= (8 * density).toInt())
        assertTrue("chip is ${chip.measuredWidth / density}dp wide", chip.measuredWidth >= (48 * density).toInt())
        val textWidth = chip.paint.measureText("Got it").toInt()
        assertTrue(chip.measuredWidth >= textWidth + chip.paddingLeft + chip.paddingRight)
    }

    @Test
    fun bubbleActionsThatDoNotFitMoveToTheNextLine() {
        // 200 wide: two 80-wide buttons fit side by side, the third goes below the first.
        val wrap = RowWrap.arrange(listOf(80, 80, 80), listOf(48, 48, 48), maxWidth = 200, gap = 5)
        assertEquals(listOf(0, 85, 0), wrap.xs)
        assertEquals(listOf(0, 0, 48), wrap.ys)
        assertEquals(165, wrap.width)
        assertEquals(96, wrap.height)
        // Everything fits: one line.
        val oneLine = RowWrap.arrange(listOf(50, 60), listOf(48, 48), maxWidth = 200, gap = 5)
        assertEquals(listOf(0, 55), oneLine.xs)
        assertEquals(48, oneLine.height)
        // A single button wider than the row still gets its own line (and is never placed at -x).
        val wide = RowWrap.arrange(listOf(30, 250), listOf(48, 48), maxWidth = 200, gap = 5)
        assertEquals(listOf(0, 0), wide.xs)
        assertEquals(listOf(0, 48), wide.ys)
    }

    @Test
    fun bubbleActionsStartAtTheRightInRightToLeftLanguages() {
        val row = ActionsRow(context)
        row.layoutDirection = View.LAYOUT_DIRECTION_RTL
        val first = View(context)
        val second = View(context)
        row.addView(first, ViewGroup.LayoutParams(50, 48))
        row.addView(second, ViewGroup.LayoutParams(70, 48))
        row.measure(
            View.MeasureSpec.makeMeasureSpec(200, View.MeasureSpec.EXACTLY),
            View.MeasureSpec.makeMeasureSpec(0, View.MeasureSpec.UNSPECIFIED)
        )
        row.layout(0, 0, 200, row.measuredHeight)
        assertEquals(150, first.left)
        assertEquals(80, second.left)
        assertEquals(48, row.measuredHeight)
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
