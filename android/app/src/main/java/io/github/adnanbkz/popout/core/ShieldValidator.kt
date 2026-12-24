package io.github.adnanbkz.popout.core

import io.github.adnanbkz.popout.model.ValidatedIpRoute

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

        if ('.' in addrPart && ':' !in addrPart) {
            val ipv4Int = IpAddress.parseV4(addrPart) ?: return null
            val prefix = if (prefixPart == null) 32 else prefixPart.toIntOrNull() ?: return null
            // Never allow ultra-broad IPv4 masks (< /8)
            if (prefix < 8 || prefix > 32) return null
            val mask = if (prefix == 32) -1 else (-1 shl (32 - prefix))
            val network = ipv4Int and mask
            val broadcast = network or mask.inv()
            if (!isIpv4RangeStrictlyPublic(network, broadcast)) return null
            val canonicalIp = IpAddress.formatV4(network)
            val canonical = if (prefix == 32) canonicalIp else "$canonicalIp/$prefix"
            return ValidatedIpRoute(
                address = canonicalIp,
                prefixLength = prefix,
                isIpv6 = false,
                canonical = canonical
            )
        }

        if (':' in addrPart) {
            val prefix = if (prefixPart == null) 128 else prefixPart.toIntOrNull() ?: return null
            if (prefix < 32 || prefix > 128) return null
            val bytes = IpAddress.parseV6(addrPart) ?: return null
            val masked = maskIpv6Bytes(bytes, prefix)
            if (!isIpv6StrictlyPublic(masked)) return null
            val canonicalIp = IpAddress.formatV6(masked)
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
        val ip = IpAddress.parseV4(cidrIp)!!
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

    /** Only 2000::/3 is public. That leaves out loopback, local, multicast and IPv4 in disguise (::ffff:...). */
    private fun isIpv6StrictlyPublic(bytes: ByteArray): Boolean = (bytes[0].toInt() and 0xE0) == 0x20
}
