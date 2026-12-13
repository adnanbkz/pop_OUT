package io.github.adnanbkz.popout.ui

import android.graphics.Bitmap
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.test.onNodeWithContentDescription
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performTextReplacement
import io.github.adnanbkz.popout.core.SpriteKind
import io.github.adnanbkz.popout.model.AppThemeMode
import io.github.adnanbkz.popout.model.Lang
import io.github.adnanbkz.popout.service.SpriteImportState
import io.github.adnanbkz.popout.ui.components.SpriteImportDialog
import io.github.adnanbkz.popout.ui.theme.PopOutTheme
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config

/** The preview shown before a picked picture becomes a pet. */
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [35])
class SpriteImportDialogTest {

    @get:Rule
    val rule = createComposeRule()

    private fun show(state: SpriteImportState, lang: Lang = Lang.EN, onSave: (String) -> Unit = {}, onCancel: () -> Unit = {}) {
        rule.setContent {
            PopOutTheme(themeMode = AppThemeMode.OBSIDIAN, lang = lang) {
                SpriteImportDialog(state = state, defaultName = "Pet 2", onSave = onSave, onCancel = onCancel)
            }
        }
    }

    private val sheet = Bitmap.createBitmap(1024, 1280, Bitmap.Config.ARGB_8888)

    @Test
    fun aSheetIsPreviewedAndSavedWithTheChosenName() {
        var saved: String? = null
        show(SpriteImportState.Preview(sheet, SpriteKind.SHEET), onSave = { saved = it })
        rule.onNodeWithContentDescription("Preview of the new pet").assertExists()
        rule.onNodeWithText("Looks like a 4 × 5 sprite sheet", substring = true).assertExists()
        rule.onNodeWithText("Pet 2").performTextReplacement("Mochi")
        rule.onNodeWithText("Save pet").performClick()
        assertEquals("Mochi", saved)
    }

    @Test
    fun aSinglePictureIsOfferedAsAStillPetInTheAppLanguage() {
        show(SpriteImportState.Preview(sheet, SpriteKind.STILL), lang = Lang.ES)
        rule.onNodeWithText("Usar como mascota quieta").assertExists()
        rule.onNodeWithText("no es una hoja de sprites", substring = true).assertExists()
    }

    @Test
    fun aProblemIsExplainedAndNothingIsSaved() {
        var cancelled = false
        show(SpriteImportState.Failed("sprite_err_memory"), onCancel = { cancelled = true })
        rule.onNodeWithText("too big", substring = true).assertExists()
        rule.onNodeWithText("OK").performClick()
        assertTrue(cancelled)
    }

    @Test
    fun readingThePictureCanBeCancelledButSavingCannot() {
        var cancelled = false
        show(SpriteImportState.Working, onCancel = { cancelled = true })
        rule.onNodeWithText("Cancel").performClick()
        assertTrue(cancelled)
    }

    @Test
    fun whileSavingThereIsNoCancel() {
        // A cancel halfway through the save used to leave the picture on disk with no pet.
        show(SpriteImportState.Saving)
        rule.onNodeWithText("One moment…").assertExists()
        rule.onNodeWithText("Cancel").assertDoesNotExist()
    }
}
