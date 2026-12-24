package io.github.adnanbkz.popout.ui

import io.github.adnanbkz.popout.core.SensitivePermission
import io.github.adnanbkz.popout.core.voice.PetEvent
import io.github.adnanbkz.popout.model.FinishAnswer
import io.github.adnanbkz.popout.model.Lang
import io.github.adnanbkz.popout.model.PetAnswer
import io.github.adnanbkz.popout.model.Preset
import io.github.adnanbkz.popout.model.Settings

/**
 * Everything the screens can ask the app to do. Screens only draw and call this, so tests can show
 * them without the rest of the app (each function does nothing until somebody says otherwise).
 */
interface AppActions {
    // The pet
    fun line(event: PetEvent): String = ""
    fun petSays(event: PetEvent) = Unit
    fun answer(answer: PetAnswer) = Unit

    // Tasks of the day
    /** False when the list is full. */
    fun keepTask(text: String): Boolean = true
    fun tickTask(id: String, done: Boolean) = Unit
    fun dropTask(id: String) = Unit

    // The session
    fun start(task: String, minutes: Int) = Unit
    /** Null for a pause without an end. */
    fun takeBreak(minutes: Int?) = Unit
    fun carryOn() = Unit
    /** [reply] is the key of what the pet answers to the reason; the reason isn't kept. */
    fun stop(reply: String?) = Unit
    fun finish() = Unit
    fun answerFinish(answer: FinishAnswer) = Unit
    fun carryOnFor(minutes: Int) = Unit
    fun closeSummary() = Unit
    fun openApp(packageName: String) = Unit
    fun blockAgain() = Unit
    fun removeBlock() = Unit

    // Pets
    fun choosePet(id: String) = Unit
    fun removePet(id: String) = Unit
    fun pickPicture() = Unit
    fun tryFloatingPet() = Unit

    // Profiles
    fun chooseProfile(id: String) = Unit
    fun editProfile(id: String, change: (Preset) -> Preset) = Unit
    fun createProfile(name: String) = Unit
    fun deleteProfile(id: String) = Unit
    /** They chose to cut the network in that profile: it may have to start in the session that is running. */
    fun cutNetwork(profileId: String) = Unit

    // Settings
    fun setLanguage(choice: Lang?) = Unit
    fun change(change: (Settings) -> Settings) = Unit
    fun deleteDiary(done: (Boolean) -> Unit) = Unit
    /** Explains the permission first; Android's own screen opens only if they agree. */
    fun ask(permission: SensitivePermission) = Unit
    fun askNotifications() = Unit
    fun readPolicy() = Unit
}
