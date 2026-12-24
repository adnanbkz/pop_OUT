package io.github.adnanbkz.popout.data

import android.content.Context
import io.github.adnanbkz.popout.core.pets.PetBook
import io.github.adnanbkz.popout.core.voice.Lines
import io.github.adnanbkz.popout.model.Lang
import java.util.concurrent.ConcurrentHashMap

/** The pets that come with the app and what they all say, read from its files when first needed. */
class PetLibrary(context: Context) {
    private val assets = context.applicationContext.assets
    private val lines = ConcurrentHashMap<Lang, Lines>()

    val book: PetBook by lazy { PetBook.parse(read("${PetBook.FOLDER}/pets.json")) }

    fun linesOf(lang: Lang): Lines = lines.getOrPut(lang) { Lines.parse(read("voices/${lang.code}.json")) }

    /** Reads what the first screen needs, so that it finds it ready. */
    fun warmUp(lang: Lang) {
        book
        linesOf(lang)
    }

    private fun read(path: String): String = assets.open(path).bufferedReader().use { it.readText() }
}
