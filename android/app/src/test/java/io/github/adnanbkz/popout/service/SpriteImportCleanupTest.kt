package io.github.adnanbkz.popout.service

import android.content.Context
import android.graphics.Bitmap
import android.os.Looper
import androidx.test.core.app.ApplicationProvider
import io.github.adnanbkz.popout.core.SpriteKind
import io.github.adnanbkz.popout.data.StateCodec
import kotlinx.coroutines.Job
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.Shadows.shadowOf
import org.robolectric.annotation.Config
import java.io.File

/** A picked picture becomes a pet's file only if the pet is really added. Checked on the real files. */
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [35])
class SpriteImportCleanupTest {

    private val context = ApplicationProvider.getApplicationContext<Context>()
    private val sheet = Bitmap.createBitmap(1024, 1280, Bitmap.Config.ARGB_8888)

    @Before
    fun freshProcess() = AppRuntime.resetForTest()

    @After
    fun cleanUp() = AppRuntime.resetForTest()

    private fun pictures(): List<String> =
        File(context.filesDir, "custom_pets").listFiles()?.map { it.name }.orEmpty()

    private fun waitUntil(what: String, condition: () -> Boolean, idleMain: Boolean = true) {
        val deadline = System.currentTimeMillis() + 10_000
        while (!condition()) {
            check(System.currentTimeMillis() < deadline) { "timed out waiting for $what" }
            if (idleMain) shadowOf(Looper.getMainLooper()).idle()
            Thread.sleep(5)
        }
    }

    private fun await(job: Job) {
        waitUntil("the import to finish", { job.isCompleted })
        shadowOf(Looper.getMainLooper()).idle()
    }

    @Test
    fun cancellingWhileSavingLeavesNoPictureBehind() {
        // The review's probe: Save, then Cancel during "One moment…" left a 5 MB picture (any
        // photo) on disk with no pet pointing to it, until the app was uninstalled.
        AppRuntime.ensureInit(context)
        AppRuntime.previewSpriteForTest(sheet, SpriteKind.STILL)
        AppRuntime.confirmSpriteImport("My photo")
        assertEquals(SpriteImportState.Saving, AppRuntime.spriteImport.value)
        val job = AppRuntime.spriteImportJobForTest!!

        // Cancel only once the picture is being written (the main thread is held, so the pet
        // can't be added in between).
        waitUntil("the picture to be written", { pictures().isNotEmpty() }, idleMain = false)
        AppRuntime.cancelSpriteImport()
        await(job)

        assertEquals(emptyList<String>(), pictures())
        assertTrue(AppRuntime.state.value.customPets.isEmpty())
    }

    @Test
    fun aSavedPetKeepsItsPicture() {
        AppRuntime.ensureInit(context)
        AppRuntime.previewSpriteForTest(sheet, SpriteKind.SHEET)
        AppRuntime.confirmSpriteImport("Mochi")
        await(AppRuntime.spriteImportJobForTest!!)

        val pet = AppRuntime.state.value.customPets.single()
        assertEquals("Mochi", pet.name)
        assertEquals(listOf(pet.customFileName), pictures())
        // The state file on disk points to it too (read directly: loading would tidy up).
        val stateFile = File(context.filesDir, "popout_state_v1.json")
        waitUntil("the pet to be saved", { stateFile.exists() && StateCodec.decode(stateFile.readText()).customPets.isNotEmpty() })
        assertEquals(pet.customFileName, StateCodec.decode(stateFile.readText()).customPets.single().customFileName)
    }
}
