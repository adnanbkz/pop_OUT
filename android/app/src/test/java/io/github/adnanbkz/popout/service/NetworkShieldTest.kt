package io.github.adnanbkz.popout.service

import android.app.AppOpsManager
import android.app.Application
import android.content.Context
import android.content.ContextWrapper
import android.content.Intent
import android.os.Looper
import android.os.ParcelFileDescriptor
import android.os.Process
import androidx.test.core.app.ApplicationProvider
import io.github.adnanbkz.popout.core.DisclosureGate
import io.github.adnanbkz.popout.core.FocusEngine
import io.github.adnanbkz.popout.core.SensitivePermission
import io.github.adnanbkz.popout.core.TimePoint
import io.github.adnanbkz.popout.data.LocalStore
import io.github.adnanbkz.popout.data.StateCodec
import io.github.adnanbkz.popout.model.BlockMode
import io.github.adnanbkz.popout.model.FocusSession
import io.github.adnanbkz.popout.ui.PhoneScreens
import io.github.adnanbkz.popout.ui.RuntimeActions
import kotlinx.coroutines.runBlocking
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.Robolectric
import org.robolectric.RobolectricTestRunner
import org.robolectric.Shadows.shadowOf
import org.robolectric.annotation.Config
import org.robolectric.shadows.ShadowVpnService

/**
 * What the network block is told to do while a session runs, and that taking it off always closes
 * the tunnel. Android's side of the VPN needs a real phone; here the test plays its part.
 */
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [35])
class NetworkShieldTest {

    private val context = ApplicationProvider.getApplicationContext<Context>()
    private val app = shadowOf(context as Application)
    private val tiktok = "com.zhiliaoapp.musically"
    private val instagram = "com.instagram.android"

    private var clock = TimePoint(wallMs = 1_800_000_000_000L, elapsedMs = 50_000_000L)

    @Before
    fun setUp() {
        AppRuntime.resetForTest()
        AppRuntime.clock = { clock }
        allowVpn(AppOpsManager.MODE_ALLOWED)
        allowUsage(AppOpsManager.MODE_ALLOWED)
    }

    @After
    fun cleanUp() {
        FocusShieldVpnService.stop()
        AppRuntime.resetForTest()
        ShadowVpnService.setPrepareResult(null)
        pipes.flatMap { it.toList() }.forEach { runCatching { it.close() } }
    }

    private fun allowVpn(mode: Int) = shadowOf(context.getSystemService(AppOpsManager::class.java))
        .setMode("android:activate_vpn", Process.myUid(), context.packageName, mode)

    private fun allowUsage(mode: Int) = shadowOf(context.getSystemService(AppOpsManager::class.java))
        .setMode(AppOpsManager.OPSTR_GET_USAGE_STATS, Process.myUid(), context.packageName, mode)

    private fun advance(ms: Long) {
        clock = TimePoint(clock.wallMs + ms, clock.elapsedMs + ms)
    }

    /** The apps the VPN service was told to take offline since the last look, order by order. */
    private fun orders(): List<String> = generateSequence { app.nextStartedService }
        .filter { it.component?.className == FocusShieldVpnService::class.java.name }
        .map { i: Intent -> i.getStringArrayListExtra(FocusShieldVpnService.EXTRA_BLOCKED_APPS).orEmpty().joinToString("+") }
        .toList()

    /** Plays Android's part: the service is created with the last order and has its tunnel up. */
    private fun tunnelUp(): ParcelFileDescriptor {
        val tunnel = ParcelFileDescriptor.createPipe()
        pipes += tunnel
        Robolectric.buildService(FocusShieldVpnService::class.java).create().get().holdForTest(tunnel[0])
        assertTrue(FocusShieldVpnService.status.value.vpnActive)
        return tunnel[0]
    }

    private val pipes = mutableListOf<Array<ParcelFileDescriptor>>()

    private fun assertDown(tunnel: ParcelFileDescriptor) {
        assertFalse("the app says it is off", FocusShieldVpnService.status.value.vpnActive)
        assertFalse("and the tunnel is closed", tunnel.fileDescriptor.valid())
    }

    /** A Full Shield session that was already running when pop_OUT's process came back. */
    private fun launch(change: (FocusSession) -> FocusSession = { it }) {
        open(change(FocusEngine.startSession("Essay", "code", durationMin = 25, now = clock)))
        AppRuntime.resumeRestoredSession(context, startService = false)
    }

    /** pop_OUT opens with Full Shield in the profile on the screen. */
    private fun open(running: FocusSession? = null) {
        val state = StateCodec.defaultState()
        val presets = state.presets.map {
            if (it.id == "code") it.copy(blockMode = BlockMode.STRICT_SHIELD, blockApps = listOf(tiktok, instagram)) else it
        }
        LocalStore(context).save(state.copy(presets = presets, runningSession = running))
        AppRuntime.ensureInit(context)
    }

    private fun await(what: String, done: () -> Boolean) {
        val deadline = System.currentTimeMillis() + 5_000
        while (!done() && System.currentTimeMillis() < deadline) {
            shadowOf(Looper.getMainLooper()).idle()
            Thread.sleep(5)
        }
        assertTrue(what, done())
    }

    private fun tick() = runBlocking { AppRuntime.runTick(context) }

    @Test
    fun theShieldIsDownDuringABreakAndComesBackByItselfAfterIt() {
        // Seen on the phone: the blocked apps stayed offline through the whole break.
        launch()
        assertEquals(listOf("$tiktok+$instagram"), orders())

        val tunnel = tunnelUp()

        AppRuntime.takeBreak(5)
        await("on a break") { AppRuntime.session.value.breakUntilElapsedMs > 0L }
        assertDown(tunnel)
        advance(120_000)
        tick()
        assertTrue(orders().isEmpty())

        advance(180_000)
        tick()
        assertEquals(listOf("$tiktok+$instagram"), orders())
        // One order per change, not one per check.
        advance(5_000)
        tick()
        assertTrue(orders().isEmpty())
    }

    @Test
    fun endingTheBreakByHandBringsTheShieldBackAtOnce() {
        launch { FocusEngine.startBreak(it, clock) }
        assertTrue(orders().isEmpty())
        advance(60_000)
        AppRuntime.endBreak()
        await("back") { AppRuntime.session.value.breakUntilElapsedMs == 0L }
        assertEquals(listOf("$tiktok+$instagram"), orders())
    }

    @Test
    fun justTheClockCutsNothing() {
        // Review P1: a session that promised to be just the clock took the locked apps offline.
        allowUsage(AppOpsManager.MODE_IGNORED)
        launch { it.copy(tracking = false) }
        assertTrue(orders().isEmpty())
        advance(5_000)
        tick()
        assertTrue(orders().isEmpty())
    }

    @Test
    fun startingJustTheClockDoesNotAskForTheVpn() {
        allowVpn(AppOpsManager.MODE_IGNORED)
        open()
        val asked = mutableListOf<SensitivePermission?>()
        val screens = object : PhoneScreens {
            override fun usageAccess() = Unit
            override fun overlay() = Unit
            override fun notifications() = Unit
            override fun vpnConsent() = Unit
            override fun picturePicker() = Unit
            override fun policy() = Unit
        }
        val actions = RuntimeActions(context, screens, DisclosureGate { asked += it }) { _, _ -> }

        allowUsage(AppOpsManager.MODE_IGNORED)
        actions.startNow("Essay", 25)
        assertEquals(emptyList<SensitivePermission?>(), asked)

        // With Usage Access it is a Full Shield session, and that one needs it.
        allowUsage(AppOpsManager.MODE_ALLOWED)
        actions.startNow("Essay", 25)
        assertEquals(listOf<SensitivePermission?>(SensitivePermission.VPN), asked)
    }

    @Test
    fun allowOnceGivesOnlyThatAppItsConnectionBack() {
        launch()
        orders()
        AppRuntime.allowOnce(tiktok)
        await("allowed") { AppRuntime.session.value.allowOncePkg == tiktok }
        assertEquals(listOf(instagram), orders())
    }

    @Test
    fun endingTheSessionTakesTheShieldDown() {
        launch()
        orders()
        val tunnel = tunnelUp()
        AppRuntime.stopFocusSession(context)
        await("ended") { !AppRuntime.session.value.active }
        shadowOf(Looper.getMainLooper()).idle()
        assertDown(tunnel)
        assertTrue(orders().isEmpty())
    }

    @Test
    fun takingTheBlockOffClosesTheTunnelEvenWhenAndroidRefusesOrders() {
        // Review P1: stop() sent the service an order and swallowed the refusal Android gives to an
        // app in the background. The network stayed cut while pop_OUT said it was off.
        launch()
        orders()
        val tunnel = tunnelUp()
        val refusing = object : ContextWrapper(context) {
            override fun startService(service: Intent?) = throw IllegalStateException("app is in background")
        }
        AppRuntime.removeNetworkBlock(refusing)
        assertDown(tunnel)
        assertTrue("the session goes on", AppRuntime.session.value.active)
        // The checks of the session don't bring it back against the person's wish.
        advance(5_000)
        tick()
        assertTrue(orders().isEmpty())
    }

    @Test
    fun anOrderThatArrivesAfterTheBlockWasTakenOffCutsNothing() {
        // The order to cut was on its way when the session ended.
        launch()
        val late = generateSequence { app.nextStartedService }.first { it.component?.className == FocusShieldVpnService::class.java.name }
        FocusShieldVpnService.stop()
        val service = Robolectric.buildService(FocusShieldVpnService::class.java, late).create().startCommand(0, 1)
        assertFalse(FocusShieldVpnService.status.value.vpnActive)
        assertTrue(shadowOf(service.get()).isStoppedBySelf)
    }

    @Test
    fun withoutTheUsersConsentTheVpnIsNeverStarted() {
        allowVpn(AppOpsManager.MODE_IGNORED)
        launch()
        assertTrue(orders().isEmpty())
        assertFalse(FocusShieldVpnService.status.value.vpnActive)
    }

    @Test
    fun readingTheConsentNeverAsksAndroidToPrepareTheVpn() {
        // VpnService.prepare() isn't a question: with consent it takes the VPN over at once, so just
        // opening pop_OUT disconnected the user's own VPN. Here prepare() would say the opposite.
        ShadowVpnService.setPrepareResult(Intent("consent"))
        assertTrue(PermissionsHelper.snapshot(context).vpnAllowed)

        ShadowVpnService.setPrepareResult(null)
        allowVpn(AppOpsManager.MODE_IGNORED)
        assertFalse(PermissionsHelper.snapshot(context).vpnAllowed)
    }
}
