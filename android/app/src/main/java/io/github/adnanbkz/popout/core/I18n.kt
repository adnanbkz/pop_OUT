package io.github.adnanbkz.popout.core

import io.github.adnanbkz.popout.core.i18n.textsAr
import io.github.adnanbkz.popout.core.i18n.textsEn
import io.github.adnanbkz.popout.core.i18n.textsEs
import io.github.adnanbkz.popout.core.i18n.textsFr
import io.github.adnanbkz.popout.core.i18n.textsZh
import io.github.adnanbkz.popout.model.Lang

/** The words of the app, in its five languages (one file each in core/i18n). */
object I18n {
    private val tables: Map<Lang, Map<String, String>> = mapOf(
        Lang.EN to textsEn,
        Lang.ES to textsEs,
        Lang.FR to textsFr,
        Lang.ZH to textsZh,
        Lang.AR to textsAr
    )

    private val hole = Regex("""\{(\w+)\}""")

    fun t(lang: Lang, key: String): String = tables[lang]?.get(key) ?: textsEn[key] ?: key

    /** Fills the {holes} of a text. The values are never searched for holes themselves. */
    fun t(lang: Lang, key: String, vararg vars: Pair<String, Any>): String {
        val values = vars.toMap()
        return hole.replace(t(lang, key)) { values[it.groupValues[1]]?.toString() ?: it.value }
    }

    fun allKeys(): Set<String> = textsEn.keys

    fun keysFor(lang: Lang): Set<String> = tables[lang]?.keys ?: emptySet()
}
