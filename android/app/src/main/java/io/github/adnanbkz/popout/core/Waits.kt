package io.github.adnanbkz.popout.core

/** The waits before and between reminders, in steps that feel different from each other. */
object Waits {
    val GRACE = listOf(3, 5, 8, 10, 15, 20, 30, 45, 60)
    val REPEAT = listOf(15, 30, 45, 60, 90, 120, 180, 300)

    /** The next one down; null at the shortest. A value from an older version may be between two. */
    fun less(steps: List<Int>, seconds: Int): Int? = steps.lastOrNull { it < seconds }

    fun more(steps: List<Int>, seconds: Int): Int? = steps.firstOrNull { it > seconds }
}
