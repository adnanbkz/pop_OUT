package io.github.adnanbkz.popout.service

import android.content.Context
import android.content.Intent
import android.net.Uri
import io.github.adnanbkz.popout.MainActivity
import io.github.adnanbkz.popout.core.AppCatalog
import io.github.adnanbkz.popout.core.CompanionBrain
import io.github.adnanbkz.popout.core.FocusEngine
import io.github.adnanbkz.popout.core.ShieldValidator
import io.github.adnanbkz.popout.data.LatestOnlyWriter
import io.github.adnanbkz.popout.data.LocalStore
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
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.asExecutor
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import java.io.File
import java.util.UUID

/**
 * Process-wide reactive runtime connecting Compose UI, LocalStore,
 * FocusSessionService, FloatingPetOverlay, and FocusShieldVpnService.
 */
object AppRuntime {

    // One background lane for disk writes, so saves always land in order.
    private val diskExecutor = Dispatchers.IO.limitedParallelism(1).asExecutor()

    private var store: LocalStore? = null
    private var writer: LatestOnlyWriter<PersistedState>? = null
    private var appContext: Context? = null
    private var overlay: FloatingPetOverlay? = null
    private var initialized = false
    private var lastDiskFlushMs: Long = 0L

    private val _state = MutableStateFlow(PersistedState(presets = AppCatalog.defaultPresets()))
    val state: StateFlow<PersistedState> = _state.asStateFlow()

    private val _session = MutableStateFlow(FocusSession())
    val session: StateFlow<FocusSession> = _session.asStateFlow()

    private val _overlayMessage = MutableStateFlow<OverlayMessage?>(null)
    val overlayMessage: StateFlow<OverlayMessage?> = _overlayMessage.asStateFlow()

    private val _overlayPreviewActive = MutableStateFlow(false)
    val overlayPreviewActive: StateFlow<Boolean> = _overlayPreviewActive.asStateFlow()

    @Synchronized
    fun ensureInit(context: Context) {
        if (initialized) return
        val appCtx = context.applicationContext
        appContext = appCtx
        val localStore = LocalStore(appCtx)
        store = localStore
        writer = LatestOnlyWriter(diskExecutor) { snapshot -> localStore.save(snapshot) }
        _state.value = localStore.load()
        initialized = true
    }

    fun allPets(st: PersistedState = _state.value): List<PetDescriptor> =
        AppCatalog.builtInPets + st.customPets

    fun activePet(st: PersistedState = _state.value): PetDescriptor =
        allPets(st).firstOrNull { it.id == st.settings.petId } ?: AppCatalog.builtInPets.first()

    fun activePreset(st: PersistedState = _state.value): Preset =
        st.presets.firstOrNull { it.id == st.activePresetId } ?: st.presets.first()

    fun customSpriteFile(pet: PetDescriptor): File? {
        val fileName = pet.customFileName ?: return null
        return store?.customSpriteFile(fileName)
    }

    private fun updatePersisted(flushNow: Boolean = true, transform: (PersistedState) -> PersistedState) {
        val next = transform(_state.value)
        _state.value = next
        if (flushNow) {
            flushStateAsync(next)
        }
    }

    fun flushPersistedState() {
        flushStateAsync(_state.value)
    }

    private fun flushStateAsync(snapshot: PersistedState) {
        lastDiskFlushMs = System.currentTimeMillis()
        writer?.submit(snapshot)
    }

    fun updateSettings(transform: (Settings) -> Settings) {
        updatePersisted(flushNow = true) { it.copy(settings = transform(it.settings)) }
        refreshOverlayIfVisible()
    }

    fun setLanguage(lang: Lang) = updateSettings { it.copy(lang = lang) }

    fun setTheme(theme: AppThemeMode) = updateSettings { it.copy(theme = theme) }

    fun setPet(petId: String) = updateSettings { it.copy(petId = petId) }

    fun setFloatingPetEnabled(enabled: Boolean) {
        updateSettings { it.copy(floatingPetEnabled = enabled) }
        if (!enabled) {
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
            syncVpnForPreset(ctx, activePreset())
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
            blockDomains = emptyList(),
            blockIps = emptyList(),
            blockMode = BlockMode.SOFT_APP
        )
        updatePersisted(flushNow = true) { st ->
            st.copy(presets = st.presets + preset, activePresetId = preset.id)
        }
        return preset
    }

    fun deletePreset(presetId: String) {
        updatePersisted(flushNow = true) { st ->
            if (st.presets.size <= 1) return@updatePersisted st
            val remaining = st.presets.filterNot { it.id == presetId }
            val nextActive = if (st.activePresetId == presetId) remaining.first().id else st.activePresetId
            st.copy(presets = remaining, activePresetId = nextActive)
        }
    }

    fun importCustomPet(uri: Uri, name: String): PetDescriptor? {
        val created = store?.importCustomSprite(uri, name) ?: return null
        updatePersisted(flushNow = true) { st ->
            st.copy(
                customPets = st.customPets + created,
                settings = st.settings.copy(petId = created.id)
            )
        }
        refreshOverlayIfVisible()
        return created
    }

    fun startFocusSession(context: Context, task: String, durationMin: Int) {
        ensureInit(context)
        val preset = activePreset()
        val nowMs = System.currentTimeMillis()
        val started = FocusEngine.startSession(
            task = task,
            presetId = preset.id,
            durationMin = durationMin,
            nowMs = nowMs
        )
        _session.value = started
        _overlayPreviewActive.value = false

        FocusSessionService.start(context)
        syncVpnForPreset(context, preset)

        if (_state.value.settings.floatingPetEnabled && PermissionsHelper.hasOverlayPermission(context)) {
            showOverlayForCurrentState(Mood.HAPPY)
        }
    }

    fun stopFocusSession(context: Context) {
        ensureInit(context)
        val cur = _session.value
        val nowMs = System.currentTimeMillis()
        if (cur.active) {
            val stopped = FocusEngine.stopSessionEarly(cur, nowMs)
            _session.value = stopped
            updatePersisted(flushNow = true) { st ->
                st.copy(lastSessionSummary = stopped.completedSummary)
            }
        }
        FocusShieldVpnService.stop(context)
        FocusSessionService.stop(context)
        if (!_overlayPreviewActive.value) {
            hideOverlay()
        }
    }

    fun resetCompletedSession() {
        _session.value = FocusSession()
        _overlayMessage.value = null
    }

    fun startBreak5m() {
        val cur = _session.value
        if (!cur.active) return
        _session.value = FocusEngine.startBreak(cur, System.currentTimeMillis(), 5)
        overlay?.hideBubble()
        flushPersistedState()
    }

    fun endBreak() {
        val cur = _session.value
        if (!cur.active) return
        _session.value = FocusEngine.endBreak(cur, System.currentTimeMillis())
        appContext?.let { FocusSessionService.nudgeWake(it) }
    }

    fun allowOnce(packageName: String) {
        val cur = _session.value
        if (!cur.active) return
        _session.value = FocusEngine.allowOnce(cur, packageName)
        overlay?.hideBubble()
    }

    fun markScreenOffPause(nowMs: Long) {
        val cur = _session.value
        if (!cur.active) return
        _session.value = cur.copy(lastTickAtMs = nowMs, offTaskSinceMs = null)
        flushPersistedState()
    }

    fun emergencyRestoreShield(context: Context) {
        ensureInit(context)
        FocusShieldVpnService.stop(context)
        val cur = _session.value
        if (cur.active) {
            stopFocusSession(context)
        }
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
        return true
    }

    internal fun applySessionUpdate(
        nextSession: FocusSession,
        addedFocusedSec: Int,
        recordedDistractionApp: String? = null,
        recordedBlock: Boolean = false,
        sessionCompleted: Boolean = false,
        flushToDisk: Boolean = false,
        nowMs: Long = System.currentTimeMillis()
    ) {
        _session.value = nextSession
        val dateKey = FocusEngine.dateKeyFor(nowMs)
        val shouldPersist = flushToDisk ||
            recordedDistractionApp != null ||
            recordedBlock ||
            sessionCompleted ||
            (addedFocusedSec > 0 && (nowMs - lastDiskFlushMs) >= 60_000L)

        if (addedFocusedSec > 0 || recordedDistractionApp != null || recordedBlock || sessionCompleted) {
            updatePersisted(flushNow = shouldPersist) { st ->
                var stats = st.stats
                if (addedFocusedSec > 0) {
                    stats = FocusEngine.addFocusToStats(stats, dateKey, addedFocusedSec)
                }
                if (recordedDistractionApp != null) {
                    stats = FocusEngine.recordDistraction(stats, dateKey, recordedDistractionApp)
                }
                if (recordedBlock) {
                    stats = FocusEngine.recordBlock(stats, dateKey)
                }
                if (sessionCompleted) {
                    stats = FocusEngine.recordSessionCompleted(stats, dateKey)
                }
                st.copy(
                    stats = stats,
                    lastSessionSummary = if (sessionCompleted) nextSession.completedSummary else st.lastSessionSummary
                )
            }
        }
        updateOverlayTimer()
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

    internal fun syncVpnForPreset(context: Context, preset: Preset) {
        if (
            preset.blockMode == BlockMode.STRICT_SHIELD &&
            (preset.blockApps.isNotEmpty() || preset.blockIps.isNotEmpty()) &&
            PermissionsHelper.isVpnPrepared(context)
        ) {
            FocusShieldVpnService.start(context, preset.blockApps, preset.blockIps)
        } else {
            FocusShieldVpnService.stop(context)
        }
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
            mood = mood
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
        val rem = (s.durationSec - s.focusedSec).coerceAtLeast(0)
        return FocusEngine.formatDurationMmSs(rem)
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
