package io.github.adnanbkz.popout.core.voice

import kotlin.random.Random
import org.json.JSONObject

/**
 * What the pets say in one language (pets/voices, the same files as on Windows): the lines
 * everyone shares ("all") and those of each of the six voices.
 */
class Lines private constructor(private val pools: Map<String, Map<String, List<String>>>) {

    /** The shared pool of that name, or the one of [voice]; sunny speaks for a voice we don't know. */
    fun pool(voice: String, name: String): List<String> =
        pools["all"]?.get(name) ?: (pools[voice] ?: pools["sunny"])?.get(name).orEmpty()

    companion object {
        fun parse(json: String): Lines {
            val root = JSONObject(json)
            return Lines(
                root.keys().asSequence().associateWith { voice ->
                    val pools = root.getJSONObject(voice)
                    pools.keys().asSequence().associateWith { name ->
                        val list = pools.getJSONArray(name)
                        // The font has no narrow space: with one, the sign after it changes font too.
                        (0 until list.length()).map { list.getString(it).replace('\u202F', '\u00A0') }
                    }
                }
            )
        }
    }
}

/** Picks a line and fills it in, each number tied to the word after it. Never the same line twice in a row. */
class LinePicker(private val random: Random = Random.Default) {
    private var last = ""

    fun pick(pool: List<String>, vars: Map<String, Any>): String {
        if (pool.isEmpty()) return ""
        val at = random.nextInt(pool.size)
        val line = if (pool[at] == last) pool[(at + 1) % pool.size] else pool[at]
        last = line
        // Before the names go in: those stay as people wrote them.
        return hole.replace(line.replace(numberThenWord, "\u00A0")) {
            val (name, space) = it.destructured
            val value = vars[name]
            value?.toString().orEmpty() + if (value is Int) space.replace(' ', '\u00A0') else space
        }
    }

    private companion object {
        val numberThenWord = Regex("""(?<=\d) (?=\p{L})""")
        val hole = Regex("""\{(\w+)\}( ?)""")
    }
}
