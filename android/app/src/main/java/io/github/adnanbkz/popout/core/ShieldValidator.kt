package io.github.adnanbkz.popout.core

import io.github.adnanbkz.popout.model.ValidatedIpRoute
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
        return (b0 and 0xE0) == 0x20
    }
}
