package io.github.adnanbkz.popout.service

import android.content.Context
import android.os.Looper
import android.view.View
import android.view.ViewGroup
import android.view.WindowManager
import android.widget.TextView
import androidx.test.core.app.ApplicationProvider
import io.github.adnanbkz.popout.core.AppCatalog
import io.github.adnanbkz.popout.core.I18n
import io.github.adnanbkz.popout.model.Lang
import io.github.adnanbkz.popout.model.Mood
import io.github.adnanbkz.popout.model.OverlayMessage
import io.github.adnanbkz.popout.model.PetSize
import org.junit.After
import org.junit.Assert.assertEquals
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

    /** Shows the real overlay with a "back to focus" bubble, as App Shield does, and lays it out. */
    private fun nudge(lang: Lang): ViewGroup {
        showPet(lang)
        val o = overlay!!
        o.showMessage(
            OverlayMessage(Mood.ALERT, "YouTube", "…", pkg = "com.google.android.youtube", showActions = true),
            lang
        )
        // Runs the window's first layout pass too.
        shadowOf(Looper.getMainLooper()).idle()
        val wm = context.getSystemService(WindowManager::class.java)
        val root = Shadow.extract<ShadowWindowManagerImpl>(wm).views.single() as ViewGroup
        val unspecified = View.MeasureSpec.makeMeasureSpec(0, View.MeasureSpec.UNSPECIFIED)
        root.measure(unspecified, unspecified)
        root.layout(0, 0, root.measuredWidth, root.measuredHeight)
        return root
    }

    private fun showPet(lang: Lang) {
        val o = overlay ?: FloatingPetOverlay(context, {}, {}, { _, _ -> }, {}, {}, {}).also { overlay = it }
        o.show(
            pet = AppCatalog.builtInPets.first(),
            customSpriteFile = null,
            size = PetSize.M,
            x = 0,
            y = 300,
            lang = lang,
            showTimer = false,
            timerText = null,
            mood = Mood.IDLE
        )
    }

    private fun View.actionsRow(): ActionsRow? = when (this) {
        is ActionsRow -> this
        is ViewGroup -> (0 until childCount).firstNotNullOfOrNull { getChildAt(it).actionsRow() }
        else -> null
    }

    private fun ActionsRow.labels(): List<String> = (0 until childCount).map { (getChildAt(it) as TextView).text.toString() }

    @Test
    fun arabicChosenInTheAppGivesARightToLeftBubbleOnAnEnglishPhone() {
        // The review's case: Android 8-12, phone in English, Arabic picked in pop_OUT. The app was
        // right-to-left but the bubble wasn't: "Got it" sat on the left and the buttons ran rightwards.
        assertEquals(View.LAYOUT_DIRECTION_LTR, context.resources.configuration.layoutDirection)
        val row = nudge(Lang.AR).actionsRow()!!
        assertEquals(
            listOf("overlay_got_it", "overlay_allow_once", "overlay_break_5m").map { I18n.t(Lang.AR, it) },
            row.labels()
        )
        assertEquals(View.LAYOUT_DIRECTION_RTL, row.layoutDirection)
        val gotIt = row.getChildAt(0)
        val allowOnce = row.getChildAt(1)
        // "Got it" starts at the right edge; the next button is to its left.
        assertEquals(row.width - row.paddingRight, gotIt.right)
        assertTrue("Allow once (${allowOnce.right}) left of Got it (${gotIt.left})", allowOnce.right <= gotIt.left)
    }

    @Test
    @Config(qualifiers = "ar-ldrtl")
    fun englishChosenInTheAppGivesALeftToRightBubbleOnAnArabicPhone() {
        assertEquals(View.LAYOUT_DIRECTION_RTL, context.resources.configuration.layoutDirection)
        val row = nudge(Lang.EN).actionsRow()!!
        assertEquals(View.LAYOUT_DIRECTION_LTR, row.layoutDirection)
        val gotIt = row.getChildAt(0)
        val allowOnce = row.getChildAt(1)
        assertEquals(row.paddingLeft, gotIt.left)
        assertTrue("Allow once (${allowOnce.left}) right of Got it (${gotIt.right})", allowOnce.left >= gotIt.right)
    }

    @Test
    fun switchingToArabicWhileThePetIsOutFlipsTheNextBubble() {
        // The pet is already on screen (and laid out) in English when Arabic is picked in pop_OUT.
        showPet(Lang.EN)
        shadowOf(Looper.getMainLooper()).idle()
        val row = nudge(Lang.AR).actionsRow()!!
        assertEquals(View.LAYOUT_DIRECTION_RTL, row.layoutDirection)
        assertEquals(row.width - row.paddingRight, row.getChildAt(0).right)
    }
}
