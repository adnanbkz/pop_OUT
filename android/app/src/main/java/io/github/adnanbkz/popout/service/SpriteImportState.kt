package io.github.adnanbkz.popout.service

import android.graphics.Bitmap
import io.github.adnanbkz.popout.core.SpriteKind

/** Where a custom pet import stands, for the preview dialog. */
sealed interface SpriteImportState {
    /** Reading the picture or saving the pet. */
    data object Working : SpriteImportState

    /** Ready: [sheet] is the 4 × 5 sheet that will be saved. */
    data class Preview(val sheet: Bitmap, val kind: SpriteKind) : SpriteImportState

    /** Something went wrong; [reasonKey] is the I18n key of the explanation. */
    data class Failed(val reasonKey: String) : SpriteImportState

    companion object {
        const val ERR_SAVE = "sprite_err_save"
    }
}
