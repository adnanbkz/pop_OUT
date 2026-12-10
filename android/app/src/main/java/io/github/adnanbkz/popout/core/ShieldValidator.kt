package io.github.adnanbkz.popout.core

import io.github.adnanbkz.popout.model.ValidatedIpRoute
import java.net.Inet4Address
import java.net.Inet6Address
import java.net.InetAddress

object ShieldValidator {

    const val SELF_PACKAGE = "io.github.adnanbkz.popout"

    private val protectedExactPackages: Set<String> = setOf(
        SELF_PACKAGE,
        "android",
        "com.android.systemui",
        "com.android.settings",
        "com.android.phone",
        "com.android.server.telecom",
        "com.android.dialer",
        "com.google.android.dialer",
        "com.samsung.android.dialer",
        "com.android.incallui",
        "com.samsung.android.incallui",
        "com.android.emergency",
        "com.android.permissioncontroller",
        "com.google.android.permissioncontroller",
        "com.android.packageinstaller",
        "com.google.android.packageinstaller",
        "com.android.launcher",
        "com.android.launcher2",
        "com.android.launcher3",
        "com.google.android.apps.nexuslauncher",
        "com.sec.android.app.launcher",
        "com.miui.home",
        "com.oneplus.launcher",
        "com.oppo.launcher",
        "com.huawei.android.launcher",
        "com.google.android.inputmethod.latin",
        "com.samsung.android.honeyboard",
        "com.android.vending"
    )

    private val protectedPrefixes: List<String> = listOf(
        "com.android.inputmethod.",
        "com.android.providers.",
        "com.android.keychain"
    )

    fun isProtectedPackage(packageName: String?): Boolean {
        val pkg = packageName?.trim()?.lowercase() ?: return true
        if (pkg.isEmpty()) return true
        if (pkg in protectedExactPackages) return true
        if (protectedPrefixes.any { pkg.startsWith(it) }) return true
        if (pkg.contains("launcher") && pkg.startsWith("com.android.")) return true
        return false
    }

    private val domainLabelRegex = Regex("^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$")

    fun normalizeAndValidateDomain(raw: String): String? {
        var s = raw.trim().lowercase()
        if (s.isEmpty()) return null
        if (s.startsWith("http://")) s = s.removePrefix("http://")
        if (s.startsWith("https://")) s = s.removePrefix("https://")
        s = s.substringBefore('/').substringBefore('?').substringBefore('#').substringBefore(':')
        s = s.removePrefix("www.").trim('.')
        if (s.isEmpty() || s.length > 253) return null
        if (s == "localhost" || s.endsWith(".localhost") || s.endsWith(".local") ||
            s.endsWith(".internal") || s.endsWith(".lan") || s.endsWith(".home") || s.endsWith(".arpa")
        ) {
            return null
        }
        val labels = s.split('.')
        if (labels.size < 2) return null
        // Reject raw IPv4 written as domain
        if (labels.all { it.all(Char::isDigit) }) return null
        if (labels.any { !domainLabelRegex.matches(it) }) return null
        // TLD must contain at least 2 ASCII letters (or punycode xn--)
        val tld = labels.last()
        if (tld.length < 2 || (!tld.all { it in 'a'..'z' } && !tld.startsWith("xn--"))) return null
        return s
    }

    fun domainMatchesBlocklist(queryDomain: String, blockedDomains: Collection<String>): Boolean {
        val q = queryDomain.trim().lowercase().trimEnd('.')
        if (q.isEmpty()) return false
        for (raw in blockedDomains) {
            val d = raw.trim().lowercase().trimEnd('.')
            if (d.isEmpty()) continue
            if (q == d || q.endsWith(".$d")) return true
        }
        return false
    }

    fun validatePublicIpOrCidr(raw: String): ValidatedIpRoute? {
        val trimmed = raw.trim()
        if (trimmed.isEmpty() || trimmed.any { it.isWhitespace() }) return null
        val slashIdx = trimmed.indexOf('/')
        val addrPart: String
        val prefixPart: String?
        if (slashIdx >= 0) {
            if (trimmed.indexOf('/', slashIdx + 1) >= 0) return null
            addrPart = trimmed.substring(0, slashIdx)
            prefixPart = trimmed.substring(slashIdx + 1)
        } else {
            addrPart = trimmed
            prefixPart = null
        }

        // Parse IPv4 purely without DNS resolution
        if ('.' in addrPart && ':' !in addrPart) {
            val ipv4Int = parseIpv4Strict(addrPart) ?: return null
            val prefix = if (prefixPart == null) 32 else prefixPart.toIntOrNull() ?: return null
            // Never allow ultra-broad IPv4 masks (< /8)
            if (prefix < 8 || prefix > 32) return null
            val mask = if (prefix == 32) -1 else (-1 shl (32 - prefix))
            val network = ipv4Int and mask
            val broadcast = network or mask.inv()
            if (!isIpv4RangeStrictlyPublic(network, broadcast)) return null
            val canonicalIp = formatIpv4(network)
            val canonical = if (prefix == 32) canonicalIp else "$canonicalIp/$prefix"
            return ValidatedIpRoute(
                address = canonicalIp,
                prefixLength = prefix,
                isIpv6 = false,
                canonical = canonical
            )
        }

        // Parse IPv6 without DNS lookup (only allow valid hex/colon/dot literal)
        if (':' in addrPart && addrPart.all { it in '0'..'9' || it in 'a'..'f' || it in 'A'..'F' || it == ':' || it == '.' }) {
            val prefix = if (prefixPart == null) 128 else prefixPart.toIntOrNull() ?: return null
            if (prefix < 32 || prefix > 128) return null
            val bytes = try {
                val parsed = InetAddress.getByName(addrPart)
                if (parsed is Inet6Address) parsed.address else return null
            } catch (_: Exception) {
                return null
            }
            if (bytes.size != 16) return null
            val masked = maskIpv6Bytes(bytes, prefix)
            if (!isIpv6StrictlyPublic(masked)) return null
            val canonicalIp = try {
                InetAddress.getByAddress(masked).hostAddress ?: return null
            } catch (_: Exception) {
                return null
            }
            val canonical = if (prefix == 128) canonicalIp else "$canonicalIp/$prefix"
            return ValidatedIpRoute(
                address = canonicalIp,
                prefixLength = prefix,
                isIpv6 = true,
                canonical = canonical
            )
        }

        return null
    }

    private fun parseIpv4Strict(s: String): Int? {
        val parts = s.split('.')
        if (parts.size != 4) return null
        var acc = 0
        for (p in parts) {
            if (p.isEmpty() || p.length > 3 || !p.all(Char::isDigit)) return null
            if (p.length > 1 && p.startsWith('0')) return null
            val octet = p.toIntOrNull() ?: return null
            if (octet !in 0..255) return null
            acc = (acc shl 8) or octet
        }
        return acc
    }

    private fun formatIpv4(ip: Int): String =
        "${(ip ushr 24) and 0xFF}.${(ip ushr 16) and 0xFF}.${(ip ushr 8) and 0xFF}.${ip and 0xFF}"

    private val reservedIpv4Ranges: List<Pair<Long, Long>> = listOf(
        ipRange("0.0.0.0", 8),          // Unspecified
        ipRange("10.0.0.0", 8),         // RFC1918 Private
        ipRange("100.64.0.0", 10),      // Carrier-grade NAT
        ipRange("127.0.0.0", 8),        // Loopback
        ipRange("169.254.0.0", 16),     // Link-local
        ipRange("172.16.0.0", 12),      // RFC1918 Private
        ipRange("192.0.0.0", 24),       // IETF protocol
        ipRange("192.168.0.0", 16),     // RFC1918 Private
        ipRange("198.18.0.0", 15),      // Benchmark
        ipRange("224.0.0.0", 4),        // Multicast
        ipRange("240.0.0.0", 4)         // Reserved + Broadcast
    )

    private fun ipRange(cidrIp: String, prefix: Int): Pair<Long, Long> {
        val ip = parseIpv4Strict(cidrIp)!!
        val mask = (-1 shl (32 - prefix))
        val start = (ip and mask).toLong() and 0xFFFFFFFFL
        val end = (start or (mask.inv().toLong() and 0xFFFFFFFFL))
        return start to end
    }

    private fun isIpv4RangeStrictlyPublic(networkInt: Int, broadcastInt: Int): Boolean {
        val start = networkInt.toLong() and 0xFFFFFFFFL
        val end = broadcastInt.toLong() and 0xFFFFFFFFL
        if (start > end) return false
        for ((rStart, rEnd) in reservedIpv4Ranges) {
            if (start <= rEnd && end >= rStart) return false
        }
        return true
    }

    private fun maskIpv6Bytes(src: ByteArray, prefix: Int): ByteArray {
        val out = ByteArray(16)
        var rem = prefix
        for (i in 0 until 16) {
            out[i] = when {
                rem >= 8 -> {
                    rem -= 8
                    src[i]
                }
                rem > 0 -> {
                    val m = (0xFF shl (8 - rem)) and 0xFF
                    rem = 0
                    (src[i].toInt() and m).toByte()
                }
                else -> 0
            }
        }
        return out
    }

    private fun isIpv6StrictlyPublic(bytes: ByteArray): Boolean {
        val b0 = bytes[0].toInt() and 0xFF
        val b1 = bytes[1].toInt() and 0xFF
        // ::/128 or ::1/128 (all zeros or loopback)
        val first15Zero = (0 until 15).all { bytes[it].toInt() == 0 }
        if (first15Zero && (bytes[15].toInt() == 0 || bytes[15].toInt() == 1)) return false
        // IPv4-mapped ::ffff:0:0/96
        val first10Zero = (0 until 10).all { bytes[it].toInt() == 0 }
        if (first10Zero && (bytes[10].toInt() and 0xFF) == 0xFF && (bytes[11].toInt() and 0xFF) == 0xFF) {
            val v4 = ((bytes[12].toInt() and 0xFF) shl 24) or
                ((bytes[13].toInt() and 0xFF) shl 16) or
                ((bytes[14].toInt() and 0xFF) shl 8) or
                (bytes[15].toInt() and 0xFF)
            return isIpv4RangeStrictlyPublic(v4, v4)
        }
        // Unique Local fc00::/7
        if ((b0 and 0xFE) == 0xFC) return false
        // Link-local fe80::/10
        if (b0 == 0xFE && (b1 and 0xC0) == 0x80) return false
        // Multicast ff00::/8
        if (b0 == 0xFF) return false
        // Require Global Unicast 2000::/3
        if ((b0 and 0xE0) != 0x20) return false
        // Reject documentation 2001:db8::/32? Actually allow 2001:4860:: etc., reject 2001:0db8:: only? Keep 2000::/3 global unicast!
        return true
    }

    fun isIpv4Literal(address: String): Boolean = try {
        '.' in address && ':' !in address && InetAddress.getByName(address) is Inet4Address
    } catch (_: Exception) {
        false
    }
}

/**
 * Pure-Kotlin RFC 1035 DNS packet inspector and IPv4+UDP response synthesizer
 * used by the local-only on-device FocusShieldVpnService.
 */
object DnsPacketInspector {

    fun extractQueryDomain(dnsPayload: ByteArray, length: Int = dnsPayload.size): String? {
        if (length < 13 || dnsPayload.size < length) return null
        val qdCount = ((dnsPayload[4].toInt() and 0xFF) shl 8) or (dnsPayload[5].toInt() and 0xFF)
        if (qdCount < 1) return null
        var idx = 12
        val labels = mutableListOf<String>()
        var safety = 0
        while (idx < length && safety < 128) {
            safety++
            val labelLen = dnsPayload[idx].toInt() and 0xFF
            if (labelLen == 0) {
                return if (labels.isEmpty()) null else labels.joinToString(".").lowercase()
            }
            // Reject compression pointers in question section
            if ((labelLen and 0xC0) != 0) return null
            if (idx + 1 + labelLen > length) return null
            val label = String(dnsPayload, idx + 1, labelLen, Charsets.US_ASCII)
            labels.add(label)
            idx += 1 + labelLen
        }
        return null
    }

    fun buildNxDomainResponse(queryPayload: ByteArray, length: Int = queryPayload.size): ByteArray? {
        if (length < 13 || queryPayload.size < length) return null
        // Locate end of first question (QNAME + QTYPE(2) + QCLASS(2))
        var idx = 12
        while (idx < length) {
            val labelLen = queryPayload[idx].toInt() and 0xFF
            if (labelLen == 0) {
                idx += 1
                break
            }
            if ((labelLen and 0xC0) != 0) return null
            idx += 1 + labelLen
        }
        val questionEnd = idx + 4
        if (questionEnd > length) return null

        val resp = ByteArray(questionEnd)
        System.arraycopy(queryPayload, 0, resp, 0, questionEnd)
        // Preserve RD bit (bit 0 of byte 2), set QR=1 (0x80)
        val rd = queryPayload[2].toInt() and 0x01
        resp[2] = (0x80 or rd).toByte()
        // RA=1 (0x80) + RCODE=3 (NXDOMAIN)
        resp[3] = (0x80 or 0x03).toByte()
        // QDCOUNT = 1, ANCOUNT = 0, NSCOUNT = 0, ARCOUNT = 0
        resp[4] = 0; resp[5] = 1
        resp[6] = 0; resp[7] = 0
        resp[8] = 0; resp[9] = 0
        resp[10] = 0; resp[11] = 0
        return resp
    }

    /**
     * Wraps a UDP DNS reply into a valid IPv4 + UDP packet swapping src/dst from the request packet.
     */
    fun buildIpv4UdpReply(requestPacket: ByteArray, dnsResponse: ByteArray): ByteArray? {
        if (requestPacket.size < 28) return null
        val version = (requestPacket[0].toInt() ushr 4) and 0x0F
        if (version != 4) return null
        val ihl = (requestPacket[0].toInt() and 0x0F) * 4
        if (ihl < 20 || requestPacket.size < ihl + 8) return null
        val protocol = requestPacket[9].toInt() and 0xFF
        if (protocol != 17) return null // UDP only

        val udpLen = 8 + dnsResponse.size
        val totalLen = 20 + udpLen
        val out = ByteArray(totalLen)

        // IPv4 Header (20 bytes)
        out[0] = 0x45.toByte() // v4, IHL=5
        out[1] = 0
        out[2] = ((totalLen ushr 8) and 0xFF).toByte()
        out[3] = (totalLen and 0xFF).toByte()
        out[4] = requestPacket[4]
        out[5] = requestPacket[5]
        out[6] = 0x40.toByte() // Don't fragment
        out[7] = 0
        out[8] = 64.toByte() // TTL
        out[9] = 17.toByte() // UDP
        out[10] = 0
        out[11] = 0
        // Swap src (12..15) and dst (16..19)
        System.arraycopy(requestPacket, 16, out, 12, 4)
        System.arraycopy(requestPacket, 12, out, 16, 4)

        val ipChecksum = ipv4Checksum(out, 0, 20)
        out[10] = ((ipChecksum ushr 8) and 0xFF).toByte()
        out[11] = (ipChecksum and 0xFF).toByte()

        // UDP Header (8 bytes) — swap srcPort and dstPort
        out[20] = requestPacket[ihl + 2]
        out[21] = requestPacket[ihl + 3]
        out[22] = requestPacket[ihl]
        out[23] = requestPacket[ihl + 1]
        out[24] = ((udpLen ushr 8) and 0xFF).toByte()
        out[25] = (udpLen and 0xFF).toByte()
        out[26] = 0 // UDP checksum optional in IPv4 (0 = unused)
        out[27] = 0

        System.arraycopy(dnsResponse, 0, out, 28, dnsResponse.size)
        return out
    }

    fun ipv4Checksum(buf: ByteArray, offset: Int, length: Int): Int {
        var sum = 0
        var i = offset
        while (i < offset + length - 1) {
            val word = ((buf[i].toInt() and 0xFF) shl 8) or (buf[i + 1].toInt() and 0xFF)
            sum += word
            i += 2
        }
        if (length % 2 == 1) {
            sum += (buf[offset + length - 1].toInt() and 0xFF) shl 8
        }
        while ((sum ushr 16) != 0) {
            sum = (sum and 0xFFFF) + (sum ushr 16)
        }
        return sum.inv() and 0xFFFF
    }
}
