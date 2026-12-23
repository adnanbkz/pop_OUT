package io.github.adnanbkz.popout.ui.today

import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.State
import androidx.compose.runtime.mutableLongStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.compose.LocalLifecycleOwner
import androidx.lifecycle.repeatOnLifecycle
import io.github.adnanbkz.popout.core.SessionClock
import io.github.adnanbkz.popout.model.FocusSession
import io.github.adnanbkz.popout.service.AppRuntime
import java.time.Duration
import java.time.LocalDate
import java.time.LocalDateTime
import kotlinx.coroutines.delay

/**
 * The time for the clock on the screen. It moves once a second, and only while somebody can see the
 * screen and the number changes ([moves]); otherwise nothing runs.
 */
@Composable
fun rememberSessionNow(session: FocusSession, moves: Boolean): State<Long> {
    val now = remember { mutableLongStateOf(AppRuntime.now().elapsedMs) }
    val owner = LocalLifecycleOwner.current
    LaunchedEffect(owner, moves, session.lastTickElapsedMs, session.breakUntilElapsedMs) {
        owner.lifecycle.repeatOnLifecycle(Lifecycle.State.STARTED) {
            now.longValue = AppRuntime.now().elapsedMs
            val anchor = if (session.breakUntilElapsedMs > 0L) session.breakUntilElapsedMs else session.lastTickElapsedMs - session.focusCarryMs
            while (moves) {
                delay(SessionClock.msToNextSecond(anchor, AppRuntime.now().elapsedMs))
                now.longValue = AppRuntime.now().elapsedMs
            }
        }
    }
    return now
}

/** Today's date, right also after midnight with the screen on. */
@Composable
fun rememberToday(): State<LocalDate> {
    val today = remember { mutableStateOf(AppRuntime.today()) }
    val owner = LocalLifecycleOwner.current
    LaunchedEffect(owner) {
        owner.lifecycle.repeatOnLifecycle(Lifecycle.State.STARTED) {
            while (true) {
                today.value = AppRuntime.today()
                // One wait until the day ends, not a check every now and then.
                val now = LocalDateTime.now()
                delay(Duration.between(now, now.toLocalDate().plusDays(1).atStartOfDay()).toMillis() + 1_000L)
            }
        }
    }
    return today
}
