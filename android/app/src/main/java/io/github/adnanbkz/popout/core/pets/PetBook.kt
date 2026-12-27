package io.github.adnanbkz.popout.core.pets

import io.github.adnanbkz.popout.model.Lang
import java.text.Normalizer
import org.json.JSONArray
import org.json.JSONObject

/** The kinds of pet the person can look at, in the order of the chips. */
enum class PetGroup(val key: String, private vararg val kinds: String) {
    ALL("petsAll"),
    ANIMALS("petsAnimals", "animal"),
    SEA("petsSea", "sea"),
    GARDEN("petsGarden", "plant", "bug", "weather"),
    MAGIC("petsMagic", "mythic", "dino", "robot"),
    THINGS("petsThings", "object", "food"),
    MINE("petsMine");

    fun has(pet: Pet): Boolean = when (this) {
        ALL -> true
        MINE -> pet.isMine
        else -> pet.kind in kinds
    }
}

/** The pets that come with the app (pets/atlas/pets.json, format 2). */
class PetBook(val pets: List<Pet>, val facesPerRow: Int, val cell: Int) {

    private val byId = pets.associateBy { it.id }

    fun find(id: String): Pet? = byId[id]

    /** Mofle, the pet of anyone who hasn't chosen one. */
    val first: Pet get() = byId[FIRST] ?: pets.first()

    companion object {
        const val FOLDER = "pets"
        private const val FIRST = "mofle"

        fun parse(json: String): PetBook {
            val root = JSONObject(json)
            require(root.getInt("format") == 2) { "pets.json has an unknown format" }
            val columns = root.getInt("columns")
            val shared = clips(root.getJSONObject("clips"))
            val list = root.getJSONArray("pets")
            val pets = (0 until list.length()).map { i ->
                val o = list.getJSONObject(i)
                val id = o.getString("id")
                val photo = o.optBoolean("photo")
                val all = shared + clips(o.getJSONObject("clips"))
                Pet(
                    id = id,
                    name = o.getString("name"),
                    sheet = Sheet(
                        SheetSource.Asset("$FOLDER/$id.${if (photo) "webp" else "png"}"),
                        columns, all.values.maxOf { it.row } + 1, photo
                    ),
                    clips = all,
                    signature = o.optString("signature").ifEmpty { null },
                    kind = o.getString("kind"),
                    voice = o.getString("voice"),
                    species = texts(o.getJSONObject("species")),
                    bio = texts(o.getJSONObject("bio")),
                    face = i
                )
            }
            return PetBook(pets, root.getInt("faces"), root.getInt("cell"))
        }

        private fun clips(o: JSONObject): Map<String, Clip> = o.keys().asSequence().associateWith { name ->
            val c = o.getJSONObject(name)
            Clip(c.getInt("row"), longs(c.getJSONArray("ms")), c.getBoolean("loop"))
        }

        private fun longs(a: JSONArray) = (0 until a.length()).map { a.getLong(it) }

        private fun texts(o: JSONObject): Map<Lang, String> = Lang.entries.associateWith { o.optString(it.code) }
    }
}

/** Finding a pet by its name or by what it is, written with or without accents. */
object PetSearch {

    fun find(pets: List<Pet>, group: PetGroup, words: String, lang: Lang): List<Pet> {
        val wanted = plain(words)
        return pets.filter { pet ->
            group.has(pet) && (wanted.isEmpty() || plain("${pet.name} ${pet.species[lang].orEmpty()}").contains(wanted))
        }
    }

    private val marks = Regex("\\p{Mn}+")

    private fun plain(text: String): String =
        Normalizer.normalize(text, Normalizer.Form.NFD).replace(marks, "").lowercase().trim()
}
