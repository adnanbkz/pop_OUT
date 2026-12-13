package io.github.adnanbkz.popout

import android.content.ComponentName
import android.content.Context
import android.content.pm.PackageManager
import androidx.test.core.app.ApplicationProvider
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config

/**
 * What the libraries run when pop_OUT starts, read from the merged manifest (the app's own plus
 * every library's), which is the one the app ships with.
 */
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [35])
class StartupInitializersTest {

    private val context = ApplicationProvider.getApplicationContext<Context>()

    private fun startupSteps(): Set<String> {
        val provider = ComponentName(context, "androidx.startup.InitializationProvider")
        val info = context.packageManager.getProviderInfo(provider, PackageManager.GET_META_DATA)
        return info.metaData?.keySet().orEmpty()
    }

    @Test
    fun noEmojiFontIsRequestedAtStartup() {
        // EmojiCompat's start-up step asks the phone's font provider for an emoji font, which
        // that provider may download. Emoji are drawn with the phone's own font instead.
        assertFalse(startupSteps().contains("androidx.emoji2.text.EmojiCompatInitializer"))
    }

    @Test
    fun theOtherStartupStepsStay() {
        val steps = startupSteps()
        assertTrue(steps.toString(), "androidx.lifecycle.ProcessLifecycleInitializer" in steps)
        assertTrue(steps.toString(), "androidx.profileinstaller.ProfileInstallerInitializer" in steps)
    }
}
