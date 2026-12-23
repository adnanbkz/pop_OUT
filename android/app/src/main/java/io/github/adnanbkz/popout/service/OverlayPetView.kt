package io.github.adnanbkz.popout.service

import android.annotation.SuppressLint
import android.content.Context
import android.graphics.Canvas
import android.graphics.Paint
import android.graphics.PorterDuff
import android.graphics.PorterDuffColorFilter
import android.graphics.Rect
import android.os.PowerManager
import android.view.View
import io.github.adnanbkz.popout.core.SpriteImportRules
import io.github.adnanbkz.popout.core.pets.Pace
import io.github.adnanbkz.popout.core.pets.Pet
import io.github.adnanbkz.popout.core.pets.PetPlayer
import io.github.adnanbkz.popout.data.PetPicture
import io.github.adnanbkz.popout.ui.kit.Art
import io.github.adnanbkz.popout.ui.kit.Motion
import io.github.adnanbkz.popout.ui.kit.PixelIcon

/**
 * The pet that stands over other apps. It rests much longer than the one inside the app, and with
 * the screen off or without a window it doesn't move at all (see PetPlayer).
 */
@SuppressLint("ViewConstructor")
internal class OverlayPetView(context: Context) : View(context) {

    private var picture: PetPicture? = null
    private var row = 0
    private var column = 0

    /** Which way it walks; the drawings look to the right. */
    var mirrored = false
        set(value) {
            if (field == value) return
            field = value
            invalidate()
        }

    private val player = PetPlayer(
        schedule = { delayMs, step ->
            val run = Runnable { step() }
            postDelayed(run, delayMs)
            val cancel: () -> Unit = { removeCallbacks(run) }
            cancel
        },
        show = { nextRow, nextColumn ->
            row = nextRow
            column = nextColumn
            invalidate()
        }
    )

    private val source = Rect()
    private val target = Rect()
    private val paint = Paint()
    private val heartPaint = Paint().apply { colorFilter = PorterDuffColorFilter(HEART_COLOUR, PorterDuff.Mode.SRC_IN) }
    private var heartStep = HEART_STEPS
    private val floatHearts = object : Runnable {
        override fun run() {
            heartStep++
            invalidate()
            if (heartStep < HEART_STEPS) postDelayed(this, HEART_STEP_MS)
        }
    }

    init {
        player.hold(true)
    }

    fun setPicture(value: PetPicture?) {
        picture = value
        paint.isFilterBitmap = value?.sharp == false
        invalidate()
    }

    fun setStill(stillPet: Boolean) {
        player.still = Motion.isStill(Motion.animatorScale(context), stillPet)
    }

    val still: Boolean get() = player.still

    fun live(pet: Pet, pose: String) = player.live(pet, pose, Pace.CALM)

    /** One thing, and back to resting. A question keeps insisting for a little while. */
    fun act(pet: Pet, clip: String, times: Int = 1) = player.play(pet, clip, back = true, times = times)

    /** The same movement until something else is asked for (while it is dragged or walks). */
    fun keep(pet: Pet, clip: String) = player.play(pet, clip)

    fun showHearts() {
        if (player.still) return
        removeCallbacks(floatHearts)
        heartStep = 0
        invalidate()
        postDelayed(floatHearts, HEART_STEP_MS)
    }

    override fun onAttachedToWindow() {
        super.onAttachedToWindow()
        player.hold(context.getSystemService(PowerManager::class.java)?.isInteractive == false)
    }

    override fun onDetachedFromWindow() {
        super.onDetachedFromWindow()
        player.hold(true)
        removeCallbacks(floatHearts)
    }

    // Nobody can see the pet with the screen off, so it stops waking the CPU.
    override fun onScreenStateChanged(screenState: Int) {
        super.onScreenStateChanged(screenState)
        player.hold(screenState != SCREEN_STATE_ON || !isAttachedToWindow)
    }

    override fun onDraw(canvas: Canvas) {
        super.onDraw(canvas)
        val drawing = picture ?: return
        val box = SpriteImportRules.frameIn(width, drawing.frameWidth, drawing.frameHeight, drawing.sharp)
        source.set(0, 0, drawing.frameWidth, drawing.frameHeight)
        source.offset(column * drawing.frameWidth, row * drawing.frameHeight)
        target.set(box.left, box.top, box.left + box.width, box.top + box.height)
        canvas.save()
        if (mirrored) canvas.scale(-1f, 1f, width / 2f, 0f)
        canvas.drawBitmap(drawing.bitmap, source, target, paint)
        canvas.restore()
        if (heartStep < HEART_STEPS) drawHearts(canvas)
    }

    private fun drawHearts(canvas: Canvas) {
        val square = (width / 96).coerceAtLeast(1)
        val side = PixelIcon.SIDE * square
        source.set(0, 0, PixelIcon.SIDE, PixelIcon.SIDE)
        source.offset(PixelIcon.HEART.ordinal * PixelIcon.SIDE, 0)
        for ((i, at) in HEARTS_AT.withIndex()) {
            // One after another, and gone at the end.
            val step = heartStep - i
            if (step !in 0 until HEART_STEPS - HEARTS_AT.size) continue
            val x = (width * at).toInt() - side / 2
            val y = height / 3 - step * 3 * square
            target.set(x, y, x + side, y + side)
            canvas.drawBitmap(Art.icons(context), source, target, heartPaint)
        }
    }

    private companion object {
        const val HEART_COLOUR = 0xFFF25C7A.toInt()
        const val HEART_STEPS = 10
        const val HEART_STEP_MS = 90L
        val HEARTS_AT = floatArrayOf(0.3f, 0.7f, 0.5f)
    }
}
