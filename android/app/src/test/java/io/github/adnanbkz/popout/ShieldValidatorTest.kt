package io.github.adnanbkz.popout

import io.github.adnanbkz.popout.core.ShieldValidator
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class ShieldValidatorTest {

    @Test
    fun protectsCriticalAndroidSystemPackages() {
        assertTrue(ShieldValidator.isProtectedPackage(ShieldValidator.SELF_PACKAGE))
        assertTrue(ShieldValidator.isProtectedPackage("com.android.systemui"))
        assertTrue(ShieldValidator.isProtectedPackage("com.android.settings"))
        assertTrue(ShieldValidator.isProtectedPackage("com.google.android.dialer"))
        assertTrue(ShieldValidator.isProtectedPackage("com.android.emergency"))
        assertTrue(ShieldValidator.isProtectedPackage("com.google.android.apps.nexuslauncher"))
        assertFalse(ShieldValidator.isProtectedPackage("com.zhiliaoapp.musically"))
        assertFalse(ShieldValidator.isProtectedPackage("com.google.android.youtube"))
    }

    @Test
    fun validatesSafePublicIpsAndRejectsPrivateOrBroadRanges() {
        // Valid public IPv4 / CIDR
        val v4 = ShieldValidator.validatePublicIpOrCidr("203.0.113.10")
        assertNotNull(v4)
        assertEquals("203.0.113.10", v4!!.canonical)
        assertEquals(32, v4.prefixLength)

        val v4Cidr = ShieldValidator.validatePublicIpOrCidr("198.51.100.42/24")
        assertNotNull(v4Cidr)
        assertEquals("198.51.100.0/24", v4Cidr!!.canonical)

        // Valid public IPv6 / CIDR
        val v6 = ShieldValidator.validatePublicIpOrCidr("2606:4700:4700::1111")
        assertNotNull(v6)
        assertTrue(v6!!.isIpv6)

        val v6Cidr = ShieldValidator.validatePublicIpOrCidr("2001:4860:4860::1/48")
        assertNotNull(v6Cidr)
        assertEquals(48, v6Cidr!!.prefixLength)

        // Strictly rejected: localhost, RFC1918 LAN, link-local, multicast, broad masks, overlapping CIDRs
        val forbidden = listOf(
            "127.0.0.1",
            "127.0.0.0/8",
            "10.0.0.1",
            "10.215.173.2",
            "192.168.1.1",
            "172.16.0.5",
            "169.254.10.20",
            "0.0.0.0/0",
            "8.0.0.0/4",          // too broad (< /8)
            "192.160.0.0/12",     // overlaps 192.168.0.0/16
            "224.0.0.1",          // multicast
            "::1",
            "::",
            "fe80::1",
            "fc00::1",
            "ff02::1",
            "2000::/16",          // too broad (< /32)
            "::ffff:192.168.1.1", // IPv4-mapped private
            "not-an-ip"
        )
        forbidden.forEach { bad ->
            assertNull("Expected $bad to be rejected", ShieldValidator.validatePublicIpOrCidr(bad))
        }
    }
}
