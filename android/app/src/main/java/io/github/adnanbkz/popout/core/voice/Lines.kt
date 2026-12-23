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

/** Picks a line and fills it in. Never the same line twice in a row. */
class LinePicker(private val random: Random = Random.Default) {
    private var last = ""

    fun pick(pool: List<String>, vars: Map<String, Any>): String {
        if (pool.isEmpty()) return ""
        val at = random.nextInt(pool.size)
        val line = if (pool[at] == last) pool[(at + 1) % pool.size] else pool[at]
        last = line
        return hole.replace(line) { vars[it.groupValues[1]]?.toString().orEmpty() }
    }

    private companion object {
        val hole = Regex("""\{(\w+)\}""")
    }
}
