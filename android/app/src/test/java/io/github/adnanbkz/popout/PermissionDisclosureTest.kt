package io.github.adnanbkz.popout

import io.github.adnanbkz.popout.core.DisclosureGate
import io.github.adnanbkz.popout.core.I18n
import io.github.adnanbkz.popout.core.SensitivePermission
import io.github.adnanbkz.popout.model.Lang
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class PermissionDisclosureTest {

    @Test
    fun theExplanationAppearsBeforeAndroidsPermissionScreenOpens() {
        val shown = mutableListOf<SensitivePermission?>()
        var opened = 0
        val gate = DisclosureGate { shown += it }

        gate.request(SensitivePermission.USAGE_ACCESS) { opened++ }
        // Asking only shows the explanation; the system screen hasn't opened yet.
        assertEquals(listOf<SensitivePermission?>(SensitivePermission.USAGE_ACCESS), shown)
        assertEquals(SensitivePermission.USAGE_ACCESS, gate.showing)
        assertEquals(0, opened)

        // "Continue" hides the explanation, then opens the system screen exactly once.
        gate.confirm()
        assertEquals(1, opened)
        assertNull(gate.showing)
        assertNull(shown.last())
        gate.confirm()
        assertEquals(1, opened)
    }

    @Test
    fun notNowNeverOpensTheSystemScreen() {
        var opened = 0
        val gate = DisclosureGate { }
        for (permission in SensitivePermission.entries) {
            gate.request(permission) { opened++ }
            gate.dismiss()
            assertNull(gate.showing)
        }
        gate.confirm()
        assertEquals(0, opened)
    }

    @Test
    fun aNewRequestReplacesThePendingOne() {
        val opened = mutableListOf<String>()
        val gate = DisclosureGate { }
        gate.request(SensitivePermission.OVERLAY) { opened += "overlay" }
        gate.request(SensitivePermission.VPN) { opened += "vpn" }
        assertEquals(SensitivePermission.VPN, gate.showing)
        gate.confirm()
        assertEquals(listOf("vpn"), opened)
    }

    @Test
    fun everyExplanationIsWrittenInEveryLanguage() {
        for (permission in SensitivePermission.entries) {
            for (key in permission.textKeys) {
                assertTrue("Missing $key", key in I18n.allKeys())
                for (lang in Lang.entries) {
                    assertTrue("Missing $key in ${lang.code}", key in I18n.keysFor(lang))
                }
            }
        }
    }
}
