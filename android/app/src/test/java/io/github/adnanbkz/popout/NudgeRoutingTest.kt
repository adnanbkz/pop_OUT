package io.github.adnanbkz.popout

import io.github.adnanbkz.popout.core.NudgeRouting
import io.github.adnanbkz.popout.core.ServiceAction
import io.github.adnanbkz.popout.core.TickEffect
import io.github.adnanbkz.popout.model.Mood
import io.github.adnanbkz.popout.model.OverlayMessage
import io.github.adnanbkz.popout.model.SessionSummary
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

class NudgeRoutingTest {

    private val msg = OverlayMessage(Mood.ANNOYED, "Not now", "Back to work", pkg = "com.zhiliaoapp.musically")
    private val shield = TickEffect.EnforceAppShield("com.zhiliaoapp.musically", "TikTok", msg)
    private val nudge = TickEffect.ShowOverlay(msg)

    @Test
    fun appShieldWithoutOverlayPermissionPostsANotification() {
        // The review's repro: no overlay permission, so Android silently blocked the launch and
        // TikTok stayed in front with no message at all.
        for (petEnabled in listOf(true, false)) {
            assertEquals(
                setOf(ServiceAction.NOTIFY),
                NudgeRouting.actionsFor(shield, petEnabled = petEnabled, canDrawOverlays = false)
            )
        }
    }

    @Test
    fun onALockedPhoneAppShieldAlsoSendsANotification() {
        // pop_OUT opens behind the lock screen, and this may also be the news that a break is over.
        assertEquals(
            setOf(ServiceAction.BRING_TO_FRONT, ServiceAction.NOTIFY),
            NudgeRouting.actionsFor(shield, petEnabled = true, canDrawOverlays = true, screenOn = false)
        )
        assertEquals(
            setOf(ServiceAction.NOTIFY),
            NudgeRouting.actionsFor(shield, petEnabled = true, canDrawOverlays = false, screenOn = false)
        )
    }

    @Test
    fun appShieldWithOverlayPermissionBringsPopOutToTheFront() {
        // Allowed by Android because pop_OUT may draw over other apps, even with the pet off.
        for (petEnabled in listOf(true, false)) {
            assertEquals(
                setOf(ServiceAction.BRING_TO_FRONT),
                NudgeRouting.actionsFor(shield, petEnabled = petEnabled, canDrawOverlays = true)
            )
        }
    }

    @Test
    fun nudgesFallBackToANotificationWhenThePetCantShowThem() {
        assertTrue(NudgeRouting.actionsFor(nudge, petEnabled = true, canDrawOverlays = true).isEmpty())
        assertEquals(setOf(ServiceAction.NOTIFY), NudgeRouting.actionsFor(nudge, petEnabled = false, canDrawOverlays = true))
        assertEquals(setOf(ServiceAction.NOTIFY), NudgeRouting.actionsFor(nudge, petEnabled = true, canDrawOverlays = false))
    }

    @Test
    fun theEndOfABreakIsANotificationUnlessThePetIsThereToSayIt() {
        val over = TickEffect.BreakOver(msg)
        assertTrue(NudgeRouting.actionsFor(over, petEnabled = true, canDrawOverlays = true, screenOn = true).isEmpty())
        // The phone is lying on the table with the screen off: nobody sees the pet's bubble.
        assertEquals(setOf(ServiceAction.NOTIFY), NudgeRouting.actionsFor(over, petEnabled = true, canDrawOverlays = true, screenOn = false))
        assertEquals(setOf(ServiceAction.NOTIFY), NudgeRouting.actionsFor(over, petEnabled = false, canDrawOverlays = true, screenOn = true))
        assertEquals(setOf(ServiceAction.NOTIFY), NudgeRouting.actionsFor(over, petEnabled = true, canDrawOverlays = false, screenOn = true))
    }

    @Test
    fun theEndOfASessionIsAlwaysAnnouncedAndBookkeepingIsSilent() {
        val summary = SessionSummary("Code", "code", 1500, 1500, 0, 0, 0L, reachedGoal = true)
        val done = TickEffect.SessionCompleted(summary, msg)
        assertEquals(setOf(ServiceAction.NOTIFY), NudgeRouting.actionsFor(done, petEnabled = true, canDrawOverlays = true))
        assertTrue(NudgeRouting.actionsFor(TickEffect.RecordBlock, petEnabled = false, canDrawOverlays = false).isEmpty())
        assertTrue(NudgeRouting.actionsFor(TickEffect.RecordDistraction("TikTok"), false, false).isEmpty())
    }
}
