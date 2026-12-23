package io.github.adnanbkz.popout

import io.github.adnanbkz.popout.core.FocusEngine
import io.github.adnanbkz.popout.core.PresetRules
import io.github.adnanbkz.popout.core.TimePoint
import io.github.adnanbkz.popout.data.StateCodec
import io.github.adnanbkz.popout.model.FocusSession
import io.github.adnanbkz.popout.model.Preset
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertSame
import org.junit.Assert.assertTrue
import org.junit.Test

class PresetRulesTest {

    private val base = StateCodec.defaultState()
    private val custom = base.presets.first().copy(id = "custom_1", name = "Mine")
    private val state = base.copy(presets = base.presets + custom, activePresetId = custom.id)
    private val running = FocusEngine.startSession("Ship", custom.id, 25, TimePoint(0L, 0L))

    @Test
    fun theRunningProfileCannotBeDeleted() {
        assertFalse(PresetRules.canDelete(state, custom.id, running))
        assertSame(state, PresetRules.delete(state, custom.id, running))
    }

    @Test
    fun otherProfilesAndIdleProfilesCanBeDeleted() {
        assertTrue(PresetRules.canDelete(state, custom.id, FocusSession()))
        val after = PresetRules.delete(state, custom.id, FocusSession())
        assertFalse(after.presets.any { it.id == custom.id })
        assertEquals(after.presets.first().id, after.activePresetId)

        val other = base.presets.first().id
        assertTrue(PresetRules.canDelete(state, other, running))
        // The last profile always stays.
        val single = base.copy(presets = listOf(custom), activePresetId = custom.id)
        assertFalse(PresetRules.canDelete(single, custom.id, FocusSession()))
    }

    @Test
    fun theRunningCardShowsTheSessionsProfileNotTheSelectedOne() {
        // Selecting a different profile mid-session changes "next time", not the running session.
        val switched = state.copy(activePresetId = base.presets.first().id)
        assertEquals(custom.id, PresetRules.sessionPreset(switched, running).id)
    }

    // --- The two lists ---

    private val youtube = "com.google.android.youtube"
    private val blank = custom.copy(allowApps = emptyList(), distractApps = emptyList(), blockApps = emptyList())

    private fun lists(p: Preset) = Triple(p.allowApps, p.distractApps, p.blockApps)

    @Test
    fun anAppIsOnOneOfTheTwoListsAtMost() {
        val bad = PresetRules.withBadApp(blank, youtube)
        assertEquals(Triple(emptyList<String>(), listOf(youtube), emptyList<String>()), lists(bad))
        val good = PresetRules.withGoodApp(bad, youtube)
        assertEquals(Triple(listOf(youtube), emptyList<String>(), emptyList<String>()), lists(good))
        assertEquals(lists(blank), lists(PresetRules.without(good, youtube)))
        // Twice the same is once.
        assertEquals(bad, PresetRules.withBadApp(bad, youtube))
    }

    @Test
    fun theLockGoesOnTopOfTheListAndTakingItOffKeepsTheApp() {
        val locked = PresetRules.withLock(PresetRules.withBadApp(blank, youtube), youtube, locked = true)
        assertTrue(PresetRules.isLocked(locked, youtube))
        assertEquals("shown once", listOf(youtube), PresetRules.badApps(locked))
        val unlocked = PresetRules.withLock(locked, youtube, locked = false)
        assertFalse(PresetRules.isLocked(unlocked, youtube))
        assertEquals(listOf(youtube), PresetRules.badApps(unlocked))
        // An app that goes with the task can't keep its lock.
        assertFalse(PresetRules.isLocked(PresetRules.withGoodApp(locked, youtube), youtube))
    }

    @Test
    fun anOlderShortEntryThatCoversTheAppIsMovedWithIt() {
        // Profiles of older versions may say just "youtube".
        val old = blank.copy(blockApps = listOf("youtube"), distractApps = listOf("com.google"))
        assertTrue(PresetRules.isLocked(old, youtube))
        val good = PresetRules.withGoodApp(old, youtube)
        assertEquals(Triple(listOf(youtube), emptyList<String>(), emptyList<String>()), lists(good))
    }
}
