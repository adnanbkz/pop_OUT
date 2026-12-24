package io.github.adnanbkz.popout.ui.kit

import android.content.Context
import android.graphics.Canvas
import android.graphics.ColorFilter
import android.graphics.Paint
import android.graphics.PixelFormat
import android.graphics.Rect
import android.graphics.Typeface
import android.graphics.drawable.Drawable
import android.util.TypedValue
import android.widget.TextView
import androidx.core.content.res.ResourcesCompat
import androidx.compose.ui.unit.Density
import io.github.adnanbkz.popout.model.Lang

/** A box of the design kit for plain Views, which is what the floating pet is made of. */
internal class PixelBoxDrawable(
    private val colours: BoxColours<Int>,
    private val corners: Corners,
    private val p: Int,
    /** Room above and below, for buttons that are easier to hit than they look. */
    private val insetY: Int = 0
) : Drawable() {
    private val paint = Paint()

    override fun draw(canvas: Canvas) {
        val box: Rect = bounds
        canvas.save()
        canvas.translate(box.left.toFloat(), (box.top + insetY).toFloat())
        colours.paint(box.width(), box.height() - 2 * insetY, p, corners) { colour, l, t, r, b ->
            paint.color = colour
            canvas.drawRect(l.toFloat(), t.toFloat(), r.toFloat(), b.toFloat(), paint)
        }
        canvas.restore()
    }

    override fun setAlpha(alpha: Int) = Unit
    override fun setColorFilter(colorFilter: ColorFilter?) = Unit

    @Deprecated("Android ignores it, but still asks for it")
    override fun getOpacity(): Int = PixelFormat.TRANSLUCENT
}

/** One of the app's squares, in pixels. */
internal fun Context.square(): Int = with(Density(resources.displayMetrics.density)) { square() }

/** The pixel letters at an even size, or the phone's own for scripts they don't have. */
internal fun TextView.pixelLetters(lang: Lang, font: PixelFont, sp: Float) {
    val metrics = resources.displayMetrics
    includeFontPadding = false
    if (lang.latinScript) {
        typeface = ResourcesCompat.getFont(context, font.res)
        setTextSize(
            TypedValue.COMPLEX_UNIT_PX,
            font.evenPx(TypedValue.applyDimension(TypedValue.COMPLEX_UNIT_SP, sp, metrics))
        )
    } else {
        typeface = Typeface.DEFAULT_BOLD
        setTextSize(TypedValue.COMPLEX_UNIT_SP, sp * 0.8f)
    }
}
