package io.github.adnanbkz.popout.ui

import androidx.activity.compose.BackHandler
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.WindowInsetsSides
import androidx.compose.foundation.layout.displayCutout
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.isImeVisible
import androidx.compose.foundation.layout.navigationBars
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.only
import androidx.compose.foundation.layout.union
import androidx.compose.foundation.layout.windowInsetsPadding
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.saveable.rememberSaveableStateHolder
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.compose.LifecycleEventEffect
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import io.github.adnanbkz.popout.core.DisclosureGate
import io.github.adnanbkz.popout.core.PresetRules
import io.github.adnanbkz.popout.core.SensitivePermission
import io.github.adnanbkz.popout.model.FinishAnswer
import io.github.adnanbkz.popout.service.AppRuntime
import io.github.adnanbkz.popout.service.FocusShieldVpnService
import io.github.adnanbkz.popout.service.PermissionSnapshot
import io.github.adnanbkz.popout.service.PermissionsHelper
import io.github.adnanbkz.popout.ui.diary.DiaryScreen
import io.github.adnanbkz.popout.ui.kit.Retro
import io.github.adnanbkz.popout.ui.kit.RetroTheme
import io.github.adnanbkz.popout.ui.kit.rememberStill
import io.github.adnanbkz.popout.ui.kit.tr
import io.github.adnanbkz.popout.ui.onboarding.Onboarding
import io.github.adnanbkz.popout.ui.pets.ImportDialog
import io.github.adnanbkz.popout.ui.pets.PetsScreen
import io.github.adnanbkz.popout.ui.profiles.ProfilesScreen
import io.github.adnanbkz.popout.ui.settings.SettingsScreen
import io.github.adnanbkz.popout.ui.today.TodayScreen
import io.github.adnanbkz.popout.ui.today.rememberToday

/**
 * The whole app: its theme and language, the tabs, and the dialogs that can come up over any of
 * them. [todayAsked] changes when something outside (a notification) asks for the first tab.
 * [onBars] tells whether it is dark behind Android's bars, at the top and at the bottom.
 */
@Composable
fun PopOutApp(
    permissions: PermissionSnapshot,
    screens: PhoneScreens,
    todayAsked: Int = 0,
    onBars: (darkTop: Boolean, darkBottom: Boolean) -> Unit = { _, _ -> }
) {
    val state by AppRuntime.state.collectAsStateWithLifecycle()
    val settings = state.settings
    RetroTheme(settings.theme, settings.lang, rememberStill(settings.calmPet)) {
        val dark = Retro.palette.dark
        // The bar of the tabs is always dark; the first screens don't have it yet.
        val darkBottom = dark || settings.onboardingDone
        LaunchedEffect(dark, darkBottom) { onBars(dark, darkBottom) }

        val context = LocalContext.current
        var asking by remember { mutableStateOf<SensitivePermission?>(null) }
        // The session waiting for an answer about Usage Access: its task and its minutes.
        var waiting by rememberSaveable { mutableStateOf<Pair<String, Int>?>(null) }
        var gateOpen by rememberSaveable { mutableStateOf(false) }
        val gate = remember { DisclosureGate { asking = it } }
        val actions = remember(context, screens) {
            RuntimeActions(context, screens, gate) { task, minutes ->
                waiting = task to minutes
                gateOpen = true
            }
        }
        // Back from Android's settings: if they allowed it, the session they asked for starts.
        LifecycleEventEffect(Lifecycle.Event.ON_RESUME) {
            val wanted = waiting
            if (gateOpen || wanted == null) return@LifecycleEventEffect
            waiting = null
            if (PermissionsHelper.hasUsageStatsPermission(context)) actions.startNow(wanted.first, wanted.second)
        }

        val pets = remember(state.customPets) { AppRuntime.allPets(state) }
        val pet = remember(pets, settings.petId) { AppRuntime.activePet(state) }
        val facesPerRow = AppRuntime.library.book.facesPerRow
        if (settings.onboardingDone) {
            Tabs(permissions, todayAsked, actions)
        } else {
            val message by AppRuntime.message.collectAsStateWithLifecycle()
            Box(Modifier.fillMaxSize().background(Retro.palette.card).clearOfTheSides().navigationBarsPadding().imePadding()) {
                Onboarding(pets, pet, facesPerRow, message, permissions, actions) { actions.change { it.copy(onboardingDone = true) } }
            }
        }

        asking?.let { DisclosureDialog(it, onContinue = gate::confirm, onNotNow = gate::dismiss) }
        if (gateOpen) {
            StartGate(
                onAllow = {
                    gateOpen = false
                    screens.usageAccess()
                },
                onJustClock = {
                    gateOpen = false
                    waiting?.let { actions.startNow(it.first, it.second) }
                    waiting = null
                },
                onClose = {
                    gateOpen = false
                    waiting = null
                }
            )
        }
        val import by AppRuntime.spriteImport.collectAsStateWithLifecycle()
        import?.let {
            ImportDialog(
                it, defaultName = tr("petNumber", "n" to state.customPets.size + 1),
                onSave = AppRuntime::confirmSpriteImport, onCancel = AppRuntime::cancelSpriteImport
            )
        }
    }
}

/** On its side the phone has Android's buttons at an edge, or the camera: nothing goes under them. */
@Composable
private fun Modifier.clearOfTheSides(): Modifier =
    windowInsetsPadding(WindowInsets.navigationBars.union(WindowInsets.displayCutout).only(WindowInsetsSides.Horizontal))

@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun Tabs(permissions: PermissionSnapshot, todayAsked: Int, actions: AppActions) {
    val state by AppRuntime.state.collectAsStateWithLifecycle()
    val session by AppRuntime.session.collectAsStateWithLifecycle()
    val message by AppRuntime.message.collectAsStateWithLifecycle()
    val shield by FocusShieldVpnService.status.collectAsStateWithLifecycle()
    val today by rememberToday()
    val settings = state.settings
    val pets = remember(state.customPets) { AppRuntime.allPets(state) }
    val pet = remember(pets, settings.petId) { AppRuntime.activePet(state) }
    val preset = AppRuntime.activePreset(state)
    val tasks = remember(state.tasks, today) { AppRuntime.tasksToday(state) }

    var tab by rememberSaveable { mutableStateOf(Tab.TODAY) }
    LaunchedEffect(todayAsked) { if (todayAsked > 0) tab = Tab.TODAY }
    BackHandler(enabled = tab != Tab.TODAY) { tab = Tab.TODAY }
    // What is written or open on a tab is still there after looking at another one.
    val kept = rememberSaveableStateHolder()

    val finished = session.completedSummary?.takeIf { it.answer == FinishAnswer.PENDING }

    // While writing, the keyboard needs the room of the bar.
    val writing = WindowInsets.isImeVisible
    Column(Modifier.fillMaxSize().background(Retro.palette.bar).clearOfTheSides().background(Retro.palette.card)) {
        Column(Modifier.weight(1f).fillMaxWidth().then(if (writing) Modifier.imePadding() else Modifier)) {
            Box(Modifier.weight(1f).fillMaxWidth()) {
                kept.SaveableStateProvider(tab) {
                    when (tab) {
                        Tab.TODAY -> TodayScreen(state, session, message, pet, tasks, today, permissions, shield, actions)
                        Tab.PETS -> PetsScreen(pets, pet, AppRuntime.library.book.facesPerRow, actions)
                        Tab.PROFILES -> ProfilesScreen(state, preset, PresetRules.canDelete(state, preset.id, session), permissions, actions)
                        Tab.DIARY -> DiaryScreen(state, preset, tasks, today, actions)
                        Tab.SETTINGS -> SettingsScreen(settings, permissions, shield, actions)
                    }
                }
            }
            if (finished != null && tab != Tab.TODAY) FinishedStrip(finished.task) { tab = Tab.TODAY }
        }
        if (writing) return@Column
        if (session.active && tab != Tab.TODAY) {
            SessionStrip(session, AppRuntime.sessionPreset(state, session), message, settings.idlePauseSec, actions) { tab = Tab.TODAY }
        } else if (!settings.metNewPets) {
            val met = { actions.change { it.copy(metNewPets = true) } }
            NewPetsStrip(
                AppRuntime.library.book.pets.size,
                mine = pet.isMine,
                onSee = {
                    met()
                    tab = Tab.PETS
                },
                onClose = met
            )
        }
        TabBar(tab, { tab = it })
    }
}
