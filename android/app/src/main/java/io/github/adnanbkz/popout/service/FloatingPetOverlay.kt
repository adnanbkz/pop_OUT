package io.github.adnanbkz.popout.service

import android.annotation.SuppressLint
import android.content.Context
import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Paint
import android.graphics.Path
import android.graphics.PixelFormat
import android.graphics.Rect
import android.graphics.RectF
import android.graphics.Typeface
import android.graphics.drawable.GradientDrawable
import android.graphics.drawable.InsetDrawable
import android.os.Handler
import android.os.Looper
import android.os.PowerManager
import android.os.SystemClock
import android.util.TypedValue
import android.view.Gravity
import android.view.MotionEvent
import android.text.TextUtils
import android.view.View
import android.view.ViewGroup
import android.view.WindowManager
import android.widget.Button
import android.widget.FrameLayout
import android.widget.LinearLayout
import android.widget.TextView
import androidx.core.view.AccessibilityDelegateCompat
import androidx.core.view.ViewCompat
import androidx.core.view.accessibility.AccessibilityNodeInfoCompat
import io.github.adnanbkz.popout.core.I18n
import io.github.adnanbkz.popout.core.SpriteCadence
import io.github.adnanbkz.popout.data.SpriteSheets
import io.github.adnanbkz.popout.data.SpriteSource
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
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.launch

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
    // Sprite sheets are decoded here, never on the main thread.
    private val decodeScope = CoroutineScope(SupervisorJob() + Dispatchers.IO)

    private var rootContainer: FrameLayout? = null
    private var petColumn: LinearLayout? = null
    private var bubbleContainer: LinearLayout? = null
    private var bubbleTitleView: TextView? = null
    private var bubbleBodyView: TextView? = null
    private var bubbleActionsRow: ActionsRow? = null
    private var spriteView: OverlaySpriteView? = null
    private var timerPillView: TextView? = null
    private var layoutParams: WindowManager.LayoutParams? = null

    private var currentLang: Lang = Lang.EN
    private var currentPetId: String = ""
    private var requestedPetId: String = ""
    private var loadingPetId: String = ""
    private var currentPetName: String = ""
    private var currentTimerText: String? = null
    private var patActionId: Int = View.NO_ID
    // Where the pet (sprite + pill) sits on screen. The window moves around it to fit the bubble.
    private var petX: Int = 0
    private var petY: Int = 0
    private var isAttached: Boolean = false
    val isShowing: Boolean get() = isAttached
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
        mood: Mood,
        calmPet: Boolean = false
    ) {
        currentLang = lang
        if (!PermissionsHelper.hasOverlayPermission(context)) return

        onMain {
            currentPetName = pet.name
            if (!isAttached) {
                createAndAttach(pet, customSpriteFile, size, x, y, lang)
            } else {
                updatePetAndSize(pet, customSpriteFile, size)
                applyLayoutDirection(lang)
            }
            spriteView?.setCalm(calmPet)
            spriteView?.setMood(mood)
            updateTimer(showTimer, timerText)
            refreshSpriteAccessibility()
        }
    }

    fun updateTimer(showTimer: Boolean, timerText: String?) {
        onMain {
            val pill = timerPillView ?: return@onMain
            val wasVisible = pill.visibility == View.VISIBLE
            if (showTimer && !timerText.isNullOrBlank()) {
                pill.text = timerText
                pill.visibility = View.VISIBLE
            } else {
                pill.visibility = View.GONE
            }
            if (wasVisible != (pill.visibility == View.VISIBLE)) layoutAroundPet()
            val spoken = timerText?.takeIf { it.isNotBlank() }
            if (spoken != currentTimerText) {
                currentTimerText = spoken
                refreshSpriteAccessibility()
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
            applyLayoutDirection(lang)
            spriteView?.setMood(msg.mood)
            bubbleTitleView?.text = msg.title
            bubbleBodyView?.text = msg.body

            val actionsRow = bubbleActionsRow
            actionsRow?.removeAllViews()
            if (msg.showActions) {
                actionsRow?.visibility = View.VISIBLE
                actionsRow?.addView(OverlayViews.actionChip(context, I18n.t(lang, "overlay_got_it"), primary = true) {
                    hideBubble()
                    onGotIt()
                })
                if (!msg.pkg.isNullOrBlank()) {
                    actionsRow?.addView(OverlayViews.actionChip(context, I18n.t(lang, "overlay_allow_once"), primary = false) {
                        hideBubble()
                        onAllowOnce(msg.pkg)
                    })
                }
                actionsRow?.addView(OverlayViews.actionChip(context, I18n.t(lang, "overlay_break_5m"), primary = false) {
                    hideBubble()
                    onBreak5m()
                })
            } else {
                actionsRow?.visibility = View.GONE
            }

            bubble.visibility = View.VISIBLE
            layoutAroundPet()
            autoHideRunnable?.let { mainHandler.removeCallbacks(it) }
            val delayMs = if (msg.showActions) 11_000L else 4_500L
            val runnable = Runnable { hideBubble() }
            autoHideRunnable = runnable
            mainHandler.postDelayed(runnable, delayMs)
        }
    }

    /**
     * The bubble reads in pop_OUT's own language, like the app's screens (see Theme.kt). Left to
     * the system, it would follow the phone's language instead: before Android 13 an in-app
     * language choice never reaches the system, so Arabic picked in pop_OUT on an English phone
     * got a left-to-right bubble. Only the content flips; the window stays placed by LEFT/TOP.
     * (The first direction is set in [createAndAttach]; this keeps it in step with the language.)
     */
    private fun applyLayoutDirection(lang: Lang) {
        rootContainer?.layoutDirection = OverlayViews.layoutDirectionFor(lang)
    }

    fun hideBubble() {
        onMain {
            autoHideRunnable?.let { mainHandler.removeCallbacks(it) }
            val bubble = bubbleContainer ?: return@onMain
            if (bubble.visibility != View.GONE) {
                bubble.visibility = View.GONE
                layoutAroundPet()
            }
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
            petColumn = null
            bubbleContainer = null
            spriteView = null
            timerPillView = null
            layoutParams = null
            // The next show() builds a brand-new sprite view with no bitmap, so forget which pet was loaded.
            currentPetId = ""
            loadingPetId = ""
            currentTimerText = null
            patActionId = View.NO_ID
        }
    }

    // LEFT/TOP on purpose: the overlay is placed in raw screen pixels (drag deltas, saved spot),
    // which must not flip with a right-to-left system language.
    @SuppressLint("ClickableViewAccessibility", "RtlHardcoded")
    private fun createAndAttach(
        pet: PetDescriptor,
        customSpriteFile: File?,
        size: PetSize,
        startX: Int,
        startY: Int,
        lang: Lang
    ) {
        // The bubble and the pet are separate children placed by layoutAroundPet(), so showing the
        // bubble never moves the pet (it used to push it down and sideways).
        val container = FrameLayout(context).apply {
            clipChildren = false
            clipToPadding = false
            // Before addView: a window whose root still "inherits" gets the phone's direction
            // forced on it at its first layout, which would undo the app's language.
            layoutDirection = OverlayViews.layoutDirectionFor(lang)
        }

        // Speech bubble (above the pet when there is room, otherwise below)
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
            // Screen readers announce what the pet says when the bubble appears.
            accessibilityLiveRegion = View.ACCESSIBILITY_LIVE_REGION_POLITE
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
        val actionsRow = ActionsRow(context).apply {
            gapPx = dp(5)
            setPadding(0, dp(4), 0, 0)
            visibility = View.GONE
        }
        bubble.addView(titleTv)
        bubble.addView(bodyTv)
        bubble.addView(actionsRow)

        val bubbleLp = FrameLayout.LayoutParams(dp(BUBBLE_WIDTH_DP), FrameLayout.LayoutParams.WRAP_CONTENT).apply {
            gravity = Gravity.TOP or Gravity.LEFT
        }
        container.addView(bubble, bubbleLp)

        val column = LinearLayout(context).apply {
            orientation = LinearLayout.VERTICAL
            gravity = Gravity.CENTER_HORIZONTAL
            clipChildren = false
            clipToPadding = false
        }

        // Sprite canvas
        val sView = OverlaySpriteView(context)
        val petPx = dp(size.dp)
        val spriteLp = LinearLayout.LayoutParams(petPx, petPx)
        column.addView(sView, spriteLp)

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
        column.addView(pill, pillLp)
        container.addView(
            column,
            FrameLayout.LayoutParams(
                FrameLayout.LayoutParams.WRAP_CONTENT,
                FrameLayout.LayoutParams.WRAP_CONTENT
            ).apply { gravity = Gravity.TOP or Gravity.LEFT }
        )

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
            gravity = Gravity.TOP or Gravity.LEFT
            x = safeX
            y = safeY
        }
        petX = safeX
        petY = safeY

        // Smooth drag + tap-to-pat + double-tap-to-open gesture handler on sprite
        var downRawX = 0f
        var downRawY = 0f
        var startPetX = 0
        var startPetY = 0
        var dragging = false
        var lastTapAtMs = 0L

        sView.setOnTouchListener { _, ev ->
            if (layoutParams == null) return@setOnTouchListener false
            when (ev.actionMasked) {
                MotionEvent.ACTION_DOWN -> {
                    downRawX = ev.rawX
                    downRawY = ev.rawY
                    startPetX = petX
                    startPetY = petY
                    dragging = false
                    true
                }
                MotionEvent.ACTION_MOVE -> {
                    val dx = ev.rawX - downRawX
                    val dy = ev.rawY - downRawY
                    if (!dragging && (abs(dx) > dp(6) || abs(dy) > dp(6))) {
                        dragging = true
                        // A bubble hanging off a moving pet is hard to read; it goes away while dragging.
                        hideBubble()
                    }
                    if (dragging) {
                        val dm = context.resources.displayMetrics
                        val colW = column.width.coerceAtLeast(sView.width).coerceAtLeast(1)
                        val colH = column.height.coerceAtLeast(sView.height).coerceAtLeast(1)
                        petX = (startPetX + dx.toInt()).coerceIn(0, max(0, dm.widthPixels - colW))
                        petY = (startPetY + dy.toInt()).coerceIn(dp(24), max(dp(24), dm.heightPixels - colH))
                        layoutAroundPet()
                    }
                    true
                }
                MotionEvent.ACTION_UP -> {
                    if (dragging) {
                        onPositionSaved(petX, petY)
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
            petColumn = column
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
        requestedPetId = pet.id
        if (SpriteSlot.needsBitmap(currentPetId, pet.id, sView.hasBitmap) && loadingPetId != pet.id) {
            val source = SpriteSource.of(pet, customSpriteFile) ?: SpriteSource.DEFAULT
            // Decoded once for the largest pet size, so resizing the pet never decodes again.
            val framePx = dp(PetSize.L.dp)
            val cached = SpriteSheets.cached(source, framePx)
            if (cached != null) {
                currentPetId = pet.id
                sView.setBitmap(cached, pixelated = pet.pixelated)
            } else {
                loadingPetId = pet.id
                val appContext = context.applicationContext
                decodeScope.launch {
                    val bmp = SpriteSheets.load(appContext, source, framePx)
                        ?: SpriteSheets.load(appContext, SpriteSource.DEFAULT, framePx)
                    mainHandler.post {
                        if (loadingPetId == pet.id) loadingPetId = ""
                        // Skip if the overlay was closed or the pet changed while decoding.
                        if (spriteView === sView && requestedPetId == pet.id) {
                            currentPetId = pet.id
                            sView.setBitmap(bmp, pixelated = pet.pixelated)
                        }
                    }
                }
            }
        }
        val petPx = dp(size.dp)
        val lp = sView.layoutParams
        if (lp != null && (lp.width != petPx || lp.height != petPx)) {
            lp.width = petPx
            lp.height = petPx
            sView.layoutParams = lp
            layoutAroundPet()
        }
    }

    /**
     * Moves the window so the pet stays exactly where it is on screen, with the bubble beside it
     * when shown (see [BubblePlacement]).
     */
    private fun layoutAroundPet() {
        val container = rootContainer ?: return
        val column = petColumn ?: return
        val bubble = bubbleContainer ?: return
        val wlp = layoutParams ?: return
        val colLp = column.layoutParams as? FrameLayout.LayoutParams ?: return
        val bubbleLp = bubble.layoutParams as? FrameLayout.LayoutParams ?: return
        val unspecified = View.MeasureSpec.makeMeasureSpec(0, View.MeasureSpec.UNSPECIFIED)
        if (bubble.visibility == View.VISIBLE) {
            column.measure(unspecified, unspecified)
            bubble.measure(
                View.MeasureSpec.makeMeasureSpec(dp(BUBBLE_WIDTH_DP), View.MeasureSpec.EXACTLY),
                unspecified
            )
            val dm = context.resources.displayMetrics
            val place = BubblePlacement.place(
                petX = petX,
                petY = petY,
                petW = column.measuredWidth,
                petH = column.measuredHeight,
                bubbleW = bubble.measuredWidth,
                bubbleH = bubble.measuredHeight,
                gap = dp(6),
                screenW = dm.widthPixels,
                screenH = dm.heightPixels,
                topInset = dp(24),
                edge = dp(8)
            )
            colLp.leftMargin = place.petOffsetX
            colLp.topMargin = place.petOffsetY
            bubbleLp.leftMargin = place.bubbleOffsetX
            bubbleLp.topMargin = place.bubbleOffsetY
            wlp.x = place.windowX
            wlp.y = place.windowY
        } else {
            colLp.leftMargin = 0
            colLp.topMargin = 0
            wlp.x = petX
            wlp.y = petY
        }
        column.layoutParams = colLp
        bubble.layoutParams = bubbleLp
        try {
            windowManager.updateViewLayout(container, wlp)
        } catch (_: Exception) {
        }
    }

    /** Screen readers hear the pet's name and time left; a double-tap opens pop_OUT, like on screen. */
    private fun refreshSpriteAccessibility() {
        val view = spriteView ?: return
        patActionId = OverlayViews.describePet(
            view = view,
            petName = currentPetName,
            timerText = currentTimerText,
            lang = currentLang,
            previousPatActionId = patActionId,
            onOpen = onDoubleTap,
            onPat = {
                view.triggerPat()
                onPat()
            }
        )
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
    internal class OverlaySpriteView(context: Context) : View(context) {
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
        private var calmPet = false
        private var reducedMotion = false

        /** The "Calm pet" setting; Android's animations-off setting is re-read here and on attach. */
        fun setCalm(calm: Boolean) {
            calmPet = calm
            refreshMotion()
        }

        private fun refreshMotion() {
            val scale = android.provider.Settings.Global.getFloat(
                context.contentResolver,
                android.provider.Settings.Global.ANIMATOR_DURATION_SCALE,
                1f
            )
            val reduce = SpriteCadence.reduceMotion(scale, calmPet)
            if (reduce == reducedMotion) return
            reducedMotion = reduce
            if (reduce) frameCol = 0
            invalidate()
            if (running) {
                removeCallbacks(ticker)
                scheduleNextFrame()
            }
        }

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
            refreshMotion()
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
            // With reduced motion a pat only shows the happy pose for a moment: no bounce, no hearts.
            val patDuration = if (reducedMotion) SpriteCadence.STILL_PAT_MS else 750L
            val patActive = patStartMs > 0L && patElapsed in 0..patDuration
            val bounceRatio = if (patActive && !reducedMotion) {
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
            if (patActive && reducedMotion) {
                // One redraw when the happy pose ends, instead of 30 frames a second.
                postInvalidateDelayed(patDuration - patElapsed + 1)
            } else if (patActive) {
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

private const val BUBBLE_WIDTH_DP = 224

/** Where the overlay window, the pet and the speech bubble go. Offsets are inside the window. */
internal data class OverlayPlacement(
    val windowX: Int,
    val windowY: Int,
    val petOffsetX: Int,
    val petOffsetY: Int,
    val bubbleOffsetX: Int,
    val bubbleOffsetY: Int,
    val bubbleAbove: Boolean
)

/** Pure layout math for the speech bubble, kept apart so it can be unit-tested. */
internal object BubblePlacement {
    /**
     * Keeps the pet at ([petX], [petY]) on screen. The bubble goes above the pet when it fits,
     * otherwise below (or wherever there is more room); horizontally it is centred on the pet and
     * kept at least [edge] px inside the screen.
     */
    fun place(
        petX: Int,
        petY: Int,
        petW: Int,
        petH: Int,
        bubbleW: Int,
        bubbleH: Int,
        gap: Int,
        screenW: Int,
        screenH: Int,
        topInset: Int,
        edge: Int
    ): OverlayPlacement {
        val spaceAbove = petY - gap - topInset
        val spaceBelow = screenH - (petY + petH + gap)
        val above = bubbleH <= spaceAbove || (bubbleH > spaceBelow && spaceAbove >= spaceBelow)
        val bubbleY = if (above) petY - gap - bubbleH else petY + petH + gap
        val bubbleX = (petX + petW / 2 - bubbleW / 2).coerceIn(edge, max(edge, screenW - bubbleW - edge))
        val windowX = min(petX, bubbleX)
        val windowY = min(petY, bubbleY)
        return OverlayPlacement(
            windowX = windowX,
            windowY = windowY,
            petOffsetX = petX - windowX,
            petOffsetY = petY - windowY,
            bubbleOffsetX = bubbleX - windowX,
            bubbleOffsetY = bubbleY - windowY,
            bubbleAbove = above
        )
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

/**
 * Small pieces of the overlay built as plain Views, kept apart so their accessibility can be
 * tested (Robolectric) without putting a window on screen.
 */
internal object OverlayViews {
    private const val MIN_TOUCH_DP = 48

    /** Right-to-left for pop_OUT's right-to-left languages (Arabic), whatever the phone is set to. */
    fun layoutDirectionFor(lang: Lang): Int =
        if (lang.isRtl) View.LAYOUT_DIRECTION_RTL else View.LAYOUT_DIRECTION_LTR

    /**
     * A bubble action ("Got it", "Allow once"). The pill looks ~32dp tall, but the view is at least
     * 48dp each way: the background is inset top and bottom, so the touch target meets Android's
     * minimum.
     */
    fun actionChip(context: Context, label: String, primary: Boolean, onClick: () -> Unit): TextView {
        val dm = context.resources.displayMetrics
        fun dp(v: Int) = TypedValue.applyDimension(TypedValue.COMPLEX_UNIT_DIP, v.toFloat(), dm).toInt()
        val inset = dp(8)
        return TextView(context).apply {
            text = label
            setTextColor(if (primary) Color.parseColor("#06130E") else Color.parseColor("#E2E8F0"))
            setTextSize(TypedValue.COMPLEX_UNIT_SP, 11.5f)
            typeface = Typeface.DEFAULT_BOLD
            gravity = Gravity.CENTER
            maxLines = 1
            ellipsize = TextUtils.TruncateAt.END
            minHeight = dp(MIN_TOUCH_DP)
            minimumHeight = dp(MIN_TOUCH_DP)
            minWidth = dp(MIN_TOUCH_DP)
            minimumWidth = dp(MIN_TOUCH_DP)
            background = InsetDrawable(
                GradientDrawable().apply {
                    setColor(if (primary) Color.parseColor("#22C58B") else Color.parseColor("#243040"))
                    cornerRadius = dp(99).toFloat()
                },
                0, inset, 0, inset
            )
            // After the background: setting one replaces the padding with the drawable's own, which
            // has no sides, and the label ran into the pill's edges. 9dp keeps all three English
            // buttons on one line in the bubble; longer ones wrap (see ActionsRow).
            setPadding(dp(9), inset, dp(9), inset)
            layoutParams = ViewGroup.LayoutParams(
                ViewGroup.LayoutParams.WRAP_CONTENT,
                ViewGroup.LayoutParams.WRAP_CONTENT
            )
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
     * The floating pet for screen readers: its name and time left, "double-tap to open pop_OUT"
     * (what a double tap does on screen) and a "Pat" action. The drag-and-tap gestures don't work
     * with a screen reader, so these are the only way in.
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
            I18n.t(lang, "a11y_open_app")
        ) { _, _ ->
            onOpen()
            true
        }
        // Replace the earlier "Pat" (its label may be in another language now).
        if (previousPatActionId != View.NO_ID) ViewCompat.removeAccessibilityAction(view, previousPatActionId)
        return ViewCompat.addAccessibilityAction(view, I18n.t(lang, "a11y_pat_pet")) { _, _ ->
            onPat()
            true
        }
    }
}

/**
 * The bubble's buttons, side by side while they fit. A button that doesn't fit moves to the next
 * line (long translations, large text sizes) instead of being squeezed or cut off. The first
 * button sits at the start edge, so on the right in Arabic.
 */
internal class ActionsRow(context: Context) : ViewGroup(context) {

    /** Space between two buttons on the same line. */
    var gapPx: Int = 0

    private fun visibleChildren(): List<View> = (0 until childCount).map(::getChildAt).filter { it.visibility != GONE }

    override fun onMeasure(widthMeasureSpec: Int, heightMeasureSpec: Int) {
        val unbounded = MeasureSpec.getMode(widthMeasureSpec) == MeasureSpec.UNSPECIFIED
        val maxWidth = if (unbounded) Int.MAX_VALUE else MeasureSpec.getSize(widthMeasureSpec) - paddingLeft - paddingRight
        val heightUnbounded = MeasureSpec.makeMeasureSpec(0, MeasureSpec.UNSPECIFIED)
        val children = visibleChildren()
        children.forEach { measureChild(it, widthMeasureSpec, heightUnbounded) }
        val wrap = RowWrap.arrange(children.map { it.measuredWidth }, children.map { it.measuredHeight }, maxWidth, gapPx)
        setMeasuredDimension(
            resolveSize(wrap.width + paddingLeft + paddingRight, widthMeasureSpec),
            resolveSize(wrap.height + paddingTop + paddingBottom, heightMeasureSpec)
        )
    }

    override fun onLayout(changed: Boolean, l: Int, t: Int, r: Int, b: Int) {
        val children = visibleChildren()
        val inner = (r - l) - paddingLeft - paddingRight
        val wrap = RowWrap.arrange(children.map { it.measuredWidth }, children.map { it.measuredHeight }, inner, gapPx)
        val rtl = layoutDirection == LAYOUT_DIRECTION_RTL
        children.forEachIndexed { i, child ->
            val w = child.measuredWidth
            val left = if (rtl) (r - l) - paddingRight - wrap.xs[i] - w else paddingLeft + wrap.xs[i]
            val top = paddingTop + wrap.ys[i]
            child.layout(left, top, left + w, top + child.measuredHeight)
        }
    }
}

/** Pure line breaking for [ActionsRow], kept apart so it can be unit-tested. */
internal object RowWrap {
    /** [xs] are measured from the start edge; [width] and [height] are what the items take up. */
    class Result(val xs: List<Int>, val ys: List<Int>, val width: Int, val height: Int)

    fun arrange(widths: List<Int>, heights: List<Int>, maxWidth: Int, gap: Int): Result {
        val xs = ArrayList<Int>(widths.size)
        val ys = ArrayList<Int>(widths.size)
        var x = 0
        var y = 0
        var lineHeight = 0
        var widest = 0
        widths.forEachIndexed { i, w ->
            // Start a new line when this one already has something and the item would overflow it.
            if (x > 0 && x + gap + w > maxWidth) {
                y += lineHeight
                x = 0
                lineHeight = 0
            }
            if (x > 0) x += gap
            xs += x
            ys += y
            x += w
            widest = max(widest, x)
            lineHeight = max(lineHeight, heights[i])
        }
        return Result(xs, ys, widest, y + lineHeight)
    }
}
