package io.github.adnanbkz.popout.service

import android.content.Context
import android.graphics.Bitmap
import android.net.Uri
import io.github.adnanbkz.popout.core.SpriteKind
import io.github.adnanbkz.popout.data.LocalStore
import io.github.adnanbkz.popout.data.SpriteImporter
import io.github.adnanbkz.popout.data.SpritePreparation
import io.github.adnanbkz.popout.model.CustomPet
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.NonCancellable
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext

/** A picture on its way to becoming a pet: it is read, shown, and only saved if the person says so. */
internal class SpriteImports(private val scope: CoroutineScope) {

    private val _state = MutableStateFlow<SpriteImportState?>(null)
    val state: StateFlow<SpriteImportState?> = _state.asStateFlow()

    var job: Job? = null
        private set

    fun begin(context: Context, uri: Uri) {
        val resolver = context.applicationContext.contentResolver
        job?.cancel()
        _state.value = SpriteImportState.Working
        job = scope.launch {
            val prepared = withContext(Dispatchers.IO) {
                SpriteImporter.prepare(open = { resolver.openInputStream(uri) })
            }
            _state.value = when (prepared) {
                is SpritePreparation.Ready -> SpriteImportState.Preview(prepared.sheet, prepared.kind, prepared.sharp)
                is SpritePreparation.Failed -> SpriteImportState.Failed(prepared.reasonKey)
            }
        }
    }

    /** Saves the picture on show as [name]; [added] gets the new pet once it is on the disk. */
    fun confirm(store: LocalStore, name: String, added: (CustomPet) -> Unit) {
        val preview = _state.value as? SpriteImportState.Preview ?: return
        // The dialog offers no Cancel while saving (see SpriteImportState.Saving).
        _state.value = SpriteImportState.Saving
        job = scope.launch {
            var written: CustomPet? = null
            try {
                withContext(Dispatchers.IO) { written = store.saveCustomSprite(preview.sheet, name) }
            } catch (e: CancellationException) {
                // Cancelled anyway (for example by a new import). The write can't stop halfway, so
                // it has finished by now; no pet will point to that picture, so it must not stay.
                written?.let { pet ->
                    withContext(NonCancellable + Dispatchers.IO) { store.deleteCustomSprite(pet.fileName) }
                }
                throw e
            }
            val pet = written
            if (pet == null) {
                _state.value = SpriteImportState.Failed(SpriteImportState.ERR_SAVE)
            } else {
                added(pet)
                _state.value = null
            }
        }
    }

    fun cancel() {
        job?.cancel()
        job = null
        _state.value = null
    }

    /** Tests only: show the preview of [sheet], as if a picked picture had just been read. */
    fun previewForTest(sheet: Bitmap, kind: SpriteKind) {
        _state.value = SpriteImportState.Preview(sheet, kind)
    }
}
