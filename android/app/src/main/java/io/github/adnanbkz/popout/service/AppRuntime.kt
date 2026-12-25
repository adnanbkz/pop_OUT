package io.github.adnanbkz.popout.service

import android.annotation.SuppressLint
import android.content.Context
import android.content.Intent
import android.graphics.Bitmap
import android.net.Uri
import android.os.SystemClock
import androidx.annotation.VisibleForTesting
import io.github.adnanbkz.popout.core.AppCatalog
import io.github.adnanbkz.popout.core.DayTasks
import io.github.adnanbkz.popout.core.FocusEngine
import io.github.adnanbkz.popout.core.FocusHistory
import io.github.adnanbkz.popout.core.I18n
import io.github.adnanbkz.popout.core.LanguageResolver
import io.github.adnanbkz.popout.core.NetworkCut
import io.github.adnanbkz.popout.core.PresetRules
import io.github.adnanbkz.popout.core.SessionHonesty
import io.github.adnanbkz.popout.core.ShieldPlanner
import io.github.adnanbkz.popout.core.SpriteKind
import io.github.adnanbkz.popout.core.TickEffect
import io.github.adnanbkz.popout.core.TickResult
import io.github.adnanbkz.popout.core.TimePoint
import io.github.adnanbkz.popout.core.pets.Pet
import io.github.adnanbkz.popout.core.voice.Brain
import io.github.adnanbkz.popout.core.voice.PetEvent
import io.github.adnanbkz.popout.data.LatestOnlyWriter
import io.github.adnanbkz.popout.data.LocalStore
import io.github.adnanbkz.popout.data.PetLibrary
import io.github.adnanbkz.popout.model.AppCategory
import io.github.adnanbkz.popout.model.CustomPet
import io.github.adnanbkz.popout.model.FinishAnswer
import io.github.adnanbkz.popout.model.FocusSession
import io.github.adnanbkz.popout.model.Lang
import io.github.adnanbkz.popout.model.PersistedState
import io.github.adnanbkz.popout.model.PetAnswer
import io.github.adnanbkz.popout.model.PetMessage
import io.github.adnanbkz.popout.model.Preset
import io.github.adnanbkz.popout.model.Settings
import java.time.LocalDate
import java.util.UUID
import java.util.concurrent.CountDownLatch
import java.util.concurrent.TimeUnit
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.asExecutor
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch

/**
 * The state of the app and everything that can be done with it. The screens, the session service,
 * the floating pet and the network shield all talk to each other through here. What each part does
 * on its own lives in [PetStage], [SpriteImports], [AppWindowReader] and the pure rules in core.
 */
// The only contexts kept here (in the store and the stage) are the application's, which live as long as this does.
@SuppressLint("StaticFieldLeak")
object AppRuntime {

    // One background lane for disk writes, so saves always land in order.
    private val diskExecutor = Dispatchers.IO.limitedParallelism(1).asExecutor()

    // Session changes happen on the main thread only, so a tick can never race a button tap.
    private val mainScope = CoroutineScope(SupervisorJob() + Dispatchers.Main.immediate)

    private var store: LocalStore? = null
    private var writer: LatestOnlyWriter<PersistedState>? = null
    private var appContext: Context? = null
    private var initialized = false
    private var lastDiskFlushElapsedMs: Long = 0L
    private var bootCount: Int = -1
    private var restoredSessionPending = false

    /** The pets and their words. */
    lateinit var library: PetLibrary
        private set
    private lateinit var brain: Brain

    private val windows = AppWindowReader()

    /** What the network shield was last told to cut; null when it was told to stay down. */
    private var networkCut: NetworkCut? = null

    /** The app for the task where the person was last, for "Take me back". Only in memory. */
    private var lastWorkPkg: String? = null

    /**
     * The screen is on and past its lock, so somebody can be working. Kept here, and not asked each time,
     * because the phone is locked already when it tells that the screen goes off, and until then it was work.
     */
    internal var inUse = true
        private set

    /** Never save the running session less often than this, so a crash loses at most this much. */
    private const val SESSION_SAVE_EVERY_MS = 60_000L

    /** After this long, asking whether yesterday's task was finished makes no sense any more. */
    private const val ASK_UNTIL_MS = 24 * 60 * 60_000L

    private val _state = MutableStateFlow(PersistedState(presets = AppCatalog.defaultPresets()))
    val state: StateFlow<PersistedState> = _state.asStateFlow()

    private val _session = MutableStateFlow(FocusSession())
    val session: StateFlow<FocusSession> = _session.asStateFlow()

    private val stage: PetStage = PetStage(
        scope = mainScope,
        session = { _session.value },
        settings = { _state.value.settings },
        pet = { activePet() },
        nowElapsedMs = { now().elapsedMs },
        clockStopped = { clockStopped() },
        profileName = { profileName() },
        onAnswer = ::answer,
        onPat = ::patFloatingPet,
        onMoved = { x, y -> updatePersisted { it.copy(settings = it.settings.copy(floatingPetX = x, floatingPetY = y)) } }
    )

    /** What the pet is saying now, inside the app and out. */
    val message: StateFlow<PetMessage?> = stage.message

    private val imports = SpriteImports(mainScope)

    /** A picked picture on its way to becoming a pet. */
    val spriteImport: StateFlow<SpriteImportState?> = imports.state

    // --- Starting up ---

    @Synchronized
    fun ensureInit(context: Context) {
        if (initialized) return
        val appCtx = context.applicationContext
        appContext = appCtx
        stage.attach(appCtx)
        val localStore = LocalStore(appCtx)
        store = localStore
        writer = LatestOnlyWriter(diskExecutor, localStore::save)
        library = PetLibrary(appCtx)
        brain = Brain(library::linesOf)
        bootCount = ForegroundTracker.bootCount(appCtx)
        windows.refreshPermission(appCtx)
        val loaded = localStore.load(today(), now().wallMs)
        // Follow the phone's language (or Android's per-app setting) from the very first screen.
        val synced = loaded.copy(settings = languageSynced(appCtx, loaded.settings), runningSession = null)
        _state.value = synced
        // A session that was running when the app was killed (or the phone restarted) carries on.
        val saved = loaded.runningSession?.takeIf { it.active }
        if (saved != null) {
            val now = now()
            val sameBoot = FocusEngine.isSameBoot(saved, now, bootCount)
            _session.value = FocusEngine.restoreSession(saved, now, sameBoot)
            restoredSessionPending = true
        } else {
            askAgainIfFinished(loaded)
        }
        // Only after the session is back: a save also writes the running session, so saving the
        // new language before this point wrote "no session" and could lose it.
        if (synced.settings != loaded.settings) persistNow()
        initialized = true
        mainScope.launch(Dispatchers.IO) { library.warmUp(synced.settings.lang) }
    }

    /** The app was closed before "Did you finish it?" was answered: the question is still there. */
    private fun askAgainIfFinished(loaded: PersistedState) {
        val summary = loaded.lastSessionSummary ?: return
        if (summary.answer != FinishAnswer.PENDING || now().wallMs - summary.completedAtMs !in 0..ASK_UNTIL_MS) return
        _session.value = FocusSession(
            task = summary.task,
            presetId = summary.presetId,
            durationSec = summary.goalSec,
            focusedSec = summary.focusedSec,
            taskId = summary.taskId,
            completed = true,
            completedSummary = summary
        )
    }

    /** Today's date, for the kept focus history. Tests move it forward. */
    @VisibleForTesting
    internal var today: () -> LocalDate = { LocalDate.now() }

    /** The phone's two clocks. Tests set them, to play a session through minutes in an instant. */
    @VisibleForTesting
    internal var clock: () -> TimePoint = { TimePoint(System.currentTimeMillis(), SystemClock.elapsedRealtime()) }

    fun now(): TimePoint = clock()

    /** Tests only: forget everything, as if the process had just started. */
    @VisibleForTesting
    internal fun resetForTest() {
        // What was still being written would come on top of what the next start saves.
        writer?.let { disk -> CountDownLatch(1).also { disk.afterWrites { _ -> it.countDown() } }.await(5, TimeUnit.SECONDS) }
        initialized = false
        today = { LocalDate.now() }
        clock = { TimePoint(System.currentTimeMillis(), SystemClock.elapsedRealtime()) }
        store = null
        writer = null
        appContext = null
        restoredSessionPending = false
        networkCut = null
        lastWorkPkg = null
        inUse = true
        _state.value = PersistedState(presets = AppCatalog.defaultPresets())
        _session.value = FocusSession()
        stage.reset()
        imports.cancel()
    }

    /** Tests only: show the preview of [sheet], as if a picked picture had just been read. */
    @VisibleForTesting
    internal fun previewSpriteForTest(sheet: Bitmap, kind: SpriteKind) = imports.previewForTest(sheet, kind)

    /** Tests only: the import's background work, to wait for it. */
    @VisibleForTesting
    internal val spriteImportJobForTest: Job? get() = imports.job

    /** Re-checks Usage Access (one quick system call). A check that finds no app switches asks too (see [AppWindowReader]). */
    fun refreshTrackingPermission(context: Context): Boolean = windows.refreshPermission(context)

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
        syncNetworkShield(context, force = true)
        stage.onSessionStarted()
        persistNow()
    }

    /** pop_OUT came to the screen, or left it. */
    fun onAppVisible(visible: Boolean) = stage.onAppVisible(visible)

    internal val appInFront: Boolean get() = stage.appInFront

    /** It is turned on, and the person hasn't sent it away for this session. */
    internal val petMayComeOut: Boolean get() = stage.mayComeOut

    /** What opens the app where the person was working, for a notification's button. */
    internal fun wayBack(context: Context): Intent = PermissionsHelper.wayBack(context, lastWorkPkg)

    // --- Saving ---

    private fun updatePersisted(transform: (PersistedState) -> PersistedState) {
        _state.update(transform)
        persistNow()
    }

    fun flushPersistedState() = persistNow()

    /** Queues a save of settings, stats and the running session together, so they always agree. */
    private fun persistNow() {
        lastDiskFlushElapsedMs = SystemClock.elapsedRealtime()
        val running = _session.value.takeIf { it.active }?.copy(bootCount = bootCount)
        writer?.submit(_state.value.copy(runningSession = running))
    }

    // --- Settings and language ---

    fun updateSettings(transform: (Settings) -> Settings) {
        updatePersisted { it.copy(settings = transform(it.settings)) }
        stage.refresh()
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
        stage.hush()
        FocusSessionService.ensureChannels(context)
        if (_session.value.active) FocusSessionService.nudgeWake(context)
    }

    // --- Pets ---

    /** The pets of the person first, then the ones that come with the app. */
    fun allPets(st: PersistedState = _state.value): List<Pet> = st.customPets.mapNotNull(::broughtPet) + library.book.pets

    fun activePet(st: PersistedState = _state.value): Pet =
        library.book.find(st.settings.petId)
            ?: st.customPets.firstOrNull { it.id == st.settings.petId }?.let(::broughtPet)
            ?: library.book.first

    private fun broughtPet(pet: CustomPet): Pet? =
        store?.customSpriteFile(pet.fileName)?.let { Pet.imported(pet, it.path) }

    fun setPet(petId: String) {
        stage.hush()
        updateSettings { it.copy(petId = petId) }
    }

    /** Takes a pet the person brought off the phone, picture included. */
    fun removeCustomPet(petId: String) {
        val pet = _state.value.customPets.firstOrNull { it.id == petId } ?: return
        updatePersisted { st ->
            st.copy(
                customPets = st.customPets - pet,
                settings = if (st.settings.petId == petId) st.settings.copy(petId = library.book.first.id) else st.settings
            )
        }
        stage.refresh()
        val localStore = store ?: return
        diskExecutor.execute {
            localStore.deleteCustomSprite(pet.fileName)
            localStore.removeDamagedCopies()
        }
    }

    /** Reads a picked picture in the background and shows it; nothing is saved until the person agrees. */
    fun beginSpriteImport(context: Context, uri: Uri) = imports.begin(context, uri)

    fun confirmSpriteImport(name: String) {
        imports.confirm(store ?: return, name) { pet ->
            updatePersisted { st ->
                st.copy(customPets = st.customPets + pet, settings = st.settings.copy(petId = pet.id))
            }
            stage.refresh()
        }
    }

    fun cancelSpriteImport() = imports.cancel()

    // --- What the pet says ---

    private fun wordsFor(event: PetEvent): PetMessage {
        val st = _state.value
        val scene = Brain.Scene(
            lang = st.settings.lang,
            task = _session.value.task,
            voice = activePet(st).voice,
            tone = st.settings.tone,
            profile = profileName()
        )
        return brain.react(event, scene, now().wallMs)
    }

    /** A line for the screens, which choose for themselves how long to show it. */
    fun lineFor(event: PetEvent): String = wordsFor(event).text

    fun petSays(event: PetEvent) = stage.say(wordsFor(event))

    /** Hello from the pet over the other apps, to see how it looks there. False without the permission. */
    fun tryFloatingPet(context: Context): Boolean {
        ensureInit(context)
        if (!PermissionsHelper.hasOverlayPermission(context)) return false
        stage.showPreview(wordsFor(PetEvent.Test(I18n.t(_state.value.settings.lang, "thisAppFallback"))))
        return true
    }

    private fun patFloatingPet() = stage.openMenu(wordsFor(PetEvent.Pat))

    /** The overlay permission was just given, or taken away. */
    fun showPetIfMissing() = stage.refresh()

    fun profileName(): String = AppCatalog.profileName(sessionPreset(), _state.value.settings.lang)

    /** The person answered the pet, in the app or on its bubble. */
    fun answer(answer: PetAnswer) = act(answer, stage.message.value?.pkg)

    /** A button of a notification, which asked about the app [pkg]. That may be over by now. */
    internal fun answerNotice(answer: PetAnswer, pkg: String?) {
        if (questionIsOver(pkg, _session.value, now().elapsedMs)) appContext?.let { FocusSessionService.clearNudgeNotice(it) }
        else act(answer, pkg)
    }

    private fun act(answer: PetAnswer, pkg: String?) {
        val ctx = appContext ?: return
        when (answer) {
            PetAnswer.TAKE_ME_BACK -> {
                stage.hush()
                PermissionsHelper.openApp(ctx, lastWorkPkg)
            }
            PetAnswer.FIVE_MINUTES, PetAnswer.BREAK -> takeBreak(5)
            PetAnswer.FOR_THE_TASK -> pkg?.let(::allowForSession)
            PetAnswer.JUST_ONCE -> if (pkg != null) {
                allowOnce(pkg)
                // The lock brought them here: saying yes takes them where they were going.
                if (_session.value.currentPkg != pkg) PermissionsHelper.openApp(ctx, pkg)
            }
            PetAnswer.ALWAYS_ALLOW -> pkg?.let(::alwaysAllow)
            PetAnswer.CARRY_ON -> endBreak()
            PetAnswer.STAY_PAUSED -> stage.hush()
            PetAnswer.STOP -> stopFocusSession(ctx)
            PetAnswer.OPEN_APP -> {
                stage.hush()
                PermissionsHelper.openApp(ctx, null)
            }
            PetAnswer.HIDE_PET -> stage.hideForSession()
        }
        FocusSessionService.clearNudgeNotice(ctx)
    }

    // --- Tasks of the day ---

    private fun todayKey(): String = today().toString()

    fun tasksToday(st: PersistedState = _state.value) =
        DayTasks.listFor(st.tasks, todayKey()) { FocusHistory.dateKeyFor(it) }

    /** False when the list is full. */
    fun addTask(text: String): Boolean {
        val added = DayTasks.add(_state.value.tasks, UUID.randomUUID().toString(), text, todayKey()) ?: return false
        updatePersisted { it.copy(tasks = added.tasks) }
        return true
    }

    fun setTaskDone(id: String, done: Boolean) =
        updatePersisted { it.copy(tasks = DayTasks.setDone(it.tasks, id, done, now().wallMs)) }

    fun removeTask(id: String) = updatePersisted { it.copy(tasks = DayTasks.remove(it.tasks, id)) }

    // --- Profiles ---

    fun activePreset(st: PersistedState = _state.value): Preset =
        st.presets.firstOrNull { it.id == st.activePresetId } ?: st.presets.first()

    /** The profile the running session enforces (not necessarily the one selected in the UI). */
    fun sessionPreset(st: PersistedState = _state.value, s: FocusSession = _session.value): Preset =
        PresetRules.sessionPreset(st, s)

    fun setActivePreset(presetId: String) = updatePersisted { st ->
        if (st.presets.any { it.id == presetId }) st.copy(activePresetId = presetId) else st
    }

    fun updatePreset(presetId: String, transform: (Preset) -> Preset) {
        updatePersisted { st -> st.copy(presets = st.presets.map { if (it.id == presetId) transform(it) else it }) }
        val running = _session.value
        if (running.active && running.presetId == presetId) appContext?.let { syncNetworkShield(it) }
    }

    fun createPreset(name: String): Preset {
        val preset = AppCatalog.newPreset("custom_${UUID.randomUUID().toString().take(8)}", name)
        updatePersisted { st -> st.copy(presets = st.presets + preset, activePresetId = preset.id) }
        return preset
    }

    /** Deletes a profile, except the one the running session uses (see PresetRules). */
    fun deletePreset(presetId: String) {
        val before = _state.value.presets
        updatePersisted { st -> PresetRules.delete(st, presetId, _session.value) }
        val localStore = store?.takeIf { _state.value.presets != before } ?: return
        diskExecutor.execute { localStore.removeDamagedCopies() }
    }

    // --- The diary ---

    /**
     * pop_OUT came to the screen: delete what was kept long enough. Android can keep the app's
     * process alive for days, so doing this only at start-up wasn't enough to keep the promise.
     * Cheap (at most 90 dates and the finished tasks to check), and it saves only when something went.
     */
    fun pruneHistory() {
        val date = today()
        val nowMs = now().wallMs
        store?.let { localStore -> diskExecutor.execute { localStore.removeExpiredCopies(nowMs) } }
        val before = _state.value
        if (FocusHistory.withoutExpired(before, date, nowMs) === before) return
        updatePersisted { FocusHistory.withoutExpired(it, date, nowMs) }
        if (_state.value.lastSessionSummary == null) forgetFinishedSession()
    }

    /** A finished session on the screen and the end-of-session notice repeat the last summary (task and minutes). */
    private fun forgetFinishedSession() {
        if (_session.value.completedSummary != null) closeSummary()
        appContext?.let { FocusSessionService.clearDoneNotice(it) }
    }

    /**
     * "Delete my diary". Profiles, pets, settings and tasks still to do stay. A running session goes
     * on, without what it had so far. [done] is called on the main thread once the deletion has
     * reached the disk (true) or the write failed (false), so the screen never says "deleted" while
     * the old file still holds the history.
     */
    fun deleteHistory(done: (Boolean) -> Unit = {}) {
        val ctx = appContext
        if (ctx == null || !_session.value.active) return wipeHistory(done)
        // The time since the last check is part of what it had so far.
        bankAnd(ctx, FocusEngine::forgetSoFar).invokeOnCompletion { mainScope.launch { wipeHistory(done) } }
    }

    private fun wipeHistory(done: (Boolean) -> Unit) {
        updatePersisted { FocusHistory.withoutHistory(it) }
        forgetFinishedSession()
        val w = writer ?: return done(false)
        val localStore = store ?: return done(false)
        w.afterWrites { ok ->
            // A damaged file set aside holds an old diary too.
            val gone = localStore.removeDamagedCopies()
            mainScope.launch { done(ok && gone) }
        }
    }

    // --- The session ---

    /** Starts a session with the profile on the screen. The task goes on the list of the day too. */
    fun startFocusSession(context: Context, task: String, durationMin: Int) {
        ensureInit(context)
        val preset = activePreset()
        val listed = DayTasks.add(_state.value.tasks, UUID.randomUUID().toString(), task, todayKey())
        if (listed != null) _state.update { it.copy(tasks = listed.tasks) }
        _session.value = FocusEngine.startSession(
            task = task,
            presetId = preset.id,
            durationMin = durationMin,
            now = now(),
            tracking = refreshTrackingPermission(context),
            taskId = listed?.task?.id
        )
        restoredSessionPending = false
        lastWorkPkg = null
        windows.forgetHelpers()
        persistNow()

        FocusSessionService.clearDoneNotice(context)
        FocusSessionService.start(context)
        turnOnNetworkShield(context)
        stage.onSessionStarted()
        petSays(PetEvent.Started(durationMin))
    }

    /**
     * Ends the session before its time. [reply] is the text the pet answers with when the person
     * said why; the reason itself is not kept anywhere.
     */
    fun stopFocusSession(context: Context, reply: String? = null) = endSession(context, taskDone = false, reply)

    /** "I'm done": the task is finished, whatever the clock says. */
    fun finishFocusSession(context: Context) = endSession(context, taskDone = true, reply = null)

    /** The seconds since the last check are banked first, so none are lost. */
    private fun endSession(context: Context, taskDone: Boolean, reply: String?) {
        ensureInit(context)
        bankThen(context) { cur, window, now ->
            val st = _state.value
            FocusEngine.stopSession(
                session = cur,
                preset = sessionPreset(st, cur),
                settings = st.settings,
                now = now,
                changes = window.changesSince(cur),
                tracking = window.tracking,
                screenInteractive = wasInUse(),
                helpers = window.helpers
            )
        }.invokeOnCompletion {
            mainScope.launch {
                if (_session.value.active) return@launch
                FocusShieldVpnService.stop()
                sayGoodbye(taskDone, reply)
            }
        }
    }

    private fun sayGoodbye(taskDone: Boolean, reply: String?) {
        val summary = _session.value.completedSummary ?: return
        if (taskDone) answerFinish(FinishAnswer.YES)
        // If the last banked seconds reached the goal, the pet is already celebrating (see
        // applyTickResult) and leaves by itself; otherwise it leaves now.
        if (summary.reachedGoal) return
        val words = wordsFor(if (taskDone) PetEvent.Finished else PetEvent.Stopped(summary.focusedSec / 60))
        stage.say(if (reply != null) words.copy(text = I18n.t(_state.value.settings.lang, reply)) else words)
        stage.leave()
    }

    /** "Did you finish it?" Yes also ticks the task off the list. */
    fun answerFinish(answer: FinishAnswer) {
        val summary = _session.value.completedSummary ?: return
        val answered = summary.copy(answer = answer)
        val early = answer == FinishAnswer.YES && !summary.reachedGoal && summary.focusedSec >= 60
        _session.update { it.copy(completedSummary = answered) }
        updatePersisted { st ->
            val id = summary.taskId
            st.copy(
                lastSessionSummary = answered,
                tasks = if (answer == FinishAnswer.YES && id != null) DayTasks.setDone(st.tasks, id, true, now().wallMs) else st.tasks,
                stats = if (early) FocusHistory.recordSessionCompleted(st.stats, FocusHistory.dateKeyFor(now().wallMs)) else st.stats
            )
        }
        appContext?.let { FocusSessionService.clearDoneNotice(it) }
    }

    /** "Nearly": a bit more of the same, with the same profile. */
    fun carryOnFor(context: Context, minutes: Int) {
        val summary = _session.value.completedSummary ?: return
        if (summary.answer == FinishAnswer.PENDING) answerFinish(FinishAnswer.LATER)
        setActivePreset(summary.presetId)
        startFocusSession(context, summary.task, minutes)
    }

    /** Back to the first screen after a session. */
    fun closeSummary() {
        if (_session.value.active) return
        _session.value = FocusSession()
        stage.hush()
        stage.leave()
    }

    /** Called when the session service is destroyed: never leave an orphaned pet on screen. */
    fun onSessionServiceGone() = stage.onServiceGone()

    /** Starts a break of [minutes], or a pause without an end. The focus time before it is banked first. */
    fun takeBreak(minutes: Int?) {
        val ctx = appContext ?: return
        stage.hush()
        bankThen(ctx) { cur, window, now ->
            val st = _state.value
            FocusEngine.beginBreak(
                session = cur,
                preset = sessionPreset(st, cur),
                settings = st.settings,
                now = now,
                changes = window.changesSince(cur),
                tracking = window.tracking,
                screenInteractive = wasInUse(),
                breakMinutes = minutes,
                helpers = window.helpers
            )
        }
    }

    fun endBreak() {
        val ctx = appContext ?: return
        if (!_session.value.active || _session.value.breakUntilElapsedMs == 0L) return
        stage.hush()
        bankThen(ctx) { cur, window, now ->
            val st = _state.value
            FocusEngine.endBreak(
                session = cur,
                preset = sessionPreset(st, cur),
                settings = st.settings,
                now = now,
                changes = window.changesSince(cur),
                tracking = window.tracking,
                helpers = window.helpers
            )
        }.invokeOnCompletion {
            // The app in front may be a locked one: look at once, not when the break would have ended.
            mainScope.launch { if (_session.value.active) FocusSessionService.nudgeWake(ctx) }
        }
    }

    /** Banks the time up to now without a word from the pet, then changes the session. */
    private fun bankAnd(context: Context, change: (FocusSession) -> FocusSession) =
        bankThen(context) { cur, window, now ->
            val banked = tick(cur, window, now, quiet = true)
            if (banked.session.active) banked.copy(session = change(banked.session)) else banked
        }

    /**
     * Lets [packageName] count as allowed until the user has gone back to it and left it again;
     * earlier time is banked first.
     */
    fun allowOnce(packageName: String) {
        val ctx = appContext ?: return
        stage.hush()
        bankAnd(ctx) { FocusEngine.allowOnce(it, packageName) }
    }

    /** "It's for the task": the app counts as work until this session ends. */
    fun allowForSession(packageName: String): Job? {
        val ctx = appContext ?: return null
        stage.hush()
        return bankAnd(ctx) { session ->
            if (FocusEngine.visitInDiary(session, packageName)) forgetVisit(ctx, packageName)
            FocusEngine.allowForSession(session, packageName)
        }
    }

    /**
     * "Always goes with…": also from now on, in the profile of this session. The profile changes last: with
     * the app already on its list, this visit would be over before it could be taken out of the diary.
     */
    private fun alwaysAllow(packageName: String) {
        val profile = _session.value.presetId
        allowForSession(packageName)?.invokeOnCompletion {
            mainScope.launch { updatePreset(profile) { PresetRules.withGoodApp(it, packageName) } }
        }
    }

    private fun forgetVisit(context: Context, packageName: String) {
        val label = PermissionsHelper.loadAppLabel(context, packageName) ?: AppCatalog.labelFor(packageName)
        val day = FocusHistory.dateKeyFor(now().wallMs)
        _state.update { it.copy(stats = FocusHistory.forgetDistraction(it.stats, day, label)) }
    }

    // --- Time ---

    /** The screen just went off: bank the time up to now. Nothing more counts until it's back on. */
    fun bankBeforeScreenOff(context: Context) {
        val worked = inUse
        inUse = false
        bankThen(context) { cur, window, now -> tick(cur, window, now, quiet = true, worked = worked) }
    }

    /**
     * The screen is back on, or the phone was unlocked: start counting again from now, without crediting
     * the time it was off. The check that follows reads what was opened meanwhile. While the phone is
     * [locked] nothing counts yet: looking at the lock screen is not work. Android can tell both late and in
     * any order: once it counts, being told again takes nothing away.
     */
    fun resumeAfterScreenOn(locked: Boolean = false) {
        val counting = inUse
        inUse = !locked
        val cur = _session.value
        if (!cur.active || counting) return
        _session.value = FocusEngine.pauseForGap(cur, now()).copy(away = locked)
        persistNow()
    }

    /** The service begins: nobody told it how the phone is, and from here on it is told of each change. */
    internal fun onServiceBegins(context: Context) {
        inUse = context.isInUse()
        // Started again by Android with nobody there: if it ends this one too, that time is still not work.
        if (!inUse && _session.value.active) _session.value = _session.value.copy(away = true)
    }

    /**
     * Whether the time up to now was spent past the lock screen. Android tells when the phone is unlocked;
     * should that ever go missing, this finds out at the next check, which is the last one not to count.
     */
    private fun wasInUse(): Boolean {
        val was = inUse
        if (!was) inUse = appContext?.isInUse() == true
        return was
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
        val result = FocusEngine.evaluateTick(cur, sessionPreset(st, cur), st.settings, null, null, false, now)
        applyTickResult(cur, result, now)
        return result
    }

    private fun tick(
        session: FocusSession,
        window: AppWindow,
        now: TimePoint,
        quiet: Boolean = false,
        worked: Boolean = wasInUse()
    ): TickResult {
        val st = _state.value
        return FocusEngine.evaluateTick(
            session = session,
            preset = sessionPreset(st, session),
            settings = st.settings,
            foregroundPkg = null,
            foregroundLabel = window.lastLabel,
            screenInteractive = worked,
            now = now,
            changes = window.changesSince(session),
            tracking = window.tracking,
            quiet = quiet,
            helpers = window.helpers
        )
    }

    /**
     * One check for the session service. App switches are read off the main thread; the session
     * is then updated on the main thread. Returns null when there was nothing to do.
     */
    internal suspend fun runTick(context: Context): TickResult? {
        val cur = _session.value
        if (!cur.active) return null
        // It only looks with the screen on: the phone was locked without that going off, or Android
        // started this again at the lock screen.
        if (context.isPhoneLocked()) inUse = false
        val window = windows.read(context, cur, _state.value.settings, ::now)
        val latest = _session.value
        if (!latest.active || window.now.elapsedMs < latest.lastTickElapsedMs) return null
        val result = tick(latest, window, window.now)
        applyTickResult(latest, result, window.now)
        return result
    }

    /** Reads the latest app switches, then applies [action] to the up-to-date session on the main thread. */
    private fun bankThen(context: Context, action: (FocusSession, AppWindow, TimePoint) -> TickResult) = mainScope.launch {
        val cur = _session.value
        if (!cur.active) return@launch
        val window = windows.read(context.applicationContext, cur, _state.value.settings, ::now)
        val latest = _session.value
        if (!latest.active) return@launch
        // A check may have run while we were reading; never move the clock backwards.
        val now = if (window.now.elapsedMs < latest.lastTickElapsedMs) {
            TimePoint(window.now.wallMs, latest.lastTickElapsedMs)
        } else {
            window.now
        }
        val result = action(latest, window, now)
        applyTickResult(latest, result, now, forcePersist = true)
        FocusSessionService.announceEnd(context, result.effects)
    }

    /** Applies a tick: session, diary, what the pet says, and a save when something meaningful changed. */
    private fun applyTickResult(prev: FocusSession, result: TickResult, now: TimePoint, forcePersist: Boolean = false) {
        val next = result.session.copy(away = !inUse)
        // Update the session first, so the pet never shows a stale time.
        _session.value = next
        appContext?.let { syncNetworkShield(it) }
        if (next.currentCategory == AppCategory.ALLOW && next.currentPkg != next.allowOncePkg) lastWorkPkg = next.currentPkg
        val ended = !next.active
        _state.update { st -> SessionBook.enter(st, result, now) }

        val event = result.effects.firstNotNullOfOrNull { eventOf(it) }
        when {
            event != null -> petSays(event)
            stage.message.value?.isOver(next, now.elapsedMs) == true -> stage.hush()
        }
        if (result.effects.any { it is TickEffect.SessionCompleted }) stage.onSessionCompleted()
        stage.refresh()

        val meaningful = forcePersist || ended || result.effects.isNotEmpty() ||
            prev.currentCategory != next.currentCategory ||
            prev.tracking != next.tracking ||
            prev.lastMilestone != next.lastMilestone ||
            (SystemClock.elapsedRealtime() - lastDiskFlushElapsedMs) >= SESSION_SAVE_EVERY_MS
        if (meaningful) persistNow()
    }

    /** What the pet says about an effect; also the words of its notification (see [messageFor]). */
    private fun eventOf(effect: TickEffect): PetEvent? = when (effect) {
        is TickEffect.EnforceAppShield -> effect.event
        is TickEffect.Say -> effect.event
        is TickEffect.BreakOver -> effect.event
        is TickEffect.SessionCompleted -> PetEvent.Done(effect.summary.goalSec / 60)
        is TickEffect.RecordDistraction, TickEffect.RecordBlock -> null
    }

    /** The words for [effect]: the ones the pet is already saying, if they are about it. */
    internal fun messageFor(effect: TickEffect): PetMessage? = eventOf(effect)?.let { stage.message.value ?: wordsFor(it) }

    /** The clock of the session waits because of where the person is. */
    fun clockStopped(): Boolean = SessionHonesty.clockStopped(_session.value, sessionPreset(), now().elapsedMs)

    // --- The network shield ---

    /** "Remove the block": the network comes back at once, and the session goes on. */
    fun removeNetworkBlock(context: Context) {
        ensureInit(context)
        if (_session.value.active) _session.update { it.copy(networkOff = true) }
        networkCut = null
        FocusShieldVpnService.stop()
        persistNow()
    }

    /** The person wants the block back, after removing it or losing it to another VPN. */
    fun restoreNetworkBlock(context: Context) {
        if (!_session.value.active) return
        _session.update { it.copy(networkOff = false) }
        turnOnNetworkShield(context)
        persistNow()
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
            FocusShieldVpnService.stop()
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
}
