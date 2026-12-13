package io.github.adnanbkz.popout

import java.io.File
import javax.xml.parsers.DocumentBuilderFactory
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test
import org.w3c.dom.Element

/**
 * The status-bar icon and the themed launcher icon are drawn by Android from their shape only.
 * A full-colour picture shows up as a blob, so these files must stay one-colour vectors.
 */
class IconResourcesTest {

    // Unit tests run from the app module folder.
    private val res = File("src/main/res")
    private val androidNs = "http://schemas.android.com/apk/res/android"

    private fun parse(file: File): Element {
        val factory = DocumentBuilderFactory.newInstance().apply { isNamespaceAware = true }
        return factory.newDocumentBuilder().parse(file).documentElement
    }

    private fun fillColors(root: Element): List<String> {
        val paths = root.getElementsByTagName("path")
        return (0 until paths.length).map { (paths.item(it) as Element).getAttributeNS(androidNs, "fillColor") }
    }

    @Test
    fun notificationIconIsAWhiteVectorNotAColourBitmap() {
        // The review found a 48x48 colour PNG here, which rendered as a filled blob.
        assertFalse(File(res, "drawable/ic_stat_pet.png").exists())
        val root = parse(File(res, "drawable/ic_stat_pet.xml"))
        assertEquals("vector", root.tagName)
        val fills = fillColors(root)
        assertTrue(fills.isNotEmpty())
        assertTrue("only white fills: $fills", fills.all { it.uppercase() in setOf("#FFFFFFFF", "#FFFFFF") })
    }

    @Test
    fun adaptiveIconsHaveAThemedMonochromeLayer() {
        for (name in listOf("ic_launcher", "ic_launcher_round")) {
            val root = parse(File(res, "mipmap-anydpi-v26/$name.xml"))
            val mono = root.getElementsByTagName("monochrome")
            assertEquals("$name has a <monochrome> layer", 1, mono.length)
            val drawable = (mono.item(0) as Element).getAttributeNS(androidNs, "drawable")
            assertEquals("@drawable/ic_launcher_monochrome", drawable)
        }
        val layer = parse(File(res, "drawable/ic_launcher_monochrome.xml"))
        assertEquals("vector", layer.tagName)
        assertTrue(fillColors(layer).isNotEmpty())
    }
}
