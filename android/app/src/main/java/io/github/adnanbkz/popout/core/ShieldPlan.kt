package io.github.adnanbkz.popout.core

import io.github.adnanbkz.popout.model.BlockMode
import io.github.adnanbkz.popout.model.FocusSession
import io.github.adnanbkz.popout.model.Preset
import io.github.adnanbkz.popout.model.ValidatedIpRoute

/** What Full Shield's local VPN cuts off. */
enum class ShieldMode {
    /** Nothing to block: the VPN stays off. */
    OFF,

    /** The blocked apps lose all network access; every other app is untouched. */
    APPS,

    /** The listed public IP ranges are unreachable for every app except pop_OUT. */
    IPS
}

data class ShieldPlan(
    val mode: ShieldMode,
    val apps: List<String> = emptyList(),
    val ips: List<ValidatedIpRoute> = emptyList(),
    /** IPs from the profile that this plan doesn't use, because blocked apps win. */
    val ignoredIps: List<String> = emptyList()
)

/** What Full Shield's VPN is asked to cut (see [ShieldPlanner.cutNow]). */
data class NetworkCut(val apps: List<String>, val ips: List<String>)

/**
 * One clear rule for a profile with both blocked apps and IPs. Android's VPN can either take
 * chosen apps offline or route chosen addresses for everyone, not both at once. Blocked apps
 * always win: they go fully offline (so they can't reach those IPs either) and the IP list is
 * not used. IP blocking applies to profiles without blocked apps. Pure, so it is unit-tested.
 */
object ShieldPlanner {

    /** [isInstalled] skips blocked apps that aren't on this phone (Android rejects them). */
    fun plan(
        blockApps: List<String>,
        blockIps: List<String>,
        isInstalled: (String) -> Boolean = { true }
    ): ShieldPlan {
        val apps = blockApps
            .map { it.trim() }
            .filter { it.isNotEmpty() && !ShieldValidator.isProtectedPackage(it) && isInstalled(it) }
            .distinct()
        val ips = blockIps
            .mapNotNull { ShieldValidator.validatePublicIpOrCidr(it) }
            .distinctBy { it.canonical }
        return when {
            apps.isNotEmpty() -> ShieldPlan(ShieldMode.APPS, apps = apps, ignoredIps = ips.map { it.canonical })
            ips.isNotEmpty() -> ShieldPlan(ShieldMode.IPS, ips = ips)
            else -> ShieldPlan(ShieldMode.OFF)
        }
    }

    /**
     * What the network shield should cut at this moment of [session], or null when it must be down:
     * just the clock is only that, a break is a break, the person may have removed it for this
     * session, and an app allowed once needs its connection. When that app was the only one blocked
     * the shield goes down instead of falling back to the profile's IPs, which would cut addresses
     * for every app, the allowed one included.
     */
    fun cutNow(session: FocusSession, preset: Preset, nowElapsedMs: Long): NetworkCut? {
        if (!session.active || !session.tracking || session.networkOff || session.isOnBreak(nowElapsedMs)) return null
        if (preset.blockMode != BlockMode.STRICT_SHIELD) return null
        val allowed = session.allowOncePkg?.let { FocusEngine.entriesFor(it, preset) }
        val apps = preset.blockApps.filterNot { allowed != null && allowed(it) }
        val ips = if (apps.size == preset.blockApps.size) preset.blockIps else emptyList()
        return if (apps.isEmpty() && ips.isEmpty()) null else NetworkCut(apps, ips)
    }

    /**
     * True when the profile editor should say that this profile's IP list isn't used. Takes the
     * same [isInstalled] check as the VPN (no default): blocked apps that aren't on the phone are
     * skipped, and then the IPs *are* blocked, so the editor must not say otherwise.
     */
    fun ipsIgnored(preset: Preset, isInstalled: (String) -> Boolean): Boolean =
        preset.blockMode == BlockMode.STRICT_SHIELD &&
            plan(preset.blockApps, preset.blockIps, isInstalled).ignoredIps.isNotEmpty()
}
