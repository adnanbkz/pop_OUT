package io.github.adnanbkz.popout.core

/**
 * Internet addresses written by hand, read and written without Java's InetAddress: given something
 * that isn't quite an address, that one asks a name server, and pop_OUT never asks anybody.
 */
internal object IpAddress {

    private const val V6_GROUPS = 8

    /** The four bytes of "203.0.113.7" as one number, or null. */
    fun parseV4(text: String): Int? {
        val parts = text.split('.')
        if (parts.size != 4) return null
        var all = 0
        for (part in parts) {
            if (part.length !in 1..3 || part.any { it !in '0'..'9' }) return null
            if (part.length > 1 && part.startsWith('0')) return null
            val octet = part.toInt()
            if (octet > 255) return null
            all = (all shl 8) or octet
        }
        return all
    }

    fun formatV4(ip: Int): String =
        "${(ip ushr 24) and 0xFF}.${(ip ushr 16) and 0xFF}.${(ip ushr 8) and 0xFF}.${ip and 0xFF}"

    /** The 16 bytes of an IPv6 address, or null. "::" stands once for as many zeros as are missing. */
    fun parseV6(text: String): ByteArray? {
        val halves = text.split("::")
        if (halves.size > 2) return null
        val head = groups(halves[0], last = halves.size == 1) ?: return null
        val tail = if (halves.size == 2) groups(halves[1], last = true) ?: return null else emptyList()
        val zeros = V6_GROUPS - head.size - tail.size
        if (if (halves.size == 2) zeros < 1 else zeros != 0) return null
        val all = head + List(zeros) { 0 } + tail
        return ByteArray(16) { i -> (if (i % 2 == 0) all[i / 2] shr 8 else all[i / 2]).toByte() }
    }

    /** "2606:4700" as numbers. Only the [last] part may end in an IPv4 address, which takes two groups. */
    private fun groups(text: String, last: Boolean): List<Int>? {
        if (text.isEmpty()) return emptyList()
        val parts = text.split(':')
        val out = ArrayList<Int>()
        parts.forEachIndexed { i, part ->
            if ('.' in part) {
                if (!last || i != parts.lastIndex) return null
                val v4 = parseV4(part) ?: return null
                out += v4 ushr 16
                out += v4 and 0xFFFF
            } else {
                if (part.length !in 1..4 || part.any { it !in '0'..'9' && it !in 'a'..'f' && it !in 'A'..'F' }) return null
                out += part.toInt(16)
            }
        }
        return out
    }

    /** The usual short form: the longest run of zeros (two groups or more) becomes "::". */
    fun formatV6(bytes: ByteArray): String {
        val groups = List(V6_GROUPS) { i -> ((bytes[i * 2].toInt() and 0xFF) shl 8) or (bytes[i * 2 + 1].toInt() and 0xFF) }
        var from = -1
        var length = 1
        var i = 0
        while (i < V6_GROUPS) {
            var end = i
            while (end < V6_GROUPS && groups[end] == 0) end++
            if (end - i > length) {
                from = i
                length = end - i
            }
            i = maxOf(end, i + 1)
        }
        fun hex(part: List<Int>) = part.joinToString(":") { it.toString(16) }
        return if (from < 0) hex(groups) else "${hex(groups.take(from))}::${hex(groups.drop(from + length))}"
    }
}
