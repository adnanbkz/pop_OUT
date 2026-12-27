package io.github.adnanbkz.popout.data

import android.content.Context
import android.graphics.Bitmap
import android.graphics.Color
import androidx.test.core.app.ApplicationProvider
import io.github.adnanbkz.popout.core.pets.Pet
import io.github.adnanbkz.popout.model.CustomPet
import io.github.adnanbkz.popout.model.Lang
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertSame
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode
import java.io.File

/** Real decoding (Robolectric native graphics) of the pets that come with the app and of brought ones. */
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [35])
@GraphicsMode(GraphicsMode.Mode.NATIVE)
class PetPicturesTest {

    private val context = ApplicationProvider.getApplicationContext<Context>()
    private val library = PetLibrary(context)

    @After
    fun reset() = PetPictures.clearForTests()

    private fun brought(name: String, width: Int, height: Int, paint: (Bitmap) -> Unit = { it.eraseColor(Color.RED) }): Pet {
        val file = File(context.cacheDir, name)
        val picture = Bitmap.createBitmap(width, height, Bitmap.Config.ARGB_8888).also(paint)
        file.outputStream().use { picture.compress(Bitmap.CompressFormat.PNG, 100, it) }
        return Pet.imported(CustomPet(name, "Mochi", name), file.path)
    }

    @Test
    fun everyPetOfTheAppHasItsPictureWithTheRightSize() {
        // The files come from pets/atlas at build time; a name that changed there must fail here.
        assertEquals(123, library.book.pets.size)
        for (pet in library.book.pets) {
            val picture = PetPictures.load(context, pet.sheet)
            assertNotNull(pet.id, picture)
            // A photo has bigger cells, and is smoothed.
            val cell = library.book.cell * if (pet.sheet.photo) 3 else 1
            assertEquals(pet.id, cell, picture!!.frameWidth)
            assertEquals(pet.id, cell, picture.frameHeight)
            assertEquals(pet.id, !pet.sheet.photo, picture.sharp)
        }
    }

    @Test
    fun aPictureIsDecodedOnceForEveryViewOfThePet() {
        val sheet = library.book.first.sheet
        assertNull(PetPictures.cached(sheet))
        val first = PetPictures.load(context, sheet)
        assertSame(first, PetPictures.load(context, sheet))
        assertSame(first, PetPictures.cached(sheet))
    }

    @Test
    fun missingOrBrokenFilesGiveNoPetInsteadOfACrash() {
        val missing = Pet.imported(CustomPet("a", "A", "nope.png"), File(context.cacheDir, "nope.png").path)
        assertNull(PetPictures.load(context, missing.sheet))
        val file = File(context.cacheDir, "broken.png").apply { writeText("not a picture") }
        assertNull(PetPictures.load(context, Pet.imported(CustomPet("b", "B", "broken.png"), file.path).sheet))
    }

    @Test
    fun aPictureSmallerThanItsGridGivesNoPetInsteadOfACrash() {
        // Review P3: 3 pixels for 4 drawings made frames of 0 pixels, and drawing them crashed.
        assertNull(PetPictures.load(context, brought("tiny.png", 3, 4).sheet))
        assertNotNull(PetPictures.load(context, brought("small.png", 4, 5).sheet))
    }

    @Test
    fun aPixelPetSavedByAnOlderVersionGetsItsSquaresBack() {
        // Version 0.3.0 saved it at 1024 x 1280, eight pixels for each square.
        val pet = brought("old.png", 1024, 1280) { bmp ->
            for (y in 0 until bmp.height) for (x in 0 until bmp.width) {
                bmp.setPixel(x, y, if ((x / 8 + y / 8) % 2 == 0) Color.RED else Color.BLACK)
            }
        }
        val picture = PetPictures.load(context, pet.sheet)!!
        assertTrue(picture.sharp)
        assertEquals(listOf(32, 32), listOf(picture.frameWidth, picture.frameHeight))
    }

    @Test
    fun theVoicesOfTheFiveLanguagesOpen() {
        for (lang in Lang.entries) assertTrue(lang.code, library.linesOf(lang).pool("sunny", "hello").isNotEmpty())
    }
}
