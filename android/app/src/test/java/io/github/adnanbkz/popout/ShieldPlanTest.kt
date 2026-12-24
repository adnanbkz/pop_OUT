package io.github.adnanbkz.popout

import io.github.adnanbkz.popout.core.AppCatalog
import io.github.adnanbkz.popout.core.FocusEngine
import io.github.adnanbkz.popout.core.NetworkCut
import io.github.adnanbkz.popout.core.ShieldMode
import io.github.adnanbkz.popout.core.ShieldPlanner
import io.github.adnanbkz.popout.core.TimePoint
import io.github.adnanbkz.popout.model.BlockMode
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class ShieldPlanTest {

    private val tiktok = "com.zhiliaoapp.musically"
    private val instagram = "com.instagram.android"

    @Test
    fun blockedAppsWinWhenAProfileAlsoListsIps() {
        // The review's case: blocked apps plus one IP used to block only that IP, for every app,
        // and silently let the blocked apps through.
        val plan = ShieldPlanner.plan(listOf(tiktok, instagram), listOf("203.0.113.10"))
        assertEquals(ShieldMode.APPS, plan.mode)
        assertEquals(listOf(tiktok, instagram), plan.apps)
        assertTrue(plan.ips.isEmpty())
        assertEquals(listOf("203.0.113.10"), plan.ignoredIps)
    }

    @Test
    fun ipsAreBlockedForProfilesWithoutBlockedApps() {
        val plan = ShieldPlanner.plan(emptyList(), listOf("203.0.113.10", "198.51.100.0/24", "not-an-ip"))
        assertEquals(ShieldMode.IPS, plan.mode)
        assertEquals(listOf("203.0.113.10", "198.51.100.0/24"), plan.ips.map { it.canonical })
        assertTrue(plan.ignoredIps.isEmpty())
    }

    @Test
    fun protectedAndMissingAppsAreSkippedSoIpsStillApply() {
        // Settings can never be cut off; an app that isn't installed can't be either.
        val plan = ShieldPlanner.plan(
            listOf("com.android.settings", tiktok),
            listOf("203.0.113.10"),
            isInstalled = { it != tiktok }
        )
        assertEquals(ShieldMode.IPS, plan.mode)
        assertTrue(plan.apps.isEmpty())
    }

    @Test
    fun nothingToBlockKeepsTheVpnOff() {
        assertEquals(ShieldMode.OFF, ShieldPlanner.plan(emptyList(), emptyList()).mode)
        assertEquals(ShieldMode.OFF, ShieldPlanner.plan(listOf("com.android.systemui"), listOf("10.0.0.1")).mode)
    }

    // --- What the VPN cuts at each moment of a session ---

    private val strict = AppCatalog.defaultPresets().first().copy(
        blockMode = BlockMode.STRICT_SHIELD,
        blockApps = listOf(tiktok, instagram),
        blockIps = listOf("203.0.113.10")
    )
    private val running = FocusEngine.startSession("Essay", strict.id, durationMin = 25, now = TimePoint(0L, 0L))

    @Test
    fun fullShieldCutsOnlyWhileTheUserIsMeantToFocus() {
        assertEquals(NetworkCut(strict.blockApps, strict.blockIps), ShieldPlanner.cutNow(running, strict, 0L))
        assertNull(ShieldPlanner.cutNow(running.copy(active = false), strict, 0L))
        assertNull("just the clock", ShieldPlanner.cutNow(running.copy(tracking = false), strict, 0L))
        assertNull(ShieldPlanner.cutNow(running, strict.copy(blockMode = BlockMode.SOFT_APP), 0L))
        assertNull(ShieldPlanner.cutNow(running, strict.copy(blockApps = emptyList(), blockIps = emptyList()), 0L))

        val onBreak = FocusEngine.startBreak(running, TimePoint(0L, 0L))
        assertNull(ShieldPlanner.cutNow(onBreak, strict, 299_999L))
        assertEquals(NetworkCut(strict.blockApps, strict.blockIps), ShieldPlanner.cutNow(onBreak, strict, 300_000L))
    }

    @Test
    fun anAppAllowedOnceIsLeftOutAndNothingElseIsCutInstead() {
        val allowed = FocusEngine.allowOnce(running, tiktok)
        assertEquals(listOf(instagram), ShieldPlanner.cutNow(allowed, strict, 0L)?.apps)
        // It was the only blocked app: cutting the profile's IPs for every app would hit it again.
        assertNull(ShieldPlanner.cutNow(allowed, strict.copy(blockApps = listOf(tiktok)), 0L))
        // Allowing a distraction that isn't blocked changes nothing.
        val other = FocusEngine.allowOnce(running, "com.google.android.youtube")
        assertEquals(NetworkCut(strict.blockApps, strict.blockIps), ShieldPlanner.cutNow(other, strict, 0L))
        // A group typed by hand locked it: the same, its addresses don't stay cut.
        val group = strict.copy(blockApps = listOf("com.king"))
        assertNull(ShieldPlanner.cutNow(FocusEngine.allowOnce(running, "com.king.candycrushsaga"), group, 0L))
        // WhatsApp Business has a lock of its own, so allowing it leaves WhatsApp without connection.
        val both = strict.copy(blockApps = listOf("com.whatsapp", "com.whatsapp.w4b"))
        assertEquals(listOf("com.whatsapp"), ShieldPlanner.cutNow(FocusEngine.allowOnce(running, "com.whatsapp.w4b"), both, 0L)?.apps)
    }

    private val allInstalled: (String) -> Boolean = { true }

    @Test
    fun editorExplainsIgnoredIpsOnlyInFullShield() {
        val base = AppCatalog.defaultPresets().first().copy(blockApps = listOf(tiktok), blockIps = listOf("203.0.113.10"))
        assertTrue(ShieldPlanner.ipsIgnored(base.copy(blockMode = BlockMode.STRICT_SHIELD), allInstalled))
        assertFalse(ShieldPlanner.ipsIgnored(base.copy(blockMode = BlockMode.SOFT_APP), allInstalled))
        assertFalse(ShieldPlanner.ipsIgnored(base.copy(blockMode = BlockMode.STRICT_SHIELD, blockApps = emptyList()), allInstalled))
    }

    @Test
    fun editorDoesNotCallIpsIgnoredWhenTheBlockedAppsAreNotOnThePhone() {
        // The review's case: the blocked app was uninstalled later. Full Shield skips it and blocks
        // the IPs for every app, so the editor must not say the IP list is ignored.
        val preset = AppCatalog.defaultPresets().first().copy(
            blockApps = listOf(tiktok),
            blockIps = listOf("203.0.113.10"),
            blockMode = BlockMode.STRICT_SHIELD
        )
        val notInstalled: (String) -> Boolean = { it != tiktok }
        assertEquals(ShieldMode.IPS, ShieldPlanner.plan(preset.blockApps, preset.blockIps, notInstalled).mode)
        assertFalse(ShieldPlanner.ipsIgnored(preset, notInstalled))
        // One blocked app still on the phone: the apps win again and the note is right.
        val withInstagram = preset.copy(blockApps = listOf(tiktok, instagram))
        assertTrue(ShieldPlanner.ipsIgnored(withInstagram, notInstalled))
    }
}
