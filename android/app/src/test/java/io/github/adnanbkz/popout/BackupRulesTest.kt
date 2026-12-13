package io.github.adnanbkz.popout

import java.io.File
import javax.xml.parsers.DocumentBuilderFactory
import org.junit.Assert.assertEquals
import org.junit.Test
import org.w3c.dom.Element

/**
 * pop_OUT's files (focus history, the running session, imported pet pictures) must never leave the
 * phone. On Android 12+ android:allowBackup="false" only stops the cloud backup; moving to a new
 * phone still copied everything until the data extraction rules excluded it too.
 */
class BackupRulesTest {

    // Unit tests run from the app module folder.
    private val main = File("src/main")
    private val androidNs = "http://schemas.android.com/apk/res/android"

    // Every storage area an app can have, credential- and device-protected.
    private val allDomains = setOf(
        "root", "file", "database", "sharedpref", "external",
        "device_root", "device_file", "device_database", "device_sharedpref"
    )

    private fun parse(file: File): Element {
        val factory = DocumentBuilderFactory.newInstance().apply { isNamespaceAware = true }
        return factory.newDocumentBuilder().parse(file).documentElement
    }

    @Test
    fun theManifestTurnsOffBackupOnOldAndNewAndroid() {
        val app = parse(File(main, "AndroidManifest.xml")).getElementsByTagName("application").item(0) as Element
        assertEquals("false", app.getAttributeNS(androidNs, "allowBackup"))
        assertEquals("@xml/data_extraction_rules", app.getAttributeNS(androidNs, "dataExtractionRules"))
        assertEquals("@xml/backup_rules", app.getAttributeNS(androidNs, "fullBackupContent"))
    }

    private fun excludedEverywhere(section: Element): Set<String> {
        assertEquals("<${section.tagName}> includes nothing", 0, section.getElementsByTagName("include").length)
        val excludes = section.getElementsByTagName("exclude")
        return (0 until excludes.length).map { excludes.item(it) as Element }
            .filter { it.getAttribute("path") == "." }
            .map { it.getAttribute("domain") }
            .toSet()
    }

    @Test
    fun cloudBackupAndDeviceTransferExcludeEverything() {
        val rules = parse(File(main, "res/xml/data_extraction_rules.xml"))
        assertEquals("data-extraction-rules", rules.tagName)
        for (section in listOf("cloud-backup", "device-transfer")) {
            val nodes = rules.getElementsByTagName(section)
            assertEquals("one <$section>", 1, nodes.length)
            assertEquals("<$section> excludes every storage area", allDomains, excludedEverywhere(nodes.item(0) as Element))
        }
    }

    @Test
    fun theOlderBackupRulesExcludeEverythingToo() {
        val rules = parse(File(main, "res/xml/backup_rules.xml"))
        assertEquals("full-backup-content", rules.tagName)
        assertEquals(allDomains, excludedEverywhere(rules))
    }
}
