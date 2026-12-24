package io.github.adnanbkz.popout.service

import android.content.Context
import android.content.res.Configuration
import android.view.ViewConfiguration
import io.github.adnanbkz.popout.core.I18n
import io.github.adnanbkz.popout.core.pets.Pet
import io.github.adnanbkz.popout.core.pets.PetPose
import io.github.adnanbkz.popout.core.voice.Durations
import io.github.adnanbkz.popout.model.AppCategory
import io.github.adnanbkz.popout.model.FocusSession
import io.github.adnanbkz.popout.model.PetAnswer
import io.github.adnanbkz.popout.model.PetMessage
import io.github.adnanbkz.popout.model.Settings
import io.github.adnanbkz.popout.model.Tone
import io.github.adnanbkz.popout.ui.kit.Palette
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.launch

/**
 * A question about an app ([pkg]) has no sense once the person is back at work, in another app or on
 * a break. The only other question there is (null) is about a pause, and it ends with the pause.
 */
internal fun questionIsOver(pkg: String?, session: FocusSession, nowElapsedMs: Long): Boolean = when {
    pkg == null -> !session.isPaused
    session.isOnBreak(nowElapsedMs) -> true
    else -> when (session.currentCategory) {
        AppCategory.ALLOW -> true
        AppCategory.DISTRACT, AppCategory.BLOCKED, AppCategory.UNLISTED -> !pkg.equals(session.currentPkg, ignoreCase = true)
        // Here, or on the way somewhere: the question can still be answered.
        AppCategory.SELF, AppCategory.NEUTRAL -> false
    }
}

/** False for what only tells something, or is the menu of the pet. */
internal fun PetMessage.isOver(session: FocusSession, nowElapsedMs: Long): Boolean =
    (pkg != null || PetAnswer.STAY_PAUSED in answers) && questionIsOver(pkg, session, nowElapsedMs)

/**
 * What the pet is saying, and when it stands over other apps. There is one message at a time: the
 * pet of the app and the floating one both read it, so they never say two things at once.
 *
 * The floating pet is there during a session while pop_OUT is not on the screen (inside, the app's
 * own pet does the talking and nothing covers the buttons), for a moment after the goal, and when
 * the person tries it from Settings. Main thread only.
 */
internal class PetStage(
    private val scope: CoroutineScope,
    private val session: () -> FocusSession,
    private val settings: () -> Settings,
    private val pet: () -> Pet,
    private val nowElapsedMs: () -> Long,
    /** The clock of the session is stopped because of where the person is. */
    private val clockStopped: () -> Boolean,
    /** Name of the profile of the session, for "Always goes with ...". */
    private val profileName: () -> String,
    private val onAnswer: (PetAnswer) -> Unit,
    private val onPat: () -> Unit,
    private val onMoved: (x: Int, y: Int) -> Unit
) {
    private val _message = MutableStateFlow<PetMessage?>(null)
    val message: StateFlow<PetMessage?> = _message.asStateFlow()

    private var expiry: Job? = null
    private var overlay: FloatingPetOverlay? = null
    private var context: Context? = null

    /** pop_OUT is on the screen. */
    var appInFront = false
        private set

    /** The person sent the pet away until the next session. */
    private var hiddenForSession = false

    val mayComeOut: Boolean get() = settings().floatingPetEnabled && !hiddenForSession
    private var preview = false

    private val autoHide = OverlayAutoHide(
        timer = { delayMs, action ->
            val job = scope.launch {
                delay(delayMs)
                action()
            }
            val cancel: () -> Unit = { job.cancel() }
            cancel
        },
        sessionActive = { session().active },
        hide = {
            preview = false
            refresh()
        }
    )

    fun attach(context: Context) {
        this.context = context.applicationContext
    }

    // --- What it says ---

    fun say(message: PetMessage) {
        _message.value = message
        expiry?.cancel()
        // One delayed step for the whole message, not a loop.
        expiry = scope.launch {
            delay(message.showMs)
            if (_message.value === message) hush()
        }
        refresh()
    }

    fun hush() {
        expiry?.cancel()
        expiry = null
        if (_message.value == null) return
        _message.value = null
        refresh()
    }

    /** The menu of the floating pet: what can be done without opening the app. */
    fun openMenu(words: PetMessage) {
        val onBreak = session().isOnBreak(nowElapsedMs())
        val answers = if (session().active) {
            setOf(PetAnswer.OPEN_APP, if (onBreak) PetAnswer.CARRY_ON else PetAnswer.BREAK, PetAnswer.HIDE_PET)
        } else {
            setOf(PetAnswer.OPEN_APP)
        }
        say(words.copy(answers = answers, showMs = MENU_MS))
    }

    // --- Where it stands ---

    fun onAppVisible(visible: Boolean) {
        appInFront = visible
        if (!visible) preview = false
        refresh()
    }

    fun onSessionStarted() {
        hiddenForSession = false
        preview = false
        autoHide.onSessionStarted()
        refresh()
    }

    fun onSessionCompleted() {
        autoHide.onSessionCompleted()
        refresh()
    }

    fun onServiceGone() = autoHide.onServiceGone()

    fun leave() = autoHide.hideNow()

    fun hideForSession() {
        // First its bubble, which waits for the second tap of a double one; then the pet.
        hush()
        hiddenForSession = true
        scope.launch {
            delay(ViewConfiguration.getDoubleTapTimeout().toLong())
            refresh()
        }
    }

    /** Settings: a look at how it stands over other apps. */
    fun showPreview(message: PetMessage) {
        preview = true
        hiddenForSession = false
        autoHide.onPreviewShown()
        say(message)
        if (session().active) {
            scope.launch {
                delay(OverlayAutoHide.PREVIEW_MS)
                preview = false
                refresh()
            }
        }
    }

    fun reset() {
        autoHide.cancel()
        expiry?.cancel()
        expiry = null
        _message.value = null
        overlay?.hide()
        overlay = null
        appInFront = false
        hiddenForSession = false
        preview = false
    }

    /** Puts the floating pet in line with everything above. Cheap: it only changes what is different. */
    fun refresh() {
        val ctx = context ?: return
        val now = settings()
        val wanted = preview ||
            (mayComeOut && !appInFront && (session().active || autoHide.isPending))
        if (!wanted || !PermissionsHelper.hasOverlayPermission(ctx)) {
            overlay?.hide()
            return
        }
        val floating = overlay ?: FloatingPetOverlay(ctx, onAnswer, onPat, onMoved).also { overlay = it }
        floating.show(look(ctx, now), _message.value)
    }

    private fun look(context: Context, now: Settings): FloatingPetOverlay.Look {
        val current = session()
        val message = _message.value
        val night = context.resources.configuration.uiMode and Configuration.UI_MODE_NIGHT_MASK
        return FloatingPetOverlay.Look(
            pet = pet(),
            size = now.floatingPetSize,
            x = now.floatingPetX,
            y = now.floatingPetY,
            lang = now.lang,
            palette = Palette.of(now.theme, systemDark = night == Configuration.UI_MODE_NIGHT_YES),
            pose = PetPose.of(current, nowElapsedMs()),
            time = if (now.floatingPetShowTimer) timeText(current, now) else null,
            stillPet = now.calmPet,
            haptics = now.hapticsEnabled,
            // Firm: it comes to look for the person, only while it is asking.
            inTheMiddle = now.tone == Tone.FIRM && message?.pkg != null && isOffTask(current.currentCategory),
            profile = profileName()
        )
    }

    /** The time left, and why it doesn't move when it doesn't. */
    private fun timeText(session: FocusSession, settings: Settings): String? {
        if (!session.active) return null
        val left = Durations.minutes(settings.lang, session.leftMin)
        return when {
            session.isPaused -> "$left · ${I18n.t(settings.lang, "status_paused")}"
            session.isOnBreak(nowElapsedMs()) -> I18n.t(settings.lang, "onBreak")
            clockStopped() -> "$left · ${I18n.t(settings.lang, "stopped")}"
            else -> left
        }
    }

    private fun isOffTask(category: AppCategory) =
        category == AppCategory.DISTRACT || category == AppCategory.BLOCKED || category == AppCategory.UNLISTED

    private companion object {
        const val MENU_MS = 12_000L
    }
}
