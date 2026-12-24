package io.github.adnanbkz.popout.core

/** The minutes of a session, as the dial moves them: by fives, or whatever is typed. */
object Dial {
    const val START = 25
    const val LEAST = 1
    const val MOST = 600

    fun more(minutes: Int): Int = (Math.floorDiv(minutes, 5) * 5 + 5).coerceIn(LEAST, MOST)

    fun less(minutes: Int): Int = (Math.floorDiv(minutes - 1, 5) * 5).coerceIn(LEAST, MOST)

    fun tidy(typed: Int?): Int = (typed ?: START).coerceIn(LEAST, MOST)
}
