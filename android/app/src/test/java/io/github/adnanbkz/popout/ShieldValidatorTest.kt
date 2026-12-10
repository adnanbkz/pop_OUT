package io.github.adnanbkz.popout

import io.github.adnanbkz.popout.core.DnsPacketInspector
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
    fun validatesAndNormalizesDomainsSafely() {
        assertEquals("youtube.com", ShieldValidator.normalizeAndValidateDomain("https://www.YouTube.com/watch?v=123"))
        assertEquals("sub.reddit.com", ShieldValidator.normalizeAndValidateDomain("  SUB.REDDIT.COM.  "))
        assertNull(ShieldValidator.normalizeAndValidateDomain("localhost"))
        assertNull(ShieldValidator.normalizeAndValidateDomain("printer.local"))
        assertNull(ShieldValidator.normalizeAndValidateDomain("intranet.internal"))
        assertNull(ShieldValidator.normalizeAndValidateDomain("192.168.1.1"))
        assertNull(ShieldValidator.normalizeAndValidateDomain("*.youtube.com"))
        assertNull(ShieldValidator.normalizeAndValidateDomain("singlelabel"))
    }

    @Test
    fun matchesExactAndSubdomainsWithoutFalsePositives() {
        val blocked = setOf("youtube.com", "tiktok.com")
        assertTrue(ShieldValidator.domainMatchesBlocklist("youtube.com", blocked))
        assertTrue(ShieldValidator.domainMatchesBlocklist("m.youtube.com", blocked))
        assertTrue(ShieldValidator.domainMatchesBlocklist("api.v2.tiktok.com.", blocked))
        assertFalse(ShieldValidator.domainMatchesBlocklist("notyoutube.com", blocked))
        assertFalse(ShieldValidator.domainMatchesBlocklist("github.com", blocked))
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
    fun parsesDnsQueryAndSynthesizesValidNxDomainIpv4UdpReply() {
        // Real RFC 1035 DNS query for "m.tiktok.com" (TxID = 0xAB, 0xCD)
        val dnsQuery = byteArrayOf(
            0xAB.toByte(), 0xCD.toByte(), // TxID
            0x01, 0x00,                   // Flags: RD=1
            0x00, 0x01,                   // QDCOUNT = 1
            0x00, 0x00, 0x00, 0x00, 0x00, 0x00,
            1, 'm'.code.toByte(),
            6, 't'.code.toByte(), 'i'.code.toByte(), 'k'.code.toByte(), 't'.code.toByte(), 'o'.code.toByte(), 'k'.code.toByte(),
            3, 'c'.code.toByte(), 'o'.code.toByte(), 'm'.code.toByte(),
            0,                            // root
            0x00, 0x01,                   // QTYPE A
            0x00, 0x01                    // QCLASS IN
        )

        val domain = DnsPacketInspector.extractQueryDomain(dnsQuery)
        assertEquals("m.tiktok.com", domain)
        assertTrue(ShieldValidator.domainMatchesBlocklist(domain!!, setOf("tiktok.com")))

        val nx = DnsPacketInspector.buildNxDomainResponse(dnsQuery)
        assertNotNull(nx)
        assertEquals(0xAB.toByte(), nx!![0])
        assertEquals(0xCD.toByte(), nx[1])
        assertEquals(0x81.toByte(), nx[2]) // QR=1, RD=1
        assertEquals(0x83.toByte(), nx[3]) // RA=1, RCODE=3 (NXDOMAIN)

        // Wrap in a mock IPv4 + UDP request from 10.215.173.1:51234 -> 10.215.173.2:53
        val ipReq = ByteArray(28 + dnsQuery.size)
        ipReq[0] = 0x45.toByte()
        ipReq[9] = 17.toByte() // UDP
        ipReq[12] = 10; ipReq[13] = 215.toByte(); ipReq[14] = 173.toByte(); ipReq[15] = 1
        ipReq[16] = 10; ipReq[17] = 215.toByte(); ipReq[18] = 173.toByte(); ipReq[19] = 2
        ipReq[20] = 0xC8.toByte(); ipReq[21] = 0x22.toByte() // srcPort 51234
        ipReq[22] = 0x00; ipReq[23] = 53.toByte()            // dstPort 53
        System.arraycopy(dnsQuery, 0, ipReq, 28, dnsQuery.size)

        val reply = DnsPacketInspector.buildIpv4UdpReply(ipReq, nx)
        assertNotNull(reply)
        // Src/Dst swapped cleanly
        assertEquals(2.toByte(), reply!![15])
        assertEquals(1.toByte(), reply[19])
        assertEquals(53.toByte(), reply[21])
        assertEquals(0xC8.toByte(), reply[22])
        // Valid RFC 1071 IPv4 header checksum == 0 when computed over full 20-byte header
        assertEquals(0, DnsPacketInspector.ipv4Checksum(reply, 0, 20))
    }
}
