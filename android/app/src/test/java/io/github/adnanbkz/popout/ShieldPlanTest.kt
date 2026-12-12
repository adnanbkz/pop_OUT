package io.github.adnanbkz.popout

import io.github.adnanbkz.popout.core.AppCatalog
import io.github.adnanbkz.popout.core.ShieldMode
import io.github.adnanbkz.popout.core.ShieldPlanner
import io.github.adnanbkz.popout.model.BlockMode
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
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

    @Test
    fun editorExplainsIgnoredIpsOnlyInFullShield() {
        val base = AppCatalog.defaultPresets().first().copy(blockApps = listOf(tiktok), blockIps = listOf("203.0.113.10"))
        assertTrue(ShieldPlanner.ipsIgnored(base.copy(blockMode = BlockMode.STRICT_SHIELD)))
        assertFalse(ShieldPlanner.ipsIgnored(base.copy(blockMode = BlockMode.SOFT_APP)))
        assertFalse(ShieldPlanner.ipsIgnored(base.copy(blockMode = BlockMode.STRICT_SHIELD, blockApps = emptyList())))
    }
}
