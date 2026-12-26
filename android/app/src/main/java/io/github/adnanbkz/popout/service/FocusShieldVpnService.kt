package io.github.adnanbkz.popout.service

import android.content.Context
import android.content.Intent
import android.net.VpnService
import android.os.ParcelFileDescriptor
import android.system.ErrnoException
import android.system.OsConstants
import androidx.annotation.VisibleForTesting
import io.github.adnanbkz.popout.BuildConfig
import io.github.adnanbkz.popout.R
import io.github.adnanbkz.popout.core.ShieldMode
import io.github.adnanbkz.popout.core.ShieldPlanner
import io.github.adnanbkz.popout.core.ShieldValidator
import io.github.adnanbkz.popout.model.ShieldRuntimeStatus
import io.github.adnanbkz.popout.model.ValidatedIpRoute
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import java.io.FileInputStream
import java.io.InterruptedIOException
import java.util.concurrent.atomic.AtomicBoolean

/**
 * What the rest of the app talks to instead of the VPN service itself. The Google Play build leaves
 * the network block out (see NETWORK_BLOCK in build.gradle.kts): there these do nothing, and since
 * nothing else names the service, R8 drops it from the package.
 */
object NetworkBlock {
    val status: StateFlow<ShieldRuntimeStatus> =
        if (BuildConfig.NETWORK_BLOCK) FocusShieldVpnService.status else MutableStateFlow(ShieldRuntimeStatus())

    fun start(context: Context, blockedApps: List<String>, ips: List<String>) {
        if (BuildConfig.NETWORK_BLOCK) FocusShieldVpnService.start(context, blockedApps, ips)
    }

    fun stop() {
        if (BuildConfig.NETWORK_BLOCK) FocusShieldVpnService.stop()
    }
}

/**
 * 100% offline, zero-INTERNET-permission local-only VpnService for Focus Shield.
 *
 * Safety architecture:
 * - Zero INTERNET permission in AndroidManifest: cannot transmit a single byte off-device.
 * - Zero external VPN server, zero custom DNS client, zero public resolver fallbacks.
 * - Uses Builder.setBlocking(true) so TUN reads block cleanly without EAGAIN teardown.
 * - Calls Builder.allowFamily(AF_INET6 / AF_INET) whenever an IP family has no blocked routes
 *   so unrelated IPv6/IPv4 traffic continues uninterrupted.
 * - Blocked apps win (ShieldPlanner): when the profile blocks apps, ONLY those non-protected
 *   apps are attached via addAllowedApplication(pkg) to the local blackhole TUN, every other app
 *   on the phone bypasses the VPN completely, and the profile's IP list is not used.
 * - Only for profiles without blocked apps: adds ONLY validated public blocked IP/CIDR routes and
 *   drops matching packets locally in RAM (never routes 0.0.0.0/0).
 * - Automatically destroyed by Android OS on Stop, crash, or reboot.
 */
class FocusShieldVpnService : VpnService() {

    private var tunInterface: ParcelFileDescriptor? = null
    private var readerThread: Thread? = null
    private val running = AtomicBoolean(false)

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        when (intent?.action) {
            ACTION_START -> {
                // Taken back while Android was still starting this service: nothing may be cut now.
                if (!wanted) {
                    stopSelf(startId)
                    return START_NOT_STICKY
                }
                val rawApps = intent.getStringArrayListExtra(EXTRA_BLOCKED_APPS).orEmpty()
                val rawIps = intent.getStringArrayListExtra(EXTRA_IPS).orEmpty()
                startShield(rawApps, rawIps, startId)
                return START_NOT_STICKY
            }
        }
        return START_NOT_STICKY
    }

    override fun onCreate() {
        super.onCreate()
        alive = this
    }

    override fun onRevoke() {
        teardown()
        stopSelf()
        super.onRevoke()
    }

    override fun onDestroy() {
        if (alive === this) alive = null
        teardown()
        super.onDestroy()
    }

    private fun startShield(rawApps: List<String>, rawIps: List<String>, startId: Int) {
        teardown()

        // Blocked apps win over IPs; see ShieldPlanner for why.
        val plan = ShieldPlanner.plan(rawApps, rawIps) { PermissionsHelper.isPackageInstalled(this, it) }
        val pfd = when (plan.mode) {
            ShieldMode.APPS -> buildPerAppOfflineBlackholeTun(plan.apps)
            ShieldMode.IPS -> buildSelectiveIpBlackholeTun(plan.ips)
            ShieldMode.OFF -> null
        }

        if (pfd == null) {
            // Also when another VPN app is the phone's VPN now: the user's choice stands.
            _status.value = ShieldRuntimeStatus(vpnActive = false)
            stopSelf(startId)
            return
        }

        hold(
            pfd,
            ShieldRuntimeStatus(
                vpnActive = true,
                mode = plan.mode,
                blockedAppsCount = plan.apps.size,
                blockedIpsCount = plan.ips.size,
                ignoredIpsCount = plan.ignoredIps.size
            )
        )
    }

    private fun hold(pfd: ParcelFileDescriptor, status: ShieldRuntimeStatus) {
        tunInterface = pfd
        running.set(true)
        _status.value = status
        readerThread = Thread({ runBlackholeLoop(pfd) }, "popout-shield-tun").apply {
            isDaemon = true
            start()
        }
    }

    /** Tests only: [pfd] plays the tunnel that Android gives on a real phone. */
    @VisibleForTesting
    internal fun holdForTest(pfd: ParcelFileDescriptor) = hold(pfd, ShieldRuntimeStatus(vpnActive = true))

    /**
     * Routes ONLY validated public IP/CIDR ranges into the local blackhole TUN.
     * Explicitly calls allowFamily() for any IP family without blocked routes so
     * dual-stack IPv4/IPv6 traffic to unrelated services is never disrupted.
     */
    private fun buildSelectiveIpBlackholeTun(ipRoutes: List<ValidatedIpRoute>): ParcelFileDescriptor? {
        return try {
            val hasIpv4 = ipRoutes.any { !it.isIpv6 }
            val hasIpv6 = ipRoutes.any { it.isIpv6 }

            val builder = Builder()
                .setSession(sessionName())
                .setMtu(1500)
                .setBlocking(true)

            if (hasIpv4) {
                builder.addAddress(TUN_IPV4_LOCAL, 30)
            } else {
                builder.allowFamily(OsConstants.AF_INET)
            }

            if (hasIpv6) {
                builder.addAddress(TUN_IPV6_LOCAL, 126)
            } else {
                builder.allowFamily(OsConstants.AF_INET6)
            }

            try {
                builder.addDisallowedApplication(packageName)
            } catch (_: Exception) {
                // Non-fatal
            }

            for (route in ipRoutes) {
                try {
                    builder.addRoute(route.address, route.prefixLength)
                } catch (_: Exception) {
                    // Skip any route rejected by OS kernel
                }
            }

            builder.establish()
        } catch (_: Exception) {
            null
        }
    }

    /**
     * Per-app offline blackhole: ONLY explicitly selected non-protected blocked apps are attached
     * via addAllowedApplication(). Every other app on the phone bypasses the TUN completely.
     */
    private fun buildPerAppOfflineBlackholeTun(blockedApps: List<String>): ParcelFileDescriptor? {
        return try {
            val builder = Builder()
                .setSession(sessionName())
                .setMtu(1500)
                .setBlocking(true)
                .addAddress(TUN_IPV4_LOCAL, 30)
                .addAddress(TUN_IPV6_LOCAL, 126)
                .addRoute("0.0.0.0", 0)
                .addRoute("::", 0)

            var addedCount = 0
            for (pkg in blockedApps) {
                if (ShieldValidator.isProtectedPackage(pkg)) continue
                try {
                    builder.addAllowedApplication(pkg)
                    addedCount++
                } catch (_: Exception) {
                    // App not installed on this device; skip cleanly
                }
            }
            if (addedCount == 0) return null
            builder.establish()
        } catch (_: Exception) {
            null
        }
    }

    /**
     * Reads and drops every packet that reaches the TUN, which is what cuts the traffic. Nothing
     * about the packets is kept or published: updating state per packet would wake the UI for every
     * retry of a blocked app and keep a trail of addresses.
     */
    private fun runBlackholeLoop(pfd: ParcelFileDescriptor) {
        val input = FileInputStream(pfd.fileDescriptor)
        val buf = ByteArray(4096)

        while (running.get()) {
            try {
                if (input.read(buf) < 0) break
            } catch (e: InterruptedIOException) {
                if (!running.get()) break
            } catch (e: Exception) {
                val cause = e.cause
                if (cause is ErrnoException && (cause.errno == OsConstants.EAGAIN || cause.errno == OsConstants.EINTR)) {
                    if (!running.get()) break
                    continue
                }
                // Expected when TUN fd closes during teardown
                break
            }
        }
    }

    private fun teardown() {
        running.set(false)
        try {
            tunInterface?.close()
        } catch (_: Exception) {
        }
        tunInterface = null
        try {
            readerThread?.interrupt()
        } catch (_: Exception) {
        }
        readerThread = null
        _status.value = ShieldRuntimeStatus(vpnActive = false)
    }

    /** The name Android shows for the VPN, in the app's language. */
    private fun sessionName(): String =
        AppLanguage.localized(this, AppRuntime.state.value.settings.lang).getString(R.string.vpn_service_name)

    companion object {
        const val ACTION_START = "io.github.adnanbkz.popout.vpn.START"
        const val EXTRA_BLOCKED_APPS = "extra_blocked_apps"
        const val EXTRA_IPS = "extra_ips"

        private const val TUN_IPV4_LOCAL = "10.215.173.1"
        private const val TUN_IPV6_LOCAL = "fd6b:706f:7030::1"

        private val _status = MutableStateFlow(ShieldRuntimeStatus())
        val status: StateFlow<ShieldRuntimeStatus> = _status.asStateFlow()

        /** The service while Android has it running, in this same process. */
        @Volatile
        private var alive: FocusShieldVpnService? = null

        /** Whether the last order was to cut. */
        @Volatile
        private var wanted = false

        fun start(context: Context, blockedApps: List<String>, ips: List<String>) {
            wanted = true
            val intent = Intent(context, FocusShieldVpnService::class.java).apply {
                action = ACTION_START
                putStringArrayListExtra(EXTRA_BLOCKED_APPS, ArrayList(blockedApps))
                putStringArrayListExtra(EXTRA_IPS, ArrayList(ips))
            }
            try {
                context.startService(intent)
            } catch (_: Exception) {
                // Android refused a start from the background; the status stays "off", which is true.
            }
        }

        /**
         * Closes the tunnel here and now. It used to send the service an order, which Android refuses
         * from an app in the background, and then the app said "off" while the network was still cut.
         * Stopping the service isn't enough either: Android stays bound to it while the tunnel is up.
         */
        fun stop() {
            wanted = false
            alive?.let {
                it.teardown()
                it.stopSelf()
            }
            _status.value = ShieldRuntimeStatus(vpnActive = false)
        }
    }
}
