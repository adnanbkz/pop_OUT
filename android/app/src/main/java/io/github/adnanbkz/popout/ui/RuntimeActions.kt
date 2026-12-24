package io.github.adnanbkz.popout.ui

import android.content.Context
import io.github.adnanbkz.popout.core.DisclosureGate
import io.github.adnanbkz.popout.core.SensitivePermission
import io.github.adnanbkz.popout.core.SessionHonesty
import io.github.adnanbkz.popout.core.ShieldPlanner
import io.github.adnanbkz.popout.core.voice.PetEvent
import io.github.adnanbkz.popout.model.FinishAnswer
import io.github.adnanbkz.popout.model.Lang
import io.github.adnanbkz.popout.model.PetAnswer
import io.github.adnanbkz.popout.model.Preset
import io.github.adnanbkz.popout.model.Settings
import io.github.adnanbkz.popout.service.AppRuntime
import io.github.adnanbkz.popout.service.PermissionsHelper

/** What only the activity can open: Android's own screens. */
interface PhoneScreens {
    fun usageAccess()
    fun overlay()
    fun notifications()
    fun vpnConsent()
    fun picturePicker()
    fun policy()
}

/** The actions of the real app: what the screens ask goes to [AppRuntime] or to one of the phone's [screens]. */
internal class RuntimeActions(
    private val context: Context,
    private val screens: PhoneScreens,
    private val gate: DisclosureGate,
    /** Asks whether to start as a plain clock. */
    private val askBeforeStart: (task: String, minutes: Int) -> Unit
) : AppActions {

    override fun line(event: PetEvent) = AppRuntime.lineFor(event)
    override fun petSays(event: PetEvent) = AppRuntime.petSays(event)
    override fun answer(answer: PetAnswer) = AppRuntime.answer(answer)

    override fun keepTask(text: String) = AppRuntime.addTask(text)
    override fun tickTask(id: String, done: Boolean) = AppRuntime.setTaskDone(id, done)
    override fun dropTask(id: String) = AppRuntime.removeTask(id)

    override fun start(task: String, minutes: Int) {
        // Never start a session that silently can't see apps: ask first.
        if (SessionHonesty.mustAskBeforeStart(PermissionsHelper.hasUsageStatsPermission(context))) askBeforeStart(task, minutes)
        else startNow(task, minutes)
    }

    fun startNow(task: String, minutes: Int) {
        AppRuntime.startFocusSession(context, task, minutes)
        // The session doesn't wait for the answer; the block starts when Android gets it.
        val cut = ShieldPlanner.cutNow(AppRuntime.session.value, AppRuntime.sessionPreset(), AppRuntime.now().elapsedMs)
        if (cut != null && !PermissionsHelper.hasVpnConsent(context)) ask(SensitivePermission.VPN)
    }

    override fun takeBreak(minutes: Int?) = AppRuntime.takeBreak(minutes)
    override fun carryOn() = AppRuntime.endBreak()
    override fun stop(reply: String?) = AppRuntime.stopFocusSession(context, reply)
    override fun finish() = AppRuntime.finishFocusSession(context)
    override fun answerFinish(answer: FinishAnswer) {
        AppRuntime.answerFinish(answer)
        val summary = AppRuntime.session.value.completedSummary ?: return
        if (answer == FinishAnswer.YES) AppRuntime.petSays(PetEvent.finished(summary))
    }
    override fun carryOnFor(minutes: Int) = AppRuntime.carryOnFor(context, minutes)
    override fun closeSummary() = AppRuntime.closeSummary()
    override fun openApp(packageName: String) = PermissionsHelper.openApp(context, packageName)
    override fun blockAgain() = screens.vpnConsent()
    override fun removeBlock() = AppRuntime.removeNetworkBlock(context)

    override fun choosePet(id: String) = AppRuntime.setPet(id)
    override fun removePet(id: String) = AppRuntime.removeCustomPet(id)
    override fun pickPicture() = screens.picturePicker()
    override fun tryFloatingPet() {
        AppRuntime.tryFloatingPet(context)
    }

    override fun chooseProfile(id: String) = AppRuntime.setActivePreset(id)
    override fun editProfile(id: String, change: (Preset) -> Preset) = AppRuntime.updatePreset(id, change)
    override fun createProfile(name: String) {
        AppRuntime.createPreset(name)
    }
    override fun deleteProfile(id: String) = AppRuntime.deletePreset(id)
    override fun cutNetwork(profileId: String) {
        if (PermissionsHelper.hasVpnConsent(context)) AppRuntime.turnOnNetworkShield(context, profileId)
        else ask(SensitivePermission.VPN)
    }

    override fun setLanguage(choice: Lang?) = AppRuntime.setLanguage(choice)
    override fun change(change: (Settings) -> Settings) = AppRuntime.updateSettings(change)
    override fun deleteDiary(done: (Boolean) -> Unit) = AppRuntime.deleteHistory(done)
    override fun ask(permission: SensitivePermission) = gate.request(permission) {
        when (permission) {
            SensitivePermission.USAGE_ACCESS -> screens.usageAccess()
            SensitivePermission.OVERLAY -> screens.overlay()
            SensitivePermission.VPN -> screens.vpnConsent()
        }
    }
    override fun askNotifications() = screens.notifications()
    override fun readPolicy() = screens.policy()
}
