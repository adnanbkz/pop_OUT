package io.github.adnanbkz.popout

import android.content.Context
import android.content.pm.PackageManager
import androidx.test.core.app.ApplicationProvider
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import java.io.File

/**
 * pop_OUT promises that nothing leaves the phone. These tests fail if the app gains a permission or
 * if its code starts using the network, so either has to be a deliberate, reviewed change (and a
 * change to docs/PRIVACY.md).
 */
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [35])
class PrivacyGuardTest {

    // Unit tests run from the app module folder.
    private val sources = File("src/main/java").walkTopDown().filter { it.extension == "kt" || it.extension == "java" }.toList()

    @Test
    fun theAppAsksForExactlyThesePermissions() {
        // Read from the installed app, so it is the merged manifest: a library that brings a
        // permission along fails here too.
        val context = ApplicationProvider.getApplicationContext<Context>()
        val info = context.packageManager.getPackageInfo(context.packageName, PackageManager.GET_PERMISSIONS)
        val asked = info.requestedPermissions.orEmpty().toSet()
        assertEquals(
            setOf(
                "android.permission.SYSTEM_ALERT_WINDOW",
                "android.permission.PACKAGE_USAGE_STATS",
                "android.permission.FOREGROUND_SERVICE",
                "android.permission.FOREGROUND_SERVICE_SPECIAL_USE",
                "android.permission.POST_NOTIFICATIONS",
                "android.permission.VIBRATE",
                // Added by androidx.core: private to pop_OUT, it only protects its own receivers.
                "io.github.adnanbkz.popout.DYNAMIC_RECEIVER_NOT_EXPORTED_PERMISSION"
            ),
            asked
        )
        // Implied by the list above, but these two are the promise itself.
        assertTrue("android.permission.INTERNET" !in asked)
        assertTrue("android.permission.ACCESS_NETWORK_STATE" !in asked)
    }

    @Test
    fun theCodeUsesNoNetworkClasses() {
        assertTrue("sources found", sources.size > 20)
        val network = Regex(
            """\b(java\.net\.\w+|javax\.net\b|java\.nio\.channels\.\w*Socket\w*|android\.net\.http\b|android\.webkit\b""" +
                """|okhttp3?|retrofit2?|io\.ktor|org\.apache\.http|com\.android\.volley|org\.chromium\.net""" +
                """|com\.google\.firebase|com\.google\.android\.gms""" +
                """|HttpURLConnection|HttpsURLConnection|URLConnection|DatagramSocket|ServerSocket|SSLSocket|SocketChannel""" +
                """|WebView|DownloadManager|ConnectivityManager|NetworkRequest)\b"""
        )
        // Only to turn a typed address like "2001:db8::/32" into bytes for Full Shield. A name would
        // need a lookup, so ShieldValidator refuses anything that isn't already a number.
        val allowed = setOf("ShieldValidator.kt: java.net.Inet6Address", "ShieldValidator.kt: java.net.InetAddress")
        val found = sources.flatMap { file ->
            network.findAll(file.readText()).map { "${file.name}: ${it.value}" }
        }.toSet()
        assertEquals(allowed, found)
    }

    @Test
    fun onlyOnePlaceTakesTheVpnOver() {
        // VpnService.prepare() can disconnect the user's own VPN, so it has one home, where its
        // comment says when it may be called (see NetworkShieldTest).
        val callers = sources.filter { Regex("""VpnService\.prepare\(""").containsMatchIn(it.readText()) }.map { it.name }
        assertEquals(listOf("PermissionsHelper.kt"), callers)
    }
}
