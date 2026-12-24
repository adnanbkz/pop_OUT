package io.github.adnanbkz.popout

import io.github.adnanbkz.popout.core.I18n
import io.github.adnanbkz.popout.core.NoticeAction
import io.github.adnanbkz.popout.core.SessionNotices
import io.github.adnanbkz.popout.model.FocusSession
import io.github.adnanbkz.popout.model.Lang
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import java.io.File

class SessionNoticeTest {

    private val running = FocusSession(active = true, task = "Essay", durationSec = 25 * 60, focusedSec = 10 * 60)

    @Test
    fun focusShowsProgressMinutesLeftAndABreakButton() {
        val notice = SessionNotices.of(running, nowElapsedMs = 50_000L, nowWallMs = 1_000_000L)
        assertEquals(15, notice.remainingMin)
        assertEquals(600, notice.progress)
        assertEquals(1500, notice.progressMax)
        assertEquals(listOf(NoticeAction.BREAK, NoticeAction.END), notice.actions)
        assertNull(notice.breakEndsAtWallMs)
    }

    @Test
    fun aBreakOffersResumeAndCountsDownOnTheClock() {
        val onBreak = running.copy(breakUntilElapsedMs = 50_000L + 240_000L)
        val notice = SessionNotices.of(onBreak, nowElapsedMs = 50_000L, nowWallMs = 1_000_000L)
        assertTrue(notice.onBreak)
        assertEquals(listOf(NoticeAction.RESUME, NoticeAction.END), notice.actions)
        assertEquals(1_240_000L, notice.breakEndsAtWallMs)
        // Starting a break changes what is shown, so the notification is re-posted once.
        assertNotEquals(SessionNotices.of(running, 50_000L, 1_000_000L).key, notice.key)
    }

    @Test
    fun endAsksForASecondTapOnceArmed() {
        val armed = SessionNotices.of(running, 0L, 0L, endArmed = true)
        assertEquals(listOf(NoticeAction.BREAK, NoticeAction.CONFIRM_END), armed.actions)
        // Arming (and going back) changes the buttons, so the notification is re-posted.
        assertNotEquals(SessionNotices.of(running, 0L, 0L).key, armed.key)
        val onBreak = running.copy(breakUntilElapsedMs = 60_000L)
        assertEquals(listOf(NoticeAction.RESUME, NoticeAction.CONFIRM_END), SessionNotices.of(onBreak, 0L, 0L, endArmed = true).actions)
    }

    @Test
    fun theSameMinuteDoesNotRepostTheNotification() {
        val a = SessionNotices.of(running.copy(focusedSec = 600), 0L, 0L)
        val b = SessionNotices.of(running.copy(focusedSec = 620), 0L, 0L)
        assertEquals(a.key, b.key)
    }

    @Test
    fun theTileSaysTimeLeftBreakOrHowToStartInTheAppLanguage() {
        assertEquals("15 min", SessionNotices.tileSubtitle(running, 0L, Lang.EN))
        assertEquals("Descanso", SessionNotices.tileSubtitle(running.copy(breakUntilElapsedMs = 10_000L), 0L, Lang.ES))
        assertEquals(I18n.t(Lang.ES, "tileStart"), SessionNotices.tileSubtitle(FocusSession(), 0L, Lang.ES))
    }

    @Test
    fun aPauseHasNoCountdownAndAStoppedClockSaysSo() {
        val paused = running.copy(breakUntilElapsedMs = FocusSession.OPEN_PAUSE)
        val notice = SessionNotices.of(paused, nowElapsedMs = 50_000L, nowWallMs = 1_000_000L)
        assertNull("nothing to count down to", notice.breakEndsAtWallMs)
        assertEquals("status_paused", notice.waitingKey)
        assertEquals(listOf(NoticeAction.RESUME, NoticeAction.END), notice.actions)

        val stopped = SessionNotices.of(running, 0L, 0L, clockStopped = true)
        assertEquals("clockStopped", stopped.waitingKey)
        assertNotEquals(SessionNotices.of(running, 0L, 0L).key, stopped.key)
    }

    @Test
    fun theTileIsDeclaredForQuickSettingsOnly() {
        val manifest = File("src/main/AndroidManifest.xml").readText()
        val tile = manifest.substringAfter("android:name=\".service.FocusTileService\"").substringBefore("</service>")
        // Only the system UI may bind it, and it has a translated label.
        assertTrue(tile.contains("android.permission.BIND_QUICK_SETTINGS_TILE"))
        assertTrue(tile.contains("android.service.quicksettings.action.QS_TILE"))
        assertTrue(tile.contains("@string/qs_tile_label"))
    }
}
