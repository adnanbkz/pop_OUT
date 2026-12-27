package io.github.adnanbkz.popout.core.pets

import io.github.adnanbkz.popout.model.CustomPet
import io.github.adnanbkz.popout.model.Lang
import kotlin.math.roundToLong

/** One movement: a row of the pet's picture, and how long each drawing stays. */
data class Clip(val row: Int, val ms: List<Long>, val loop: Boolean)

/** Where a pet's picture is and how it is divided. */
data class Sheet(
    val source: SheetSource,
    val columns: Int,
    val rows: Int,
    /** A photograph and not pixel art: it is smoothed when it changes size. */
    val photo: Boolean = false
)

sealed interface SheetSource {
    data class Asset(val path: String) : SheetSource
    data class File(val path: String) : SheetSource
}

data class Pet(
    val id: String,
    val name: String,
    val sheet: Sheet,
    val clips: Map<String, Clip>,
    /** The clip only this pet has. */
    val signature: String? = null,
    val kind: String = "",
    val voice: String = "sunny",
    val species: Map<Lang, String> = emptyMap(),
    val bio: Map<Lang, String> = emptyMap(),
    /** Its place in the picture with all the faces; -1 for a pet the person brought. */
    val face: Int = -1
) {
    val isMine: Boolean get() = face < 0

    /**
     * The clip to show for [name]. A pet without it does something close (an imported one only
     * knows five moods), so every pet can be asked for anything.
     */
    fun clip(name: String): Clip {
        val own = if (name == SIGNATURE) signature ?: "celebrate" else name
        return clips[own] ?: clips[STAND_IN[own] ?: "idle"] ?: clips.getValue("idle")
    }

    companion object {
        const val SIGNATURE = "signature"

        private val STAND_IN: Map<String, String> =
            listOf("wave", "pat", "eat", "cheer", "curious", "stretch", "land", "bye", "walk", "run").associateWith { "happy" } +
                listOf("tap", "point", "peek", "look", "drag").associateWith { "alert" } +
                mapOf("upset" to "annoyed", "celebrate" to "celebrate")

        private const val IMPORTED_COLUMNS = 4
        private val IMPORTED_ROWS = listOf("idle", "happy", "alert", "annoyed", "celebrate")
        private val IMPORTED_MS = List(IMPORTED_COLUMNS) { (1000.0 / 6).roundToLong() }

        /** A pet the person brought: four drawings for each of five moods. */
        fun imported(pet: CustomPet, path: String): Pet = Pet(
            id = pet.id,
            name = pet.name,
            sheet = Sheet(SheetSource.File(path), IMPORTED_COLUMNS, IMPORTED_ROWS.size),
            clips = IMPORTED_ROWS.withIndex().associate { (row, mood) -> mood to Clip(row, IMPORTED_MS, loop = true) }
        )
    }
}
