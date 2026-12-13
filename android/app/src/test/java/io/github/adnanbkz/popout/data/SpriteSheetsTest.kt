package io.github.adnanbkz.popout.data

import android.content.Context
import androidx.test.core.app.ApplicationProvider
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertSame
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode
import java.io.File

/** Real decoding (Robolectric native graphics) of the bundled sheets through the shared cache. */
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [35])
@GraphicsMode(GraphicsMode.Mode.NATIVE)
class SpriteSheetsTest {

    private val context = ApplicationProvider.getApplicationContext<Context>()

    @After
    fun reset() = SpriteSheets.clearForTests()

    @Test
    fun aSmallPetGetsAHalfSizeSheetSharedByEveryView() {
        assertNull(SpriteSheets.cached(SpriteSource.DEFAULT, 100))
        val first = SpriteSheets.load(context, SpriteSource.DEFAULT, framePx = 100)
        assertNotNull(first)
        assertEquals(512, first!!.width)
        assertEquals(640, first.height)
        // A second view of the same pet (or the overlay) reuses it instead of decoding again.
        assertSame(first, SpriteSheets.load(context, SpriteSource.DEFAULT, framePx = 110))
        assertSame(first, SpriteSheets.cached(SpriteSource.DEFAULT, 100))
    }

    @Test
    fun aBigPetGetsTheFullSheet() {
        val big = SpriteSheets.load(context, SpriteSource.DEFAULT, framePx = 372)
        assertEquals(1024, big!!.width)
    }

    @Test
    fun missingOrBrokenFilesGiveNoPetInsteadOfACrash() {
        val missing = File(context.cacheDir, "nope.png")
        assertNull(SpriteSheets.load(context, SpriteSource(null, missing), 100))
        val broken = File(context.cacheDir, "broken.png").apply { writeText("not a picture") }
        assertNull(SpriteSheets.load(context, SpriteSource(null, broken), 100))
        assertEquals(emptyList<String>(), SpriteSheets.cachedKeys())
    }
}
