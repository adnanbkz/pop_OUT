// Only compiled when the JNA on this computer is older than 5.12, which does not have this class.
// The generated file mentions it for Android before 13. On a computer with Java 9 or later it is
// never used, so it only has to exist.
package com.sun.jna.internal

class Cleaner private constructor() {
    interface Cleanable {
        fun clean()
    }

    fun register(value: Any, task: Runnable): Cleanable = error("not used on a computer: $value $task")

    companion object {
        @JvmStatic
        fun getCleaner() = Cleaner()
    }
}
