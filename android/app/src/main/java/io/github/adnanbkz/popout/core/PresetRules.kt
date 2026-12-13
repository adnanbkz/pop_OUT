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
}
