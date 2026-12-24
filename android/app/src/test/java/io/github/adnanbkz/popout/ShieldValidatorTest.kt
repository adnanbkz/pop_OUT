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

    @Test
    fun textThatOnlyLooksLikeAnAddressIsRefusedWithoutAskingAnybody() {
        // Review P2: these went through InetAddress.getByName, which looks names up.
        val almost = listOf(
            "dead:beef.de", "a:b", "cafe.de:443", "1:2:3:4:5:6:7", "1:2:3:4:5:6:7:8:9", "2606:4700::1::2", "2606:4700:::1",
            ":2606:4700::1", "2606:4700::1:", "2606:47000::1", "2606:4700::g", "2606:4700::1%eth0", "[2606:4700::1]",
            "2606:4700::1.2.3", "2606:1.2.3.4::1", "1.2.3", "1.2.3.4.5", "1.2.3.256", "01.2.3.4", "1.2.3.4/", "2606:4700::1/x", "::ffff:1.2.3.4"
        )
        for (text in almost) assertNull(text, ShieldValidator.validatePublicIpOrCidr(text))
    }

    @Test
    fun theSameAddressWrittenInOtherWaysIsTheSameAddress() {
        val written = mapOf(
            "2606:4700:4700:0:0:0:0:1111" to "2606:4700:4700::1111",
            "2606:4700:4700:0000:0000:0000:0000:1111" to "2606:4700:4700::1111",
            "2606:4700:4700::1111/128" to "2606:4700:4700::1111",
            "2A00:1450:4003::200E" to "2a00:1450:4003::200e",
            "2606:4700::1.2.3.4" to "2606:4700::102:304",
            "2606:4700:0:1:0:0:0:1" to "2606:4700:0:1::1",
            "2606:0:4700:1:1:1:1:1" to "2606:0:4700:1:1:1:1:1",
            "2606:4700:ffff::1/32" to "2606:4700::/32",
            " 203.0.113.77/24 " to "203.0.113.0/24"
        )
        for ((text, canonical) in written) {
            assertEquals(text, canonical, ShieldValidator.validatePublicIpOrCidr(text)?.canonical)
        }
    }
}
