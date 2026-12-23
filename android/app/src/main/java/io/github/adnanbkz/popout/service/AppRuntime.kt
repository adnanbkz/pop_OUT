package io.github.adnanbkz.popout.service

import android.content.Context
import android.content.Intent
import android.graphics.Bitmap
import android.net.Uri
import android.os.SystemClock
import androidx.annotation.VisibleForTesting
import io.github.adnanbkz.popout.MainActivity
import io.github.adnanbkz.popout.core.AppCatalog
import io.github.adnanbkz.popout.core.CompanionBrain
import io.github.adnanbkz.popout.core.FocusEngine
import io.github.adnanbkz.popout.core.I18n
import io.github.adnanbkz.popout.core.NetworkCut
import io.github.adnanbkz.popout.core.ForegroundChange
import io.github.adnanbkz.popout.core.LanguageResolver
import io.github.adnanbkz.popout.core.PresetRules
import io.github.adnanbkz.popout.core.ShieldPlanner
import io.github.adnanbkz.popout.core.ShieldValidator
import io.github.adnanbkz.popout.core.SpriteKind
import io.github.adnanbkz.popout.core.TickEffect
import io.github.adnanbkz.popout.core.TickResult
import io.github.adnanbkz.popout.core.TimePoint
import io.github.adnanbkz.popout.data.LatestOnlyWriter
import io.github.adnanbkz.popout.data.LocalStore
import io.github.adnanbkz.popout.data.SpriteImporter
import io.github.adnanbkz.popout.data.SpritePreparation
import io.github.adnanbkz.popout.model.AppThemeMode
import io.github.adnanbkz.popout.model.BlockMode
import io.github.adnanbkz.popout.model.FocusSession
import io.github.adnanbkz.popout.model.Lang
import io.github.adnanbkz.popout.model.Mood
import io.github.adnanbkz.popout.model.OverlayMessage
import io.github.adnanbkz.popout.model.PersistedState
import io.github.adnanbkz.popout.model.PetDescriptor
import io.github.adnanbkz.popout.model.PetSize
import io.github.adnanbkz.popout.model.Preset
import io.github.adnanbkz.popout.model.Settings
import java.time.LocalDate
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.NonCancellable
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.asExecutor
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import java.io.File
import java.util.UUID

/**
 * Process-wide reactive runtime connecting Compose UI, LocalStore,
 * FocusSessionService, FloatingPetOverlay, and FocusShieldVpnService.
 */
object AppRuntime {

    // One background lane for disk writes, so saves always land in order.
    private val diskExecutor = Dispatchers.IO.limitedParallelism(1).asExecutor()

    // Session changes happen on the main thread only, so a tick can never race a button tap.
    private val mainScope = CoroutineScope(SupervisorJob() + Dispatchers.Main.immediate)

    private var store: LocalStore? = null
    private var writer: LatestOnlyWriter<PersistedState>? = null
    private var appContext: Context? = null
    private var overlay: FloatingPetOverlay? = null
    private var initialized = false
    private var lastDiskFlushElapsedMs: Long = 0L
    private var bootCount: Int = -1
    private var restoredSessionPending = false

    // Cached Usage Access check; refreshed when the session (re)starts watching and on resume.
    @Volatile
    private var trackingAllowed = false

    /** What the network shield was last told to cut; null when it was told to stay down. */
    private var networkCut: NetworkCut? = null

    /** Never save the running session less often than this, so a crash loses at most this much. */
    private const val SESSION_SAVE_EVERY_MS = 60_000L

    private val _state = MutableStateFlow(PersistedState(presets = AppCatalog.defaultPresets()))
    val state: StateFlow<PersistedState> = _state.asStateFlow()

    private val _session = MutableStateFlow(FocusSession())
    val session: StateFlow<FocusSession> = _session.asStateFlow()

    private val _overlayMessage = MutableStateFlow<OverlayMessage?>(null)
    val overlayMessage: StateFlow<OverlayMessage?> = _overlayMessage.asStateFlow()

    private val _overlayPreviewActive = MutableStateFlow(false)
    val overlayPreviewActive: StateFlow<Boolean> = _overlayPreviewActive.asStateFlow()

    // A picked picture on its way to becoming a custom pet (shown as a preview before saving).
    private val _spriteImport = MutableStateFlow<SpriteImportState?>(null)
    val spriteImport: StateFlow<SpriteImportState?> = _spriteImport.asStateFlow()
    private var spriteImportJob: Job? = null

    // Takes the floating pet off screen once the celebration or the preview is over.
    private val overlayAutoHide = OverlayAutoHide(
        timer = { delayMs, action ->
            val job = mainScope.launch {
                delay(delayMs)
                action()
            }
            val cancel: () -> Unit = { job.cancel() }
            cancel
        },
        sessionActive = { _session.value.active },
        hide = {
            _overlayPreviewActive.value = false
            hideOverlay()
        }
    )

    @Synchronized
    fun ensureInit(context: Context) {
        if (initialized) return
        val appCtx = context.applicationContext
        appContext = appCtx
        val localStore = LocalStore(appCtx)
        store = localStore
        writer = LatestOnlyWriter(diskExecutor, localStore::save)
        bootCount = ForegroundTracker.bootCount(appCtx)
        trackingAllowed = PermissionsHelper.hasUsageStatsPermission(appCtx)
        val loaded = localStore.load(today())
        // Follow the phone's language (or Android's per-app setting) from the very first screen.
        val synced = loaded.copy(settings = languageSynced(appCtx, loaded.settings), runningSession = null)
        _state.value = synced
        // A session that was running when the app was killed (or the phone restarted) carries on.
        loaded.runningSession?.takeIf { it.active }?.let { saved ->
            val now = now()
            val sameBoot = FocusEngine.isSameBoot(saved, now, bootCount)
            _session.value = FocusEngine.restoreSession(saved, now, sameBoot)
            restoredSessionPending = true
        }
        // Only after the session is back: a save also writes the running session, so saving the
        // new language before this point wrote "no session" and could lose it.
        if (synced.settings != loaded.settings) persistNow()
        initialized = true
    }

    /** Today's date, for the kept focus history. Tests move it forward. */
    @VisibleForTesting
    internal var today: () -> LocalDate = { LocalDate.now() }

    /** Tests only: forget everything, as if the process had just started. */
    @VisibleForTesting
    internal fun resetForTest() {
        initialized = false
        today = { LocalDate.now() }
        clock = { TimePoint(System.currentTimeMillis(), SystemClock.elapsedRealtime()) }
        store = null
        writer = null
        appContext = null
        restoredSessionPending = false
        networkCut = null
        _state.value = PersistedState(presets = AppCatalog.defaultPresets())
        _session.value = FocusSession()
        _overlayMessage.value = null
        spriteImportJob?.cancel()
        spriteImportJob = null
        _spriteImport.value = null
    }

    /** Tests only: show the preview of [sheet], as if a picked picture had just been read. */
    @VisibleForTesting
    internal fun previewSpriteForTest(sheet: Bitmap, kind: SpriteKind) {
        _spriteImport.value = SpriteImportState.Preview(sheet, kind)
    }

    /** Tests only: the import's background work, to wait for it. */
    @VisibleForTesting
    internal val spriteImportJobForTest: Job? get() = spriteImportJob

    /** The phone's two clocks. Tests set them, to play a session through minutes in an instant. */
    @VisibleForTesting
    internal var clock: () -> TimePoint = { TimePoint(System.currentTimeMillis(), SystemClock.elapsedRealtime()) }

    fun now(): TimePoint = clock()

    /** Re-checks Usage Access (one quick system call); done when watching (re)starts, not every tick. */
    fun refreshTrackingPermission(context: Context): Boolean {
        trackingAllowed = PermissionsHelper.hasUsageStatsPermission(context)
        return trackingAllowed
    }

    /**
     * After the app was killed mid-session: bring back the session service, the network shield and
     * the floating pet. Does nothing if there was no restored session or it was already resumed.
     */
    fun resumeRestoredSession(context: Context, startService: Boolean) {
        ensureInit(context)
        if (!restoredSessionPending) return
        restoredSessionPending = false
        if (!_session.value.active) return
        if (startService) FocusSessionService.start(context)
        overlayAutoHide.onSessionStarted()
        syncNetworkShield(context, force = true)
        if (_state.value.settings.floatingPetEnabled && PermissionsHelper.hasOverlayPermission(context)) {
            showOverlayForCurrentState(Mood.IDLE)
        }
        persistNow()
    }

    fun allPets(st: PersistedState = _state.value): List<PetDescriptor> =
        AppCatalog.builtInPets + st.customPets

    fun activePet(st: PersistedState = _state.value): PetDescriptor =
        allPets(st).firstOrNull { it.id == st.settings.petId } ?: AppCatalog.builtInPets.first()

    fun activePreset(st: PersistedState = _state.value): Preset =
        st.presets.firstOrNull { it.id == st.activePresetId } ?: st.presets.first()

    /** The profile the running session enforces (not necessarily the one selected in the UI). */
    fun sessionPreset(st: PersistedState = _state.value, s: FocusSession = _session.value): Preset =
        PresetRules.sessionPreset(st, s)

    fun customSpriteFile(pet: PetDescriptor): File? {
        val fileName = pet.customFileName ?: return null
        return store?.customSpriteFile(fileName)
    }

    private fun updatePersisted(flushNow: Boolean = true, transform: (PersistedState) -> PersistedState) {
        _state.update(transform)
        if (flushNow) persistNow()
    }

    fun flushPersistedState() = persistNow()

    /** Queues a save of settings, stats and the running session together, so they always agree. */
    private fun persistNow() {
        lastDiskFlushElapsedMs = SystemClock.elapsedRealtime()
        val running = _session.value.takeIf { it.active }?.copy(bootCount = bootCount)
        writer?.submit(_state.value.copy(runningSession = running))
    }

    fun updateSettings(transform: (Settings) -> Settings) {
        updatePersisted(flushNow = true) { it.copy(settings = transform(it.settings)) }
        refreshOverlayIfVisible()
    }

    private fun languageSynced(context: Context, settings: Settings): Settings =
        LanguageResolver.sync(settings, AppLanguage.platformTag(context), AppLanguage.deviceTags(context))

    /**
     * Re-reads the phone's languages and Android's per-app language; called when pop_OUT comes back
     * to the screen and when Android says the language changed. Saves only if something changed.
     */
    fun syncLanguage(context: Context) {
        ensureInit(context)
        val before = _state.value.settings
        val after = languageSynced(context.applicationContext, before)
        if (after == before) return
        updateSettings { languageSynced(context.applicationContext, it) }
        if (after.lang != before.lang) onLanguageChanged(context.applicationContext)
    }

    /**
     * pop_OUT came to the screen: delete days that fell out of the kept focus history. Android can
     * keep the app's process alive for days, so doing this only at start-up wasn't enough to keep
     * the promise. Cheap (at most 90 dates to check), and it saves only when a day went.
     */
    fun pruneHistory() {
        val date = today()
        val stats = _state.value.stats
        if (FocusEngine.pruneStats(stats, date) === stats) return
        updatePersisted(flushNow = true) { it.copy(stats = FocusEngine.pruneStats(it.stats, date)) }
    }

    /** The user picked a language in the app; null means "follow the phone". */
    fun setLanguage(choice: Lang?) {
        val ctx = appContext ?: return
        val before = _state.value.settings.lang
        updateSettings {
            LanguageResolver.choose(it, choice, AppLanguage.deviceTags(ctx), AppLanguage.platformSupported)
        }
        AppLanguage.pushToPlatform(ctx, _state.value.settings.langSystemTag)
        if (_state.value.settings.lang != before) onLanguageChanged(ctx)
    }

    /** Text Android shows for pop_OUT outside the app follows the new language too. */
    private fun onLanguageChanged(context: Context) {
        FocusSessionService.ensureChannels(context)
        if (_session.value.active) FocusSessionService.nudgeWake(context)
    }

    fun setTheme(theme: AppThemeMode) = updateSettings { it.copy(theme = theme) }

    fun setPet(petId: String) = updateSettings { it.copy(petId = petId) }

    fun setFloatingPetEnabled(enabled: Boolean) {
        updateSettings { it.copy(floatingPetEnabled = enabled) }
        if (!enabled) {
            overlayAutoHide.cancel()
            _overlayPreviewActive.value = false
            hideOverlay()
        } else if (_session.value.active) {
            showOverlayForCurrentState(Mood.IDLE)
        }
    }

    fun setFloatingPetSize(size: PetSize) = updateSettings { it.copy(floatingPetSize = size) }

    fun setActivePreset(presetId: String) {
        updatePersisted(flushNow = true) { st ->
            if (st.presets.any { it.id == presetId }) st.copy(activePresetId = presetId) else st
        }
    }

    fun updatePreset(presetId: String, transform: (Preset) -> Preset) {
        updatePersisted(flushNow = true) { st ->
            st.copy(presets = st.presets.map { if (it.id == presetId) transform(it) else it })
        }
        val curSession = _session.value
        val ctx = appContext
        if (curSession.active && curSession.presetId == presetId && ctx != null) {
            syncNetworkShield(ctx)
        }
    }

    fun createPreset(name: String, iconKey: String, accentHex: Long): Preset {
        val cleanName = name.trim().ifEmpty { "Focus" }.take(20)
        val preset = Preset(
            id = "custom_${UUID.randomUUID().toString().take(8)}",
            name = cleanName,
            iconKey = iconKey,
            accentHex = accentHex,
            allowApps = emptyList(),
            distractApps = listOf("com.google.android.youtube", "com.instagram.android"),
            blockApps = listOf("com.zhiliaoapp.musically"),
            blockIps = emptyList(),
            blockMode = BlockMode.SOFT_APP
        )
        updatePersisted(flushNow = true) { st ->
            st.copy(presets = st.presets + preset, activePresetId = preset.id)
        }
        return preset
    }

    /** Deletes a profile, except the one the running session uses (see PresetRules). */
    fun deletePreset(presetId: String) {
        updatePersisted(flushNow = true) { st -> PresetRules.delete(st, presetId, _session.value) }
    }

    /**
     * Reads a picked picture in the background and shows a preview; nothing is saved until the
     * user confirms. (It used to decode the full picture on the main thread and save it at once.)
     */
    fun beginSpriteImport(context: Context, uri: Uri) {
        val resolver = context.applicationContext.contentResolver
        spriteImportJob?.cancel()
        _spriteImport.value = SpriteImportState.Working
        spriteImportJob = mainScope.launch {
            val prepared = withContext(Dispatchers.IO) {
                SpriteImporter.prepare(open = { resolver.openInputStream(uri) })
            }
            _spriteImport.value = when (prepared) {
                is SpritePreparation.Ready -> SpriteImportState.Preview(prepared.sheet, prepared.kind)
                is SpritePreparation.Failed -> SpriteImportState.Failed(prepared.reasonKey)
            }
        }
    }

    fun confirmSpriteImport(name: String) {
        val preview = _spriteImport.value as? SpriteImportState.Preview ?: return
        val localStore = store ?: return
        // The dialog offers no Cancel while saving (see SpriteImportState.Saving).
        _spriteImport.value = SpriteImportState.Saving
        spriteImportJob = mainScope.launch {
            var written: PetDescriptor? = null
            try {
                withContext(Dispatchers.IO) { written = localStore.saveCustomSprite(preview.sheet, name) }
            } catch (e: CancellationException) {
                // Cancelled anyway (for example by a new import). The write can't stop halfway, so
                // it has finished by now; no pet will point to that picture, so it must not stay.
                written?.customFileName?.let { file ->
                    withContext(NonCancellable + Dispatchers.IO) { localStore.deleteCustomSprite(file) }
                }
                throw e
            }
            val created = written
            if (created == null) {
                _spriteImport.value = SpriteImportState.Failed(SpriteImportState.ERR_SAVE)
                return@launch
            }
            updatePersisted(flushNow = true) { st ->
                st.copy(
                    customPets = st.customPets + created,
                    settings = st.settings.copy(petId = created.id)
                )
            }
            refreshOverlayIfVisible()
            _spriteImport.value = null
        }
    }

    /**
     * Settings → "Delete focus history". Profiles, pets and settings stay. [done] is called on the
     * main thread once the deletion has reached the disk (true) or the write failed (false), so the
     * screen never says "deleted" while the old file still holds the history.
     */
    fun deleteHistory(done: (Boolean) -> Unit = {}) {
        updatePersisted(flushNow = true) { FocusEngine.withoutHistory(it) }
        // A finished session's card on the Focus screen and the end-of-session notice repeat the
        // last summary (task and minutes), so they go too. A running session is left alone.
        if (_session.value.completedSummary != null) resetCompletedSession()
        appContext?.let { FocusSessionService.clearDoneNotice(it) }
        val w = writer ?: return done(false)
        w.afterWrites { ok -> mainScope.launch { done(ok) } }
    }

    fun cancelSpriteImport() {
        spriteImportJob?.cancel()
        spriteImportJob = null
        _spriteImport.value = null
    }

    fun startFocusSession(context: Context, task: String, durationMin: Int) {
        ensureInit(context)
        val preset = activePreset()
        val tracking = refreshTrackingPermission(context)
        val started = FocusEngine.startSession(
            task = task,
            presetId = preset.id,
            durationMin = durationMin,
            now = now(),
            tracking = tracking
        )
        _session.value = started
        _overlayMessage.value = null
        _overlayPreviewActive.value = false
        overlayAutoHide.onSessionStarted()
        restoredSessionPending = false
        persistNow()

        FocusSessionService.start(context)
        turnOnNetworkShield(context)

        if (_state.value.settings.floatingPetEnabled && PermissionsHelper.hasOverlayPermission(context)) {
            showOverlayForCurrentState(Mood.HAPPY)
        }
    }

    /** Ends the session. The seconds since the last check are banked first, so none are lost. */
    fun stopFocusSession(context: Context) {
        ensureInit(context)
        bankThen(context) { cur, now, changes, tracking ->
            val st = _state.value
            FocusEngine.stopSession(
                session = cur,
                preset = sessionPreset(st, cur),
                settings = st.settings,
                petName = activePet(st).name,
                now = now,
                changes = changes,
                tracking = tracking
            )
        }.invokeOnCompletion {
            mainScope.launch {
                if (_session.value.active) return@launch
                FocusShieldVpnService.stop(context)
                // If the last banked seconds reached the goal, the pet celebrates and leaves by
                // itself (see applyTickResult); otherwise it leaves now.
                val reachedGoal = _session.value.completedSummary?.reachedGoal == true
                if (!reachedGoal) overlayAutoHide.hideNow()
            }
        }
    }

    fun resetCompletedSession() {
        if (_session.value.active) return
        _session.value = FocusSession()
        _overlayMessage.value = null
        overlayAutoHide.hideNow()
    }

    /** Called when the session service is destroyed: never leave an orphaned pet on screen. */
    fun onSessionServiceGone() {
        overlayAutoHide.onServiceGone()
    }

    /** Starts a 5-minute break; the focus time before it is banked first. */
    fun startBreak5m() {
        val ctx = appContext ?: return
        bankThen(ctx) { cur, now, changes, tracking ->
            val st = _state.value
            FocusEngine.beginBreak(
                session = cur,
                preset = sessionPreset(st, cur),
                settings = st.settings,
                petName = activePet(st).name,
                now = now,
                changes = changes,
                tracking = tracking,
                breakMinutes = 5
            )
        }
        answerPet()
    }

    fun endBreak() {
        val cur = _session.value
        if (!cur.active) return
        _session.value = FocusEngine.endBreak(cur, now())
        persistNow()
        appContext?.let {
            syncNetworkShield(it)
            FocusSessionService.nudgeWake(it)
        }
    }

    /**
     * Lets [packageName] count as allowed until the user has gone back to it and left it again;
     * earlier time is banked first.
     */
    fun allowOnce(packageName: String) {
        val ctx = appContext ?: return
        bankThen(ctx) { cur, now, changes, tracking ->
            val st = _state.value
            val banked = FocusEngine.evaluateTick(
                cur, sessionPreset(st, cur), st.settings, activePet(st).name,
                null, null, true, now, changes = changes, tracking = tracking, quiet = true
            )
            if (banked.session.active) banked.copy(session = FocusEngine.allowOnce(banked.session, packageName)) else banked
        }
        answerPet()
    }

    /** The user took one of the pet's offers, so it has nothing left to be annoyed about. */
    private fun answerPet() {
        _overlayMessage.value = null
        overlay?.hideBubble()
        overlay?.updateMood(Mood.IDLE)
    }

    /** The screen just went off: bank the time up to now. Nothing more counts until it's back on. */
    fun bankBeforeScreenOff(context: Context) {
        bankThen(context) { cur, now, changes, tracking ->
            val st = _state.value
            FocusEngine.evaluateTick(
                cur, sessionPreset(st, cur), st.settings, activePet(st).name,
                null, null, true, now, changes = changes, tracking = tracking, quiet = true
            )
        }
    }

    /** The screen is back on: start counting again from now, without crediting the time it was off. */
    fun resumeAfterScreenOn() {
        val cur = _session.value
        if (!cur.active) return
        _session.value = FocusEngine.pauseForGap(cur, now())
        persistNow()
    }

    /**
     * A break ran out with the screen off. The check itself has nothing to read then, so it runs at
     * once, while the alarm that woke the phone still keeps it awake.
     */
    internal fun endBreakWithScreenOff(): TickResult? {
        val cur = _session.value
        val now = now()
        if (!cur.active || cur.breakUntilElapsedMs == 0L || cur.isOnBreak(now.elapsedMs)) return null
        val st = _state.value
        val result = FocusEngine.evaluateTick(
            cur, sessionPreset(st, cur), st.settings, activePet(st).name, null, null, false, now
        )
        applyTickResult(cur, result, now)
        return result
    }

    /**
     * One check for the session service. App switches are read off the main thread; the session
     * is then updated on the main thread. Returns null when there was nothing to do.
     */
    internal suspend fun runTick(context: Context): TickResult? {
        val cur = _session.value
        if (!cur.active) return null
        val window = readWindow(context, cur)
        val latest = _session.value
        if (!latest.active || window.now.elapsedMs < latest.lastTickElapsedMs) return null
        val st = _state.value
        val result = FocusEngine.evaluateTick(
            session = latest,
            preset = sessionPreset(st, latest),
            settings = st.settings,
            petName = activePet(st).name,
            foregroundPkg = null,
            foregroundLabel = window.lastLabel,
            screenInteractive = true,
            now = window.now,
            changes = window.changesSince(latest),
            tracking = window.tracking
        )
        applyTickResult(latest, result, window.now)
        return result
    }

    private class Window(
        val now: TimePoint,
        val changes: List<ForegroundChange>,
        val tracking: Boolean,
        val lastLabel: String?
    ) {
        /** Only switches after [session]'s last check; earlier ones were already counted. */
        fun changesSince(session: FocusSession): List<ForegroundChange> {
            val fromWall = now.wallMs - (now.elapsedMs - session.lastTickElapsedMs).coerceAtLeast(0L)
            return changes.filter { it.atWallMs >= fromWall }
        }
    }

    private suspend fun readWindow(context: Context, session: FocusSession): Window =
        withContext(Dispatchers.IO) {
            val now = now()
            // Map the last check onto the wall clock through the monotonic clock, so a changed
            // phone clock can't make us read the wrong stretch of events.
            val sinceMs = (now.elapsedMs - session.lastTickElapsedMs).coerceAtLeast(0L)
            // Longer than this is a break or a gap: only the app in front matters before it.
            val recentMs = (_state.value.settings.idlePauseSec + 60) * 1_000L
            if (!trackingAllowed) return@withContext Window(now, emptyList(), false, null)
            val changes = ForegroundTracker.switchesSince(context, now.wallMs - sinceMs, now.wallMs, recentMs)
            if (changes == null) {
                trackingAllowed = false
                return@withContext Window(now, emptyList(), false, null)
            }
            val label = changes.lastOrNull()?.let { PermissionsHelper.loadAppLabel(context, it.pkg) }
            Window(now, changes, true, label)
        }

    /** Reads the latest app switches, then applies [action] to the up-to-date session on the main thread. */
    private fun bankThen(
        context: Context,
        action: (FocusSession, TimePoint, List<ForegroundChange>, Boolean) -> TickResult
    ) = mainScope.launch {
        val cur = _session.value
        if (!cur.active) return@launch
        val window = readWindow(context.applicationContext, cur)
        val latest = _session.value
        if (!latest.active) return@launch
        // A check may have run while we were reading; never move the clock backwards.
        val now = if (window.now.elapsedMs < latest.lastTickElapsedMs) {
            TimePoint(window.now.wallMs, latest.lastTickElapsedMs)
        } else {
            window.now
        }
        val result = action(latest, now, window.changesSince(latest), window.tracking)
        applyTickResult(latest, result, now, forcePersist = true)
    }

    /** Applies a tick: session, stats, pet messages, and a save when something meaningful changed. */
    private fun applyTickResult(
        prev: FocusSession,
        result: TickResult,
        now: TimePoint,
        forcePersist: Boolean = false
    ) {
        val next = result.session
        var recordedDistraction: String? = null
        var recordedBlock = false
        var completed: TickEffect.SessionCompleted? = null
        val messages = mutableListOf<OverlayMessage>()
        for (effect in result.effects) {
            when (effect) {
                is TickEffect.RecordDistraction -> recordedDistraction = effect.appLabel
                is TickEffect.RecordBlock -> recordedBlock = true
                is TickEffect.ShowOverlay -> messages += effect.message
                is TickEffect.EnforceAppShield -> messages += effect.message
                is TickEffect.BreakOver -> messages += effect.message
                is TickEffect.SessionCompleted -> completed = effect
                is TickEffect.ClearOverlay -> Unit
            }
        }

        // Update the session first, so the pet's timer pill never shows a stale time.
        _session.value = next
        appContext?.let { syncNetworkShield(it) }

        val dateKey = FocusEngine.dateKeyFor(now.wallMs)
        val ended = !next.active
        if (result.addedFocusedSec > 0 || recordedDistraction != null || recordedBlock || completed != null || ended) {
            _state.update { st ->
                var stats = st.stats
                // A new day: drop days that fell out of the kept history (checked once a day, not every tick).
                if (!stats.containsKey(dateKey)) {
                    runCatching { LocalDate.parse(dateKey) }.getOrNull()?.let { stats = FocusEngine.pruneStats(stats, it) }
                }
                if (result.addedFocusedSec > 0) stats = FocusEngine.addFocusToStats(stats, dateKey, result.addedFocusedSec)
                if (recordedDistraction != null) stats = FocusEngine.recordDistraction(stats, dateKey, recordedDistraction)
                if (recordedBlock) stats = FocusEngine.recordBlock(stats, dateKey)
                if (completed != null) stats = FocusEngine.recordSessionCompleted(stats, dateKey)
                st.copy(
                    stats = stats,
                    lastSessionSummary = if (ended) next.completedSummary ?: st.lastSessionSummary else st.lastSessionSummary
                )
            }
        }

        messages.forEach { publishOverlayMessage(it) }
        completed?.let { done ->
            publishOverlayMessage(done.message)
            overlayAutoHide.onSessionCompleted()
        }
        updateOverlayTimer()

        val meaningful = forcePersist || ended || result.effects.isNotEmpty() ||
            prev.currentCategory != next.currentCategory ||
            prev.tracking != next.tracking ||
            prev.lastMilestone != next.lastMilestone ||
            (SystemClock.elapsedRealtime() - lastDiskFlushElapsedMs) >= SESSION_SAVE_EVERY_MS
        if (meaningful) persistNow()
    }

    fun emergencyRestoreShield(context: Context) {
        ensureInit(context)
        FocusShieldVpnService.stop(context)
        val cur = _session.value
        if (cur.active) {
            stopFocusSession(context)
        }
        overlayAutoHide.cancel()
        _overlayPreviewActive.value = false
        hideOverlay()
    }

    fun testFloatingPet(context: Context): Boolean {
        ensureInit(context)
        if (!PermissionsHelper.hasOverlayPermission(context)) return false
        _overlayPreviewActive.value = true
        val st = _state.value
        val pet = activePet(st)
        showOverlayForCurrentState(Mood.HAPPY)
        val line = CompanionBrain.react(
            lang = st.settings.lang,
            kind = CompanionBrain.EventKind.TEST,
            pet = pet.name,
            variantSeed = (System.currentTimeMillis() / 1000L).toInt()
        )
        val msg = OverlayMessage(
            mood = line.mood,
            title = line.title,
            body = line.body,
            showActions = false,
            createdAtMs = System.currentTimeMillis()
        )
        _overlayMessage.value = msg
        overlay?.showMessage(msg, st.settings.lang)
        overlayAutoHide.onPreviewShown()
        return true
    }

    internal fun publishOverlayMessage(msg: OverlayMessage) {
        _overlayMessage.value = msg
        val st = _state.value
        val ctx = appContext ?: return
        if (st.settings.floatingPetEnabled && PermissionsHelper.hasOverlayPermission(ctx)) {
            showOverlayForCurrentState(msg.mood)
            overlay?.showMessage(msg, st.settings.lang)
        }
    }

    /**
     * Brings the network shield in line with the session: down during a break, without the app that
     * was allowed once, and back afterwards. Runs with every check but only acts on a change, so a
     * shield that the user or another VPN switched off isn't forced back every few seconds. [force]
     * is for a new start or a new consent.
     */
    internal fun syncNetworkShield(context: Context, force: Boolean = false) {
        val cut = ShieldPlanner.cutNow(_session.value, sessionPreset(), now().elapsedMs)
        if (!force && cut == networkCut) return
        networkCut = cut
        if (cut != null && PermissionsHelper.hasVpnConsent(context)) {
            FocusShieldVpnService.start(context, cut.apps, cut.ips)
        } else {
            FocusShieldVpnService.stop(context)
        }
    }

    /**
     * The user just started a Full Shield session, agreed to the VPN, or chose Full Shield in the
     * profile [presetId] while it runs. Only then may pop_OUT take the VPN over from another app.
     */
    fun turnOnNetworkShield(context: Context, presetId: String = _session.value.presetId) {
        if (!_session.value.active || presetId != _session.value.presetId) return
        val wanted = ShieldPlanner.cutNow(_session.value, sessionPreset(), now().elapsedMs) != null
        if (wanted && PermissionsHelper.hasVpnConsent(context)) PermissionsHelper.takeOverVpn(context)
        syncNetworkShield(context, force = true)
    }

    /** The user allowed the floating pet while a session runs. */
    fun showPetIfMissing() {
        if (!_session.value.active || !_state.value.settings.floatingPetEnabled) return
        if (overlay?.isShowing != true) showOverlayForCurrentState(Mood.IDLE)
    }

    internal fun showOverlayForCurrentState(mood: Mood = Mood.IDLE) {
        val ctx = appContext ?: return
        if (!PermissionsHelper.hasOverlayPermission(ctx)) return
        val st = _state.value
        val pet = activePet(st)
        val ov = ensureOverlay(ctx)
        val timerStr = currentTimerPillText()
        ov.show(
            pet = pet,
            customSpriteFile = customSpriteFile(pet),
            size = st.settings.floatingPetSize,
            x = st.settings.floatingPetX,
            y = st.settings.floatingPetY,
            lang = st.settings.lang,
            showTimer = st.settings.floatingPetShowTimer && timerStr != null,
            timerText = timerStr,
            mood = mood,
            calmPet = st.settings.calmPet
        )
    }

    private fun refreshOverlayIfVisible() {
        if (_session.value.active || _overlayPreviewActive.value) {
            if (_state.value.settings.floatingPetEnabled) {
                showOverlayForCurrentState(Mood.IDLE)
            } else {
                hideOverlay()
            }
        }
    }

    private fun updateOverlayTimer() {
        val ov = overlay ?: return
        val show = _state.value.settings.floatingPetShowTimer
        val text = currentTimerPillText()
        ov.updateTimer(show && text != null, text)
    }

    private fun currentTimerPillText(): String? {
        val s = _session.value
        if (!s.active) return null
        return FocusEngine.formatPillMinutes(
            remainingSec = s.durationSec - s.focusedSec,
            minSuffix = I18n.t(_state.value.settings.lang, "focus_minutes")
        )
    }

    private fun hideOverlay() {
        overlay?.hide()
    }

    private fun ensureOverlay(ctx: Context): FloatingPetOverlay {
        overlay?.let { return it }
        return FloatingPetOverlay(
            context = ctx,
            onPat = {
                val st = _state.value
                val pet = activePet(st)
                val line = CompanionBrain.react(
                    lang = st.settings.lang,
                    kind = CompanionBrain.EventKind.PAT,
                    task = _session.value.task,
                    pet = pet.name,
                    variantSeed = (System.currentTimeMillis() / 1000L).toInt()
                )
                val msg = OverlayMessage(
                    mood = line.mood,
                    title = line.title,
                    body = line.body,
                    showActions = false,
                    createdAtMs = System.currentTimeMillis()
                )
                _overlayMessage.value = msg
                overlay?.showMessage(msg, st.settings.lang)
            },
            onDoubleTap = {
                val launch = Intent(ctx, MainActivity::class.java).apply {
                    addFlags(
                        Intent.FLAG_ACTIVITY_NEW_TASK or
                            Intent.FLAG_ACTIVITY_SINGLE_TOP or
                            Intent.FLAG_ACTIVITY_REORDER_TO_FRONT
                    )
                }
                try {
                    ctx.startActivity(launch)
                } catch (_: Exception) {
                }
            },
            onPositionSaved = { x, y ->
                updatePersisted(flushNow = true) { st ->
                    st.copy(settings = st.settings.copy(floatingPetX = x, floatingPetY = y))
                }
            },
            onGotIt = {
                _overlayMessage.value = null
            },
            onAllowOnce = { pkg ->
                allowOnce(pkg)
            },
            onBreak5m = {
                startBreak5m()
            }
        ).also { overlay = it }
    }

    fun isSelfOrProtected(pkg: String): Boolean = ShieldValidator.isProtectedPackage(pkg)
}
