import Foundation

public enum ShieldValidator {

    public static let selfBundleId = "io.github.adnanbkz.popout"

    private static let protectedExactBundles: Set<String> = [
        selfBundleId,
        "com.apple.springboard",
        "com.apple.preferences",
        "com.apple.mobilephone",
        "com.apple.mobilesms",
        "com.apple.facetime",
        "com.apple.mobiletimer",
        "com.apple.health",
        "com.apple.findmy",
        "com.apple.passbook",
        "com.apple.emergency",
        "com.apple.camera"
    ]

    public static func isProtectedBundle(_ bundleId: String?) -> Bool {
        guard let raw = bundleId?.trimmingCharacters(in: .whitespacesAndNewlines).lowercased(),
              !raw.isEmpty else {
            return true
        }
        if protectedExactBundles.contains(raw) { return true }
        if raw.hasPrefix("com.apple.sos") || raw.hasPrefix("com.apple.accessibility") { return true }
        return false
    }

    public static func validatePublicIpOrCidr(_ raw: String) -> ValidatedIpRoute? {
        let trimmed = raw.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !trimmed.isEmpty, !trimmed.contains(where: { $0.isWhitespace }) else { return nil }

        let parts = trimmed.split(separator: "/", omittingEmptySubsequences: false)
        guard parts.count == 1 || parts.count == 2 else { return nil }

        let addrPart = String(parts[0])
        let prefixPart = parts.count == 2 ? String(parts[1]) : nil

        // Strict IPv4 parsing without any DNS resolution
        if addrPart.contains(".") && !addrPart.contains(":") {
            guard let ipv4 = parseIpv4Strict(addrPart) else { return nil }
            let prefix: Int
            if let pStr = prefixPart {
                guard let parsed = Int(pStr), parsed >= 8 && parsed <= 32 else { return nil }
                prefix = parsed
            } else {
                prefix = 32
            }
            let mask: UInt32 = prefix == 32 ? 0xFFFF_FFFF : (0xFFFF_FFFF << (32 - prefix))
            let network = ipv4 & mask
            let broadcast = network | ~mask
            guard isIpv4RangeStrictlyPublic(network, broadcast) else { return nil }
            let canonicalIp = formatIpv4(network)
            let canonical = prefix == 32 ? canonicalIp : "\(canonicalIp)/\(prefix)"
            return ValidatedIpRoute(address: canonicalIp, prefixLength: prefix, isIpv6: false, canonical: canonical)
        }

        // Strict IPv6 parsing via POSIX inet_pton (pure numeric, zero DNS lookup)
        if addrPart.contains(":") {
            let prefix: Int
            if let pStr = prefixPart {
                guard let parsed = Int(pStr), parsed >= 32 && parsed <= 128 else { return nil }
                prefix = parsed
            } else {
                prefix = 128
            }
            guard let rawBytes = parseIpv6Bytes(addrPart) else { return nil }
            let masked = maskIpv6Bytes(rawBytes, prefix: prefix)
            guard isIpv6StrictlyPublic(masked) else { return nil }
            guard let canonicalIp = formatIpv6Bytes(masked) else { return nil }
            let canonical = prefix == 128 ? canonicalIp : "\(canonicalIp)/\(prefix)"
            return ValidatedIpRoute(address: canonicalIp, prefixLength: prefix, isIpv6: true, canonical: canonical)
        }

        return nil
    }

    private static func parseIpv4Strict(_ s: String) -> UInt32? {
        let octets = s.split(separator: ".", omittingEmptySubsequences: false)
        guard octets.count == 4 else { return nil }
        var acc: UInt32 = 0
        for part in octets {
            guard !part.isEmpty, part.count <= 3, part.allSatisfy(\.isASCII), part.allSatisfy(\.isNumber) else {
                return nil
            }
            if part.count > 1 && part.first == "0" { return nil }
            guard let v = UInt32(part), v <= 255 else { return nil }
            acc = (acc << 8) | v
        }
        return acc
    }

    private static func formatIpv4(_ ip: UInt32) -> String {
        "\((ip >> 24) & 0xFF).\((ip >> 16) & 0xFF).\((ip >> 8) & 0xFF).\(ip & 0xFF)"
    }

    private static let reservedIpv4Ranges: [(UInt32, UInt32)] = [
        range("0.0.0.0", 8),
        range("10.0.0.0", 8),
        range("100.64.0.0", 10),
        range("127.0.0.0", 8),
        range("169.254.0.0", 16),
        range("172.16.0.0", 12),
        range("192.0.0.0", 24),
        range("192.168.0.0", 16),
        range("198.18.0.0", 15),
        range("224.0.0.0", 4),
        range("240.0.0.0", 4)
    ]

    private static func range(_ ipStr: String, _ prefix: Int) -> (UInt32, UInt32) {
        let ip = parseIpv4Strict(ipStr)!
        let mask: UInt32 = 0xFFFF_FFFF << (32 - prefix)
        let start = ip & mask
        let end = start | ~mask
        return (start, end)
    }

    private static func isIpv4RangeStrictlyPublic(_ start: UInt32, _ end: UInt32) -> Bool {
        guard start <= end else { return false }
        for (rStart, rEnd) in reservedIpv4Ranges {
            if start <= rEnd && end >= rStart { return false }
        }
        return true
    }

    private static func parseIpv6Bytes(_ addr: String) -> [UInt8]? {
        var in6 = in6_addr()
        let res = addr.withCString { cstr in
            inet_pton(AF_INET6, cstr, &in6)
        }
        guard res == 1 else { return nil }
        return withUnsafeBytes(of: &in6) { Array($0) }
    }

    private static func formatIpv6Bytes(_ bytes: [UInt8]) -> String? {
        guard bytes.count == 16 else { return nil }
        var in6 = in6_addr()
        withUnsafeMutableBytes(of: &in6) { dst in
            dst.copyBytes(from: bytes)
        }
        var buf = [CChar](repeating: 0, count: Int(INET6_ADDRSTRLEN))
        let ok = inet_ntop(AF_INET6, &in6, &buf, socklen_t(INET6_ADDRSTRLEN))
        guard ok != nil else { return nil }
        return String(cString: buf)
    }

    private static func maskIpv6Bytes(_ src: [UInt8], prefix: Int) -> [UInt8] {
        var out = [UInt8](repeating: 0, count: 16)
        var rem = prefix
        for i in 0..<16 {
            if rem >= 8 {
                out[i] = src[i]
                rem -= 8
            } else if rem > 0 {
                let m = UInt8(0xFF << (8 - rem))
                out[i] = src[i] & m
                rem = 0
            } else {
                out[i] = 0
            }
        }
        return out
    }

    private static func isIpv6StrictlyPublic(_ bytes: [UInt8]) -> Bool {
        guard bytes.count == 16 else { return false }
        let b0 = bytes[0]
        let b1 = bytes[1]
        // :: or ::1
        if bytes[0..<15].allSatisfy({ $0 == 0 }) && (bytes[15] == 0 || bytes[15] == 1) {
            return false
        }
        // IPv4-mapped ::ffff:0:0/96
        if bytes[0..<10].allSatisfy({ $0 == 0 }) && bytes[10] == 0xFF && bytes[11] == 0xFF {
            let v4 = (UInt32(bytes[12]) << 24) |
                (UInt32(bytes[13]) << 16) |
                (UInt32(bytes[14]) << 8) |
                UInt32(bytes[15])
            return isIpv4RangeStrictlyPublic(v4, v4)
        }
        // Unique Local fc00::/7
        if (b0 & 0xFE) == 0xFC { return false }
        // Link-local fe80::/10
        if b0 == 0xFE && (b1 & 0xC0) == 0x80 { return false }
        // Multicast ff00::/8
        if b0 == 0xFF { return false }
        // Require Global Unicast 2000::/3
        if (b0 & 0xE0) != 0x20 { return false }
        return true
    }
}
