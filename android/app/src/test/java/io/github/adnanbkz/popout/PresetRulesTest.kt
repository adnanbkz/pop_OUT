package io.github.adnanbkz.popout

import io.github.adnanbkz.popout.core.FocusEngine
import io.github.adnanbkz.popout.core.PresetRules
import io.github.adnanbkz.popout.core.TimePoint
import io.github.adnanbkz.popout.data.StateCodec
import io.github.adnanbkz.popout.model.AppCategory
import io.github.adnanbkz.popout.model.FocusSession
import io.github.adnanbkz.popout.model.Preset
import io.github.adnanbkz.popout.model.Settings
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

    private val drive = "com.google.android.apps.docs"
    private val sheets = "com.google.android.apps.docs.editors.sheets"
    private val slides = "com.google.android.apps.docs.editors.slides"

    /** A profile as 0.3.0 wrote it. */
    private fun from030(lists: String): Preset = StateCodec.decodeOrNull(
        """{"version":1,"activePresetId":"work","presets":[{"id":"work","name":"Work","iconKey":"work","accentHex":4281908728,
          $lists,"blockIps":[],"blockMode":"soft_app","countOtherApps":false}]}"""
    )!!.presets.single()

    private val workFrom030 = from030(
        """"allowApps":["com.google.android.gm","com.google.android.apps.docs","com.google.android.apps.docs.editors.docs","com.Slack","notion.id"],
          "distractApps":["com.google.android.youtube","com.instagram.android","com.zhiliaoapp.musically","com.netflix.mediaclient","tv.twitch.android.app"],
          "blockApps":["com.zhiliaoapp.musically","com.netflix.mediaclient"]"""
    )

    private fun Preset.sees(app: String) = FocusEngine.classifyPackage(app, this, null)

    @Test
    fun theWorkProfileOf030StillHasSheetsAndSlides() {
        // Their names begin with Drive's, and that is how Drive's entry has always had them too.
        for (app in listOf(drive, sheets, slides, "com.google.android.apps.docs.editors.docs")) {
            assertEquals(app, AppCategory.ALLOW, workFrom030.sees(app))
            assertEquals("a new install: $app", AppCategory.ALLOW, base.presets.first { it.id == "work" }.sees(app))
        }
        val start = FocusEngine.startSession("Budget", "work", 25, TimePoint(1_000L, 1_000L))
        val later = FocusEngine.evaluateTick(start, workFrom030, Settings(), slides, "Slides", true, TimePoint(21_000L, 21_000L))
        assertEquals(20, later.addedFocusedSec)
        assertTrue("nobody asks about it", later.effects.isEmpty())
    }

    @Test
    fun movingAnAppLeavesTheOnesItsNameBeginsWith() {
        // Review P2: putting Sheets on the other list took Drive out of the profile.
        val edited = PresetRules.withBadApp(workFrom030, sheets)
        assertEquals(workFrom030.allowApps, edited.allowApps)
        assertEquals(AppCategory.DISTRACT, edited.sees(sheets))
        assertEquals(listOf(AppCategory.ALLOW, AppCategory.ALLOW), listOf(edited.sees(drive), edited.sees(slides)))
        // The screens say the same: the chips of the diary, the apps to go to and the list to add from.
        assertTrue(PresetRules.isBad(edited, sheets) && !PresetRules.isGood(edited, sheets))
        assertTrue(PresetRules.isGood(edited, slides) && !PresetRules.isBad(edited, slides))
        val back = PresetRules.withGoodApp(edited, sheets)
        assertEquals(AppCategory.ALLOW, back.sees(sheets))
        assertEquals(workFrom030.distractApps, back.distractApps)
    }

    @Test
    fun aGroupTypedByHandStillLocksItsApps() {
        // 0.3.0 took any name with a dot.
        val king = from030(""""allowApps":[],"distractApps":[],"blockApps":["com.king"]""")
        assertEquals(AppCategory.BLOCKED, king.sees("com.king.candycrushsaga"))
        assertTrue(PresetRules.isLocked(king, "com.king.candycrushsaga"))
        assertEquals(AppCategory.UNLISTED, king.sees("com.kingdom.maps"))
        // One of them goes with the task: the others keep their lock.
        val one = PresetRules.withGoodApp(king, "com.king.candycrushsaga")
        assertEquals(AppCategory.ALLOW, one.sees("com.king.candycrushsaga"))
        assertFalse(PresetRules.isLocked(one, "com.king.candycrushsaga"))
        assertEquals(AppCategory.BLOCKED, one.sees("com.king.farmheroessaga"))
    }

    @Test
    fun aLockOf030StillReachesAnAppThatWasAlsoOnTheOtherList() {
        // There the lists were apart: "com.king" typed under the locks, and one game under the distractions.
        val candy = "com.king.candycrushsaga"
        val old = from030(""""allowApps":[],"distractApps":["$candy"],"blockApps":["com.king"]""")
        assertEquals(AppCategory.BLOCKED, old.sees(candy))
        assertTrue(PresetRules.isLocked(old, candy))
        // Taking that lock off is for good, and only for that game.
        val unlocked = PresetRules.withLock(old, candy, locked = false)
        val saved = StateCodec.decode(StateCodec.encode(base.copy(presets = listOf(unlocked)))).presets.single()
        assertEquals(AppCategory.DISTRACT, saved.sees(candy))
        assertFalse(PresetRules.isLocked(saved, candy))
        assertEquals(AppCategory.BLOCKED, saved.sees("com.king.farmheroessaga"))
    }

    @Test
    fun anOlderShortEntryLetsGoOfTheAppAndKeepsTheOthers() {
        // Profiles of older versions may say just "youtube".
        val old = blank.copy(blockApps = listOf("youtube"), distractApps = listOf("com.google"))
        assertTrue(PresetRules.isLocked(old, youtube))
        val good = PresetRules.withGoodApp(old, youtube)
        assertEquals(AppCategory.ALLOW, good.sees(youtube))
        assertFalse(PresetRules.isLocked(good, youtube))
        assertEquals(AppCategory.BLOCKED, good.sees("com.google.android.youtube.tv"))
        assertEquals(AppCategory.DISTRACT, good.sees("com.google.android.gm"))
    }
}
