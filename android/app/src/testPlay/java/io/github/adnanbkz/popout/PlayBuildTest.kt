package io.github.adnanbkz.popout

import android.content.Context
import android.content.pm.PackageManager
import androidx.test.core.app.ApplicationProvider
import io.github.adnanbkz.popout.core.AppCatalog
import io.github.adnanbkz.popout.model.BlockMode
import io.github.adnanbkz.popout.service.PermissionsHelper
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config

/** Google Play's build has no network block: no VPN service, and no profile that asks for one. */
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [35])
class PlayBuildTest {

    private val context = ApplicationProvider.getApplicationContext<Context>()

    @Test
    fun itHasNoVpnService() {
        val services = context.packageManager
            .getPackageInfo(context.packageName, PackageManager.GET_SERVICES)
            .services.orEmpty()
        assertTrue("services found", services.any { it.name.endsWith("FocusSessionService") })
        assertEquals(emptyList<String>(), services.filter { it.permission == "android.permission.BIND_VPN_SERVICE" }.map { it.name })
        assertFalse(PermissionsHelper.hasVpnConsent(context))
        assertNull(PermissionsHelper.takeOverVpn(context))
    }

    @Test
    fun noProfileCutsTheNetwork() {
        assertFalse(BlockMode.STRICT_SHIELD in BlockMode.available)
        assertTrue(AppCatalog.defaultPresets().none { it.blockMode == BlockMode.STRICT_SHIELD })
        // One kept by a build that had it brings the person back instead.
        assertEquals(BlockMode.SOFT_APP, BlockMode.fromId("strict_shield"))
    }
}
