package io.github.adnanbkz.popout.service

import android.app.AppOpsManager
import android.app.Application
import android.content.Context
import android.content.Intent
import android.os.Looper
import android.os.Process
import androidx.test.core.app.ApplicationProvider
import io.github.adnanbkz.popout.core.FocusEngine
import io.github.adnanbkz.popout.core.TimePoint
import io.github.adnanbkz.popout.data.LocalStore
import io.github.adnanbkz.popout.data.StateCodec
import io.github.adnanbkz.popout.model.BlockMode
import io.github.adnanbkz.popout.model.FocusSession
import kotlinx.coroutines.runBlocking
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.Shadows.shadowOf
import org.robolectric.annotation.Config
import org.robolectric.shadows.ShadowVpnService

/**
 * What Full Shield's VPN is told to do while a session runs. The service itself needs a real phone;
 * here the test reads the orders it gets.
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
    }

    @After
    fun cleanUp() {
        AppRuntime.resetForTest()
        ShadowVpnService.setPrepareResult(null)
    }

    private fun allowVpn(mode: Int) = shadowOf(context.getSystemService(AppOpsManager::class.java))
        .setMode("android:activate_vpn", Process.myUid(), context.packageName, mode)

    private fun advance(ms: Long) {
        clock = TimePoint(clock.wallMs + ms, clock.elapsedMs + ms)
    }

    /** The orders the VPN service got since the last look: the apps it takes offline, or "off". */
    private fun orders(): List<String> = generateSequence { app.nextStartedService }
        .filter { it.component?.className == FocusShieldVpnService::class.java.name }
        .map { i: Intent ->
            if (i.action == FocusShieldVpnService.ACTION_STOP) "off"
            else i.getStringArrayListExtra(FocusShieldVpnService.EXTRA_BLOCKED_APPS).orEmpty().joinToString("+")
        }
        .toList()

    /** A Full Shield session that was already running when pop_OUT's process came back. */
    private fun launch(change: (FocusSession) -> FocusSession = { it }) {
        val state = StateCodec.defaultState()
        val presets = state.presets.map {
            if (it.id == "code") it.copy(blockMode = BlockMode.STRICT_SHIELD, blockApps = listOf(tiktok, instagram)) else it
        }
        val session = change(FocusEngine.startSession("Essay", "code", durationMin = 25, now = clock, tracking = false))
        LocalStore(context).save(state.copy(presets = presets, runningSession = session))
        AppRuntime.ensureInit(context)
        AppRuntime.resumeRestoredSession(context, startService = false)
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

        AppRuntime.startBreak5m()
        await("on a break") { AppRuntime.session.value.breakUntilElapsedMs > 0L }
        assertEquals(listOf("off"), orders())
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
        assertEquals(listOf("off"), orders())
        advance(60_000)
        AppRuntime.endBreak()
        assertEquals(listOf("$tiktok+$instagram"), orders())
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
        AppRuntime.stopFocusSession(context)
        await("ended") { !AppRuntime.session.value.active }
        shadowOf(Looper.getMainLooper()).idle()
        assertEquals("off", orders().last())
    }

    @Test
    fun withoutTheUsersConsentTheVpnIsNeverStarted() {
        allowVpn(AppOpsManager.MODE_IGNORED)
        launch()
        assertEquals(listOf("off"), orders())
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
