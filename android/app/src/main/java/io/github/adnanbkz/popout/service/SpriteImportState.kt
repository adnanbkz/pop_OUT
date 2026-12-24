package io.github.adnanbkz.popout.service

import android.graphics.Bitmap
import io.github.adnanbkz.popout.core.SpriteKind

/** Where a custom pet import stands, for the preview dialog. */
sealed interface SpriteImportState {
    /** Reading the picked picture; can still be cancelled, nothing is on disk yet. */
    data object Working : SpriteImportState

    /**
     * Writing the pet's picture after "Save". It takes a moment and is not offered as cancellable:
     * a cancel halfway used to leave the picture on disk with no pet pointing to it.
     */
    data object Saving : SpriteImportState

    /** Ready: [sheet] is the 4 × 5 sheet that will be saved. [sharp]: it is pixel art. */
    data class Preview(val sheet: Bitmap, val kind: SpriteKind, val sharp: Boolean = false) : SpriteImportState

    /** Something went wrong; [reasonKey] is the I18n key of the explanation. */
    data class Failed(val reasonKey: String) : SpriteImportState

    companion object {
        const val ERR_SAVE = "importSaveFailed"
    }
}
