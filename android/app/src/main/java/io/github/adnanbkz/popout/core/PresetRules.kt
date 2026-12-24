package io.github.adnanbkz.popout.core

import io.github.adnanbkz.popout.model.FocusSession
import io.github.adnanbkz.popout.model.PersistedState
import io.github.adnanbkz.popout.model.Preset

/** Rules about profiles that involve the running session. Pure, so they are unit-tested. */
object PresetRules {

    /**
     * A profile can be deleted when another one remains and no running session uses it.
     * Deleting the running profile used to switch the session to a different profile silently.
     */
    fun canDelete(state: PersistedState, presetId: String, session: FocusSession): Boolean =
        state.presets.size > 1 &&
            state.presets.any { it.id == presetId } &&
            !(session.active && session.presetId == presetId)

    /** The state after deleting [presetId], or the same state when that isn't allowed. */
    fun delete(state: PersistedState, presetId: String, session: FocusSession): PersistedState {
        if (!canDelete(state, presetId, session)) return state
        val remaining = state.presets.filterNot { it.id == presetId }
        val nextActive = if (state.activePresetId == presetId) remaining.first().id else state.activePresetId
        return state.copy(presets = remaining, activePresetId = nextActive)
    }

    /**
     * The profile a session enforces: always its own, whatever is selected in the UI. The fallback
     * is only for a state where it no longer exists, which [delete] prevents.
     */
    fun sessionPreset(state: PersistedState, session: FocusSession): Preset =
        state.presets.firstOrNull { it.id == session.presetId }
            ?: state.presets.firstOrNull { it.id == state.activePresetId }
            ?: state.presets.first()

    /** The apps under "Distracts me", the ones with a lock first. */
    fun badApps(preset: Preset): List<String> = (preset.blockApps + preset.distractApps).distinct()

    fun isLocked(preset: Preset, packageName: String): Boolean = preset.blockApps.any(FocusEngine.entriesFor(packageName, preset))

    fun isGood(preset: Preset, packageName: String): Boolean = preset.allowApps.any(FocusEngine.entriesFor(packageName, preset))

    fun isBad(preset: Preset, packageName: String): Boolean = badApps(preset).any(FocusEngine.entriesFor(packageName, preset))

    /** [packageName] goes with the task: it leaves the other list. */
    fun withGoodApp(preset: Preset, packageName: String): Preset =
        without(preset, packageName).let { it.copy(allowApps = it.allowApps + packageName) }

    fun withBadApp(preset: Preset, packageName: String): Preset =
        without(preset, packageName).let { it.copy(distractApps = it.distractApps + packageName) }

    /** Without an entry of its own. One that covers it stays: other apps are there because of it. */
    fun without(preset: Preset, packageName: String): Preset {
        fun List<String>.rest() = filterNot { FocusEngine.isEntryOf(it, packageName) }
        return preset.copy(
            allowApps = preset.allowApps.rest(),
            distractApps = preset.distractApps.rest(),
            blockApps = preset.blockApps.rest()
        )
    }

    /** The lock keeps the app on the "distracts me" list, so taking the lock off doesn't lose it. */
    fun withLock(preset: Preset, packageName: String, locked: Boolean): Preset =
        withBadApp(preset, packageName).let { if (locked) it.copy(blockApps = it.blockApps + packageName) else it }

    /**
     * For a profile of an older version, where a lock also reached the apps it covers that were on the
     * "distracts me" list: those get a lock of their own, now that their own entry decides.
     */
    fun withOlderLocks(preset: Preset): Preset =
        preset.copy(blockApps = preset.blockApps + preset.distractApps.filter { app ->
            preset.blockApps.any { FocusEngine.covers(it, app) } && preset.blockApps.none { FocusEngine.isEntryOf(it, app) }
        })
}
