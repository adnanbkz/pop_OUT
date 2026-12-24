package io.github.adnanbkz.popout.service

import android.animation.ValueAnimator
import android.annotation.SuppressLint
import android.content.Context
import android.content.res.Configuration
import android.graphics.Canvas
import android.graphics.Paint
import android.graphics.PixelFormat
import android.graphics.Rect
import android.os.Build
import android.util.TypedValue
import android.view.Gravity
import android.view.HapticFeedbackConstants
import android.view.MotionEvent
import android.view.View
import android.view.View.MeasureSpec
import android.view.ViewConfiguration
import android.view.ViewGroup.LayoutParams.WRAP_CONTENT
import android.view.WindowManager
import android.widget.FrameLayout
import android.widget.LinearLayout
import android.widget.ScrollView
import android.widget.TextView
import androidx.compose.ui.graphics.toArgb
import androidx.compose.ui.unit.Density
import io.github.adnanbkz.popout.core.pets.Pet
import io.github.adnanbkz.popout.core.voice.label
import io.github.adnanbkz.popout.data.PetPictures
import io.github.adnanbkz.popout.model.Lang
import io.github.adnanbkz.popout.model.PetAnswer
import io.github.adnanbkz.popout.model.PetMessage
import io.github.adnanbkz.popout.model.PetSize
import io.github.adnanbkz.popout.ui.kit.BoxColours
import io.github.adnanbkz.popout.ui.kit.BubbleTail
import io.github.adnanbkz.popout.ui.kit.Corners
import io.github.adnanbkz.popout.ui.kit.Palette
import io.github.adnanbkz.popout.ui.kit.PixelBoxDrawable
import io.github.adnanbkz.popout.ui.kit.PixelFont
import io.github.adnanbkz.popout.ui.kit.pixelLetters
import io.github.adnanbkz.popout.ui.kit.square
import kotlin.math.abs
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext

/**
 * The pet over other apps: a small window with the pet, the time left under it, and a bubble with
 * what it says and the answers. It can be dragged anywhere; a tap pets it and opens its menu.
 * [PetStage] decides when it is there. Main thread only.
 */
internal class FloatingPetOverlay(
    private val context: Context,
    private val onAnswer: (PetAnswer) -> Unit,
    private val onPat: () -> Unit,
    private val onMoved: (x: Int, y: Int) -> Unit
) {
    /** Everything that decides how it looks. */
    data class Look(
        val pet: Pet,
        val size: PetSize,
        val x: Int,
        val y: Int,
        val lang: Lang,
        val palette: Palette,
        /** The clip it rests in. */
        val pose: String,
        /** The time left, or null for none. */
        val time: String?,
        val stillPet: Boolean,
        val haptics: Boolean,
        val inTheMiddle: Boolean,
        /** Name of the session's profile, for "Always goes with ...". */
        val profile: String
    )

    private val windowManager = context.getSystemService(Context.WINDOW_SERVICE) as WindowManager
    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.Main.immediate)
    private val p = context.square()

    private var parts: Parts? = null
    private var look: Look? = null
    private var message: PetMessage? = null
    private var patAction = View.NO_ID
    private var walk: ValueAnimator? = null

    /** One of the answers was just pressed. */
    private var answered = false
    private var leaving: Job? = null
    /** It has somewhere to go once [leaving] is over. */
    private var walksAfter = false

    // Where the pet is on the screen now. The window moves around it to fit the bubble.
    private var petX = 0
    private var petY = 0

    private class Parts(
        val root: FrameLayout,
        val column: LinearLayout,
        val petView: OverlayPetView,
        val time: TextView,
        val bubble: ScrollView,
        val tail: Tail,
        val window: WindowManager.LayoutParams
    )

    /** Shows the pet as [next] says, saying [words] (null for nothing). Only changes what is different. */
    fun show(next: Look, words: PetMessage?) {
        val before = look
        if (parts != null && next == before && words === message) return
        // A new theme or language changes every piece, so the window is built again.
        if (parts != null && (next.palette != before?.palette || next.lang != before.lang)) hide()
        val fresh = parts == null
        val views = parts ?: attach(next) ?: return
        look = next

        if (fresh || next.pet != before?.pet) loadPicture(views, next.pet)
        resize(views, next.size)
        views.petView.setStill(next.stillPet)
        if (fresh || next.pose != before?.pose || next.pet != before.pet) views.petView.live(next.pet, next.pose)
        showTime(views, next)
        if (fresh || words !== message) speak(views, next, words)
        val walks = walksAfter || !fresh && next.inTheMiddle != before?.inTheMiddle
        // Not yet: its window has to stay under a second tap (see leaveSlowly).
        walksAfter = walks && leaving?.isActive == true
        if (walks && !walksAfter) walkHome(views) else layoutAroundPet()
        patAction = OverlayViews.describePet(
            views.petView, next.pet.name, next.time, next.lang, patAction,
            onOpen = { onAnswer(PetAnswer.OPEN_APP) },
            onPat = { pat(views) }
        )
    }

    /** The letters were measured for another size. */
    private fun buildAgain() {
        val now = look ?: return
        val words = message
        hide()
        show(now, words)
    }

    fun hide() {
        walk?.cancel()
        walk = null
        leaving?.cancel()
        walksAfter = false
        parts?.let {
            try {
                windowManager.removeView(it.root)
            } catch (_: Exception) {
                // Android had already taken it away.
            }
        }
        parts = null
        look = null
        message = null
        patAction = View.NO_ID
    }

    // --- Building it ---

    // LEFT/TOP on purpose: the window is placed in raw screen pixels (drag deltas, saved spot),
    // which must not flip with a right-to-left language.
    @SuppressLint("RtlHardcoded")
    private fun attach(look: Look): Parts? {
        val letters = context.resources.configuration.fontScale
        val root = object : FrameLayout(context) {
            // The screen turned: the pet has to stay on it, and so does the bubble.
            override fun onConfigurationChanged(newConfig: Configuration?) {
                super.onConfigurationChanged(newConfig)
                post {
                    if (context.resources.configuration.fontScale != letters) return@post buildAgain()
                    placeAtHome()
                    layoutAroundPet()
                }
            }
        }.apply {
            clipChildren = false
            clipToPadding = false
            // The bubble reads in pop_OUT's language, not in the phone's. Before addView: a window
            // whose root still "inherits" gets the phone's direction forced on it at its first layout.
            layoutDirection = OverlayViews.layoutDirectionFor(look.lang)
            // Also a line that begins with "YouTube": by itself, each one goes by its first letter.
            textDirection = if (look.lang.isRtl) View.TEXT_DIRECTION_RTL else View.TEXT_DIRECTION_LTR
        }
        val corner = Gravity.TOP or Gravity.LEFT
        val bubble = ScrollView(context).apply {
            visibility = View.GONE
            background = PixelBoxDrawable(
                BoxColours(fill = look.palette.card.toArgb(), line = look.palette.ink.toArgb()), Corners.LARGE, p
            )
            // Room for its line, which also keeps what scrolls inside: the window itself doesn't
            // cut its views, for the hearts of the pet.
            setPadding(p, p, p, p)
            isScrollbarFadingEnabled = false
            // Screen readers announce what the pet says when the bubble appears.
            accessibilityLiveRegion = View.ACCESSIBILITY_LIVE_REGION_POLITE
        }
        root.addView(bubble, FrameLayout.LayoutParams(WRAP_CONTENT, WRAP_CONTENT, corner))
        val tail = Tail(context, look.palette, p).apply { visibility = View.GONE }
        root.addView(tail, FrameLayout.LayoutParams(WRAP_CONTENT, WRAP_CONTENT, corner))

        val column = LinearLayout(context).apply {
            orientation = LinearLayout.VERTICAL
            gravity = Gravity.CENTER_HORIZONTAL
        }
        val petView = OverlayPetView(context)
        val side = sideOf(look.size)
        column.addView(petView, LinearLayout.LayoutParams(side, side))
        val time = TextView(context).apply {
            setTextColor(look.palette.onBar.toArgb())
            pixelLetters(look.lang, PixelFont.BODY, 18f)
            // With big letters it takes two lines.
            gravity = Gravity.CENTER
            background = PixelBoxDrawable(BoxColours(fill = look.palette.bar.toArgb()), Corners.SMALL, p)
            setPadding(dp(10), dp(5), dp(10), dp(5))
            visibility = View.GONE
        }
        column.addView(time, LinearLayout.LayoutParams(WRAP_CONTENT, WRAP_CONTENT))
        root.addView(column, FrameLayout.LayoutParams(WRAP_CONTENT, WRAP_CONTENT, corner))

        val window = WindowManager.LayoutParams(
            WRAP_CONTENT, WRAP_CONTENT,
            WindowManager.LayoutParams.TYPE_APPLICATION_OVERLAY,
            WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE or WindowManager.LayoutParams.FLAG_LAYOUT_IN_SCREEN,
            PixelFormat.TRANSLUCENT
        ).apply { gravity = corner }

        val views = Parts(root, column, petView, time, bubble, tail, window)
        this.look = look
        parts = views
        placeAtHome()
        window.x = petX
        window.y = petY
        petView.setOnTouchListener(Gestures(views))
        return try {
            windowManager.addView(root, window)
            views
        } catch (_: Exception) {
            // The permission went away a moment ago.
            parts = null
            this.look = null
            null
        }
    }

    private fun sideOf(size: PetSize): Int = with(Density(context.resources.displayMetrics.density)) { square(size.zoomDp) } * CELL

    private fun resize(views: Parts, size: PetSize) {
        val side = sideOf(size)
        val lp = views.petView.layoutParams
        if (lp.width == side) return
        lp.width = side
        lp.height = side
        views.petView.layoutParams = lp
    }

    private fun loadPicture(views: Parts, pet: Pet) {
        PetPictures.cached(pet.sheet)?.let { return views.petView.setPicture(it) }
        scope.launch {
            val picture = withContext(Dispatchers.IO) { PetPictures.load(context, pet.sheet) }
            // The pet may have changed, or gone, while it was being read.
            if (parts === views && look?.pet == pet) views.petView.setPicture(picture)
        }
    }

    private fun showTime(views: Parts, look: Look) {
        views.time.text = look.time.orEmpty()
        views.time.visibility = if (look.time == null) View.GONE else View.VISIBLE
    }

    // --- The bubble ---

    private fun speak(views: Parts, look: Look, words: PetMessage?) {
        message = words
        leaving?.cancel()
        if (words == null && answered) return leaveSlowly(views)
        views.bubble.removeAllViews()
        views.bubble.visibility = if (words == null) View.GONE else View.VISIBLE
        views.tail.visibility = views.bubble.visibility
        if (words == null) return

        val inside = LinearLayout(context).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(dp(16) - p, dp(12) - p, dp(16) - p, dp(12) - p)
        }
        words.about?.let { inside.addView(line(it, look, look.palette.muted.toArgb(), 18f)) }
        inside.addView(line(words.text, look, look.palette.text.toArgb(), 20f))
        addAnswers(inside, look, words)
        views.bubble.addView(inside, FrameLayout.LayoutParams(FrameLayout.LayoutParams.MATCH_PARENT, WRAP_CONTENT))

        val asks = words.pkg != null
        views.petView.act(look.pet, words.clip, times = if (words.answers.isEmpty()) 1 else INSIST_TIMES)
        if (asks && look.haptics) views.petView.performHapticFeedback(HapticFeedbackConstants.LONG_PRESS)
    }

    /**
     * After an answer the bubble isn't seen any more, but its place stays the pet's for a moment: the
     * second tap of a quick double one would press whatever the app below has there.
     */
    private fun leaveSlowly(views: Parts) {
        views.bubble.visibility = View.INVISIBLE
        views.tail.visibility = View.INVISIBLE
        leaving = scope.launch {
            delay(ViewConfiguration.getDoubleTapTimeout().toLong())
            speak(views, look ?: return@launch, null)
            if (walksAfter) walkHome(views) else layoutAroundPet()
            walksAfter = false
        }
    }

    private fun line(text: String, look: Look, colour: Int, sp: Float) = TextView(context).apply {
        this.text = text
        setTextColor(colour)
        pixelLetters(look.lang, PixelFont.BODY, sp)
        gravity = Gravity.CENTER
        setLineSpacing(0f, 1.1f)
    }

    private fun addAnswers(inside: LinearLayout, look: Look, words: PetMessage) {
        if (words.answers.isEmpty()) return
        val first = words.answers.first().takeIf { it == PetAnswer.TAKE_ME_BACK || it == PetAnswer.CARRY_ON }
        fun button(answer: PetAnswer) = OverlayViews.answerButton(
            context, answer.label(look.lang, look.profile), look.lang, look.palette, main = answer == first
        ) {
            answered = true
            onAnswer(answer)
            answered = false
        }

        // One below the other: long translations and big letters always fit.
        words.answers.sortedBy { it != first }.forEachIndexed { i, answer ->
            val wide = LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, WRAP_CONTENT)
            inside.addView(button(answer), wide.apply { topMargin = dp(if (i == 0) 10 else 2) })
        }
    }

    // --- Where it is ---

    private fun screen(): Rect =
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
            Rect(windowManager.currentWindowMetrics.bounds)
        } else {
            context.resources.displayMetrics.let { Rect(0, 0, it.widthPixels, it.heightPixels) }
        }

    /** The spot the person chose, or as near as this screen allows; the middle if it is looking for them. */
    private fun home(): Pair<Int, Int> {
        val look = look ?: return petX to petY
        val side = sideOf(look.size)
        val screen = screen()
        // A bit below the middle, so what it says fits above it.
        if (look.inTheMiddle) return (screen.width() - side) / 2 to (screen.height() - side) * 3 / 5
        return inside(look.x, look.y, side, side + dp(TIME_ROOM_DP))
    }

    private fun inside(x: Int, y: Int, width: Int, height: Int): Pair<Int, Int> {
        val screen = screen()
        val top = dp(TOP_DP)
        return x.coerceIn(0, (screen.width() - width).coerceAtLeast(0)) to
            y.coerceIn(top, (screen.height() - height - dp(EDGE_DP)).coerceAtLeast(top))
    }

    private fun placeAtHome() {
        walk?.cancel()
        val (x, y) = home()
        petX = x
        petY = y
    }

    /** It goes there on foot, so nobody wonders where it went. */
    private fun walkHome(views: Parts) {
        val look = look ?: return
        val (toX, toY) = home()
        walk?.cancel()
        if (views.petView.still) {
            placeAtHome()
            return layoutAroundPet()
        }
        val fromX = petX
        val fromY = petY
        views.petView.mirrored = toX < fromX
        views.petView.keep(look.pet, "run")
        walk = ValueAnimator.ofFloat(0f, 1f).apply {
            duration = WALK_MS
            addUpdateListener {
                val part = it.animatedValue as Float
                petX = fromX + ((toX - fromX) * part).toInt()
                petY = fromY + ((toY - fromY) * part).toInt()
                layoutAroundPet()
                if (part == 1f) arrive(views)
            }
            start()
        }
    }

    private fun arrive(views: Parts) {
        walk = null
        val look = look ?: return
        views.petView.mirrored = false
        views.petView.live(look.pet, look.pose)
        message?.let { views.petView.act(look.pet, it.clip, INSIST_TIMES) }
    }

    /**
     * Moves the window so the pet stays exactly where it is on screen, with the bubble beside it
     * when it speaks (see [BubblePlacement]).
     */
    private fun layoutAroundPet() {
        val views = parts ?: return
        val free = MeasureSpec.makeMeasureSpec(0, MeasureSpec.UNSPECIFIED)
        if (views.bubble.visibility != View.GONE) {
            val screen = screen()
            views.column.measure(free, free)
            val place = BubblePlacement.place(
                petX = petX, petY = petY,
                petW = views.column.measuredWidth, petH = views.column.measuredHeight,
                widest = spToPx(BUBBLE_WIDTH), leastBeside = minOf(spToPx(BESIDE_WIDTH), dp(BESIDE_ENOUGH_DP)),
                gap = (BubbleTail.HEIGHT - 1) * p,
                screenW = screen.width(), screenH = screen.height(),
                topInset = dp(TOP_DP), edge = dp(EDGE_DP)
            ) { width ->
                views.bubble.measure(MeasureSpec.makeMeasureSpec(width, MeasureSpec.EXACTLY), free)
                views.bubble.measuredHeight
            }
            move(views.column, place.petOffsetX, place.petOffsetY)
            move(views.bubble, place.bubbleOffsetX, place.bubbleOffsetY, place.bubbleW, place.bubbleH)
            pointAtPet(views, place)
            views.window.x = place.windowX
            views.window.y = place.windowY
        } else {
            move(views.column, 0, 0)
            views.window.x = petX
            views.window.y = petY
        }
        try {
            windowManager.updateViewLayout(views.root, views.window)
        } catch (_: Exception) {
            // Not attached yet, or already gone.
        }
    }

    /** The point of the bubble goes over its line, towards the middle of the pet. */
    private fun pointAtPet(views: Parts, place: OverlayPlacement) {
        val long = BubbleTail.WIDTH * p
        val short = BubbleTail.HEIGHT * p
        val round = Corners.LARGE.cuts.size * p
        fun along(petMiddle: Int, start: Int, length: Int) =
            (petMiddle - long / 2).coerceIn(start + round, (start + length - round - long).coerceAtLeast(start + round))

        val x = place.bubbleOffsetX
        val y = place.bubbleOffsetY
        val acrossX = along(place.petOffsetX + views.column.measuredWidth / 2, x, place.bubbleW)
        val acrossY = along(place.petOffsetY + views.column.measuredHeight / 2, y, place.bubbleH)
        views.tail.side = place.side
        when (place.side) {
            BubbleSide.ABOVE -> move(views.tail, acrossX, y + place.bubbleH - p, long, short)
            BubbleSide.BELOW -> move(views.tail, acrossX, y + p - short, long, short)
            BubbleSide.LEFT -> move(views.tail, x + place.bubbleW - p, acrossY, short, long)
            BubbleSide.RIGHT -> move(views.tail, x + p - short, acrossY, short, long)
        }
    }

    private fun move(view: View, x: Int, y: Int, width: Int? = null, height: Int? = null) {
        val lp = view.layoutParams as FrameLayout.LayoutParams
        lp.leftMargin = x
        lp.topMargin = y
        width?.let { lp.width = it }
        height?.let { lp.height = it }
        view.layoutParams = lp
    }

    // --- Touching it ---

    private fun pat(views: Parts) {
        views.petView.showHearts()
        if (look?.haptics == true) views.petView.performHapticFeedback(HapticFeedbackConstants.VIRTUAL_KEY)
        onPat()
    }

    /** Drag to move it, tap to pet it. */
    private inner class Gestures(private val views: Parts) : View.OnTouchListener {
        private var downX = 0f
        private var downY = 0f
        private var startX = 0
        private var startY = 0
        private var dragging = false

        // A screen reader uses the actions of OverlayViews.describePet instead of touches.
        @SuppressLint("ClickableViewAccessibility")
        override fun onTouch(view: View, event: MotionEvent): Boolean {
            val look = look ?: return false
            when (event.actionMasked) {
                MotionEvent.ACTION_DOWN -> {
                    walk?.cancel()
                    downX = event.rawX
                    downY = event.rawY
                    startX = petX
                    startY = petY
                    dragging = false
                }
                MotionEvent.ACTION_MOVE -> {
                    val dx = event.rawX - downX
                    val dy = event.rawY - downY
                    if (!dragging && (abs(dx) > dp(6) || abs(dy) > dp(6))) {
                        dragging = true
                        views.petView.keep(look.pet, "drag")
                    }
                    if (dragging) {
                        val (x, y) = inside(startX + dx.toInt(), startY + dy.toInt(), views.column.width, views.column.height)
                        petX = x
                        petY = y
                        layoutAroundPet()
                    }
                }
                MotionEvent.ACTION_UP -> if (dragging) drop(look) else pat(views)
                MotionEvent.ACTION_CANCEL -> if (dragging) drop(look)
                else -> return false
            }
            return true
        }

        private fun drop(look: Look) {
            views.petView.live(look.pet, look.pose)
            views.petView.act(look.pet, "land")
            onMoved(petX, petY)
        }
    }

    private fun dp(value: Int): Int =
        TypedValue.applyDimension(TypedValue.COMPLEX_UNIT_DIP, value.toFloat(), context.resources.displayMetrics).toInt()

    /** Bigger letters need a wider bubble. */
    private fun spToPx(value: Float): Int =
        TypedValue.applyDimension(TypedValue.COMPLEX_UNIT_SP, value, context.resources.displayMetrics).toInt()

    /** The point of the bubble, towards the pet. */
    @SuppressLint("ViewConstructor")
    private class Tail(context: Context, private val palette: Palette, private val p: Int) : View(context) {
        private val paint = Paint()
        private val box = Rect()

        var side = BubbleSide.ABOVE
            set(value) {
                field = value
                invalidate()
            }

        override fun onDraw(canvas: Canvas) {
            // Drawn as if the bubble were above or below; beside the pet, with its sides swapped.
            val beside = side == BubbleSide.LEFT || side == BubbleSide.RIGHT
            val ahead = side == BubbleSide.ABOVE || side == BubbleSide.LEFT
            val start = if (ahead) 0 else BubbleTail.HEIGHT * p
            BubbleTail.paint(palette.ink.toArgb(), palette.card.toArgb(), 0, start, p, down = ahead) { colour, l, t, r, b ->
                paint.color = colour
                if (beside) box.set(t, l, b, r) else box.set(l, t, r, b)
                canvas.drawRect(box, paint)
            }
        }
    }

    private companion object {
        const val CELL = 48
        const val TOP_DP = 24
        const val EDGE_DP = 8
        const val TIME_ROOM_DP = 32
        const val BUBBLE_WIDTH = 264f
        /** The least width of a bubble beside the pet: this many sp, or this many dp with big letters. */
        const val BESIDE_WIDTH = 200f
        const val BESIDE_ENOUGH_DP = 300
        const val INSIST_TIMES = 4
        const val WALK_MS = 700L
    }
}
