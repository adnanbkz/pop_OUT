package io.github.adnanbkz.popout.ui

import android.graphics.Bitmap
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.test.onNodeWithContentDescription
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performTextReplacement
import io.github.adnanbkz.popout.core.I18n
import io.github.adnanbkz.popout.core.SpriteKind
import io.github.adnanbkz.popout.data.SpriteImporter
import io.github.adnanbkz.popout.model.AppThemeMode
import io.github.adnanbkz.popout.model.Lang
import io.github.adnanbkz.popout.service.SpriteImportState
import io.github.adnanbkz.popout.ui.kit.RetroTheme
import io.github.adnanbkz.popout.ui.pets.ImportDialog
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
            RetroTheme(AppThemeMode.OBSIDIAN, lang) {
                ImportDialog(state = state, defaultName = "Pet 2", onSave = onSave, onCancel = onCancel)
            }
        }
    }

    private val sheet = Bitmap.createBitmap(1024, 1280, Bitmap.Config.ARGB_8888)

    @Test
    fun aSheetIsPreviewedAndSavedWithTheChosenName() {
        var saved: String? = null
        show(SpriteImportState.Preview(sheet, SpriteKind.SHEET), onSave = { saved = it })
        rule.onNodeWithContentDescription("Your new pet").assertExists()
        rule.onNodeWithText("so it will move", substring = true).assertExists()
        rule.onNodeWithText("Pet 2").performTextReplacement("Mochi")
        rule.onNodeWithText("Bring it").performClick()
        assertEquals("Mochi", saved)
    }

    @Test
    fun aSinglePictureIsOfferedAsAStillPetInTheAppLanguage() {
        show(SpriteImportState.Preview(sheet, SpriteKind.STILL), lang = Lang.ES)
        rule.onNodeWithText(I18n.t(Lang.ES, "importStill")).assertExists()
        rule.onNodeWithText(I18n.t(Lang.ES, "bringIt")).assertExists()
    }

    @Test
    fun aProblemIsExplainedAndNothingIsSaved() {
        var cancelled = false
        show(SpriteImportState.Failed(SpriteImporter.ERR_MEMORY), onCancel = { cancelled = true })
        rule.onNodeWithText("too big", substring = true).assertExists()
        rule.onNodeWithText("Close").performClick()
        assertTrue(cancelled)
    }

    @Test
    fun readingThePictureCanBeCancelledButSavingCannot() {
        var cancelled = false
        show(SpriteImportState.Working, onCancel = { cancelled = true })
        rule.onNodeWithText("Close").performClick()
        assertTrue(cancelled)
    }

    @Test
    fun whileSavingThereIsNoCancel() {
        // A cancel halfway through the save used to leave the picture on disk with no pet.
        show(SpriteImportState.Saving)
        rule.onNodeWithText("One moment…").assertExists()
        rule.onNodeWithText("Close").assertDoesNotExist()
    }
}
