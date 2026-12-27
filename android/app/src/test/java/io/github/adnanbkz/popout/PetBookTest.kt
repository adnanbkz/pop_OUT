package io.github.adnanbkz.popout

import io.github.adnanbkz.popout.core.pets.Pet
import io.github.adnanbkz.popout.core.pets.PetBook
import io.github.adnanbkz.popout.core.pets.PetGroup
import io.github.adnanbkz.popout.core.pets.PetSearch
import io.github.adnanbkz.popout.model.CustomPet
import io.github.adnanbkz.popout.model.Lang
import java.io.File
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

/** The pets that come with the app, read from the same file as on Windows. */
class PetBookTest {

    private val book = PetBook.parse(File("../../pets/atlas/pets.json").readText())

    @Test
    fun thereAre123AndEachOneIsComplete() {
        assertEquals(123, book.pets.size)
        assertEquals(123, book.pets.map { it.id }.toSet().size)
        assertEquals("mofle", book.first.id)
        assertEquals(listOf("pip", "sack", "kimby", "candy"), book.pets.take(4).map { it.id })
        for (pet in book.pets) {
            assertTrue(pet.id, pet.name.isNotBlank() && pet.voice.isNotBlank())
            assertNotNull(pet.id, pet.signature)
            assertTrue(pet.id, pet.clip(Pet.SIGNATURE) == pet.clips.getValue(pet.signature!!))
            for (lang in Lang.entries) {
                assertTrue("${pet.id} ${lang.code}", pet.species.getValue(lang).isNotBlank() && pet.bio.getValue(lang).isNotBlank())
            }
            for ((name, clip) in pet.clips) {
                assertTrue("${pet.id} $name", clip.row in 0 until pet.sheet.rows && clip.ms.size in 1..pet.sheet.columns && clip.ms.all { it > 0 })
            }
        }
    }

    @Test
    fun theTenPetsOfOlderVersionsAreStillHere() {
        // Their pictures are new, their ids aren't: whoever had one keeps it.
        for (id in listOf("pip", "miso", "kuma", "ollie", "kero", "nori", "boba", "axo", "byte", "bitty")) {
            assertNotNull(id, book.find(id))
        }
        assertNull(book.find("somebody"))
    }

    @Test
    fun everyPetIsInOneGroupBesidesAll() {
        val groups = PetGroup.entries - PetGroup.ALL - PetGroup.MINE
        for (pet in book.pets) assertEquals(pet.id, 1, groups.count { it.has(pet) })
        for (group in groups) assertTrue(group.key, book.pets.any(group::has))
        val brought = Pet.imported(CustomPet("custom_1", "Mochi", "a.png"), "a.png")
        assertEquals(listOf(PetGroup.ALL, PetGroup.MINE), PetGroup.entries.filter { it.has(brought) })
    }

    @Test
    fun theyAreFoundByNameOrByWhatTheyAreWithOrWithoutAccents() {
        fun find(words: String, lang: Lang = Lang.ES, group: PetGroup = PetGroup.ALL) = PetSearch.find(book.pets, group, words, lang)
        assertEquals(book.pets, find("  "))
        assertTrue(find("MOFLE").any { it.id == "mofle" })
        val fox = book.pets.first { pet -> pet.species.getValue(Lang.ES).any { it in "áéíóúñ" } }
        val plain = java.text.Normalizer.normalize(fox.species.getValue(Lang.ES), java.text.Normalizer.Form.NFD).replace(Regex("\\p{Mn}+"), "")
        assertTrue(fox in find(plain))
        assertTrue(find("zzzz").isEmpty())
        assertTrue(find("", group = PetGroup.SEA).all { it.kind == "sea" })
    }
}
