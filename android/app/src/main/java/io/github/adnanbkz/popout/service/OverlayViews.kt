package io.github.adnanbkz.popout.service

import android.content.Context
import android.util.TypedValue
import android.view.Gravity
import android.view.MotionEvent
import android.view.View
import android.widget.Button
import android.widget.TextView
import androidx.compose.ui.graphics.toArgb
import androidx.core.view.AccessibilityDelegateCompat
import androidx.core.view.ViewCompat
import androidx.core.view.accessibility.AccessibilityNodeInfoCompat
import io.github.adnanbkz.popout.core.I18n
import io.github.adnanbkz.popout.model.Lang
import io.github.adnanbkz.popout.ui.kit.BoxColours
import io.github.adnanbkz.popout.ui.kit.Corners
import io.github.adnanbkz.popout.ui.kit.Palette
import io.github.adnanbkz.popout.ui.kit.PixelBoxDrawable
import io.github.adnanbkz.popout.ui.kit.PixelFont
import io.github.adnanbkz.popout.ui.kit.pixelLetters
import io.github.adnanbkz.popout.ui.kit.square

/**
 * Small pieces of the floating pet built as plain Views, kept apart so their accessibility can be
 * tested (Robolectric) without putting a window on screen.
 */
internal object OverlayViews {
    private const val MIN_TOUCH_DP = 48

    /** Right-to-left for pop_OUT's right-to-left languages (Arabic), whatever the phone is set to. */
    fun layoutDirectionFor(lang: Lang): Int =
        if (lang.isRtl) View.LAYOUT_DIRECTION_RTL else View.LAYOUT_DIRECTION_LTR

    /**
     * One of the answers. Except for the [main] one it looks lower than it is: the view is at least
     * 48 dp each way, so it is as easy to hit.
     */
    fun answerButton(context: Context, label: String, lang: Lang, palette: Palette, main: Boolean, onClick: () -> Unit): TextView {
        val metrics = context.resources.displayMetrics
        fun dp(v: Int) = TypedValue.applyDimension(TypedValue.COMPLEX_UNIT_DIP, v.toFloat(), metrics).toInt()
        val p = context.square()
        val inset = if (main) 0 else dp(3)
        val lip = BoxColours.LIP * p

        fun look(pressed: Boolean) = with(palette) {
            val fill = if (main) brand else raise
            PixelBoxDrawable(
                BoxColours(
                    fill = fill.toArgb(),
                    line = ink.toArgb(),
                    up = (if (main && !pressed) brandUp else fill).toArgb(),
                    lip = (if (main) brandLip else edge).toArgb().takeUnless { pressed }
                ),
                Corners.MEDIUM, p, inset
            )
        }

        return TextView(context).apply {
            text = label
            setTextColor((if (main) palette.onBrand else palette.text).toArgb())
            pixelLetters(lang, PixelFont.BODY, if (main) 22f else 20f)
            gravity = Gravity.CENTER
            minHeight = dp(MIN_TOUCH_DP)
            minimumHeight = dp(MIN_TOUCH_DP)
            minWidth = dp(MIN_TOUCH_DP)
            minimumWidth = dp(MIN_TOUCH_DP)
            background = look(pressed = false)
            // After the background: setting one replaces the padding with the drawable's own.
            fun pad(pressed: Boolean) {
                val down = if (pressed) lip else 0
                setPadding(dp(10), dp(6) + inset + down, dp(10), dp(6) + inset + lip - down)
            }
            pad(false)
            setOnTouchListener { view, event ->
                val pressed = when (event.actionMasked) {
                    MotionEvent.ACTION_DOWN -> true
                    MotionEvent.ACTION_UP, MotionEvent.ACTION_CANCEL -> false
                    else -> return@setOnTouchListener false
                }
                view.background = look(pressed)
                pad(pressed)
                false
            }
            setOnClickListener { onClick() }
            // Announced as a button, not as plain text.
            ViewCompat.setAccessibilityDelegate(this, object : AccessibilityDelegateCompat() {
                override fun onInitializeAccessibilityNodeInfo(host: View, info: AccessibilityNodeInfoCompat) {
                    super.onInitializeAccessibilityNodeInfo(host, info)
                    info.className = Button::class.java.name
                }
            })
        }
    }

    /**
     * The floating pet for screen readers: its name and time left, "double-tap to open pop_OUT" and
     * a "Pet it" action, which also opens its little menu. The drag-and-tap gestures don't work with
     * a screen reader, so these are the only way in.
     */
    fun describePet(
        view: View,
        petName: String,
        timerText: String?,
        lang: Lang,
        previousPatActionId: Int,
        onOpen: () -> Unit,
        onPat: () -> Unit
    ): Int {
        view.contentDescription = listOfNotNull(petName.ifBlank { null }, timerText).joinToString(", ")
        view.importantForAccessibility = View.IMPORTANT_FOR_ACCESSIBILITY_YES
        ViewCompat.replaceAccessibilityAction(
            view,
            AccessibilityNodeInfoCompat.AccessibilityActionCompat.ACTION_CLICK,
            I18n.t(lang, "petMenuOpen")
        ) { _, _ ->
            onOpen()
            true
        }
        // Replace the earlier one (its label may be in another language now).
        if (previousPatActionId != View.NO_ID) ViewCompat.removeAccessibilityAction(view, previousPatActionId)
        return ViewCompat.addAccessibilityAction(view, I18n.t(lang, "petPat")) { _, _ ->
            onPat()
            true
        }
    }
}
