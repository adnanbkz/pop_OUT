package io.github.adnanbkz.popout.service

import android.annotation.SuppressLint
import android.content.Context
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Paint
import android.graphics.Path
import android.graphics.PixelFormat
import android.graphics.Rect
import android.graphics.RectF
import android.graphics.Typeface
import android.graphics.drawable.GradientDrawable
import android.os.Handler
import android.os.Looper
import android.os.PowerManager
import android.os.SystemClock
import android.util.TypedValue
import android.view.Gravity
import android.view.MotionEvent
import android.view.View
import android.view.WindowManager
import android.widget.LinearLayout
import android.widget.TextView
import io.github.adnanbkz.popout.core.I18n
import io.github.adnanbkz.popout.core.SpriteCadence
import io.github.adnanbkz.popout.model.Lang
import io.github.adnanbkz.popout.model.Mood
import io.github.adnanbkz.popout.model.OverlayMessage
import io.github.adnanbkz.popout.model.PetDescriptor
import io.github.adnanbkz.popout.model.PetSize
import java.io.File
import kotlin.math.abs
import kotlin.math.max
import kotlin.math.min
import kotlin.math.sin

/**
 * Native draggable WindowManager floating desktop-pet overlay.
 * Renders the 4x5 pixel sprite sheet directly on a lightweight View Canvas (at most ~10 FPS,
 * resting between idle cycles and paused while the screen is off)
 * with smooth drag, tap-to-pat bounce + rising vector hearts, double-tap to open pop_OUT,
 * live timer pill, and an auto-dismissing speech bubble with quick actions.
 */
class FloatingPetOverlay(
    private val context: Context,
    private val onPat: () -> Unit,
    private val onDoubleTap: () -> Unit,
    private val onPositionSaved: (Int, Int) -> Unit,
    private val onGotIt: () -> Unit,
    private val onAllowOnce: (String) -> Unit,
    private val onBreak5m: () -> Unit
) {
    private val windowManager = context.getSystemService(Context.WINDOW_SERVICE) as WindowManager
    private val mainHandler = Handler(Looper.getMainLooper())

    private var rootContainer: LinearLayout? = null
    private var bubbleContainer: LinearLayout? = null
    private var bubbleTitleView: TextView? = null
    private var bubbleBodyView: TextView? = null
    private var bubbleActionsRow: LinearLayout? = null
    private var spriteView: OverlaySpriteView? = null
    private var timerPillView: TextView? = null
    private var layoutParams: WindowManager.LayoutParams? = null

    private var currentLang: Lang = Lang.EN
    private var currentPetId: String = ""
    private var isAttached: Boolean = false
    private var autoHideRunnable: Runnable? = null

    /**
     * Runs right away when already on the main thread, so calls apply in the order they were made.
     * (Posting everything let an old "show" land after a newer timer update and leave a stale time
     * on the pill.)
     */
    private inline fun onMain(crossinline block: () -> Unit) {
        if (Looper.myLooper() == Looper.getMainLooper()) block() else mainHandler.post { block() }
    }

    fun show(
        pet: PetDescriptor,
        customSpriteFile: File?,
        size: PetSize,
        x: Int,
        y: Int,
        lang: Lang,
        showTimer: Boolean,
        timerText: String?,
        mood: Mood
    ) {
        currentLang = lang
        if (!PermissionsHelper.hasOverlayPermission(context)) return

        onMain {
            if (!isAttached) {
                createAndAttach(pet, customSpriteFile, size, x, y)
            } else {
                updatePetAndSize(pet, customSpriteFile, size)
            }
            spriteView?.setMood(mood)
            updateTimer(showTimer, timerText)
        }
    }

    fun updateTimer(showTimer: Boolean, timerText: String?) {
        onMain {
            val pill = timerPillView ?: return@onMain
            if (showTimer && !timerText.isNullOrBlank()) {
                pill.text = timerText
                pill.visibility = View.VISIBLE
            } else {
                pill.visibility = View.GONE
            }
        }
    }

    fun updateMood(mood: Mood) {
        onMain {
            spriteView?.setMood(mood)
        }
    }

    fun showMessage(msg: OverlayMessage, lang: Lang) {
        currentLang = lang
        onMain {
            val bubble = bubbleContainer ?: return@onMain
            spriteView?.setMood(msg.mood)
            bubbleTitleView?.text = msg.title
            bubbleBodyView?.text = msg.body

            val actionsRow = bubbleActionsRow
            actionsRow?.removeAllViews()
            if (msg.showActions) {
                actionsRow?.visibility = View.VISIBLE
                actionsRow?.addView(makeActionChip(I18n.t(lang, "overlay_got_it"), primary = true) {
                    hideBubble()
                    onGotIt()
                })
                if (!msg.pkg.isNullOrBlank()) {
                    actionsRow?.addView(makeActionChip(I18n.t(lang, "overlay_allow_once"), primary = false) {
                        hideBubble()
                        onAllowOnce(msg.pkg)
                    })
                }
                actionsRow?.addView(makeActionChip(I18n.t(lang, "overlay_break_5m"), primary = false) {
                    hideBubble()
                    onBreak5m()
                })
            } else {
                actionsRow?.visibility = View.GONE
            }

            bubble.visibility = View.VISIBLE
            autoHideRunnable?.let { mainHandler.removeCallbacks(it) }
            val delayMs = if (msg.showActions) 11_000L else 4_500L
            val runnable = Runnable { hideBubble() }
            autoHideRunnable = runnable
            mainHandler.postDelayed(runnable, delayMs)
        }
    }

    fun hideBubble() {
        onMain {
            autoHideRunnable?.let { mainHandler.removeCallbacks(it) }
            bubbleContainer?.visibility = View.GONE
        }
    }

    fun triggerPatVisual() {
        onMain {
            spriteView?.triggerPat()
        }
    }

    fun hide() {
        onMain {
            autoHideRunnable?.let { mainHandler.removeCallbacks(it) }
            if (isAttached) {
                try {
                    spriteView?.stopAnimating()
                    rootContainer?.let { windowManager.removeView(it) }
                } catch (_: Exception) {
                }
            }
            isAttached = false
            rootContainer = null
            bubbleContainer = null
            spriteView = null
            timerPillView = null
            layoutParams = null
            // The next show() builds a brand-new sprite view with no bitmap, so forget which pet was loaded.
            currentPetId = ""
        }
    }

    @SuppressLint("ClickableViewAccessibility")
    private fun createAndAttach(
        pet: PetDescriptor,
        customSpriteFile: File?,
        size: PetSize,
        startX: Int,
        startY: Int
    ) {
        val container = LinearLayout(context).apply {
            orientation = LinearLayout.VERTICAL
            gravity = Gravity.CENTER_HORIZONTAL
            clipChildren = false
            clipToPadding = false
        }

        // Speech bubble (above the pet)
        val bubble = LinearLayout(context).apply {
            orientation = LinearLayout.VERTICAL
            visibility = View.GONE
            setPadding(dp(12), dp(10), dp(12), dp(10))
            background = GradientDrawable().apply {
                setColor(Color.parseColor("#EE111720"))
                cornerRadius = dp(16).toFloat()
                setStroke(dp(1), Color.parseColor("#3322C58B"))
            }
            elevation = dp(8).toFloat()
        }
        val titleTv = TextView(context).apply {
            setTextColor(Color.parseColor("#F8FAFC"))
            setTextSize(TypedValue.COMPLEX_UNIT_SP, 12.5f)
            typeface = Typeface.DEFAULT_BOLD
            maxLines = 1
        }
        val bodyTv = TextView(context).apply {
            setTextColor(Color.parseColor("#CBD5E1"))
            setTextSize(TypedValue.COMPLEX_UNIT_SP, 11.5f)
            maxLines = 3
            setPadding(0, dp(2), 0, 0)
        }
        val actionsRow = LinearLayout(context).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.START
            setPadding(0, dp(8), 0, 0)
            visibility = View.GONE
        }
        bubble.addView(titleTv)
        bubble.addView(bodyTv)
        bubble.addView(actionsRow)

        val bubbleLp = LinearLayout.LayoutParams(dp(224), LinearLayout.LayoutParams.WRAP_CONTENT).apply {
            bottomMargin = dp(6)
        }
        container.addView(bubble, bubbleLp)

        // Sprite canvas
        val sView = OverlaySpriteView(context)
        val petPx = dp(size.dp)
        val spriteLp = LinearLayout.LayoutParams(petPx, petPx)
        container.addView(sView, spriteLp)

        // Live timer pill underneath pet
        val pill = TextView(context).apply {
            setTextColor(Color.parseColor("#F8FAFC"))
            setTextSize(TypedValue.COMPLEX_UNIT_SP, 11f)
            typeface = Typeface.MONOSPACE
            fontFeatureSettings = "tnum"
            setPadding(dp(10), dp(3), dp(10), dp(3))
            background = GradientDrawable().apply {
                setColor(Color.parseColor("#DD0E141C"))
                cornerRadius = dp(99).toFloat()
                setStroke(dp(1), Color.parseColor("#4422C58B"))
            }
            visibility = View.GONE
        }
        val pillLp = LinearLayout.LayoutParams(
            LinearLayout.LayoutParams.WRAP_CONTENT,
            LinearLayout.LayoutParams.WRAP_CONTENT
        ).apply {
            topMargin = dp(2)
        }
        container.addView(pill, pillLp)

        val metrics = context.resources.displayMetrics
        val safeX = startX.coerceIn(0, max(0, metrics.widthPixels - petPx))
        val safeY = startY.coerceIn(dp(36), max(dp(36), metrics.heightPixels - petPx - dp(96)))

        val params = WindowManager.LayoutParams(
            WindowManager.LayoutParams.WRAP_CONTENT,
            WindowManager.LayoutParams.WRAP_CONTENT,
            WindowManager.LayoutParams.TYPE_APPLICATION_OVERLAY,
            WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE or
                WindowManager.LayoutParams.FLAG_LAYOUT_IN_SCREEN,
            PixelFormat.TRANSLUCENT
        ).apply {
            gravity = Gravity.TOP or Gravity.START
            x = safeX
            y = safeY
        }

        // Smooth drag + tap-to-pat + double-tap-to-open gesture handler on sprite
        var downRawX = 0f
        var downRawY = 0f
        var startWinX = 0
        var startWinY = 0
        var dragging = false
        var lastTapAtMs = 0L

        sView.setOnTouchListener { _, ev ->
            val lp = layoutParams ?: return@setOnTouchListener false
            when (ev.actionMasked) {
                MotionEvent.ACTION_DOWN -> {
                    downRawX = ev.rawX
                    downRawY = ev.rawY
                    startWinX = lp.x
                    startWinY = lp.y
                    dragging = false
                    true
                }
                MotionEvent.ACTION_MOVE -> {
                    val dx = ev.rawX - downRawX
                    val dy = ev.rawY - downRawY
                    if (!dragging && (abs(dx) > dp(6) || abs(dy) > dp(6))) {
                        dragging = true
                    }
                    if (dragging) {
                        val dm = context.resources.displayMetrics
                        val maxX = max(0, dm.widthPixels - container.width.coerceAtLeast(petPx))
                        val maxY = max(0, dm.heightPixels - container.height.coerceAtLeast(petPx))
                        lp.x = (startWinX + dx.toInt()).coerceIn(0, maxX)
                        lp.y = (startWinY + dy.toInt()).coerceIn(dp(24), maxY)
                        try {
                            windowManager.updateViewLayout(container, lp)
                        } catch (_: Exception) {
                        }
                    }
                    true
                }
                MotionEvent.ACTION_UP -> {
                    if (dragging) {
                        onPositionSaved(lp.x, lp.y)
                    } else {
                        val now = SystemClock.uptimeMillis()
                        if (now - lastTapAtMs < 320L) {
                            lastTapAtMs = 0L
                            onDoubleTap()
                        } else {
                            lastTapAtMs = now
                            sView.triggerPat()
                            onPat()
                        }
                    }
                    true
                }
                else -> false
            }
        }

        try {
            windowManager.addView(container, params)
            rootContainer = container
            bubbleContainer = bubble
            bubbleTitleView = titleTv
            bubbleBodyView = bodyTv
            bubbleActionsRow = actionsRow
            spriteView = sView
            timerPillView = pill
            layoutParams = params
            isAttached = true
            updatePetAndSize(pet, customSpriteFile, size)
            sView.startAnimating()
        } catch (_: Exception) {
            isAttached = false
        }
    }

    private fun updatePetAndSize(pet: PetDescriptor, customSpriteFile: File?, size: PetSize) {
        val sView = spriteView ?: return
        if (SpriteSlot.needsBitmap(currentPetId, pet.id, sView.hasBitmap)) {
            currentPetId = pet.id
            val bmp = loadSpriteBitmap(pet, customSpriteFile)
            sView.setBitmap(bmp, pixelated = pet.pixelated)
        }
        val petPx = dp(size.dp)
        val lp = sView.layoutParams
        if (lp != null && (lp.width != petPx || lp.height != petPx)) {
            lp.width = petPx
            lp.height = petPx
            sView.layoutParams = lp
            rootContainer?.let { container ->
                layoutParams?.let { wlp ->
                    try {
                        windowManager.updateViewLayout(container, wlp)
                    } catch (_: Exception) {
                    }
                }
            }
        }
    }

    private fun loadSpriteBitmap(pet: PetDescriptor, customFile: File?): Bitmap? {
        return try {
            if (pet.isBuiltIn && pet.assetPath != null) {
                context.assets.open(pet.assetPath).use { BitmapFactory.decodeStream(it) }
            } else if (customFile != null && customFile.exists()) {
                BitmapFactory.decodeFile(customFile.absolutePath)
            } else {
                context.assets.open("pets/pip/sprites.png").use { BitmapFactory.decodeStream(it) }
            }
        } catch (_: Exception) {
            null
        }
    }

    private fun makeActionChip(label: String, primary: Boolean, onClick: () -> Unit): TextView {
        return TextView(context).apply {
            text = label
            setTextColor(if (primary) Color.parseColor("#06130E") else Color.parseColor("#E2E8F0"))
            setTextSize(TypedValue.COMPLEX_UNIT_SP, 10.5f)
            typeface = Typeface.DEFAULT_BOLD
            setPadding(dp(9), dp(5), dp(9), dp(5))
            background = GradientDrawable().apply {
                setColor(if (primary) Color.parseColor("#22C58B") else Color.parseColor("#243040"))
                cornerRadius = dp(99).toFloat()
            }
            val lp = LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.WRAP_CONTENT,
                LinearLayout.LayoutParams.WRAP_CONTENT
            ).apply {
                marginEnd = dp(5)
            }
            layoutParams = lp
            setOnClickListener { onClick() }
        }
    }

    private fun dp(value: Int): Int =
        TypedValue.applyDimension(
            TypedValue.COMPLEX_UNIT_DIP,
            value.toFloat(),
            context.resources.displayMetrics
        ).toInt()

    /**
     * Ultra-lightweight Canvas view animating the 4x5 sprite sheet at <= 10 FPS
     * with soft ground shadow, pat-bounce, and crisp vector hearts.
     */
    private class OverlaySpriteView(context: Context) : View(context) {
        private var sheet: Bitmap? = null
        private var mood: Mood = Mood.IDLE
        private var frameCol: Int = 0
        private var patStartMs = 0L

        private val srcRect = Rect()
        private val dstRect = RectF()
        private val bitmapPaint = Paint(Paint.ANTI_ALIAS_FLAG or Paint.FILTER_BITMAP_FLAG)
        private val shadowPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
            color = Color.argb(72, 0, 0, 0)
        }
        private val heartPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
            color = Color.parseColor("#F43F5E")
            style = Paint.Style.FILL
        }
        private val heartPath = Path()

        val hasBitmap: Boolean get() = sheet != null

        // The overlay wants motion; it actually animates only while attached and the screen is on.
        private var wantAnimating = false
        private var screenOn = true
        private var running = false
        private val reducedMotion = android.provider.Settings.Global.getFloat(
            context.contentResolver,
            android.provider.Settings.Global.ANIMATOR_DURATION_SCALE,
            1f
        ) == 0f

        private val ticker = Runnable {
            if (!running) return@Runnable
            frameCol = (frameCol + 1) % 4
            invalidate()
            scheduleNextFrame()
        }

        private fun scheduleNextFrame() {
            // Idle pets rest between cycles; with animations off they hold one frame.
            val wait = SpriteCadence.delayAfterFrame(mood, frameCol, reducedMotion) ?: return
            postDelayed(ticker, wait)
        }

        private fun updateRunning() {
            val shouldRun = wantAnimating && screenOn && isAttachedToWindow
            if (shouldRun == running) return
            running = shouldRun
            removeCallbacks(ticker)
            if (running) scheduleNextFrame()
        }

        fun setBitmap(bmp: Bitmap?, pixelated: Boolean = false) {
            sheet = bmp
            bitmapPaint.isFilterBitmap = !pixelated
            bitmapPaint.isAntiAlias = !pixelated
            invalidate()
        }

        fun setMood(newMood: Mood) {
            if (mood != newMood) {
                mood = newMood
                invalidate()
                // Leave an idle rest right away when the pet has something to say.
                if (running) {
                    removeCallbacks(ticker)
                    scheduleNextFrame()
                }
            }
        }

        fun triggerPat() {
            patStartMs = SystemClock.uptimeMillis()
            invalidate()
        }

        fun startAnimating() {
            wantAnimating = true
            updateRunning()
        }

        fun stopAnimating() {
            wantAnimating = false
            updateRunning()
        }

        override fun onAttachedToWindow() {
            super.onAttachedToWindow()
            screenOn = context.getSystemService(PowerManager::class.java)?.isInteractive ?: true
            updateRunning()
        }

        override fun onDetachedFromWindow() {
            super.onDetachedFromWindow()
            updateRunning()
        }

        // Nobody can see the pet with the screen off, so it stops waking the CPU.
        override fun onScreenStateChanged(screenState: Int) {
            super.onScreenStateChanged(screenState)
            screenOn = screenState == SCREEN_STATE_ON
            updateRunning()
        }

        override fun onDraw(canvas: Canvas) {
            super.onDraw(canvas)
            val bmp = sheet ?: return
            val w = width.toFloat()
            val h = height.toFloat()
            if (w <= 0f || h <= 0f) return

            val frameW = bmp.width / 4
            val frameH = bmp.height / 5
            if (frameW <= 0 || frameH <= 0) return

            val patElapsed = SystemClock.uptimeMillis() - patStartMs
            val patActive = patStartMs > 0L && patElapsed in 0..750L
            val bounceRatio = if (patActive) {
                sin((patElapsed / 750f) * Math.PI).toFloat()
            } else {
                0f
            }

            // Soft contact shadow
            val shadowScale = 1f - bounceRatio * 0.18f
            val sw = w * 0.44f * shadowScale
            val sh = h * 0.08f
            canvas.drawOval(
                w * 0.5f - sw * 0.5f,
                h * 0.87f - sh * 0.5f,
                w * 0.5f + sw * 0.5f,
                h * 0.87f + sh * 0.5f,
                shadowPaint
            )

            // Draw exact frame slice from 4x5 sprite sheet
            val row = if (patActive) Mood.HAPPY.rowIndex else mood.rowIndex
            srcRect.set(
                frameCol * frameW,
                row * frameH,
                (frameCol + 1) * frameW,
                (row + 1) * frameH
            )
            val liftY = bounceRatio * h * 0.09f
            val pad = w * 0.06f
            dstRect.set(pad, pad - liftY, w - pad, h - pad - liftY)
            canvas.drawBitmap(bmp, srcRect, dstRect, bitmapPaint)

            // Rising crisp vector hearts during pat
            if (patActive) {
                val p = min(1f, patElapsed / 750f)
                heartPaint.alpha = ((1f - p) * 235).toInt().coerceIn(0, 255)
                drawHeart(canvas, w * 0.32f, h * (0.34f - p * 0.24f), w * 0.085f)
                drawHeart(canvas, w * 0.68f, h * (0.28f - p * 0.26f), w * 0.07f)
                postInvalidateDelayed(32L)
            }
        }

        private fun drawHeart(canvas: Canvas, cx: Float, cy: Float, r: Float) {
            heartPath.reset()
            heartPath.moveTo(cx, cy + r * 0.85f)
            heartPath.cubicTo(cx - r * 1.4f, cy + r * 0.1f, cx - r * 1.0f, cy - r * 0.9f, cx, cy - r * 0.25f)
            heartPath.cubicTo(cx + r * 1.0f, cy - r * 0.9f, cx + r * 1.4f, cy + r * 0.1f, cx, cy + r * 0.85f)
            heartPath.close()
            canvas.drawPath(heartPath, heartPaint)
        }
    }
}

/** Pure decision about the overlay's sprite bitmap, kept apart so it can be unit-tested. */
internal object SpriteSlot {
    /**
     * A view needs a bitmap when the pet changed, or when the view is new and still empty
     * (for example after the overlay was hidden and shown again for the next session).
     */
    fun needsBitmap(loadedPetId: String, requestedPetId: String, viewHasBitmap: Boolean): Boolean =
        !viewHasBitmap || loadedPetId != requestedPetId
}
