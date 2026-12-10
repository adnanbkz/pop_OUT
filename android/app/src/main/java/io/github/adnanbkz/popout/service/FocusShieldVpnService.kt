package io.github.adnanbkz.popout.service

import android.content.Context
import android.content.Intent
import android.net.ConnectivityManager
import android.net.VpnService
import android.os.ParcelFileDescriptor
import io.github.adnanbkz.popout.core.DnsPacketInspector
import io.github.adnanbkz.popout.core.ShieldValidator
import io.github.adnanbkz.popout.model.ShieldRuntimeStatus
import io.github.adnanbkz.popout.model.ValidatedIpRoute
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import java.io.FileInputStream
import java.io.FileOutputStream
import java.net.DatagramPacket
import java.net.DatagramSocket
import java.net.Inet4Address
import java.net.InetAddress
import java.util.concurrent.ExecutorService
import java.util.concurrent.Executors
import java.util.concurrent.atomic.AtomicBoolean

/**
 * 100% on-device local-only VpnService for Focus Shield.
 *
 * Safety architecture:
 * - Zero external VPN server, zero logging, zero telemetry.
 * - NEVER routes 0.0.0.0/0 — normal internet traffic bypasses the TUN completely.
 * - Routes ONLY:
 *   1) Explicitly validated public blocked IP/CIDR addresses (blackholed locally in RAM).
 *   2) A single virtual DNS address (10.215.173.2/32) when blocked domains are configured,
 *      synthesizing instant NXDOMAIN for blocked domains and forwarding non-blocked lookups
 *      directly to the device's existing upstream DNS via protect().
 * - Automatically destroyed by Android OS on Stop, crash, or reboot.
 */
class FocusShieldVpnService : VpnService() {

    private var tunInterface: ParcelFileDescriptor? = null
    private var readerThread: Thread? = null
    private var dnsExecutor: ExecutorService? = null
    private val running = AtomicBoolean(false)

    @Volatile
    private var blockedDomains: Set<String> = emptySet()

    @Volatile
    private var upstreamDns: InetAddress = InetAddress.getByName("1.1.1.1")

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        when (intent?.action) {
            ACTION_STOP -> {
                teardown()
                stopSelf()
                return START_NOT_STICKY
            }
            ACTION_START -> {
                val rawDomains = intent.getStringArrayListExtra(EXTRA_DOMAINS).orEmpty()
                val rawIps = intent.getStringArrayListExtra(EXTRA_IPS).orEmpty()
                startShield(rawDomains, rawIps)
                return START_NOT_STICKY
            }
        }
        return START_NOT_STICKY
    }

    override fun onRevoke() {
        teardown()
        stopSelf()
        super.onRevoke()
    }

    override fun onDestroy() {
        teardown()
        super.onDestroy()
    }

    private fun startShield(rawDomains: List<String>, rawIps: List<String>) {
        teardown()

        val validDomains = rawDomains.mapNotNull { ShieldValidator.normalizeAndValidateDomain(it) }.toSet()
        val validIps = rawIps.mapNotNull { ShieldValidator.validatePublicIpOrCidr(it) }

        if (validDomains.isEmpty() && validIps.isEmpty()) {
            _status.value = ShieldRuntimeStatus(vpnActive = false)
            stopSelf()
            return
        }

        // Capture real upstream IPv4 DNS before establishing virtual TUN
        upstreamDns = discoverUpstreamIpv4Dns()
        blockedDomains = validDomains

        val pfd = buildTunInterface(validDomains.isNotEmpty(), validIps)
        if (pfd == null) {
            _status.value = ShieldRuntimeStatus(vpnActive = false)
            stopSelf()
            return
        }

        tunInterface = pfd
        running.set(true)
        dnsExecutor = Executors.newFixedThreadPool(3)
        _status.value = ShieldRuntimeStatus(
            vpnActive = true,
            blockedDomainsCount = validDomains.size,
            blockedIpsCount = validIps.size,
            blockedHits = 0,
            lastBlockedTarget = null
        )

        readerThread = Thread({ runPacketLoop(pfd) }, "popout-shield-tun").apply {
            isDaemon = true
            start()
        }
    }

    private fun buildTunInterface(
        enableDomainSinkhole: Boolean,
        ipRoutes: List<ValidatedIpRoute>
    ): ParcelFileDescriptor? {
        return try {
            val builder = Builder()
                .setSession("pop_OUT Focus Shield")
                .setMtu(1500)
                .addAddress(TUN_IPV4_LOCAL, 30)

            val hasIpv6Routes = ipRoutes.any { it.isIpv6 }
            if (hasIpv6Routes) {
                builder.addAddress(TUN_IPV6_LOCAL, 126)
            }

            // Exclude pop_OUT itself so DNS forwarder never loops
            try {
                builder.addDisallowedApplication(packageName)
            } catch (_: Exception) {
                // Non-fatal
            }

            if (enableDomainSinkhole) {
                builder.addDnsServer(VIRTUAL_DNS_IPV4)
                builder.addRoute(VIRTUAL_DNS_IPV4, 32)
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

    private fun runPacketLoop(pfd: ParcelFileDescriptor) {
        val input = FileInputStream(pfd.fileDescriptor)
        val output = FileOutputStream(pfd.fileDescriptor)
        val writeLock = Any()
        val buf = ByteArray(4096)

        try {
            while (running.get()) {
                val len = input.read(buf)
                if (len <= 0) {
                    if (len < 0) break
                    continue
                }
                if (len < 20) continue
                val version = (buf[0].toInt() ushr 4) and 0x0F
                if (version != 4) {
                    // IPv6 packet hit a blocked public IPv6 route -> drop silently & record hit
                    recordHit("IPv6")
                    continue
                }

                val ihl = (buf[0].toInt() and 0x0F) * 4
                if (ihl < 20 || len < ihl + 8) continue
                val proto = buf[9].toInt() and 0xFF
                val dstIp = "${buf[16].toInt() and 0xFF}.${buf[17].toInt() and 0xFF}.${buf[18].toInt() and 0xFF}.${buf[19].toInt() and 0xFF}"
                val dstPort = ((buf[ihl + 2].toInt() and 0xFF) shl 8) or (buf[ihl + 3].toInt() and 0xFF)

                // Handle virtual split-DNS queries
                if (proto == 17 && dstIp == VIRTUAL_DNS_IPV4 && dstPort == 53) {
                    val dnsOffset = ihl + 8
                    val dnsLen = len - dnsOffset
                    if (dnsLen >= 12) {
                        val packetCopy = buf.copyOf(len)
                        val dnsQuery = buf.copyOfRange(dnsOffset, len)
                        handleDnsPacket(packetCopy, dnsQuery, output, writeLock)
                    }
                    continue
                }

                // Otherwise this packet matched an explicitly blocked public IP/CIDR route -> drop silently
                recordHit(dstIp)
            }
        } catch (_: Exception) {
            // Expected when TUN fd closes during teardown
        }
    }

    private fun handleDnsPacket(
        requestPacket: ByteArray,
        dnsQuery: ByteArray,
        tunOut: FileOutputStream,
        writeLock: Any
    ) {
        val domain = DnsPacketInspector.extractQueryDomain(dnsQuery, dnsQuery.size)
        if (domain != null && ShieldValidator.domainMatchesBlocklist(domain, blockedDomains)) {
            val nx = DnsPacketInspector.buildNxDomainResponse(dnsQuery, dnsQuery.size) ?: return
            val ipUdpReply = DnsPacketInspector.buildIpv4UdpReply(requestPacket, nx) ?: return
            synchronized(writeLock) {
                try {
                    tunOut.write(ipUdpReply)
                } catch (_: Exception) {
                    // TUN closed
                }
            }
            recordHit(domain)
            return
        }

        // Forward non-blocked DNS lookup directly to device's upstream DNS via protected UDP socket
        val exec = dnsExecutor ?: return
        try {
            exec.execute {
                var socket: DatagramSocket? = null
                try {
                    socket = DatagramSocket()
                    if (!protect(socket)) return@execute
                    socket.soTimeout = 2_500
                    val sendPkt = DatagramPacket(dnsQuery, dnsQuery.size, upstreamDns, 53)
                    socket.send(sendPkt)

                    val respBuf = ByteArray(1500)
                    val recvPkt = DatagramPacket(respBuf, respBuf.size)
                    socket.receive(recvPkt)

                    val dnsResp = respBuf.copyOf(recvPkt.length)
                    val ipUdpReply = DnsPacketInspector.buildIpv4UdpReply(requestPacket, dnsResp) ?: return@execute
                    if (running.get()) {
                        synchronized(writeLock) {
                            try {
                                tunOut.write(ipUdpReply)
                            } catch (_: Exception) {
                                // TUN closed
                            }
                        }
                    }
                } catch (_: Exception) {
                    // Upstream DNS timeout or network switch — OS retries cleanly
                } finally {
                    try {
                        socket?.close()
                    } catch (_: Exception) {
                    }
                }
            }
        } catch (_: Exception) {
            // Executor shutting down
        }
    }

    private fun discoverUpstreamIpv4Dns(): InetAddress {
        try {
            val cm = getSystemService(Context.CONNECTIVITY_SERVICE) as? ConnectivityManager
            val network = cm?.activeNetwork
            val props = cm?.getLinkProperties(network)
            val dns = props?.dnsServers?.firstOrNull { it is Inet4Address && it.hostAddress != VIRTUAL_DNS_IPV4 }
            if (dns != null) return dns
        } catch (_: Exception) {
            // Fall through to safe fallback
        }
        return InetAddress.getByName("1.1.1.1")
    }

    private fun recordHit(target: String) {
        val cur = _status.value
        _status.value = cur.copy(
            blockedHits = cur.blockedHits + 1,
            lastBlockedTarget = target
        )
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
        try {
            dnsExecutor?.shutdownNow()
        } catch (_: Exception) {
        }
        dnsExecutor = null
        _status.value = ShieldRuntimeStatus(vpnActive = false)
    }

    companion object {
        const val ACTION_START = "io.github.adnanbkz.popout.vpn.START"
        const val ACTION_STOP = "io.github.adnanbkz.popout.vpn.STOP"
        const val EXTRA_DOMAINS = "extra_domains"
        const val EXTRA_IPS = "extra_ips"

        private const val TUN_IPV4_LOCAL = "10.215.173.1"
        private const val VIRTUAL_DNS_IPV4 = "10.215.173.2"
        private const val TUN_IPV6_LOCAL = "fd6b:706f:7030::1"

        private val _status = MutableStateFlow(ShieldRuntimeStatus())
        val status: StateFlow<ShieldRuntimeStatus> = _status.asStateFlow()

        fun start(context: Context, domains: List<String>, ips: List<String>) {
            val intent = Intent(context, FocusShieldVpnService::class.java).apply {
                action = ACTION_START
                putStringArrayListExtra(EXTRA_DOMAINS, ArrayList(domains))
                putStringArrayListExtra(EXTRA_IPS, ArrayList(ips))
            }
            context.startService(intent)
        }

        fun stop(context: Context) {
            val intent = Intent(context, FocusShieldVpnService::class.java).apply {
                action = ACTION_STOP
            }
            try {
                context.startService(intent)
            } catch (_: Exception) {
                // Already stopped
            }
            _status.value = ShieldRuntimeStatus(vpnActive = false)
        }
    }
}
