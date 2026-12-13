package io.github.adnanbkz.popout.service

import android.content.Context
import androidx.test.core.app.ApplicationProvider
import io.github.adnanbkz.popout.core.FocusEngine
import io.github.adnanbkz.popout.data.LocalStore
import io.github.adnanbkz.popout.data.StateCodec
import io.github.adnanbkz.popout.model.Lang
import io.github.adnanbkz.popout.model.PersistedState
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config

/** What pop_OUT does when its process starts again in the middle of a session. */
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [35])
class AppStartupTest {

    private val context = ApplicationProvider.getApplicationContext<Context>()

    @Before
    fun freshProcess() = AppRuntime.resetForTest()

    @After
    fun cleanUp() = AppRuntime.resetForTest()

    @Test
    fun aLanguageChangeAtStartupKeepsTheRunningSessionOnDisk() {
        // The review's case: the phone's language changed while the app was dead mid-session.
        // Startup saved the new language before putting the session back, so that save wrote
        // "no running session" and a second process death lost it.
        val store = LocalStore(context)
        val running = FocusEngine.startSession("Essay", "code", durationMin = 25, now = AppRuntime.now(), tracking = false)
        val saved = StateCodec.defaultState().let {
            it.copy(settings = it.settings.copy(lang = Lang.FR, langAuto = true, langSystemTag = ""), runningSession = running)
        }
        store.save(saved)

        AppRuntime.ensureInit(context)

        val onDisk = awaitDisk(store) { it.settings.lang != Lang.FR }
        assertEquals("Essay", onDisk.runningSession?.task)
        assertTrue(AppRuntime.session.value.active)
    }

    /** Saves go to a background thread; wait (briefly) until one has landed. */
    private fun awaitDisk(store: LocalStore, until: (PersistedState) -> Boolean): PersistedState {
        val deadline = System.currentTimeMillis() + 5_000
        while (true) {
            val state = store.load()
            if (until(state)) return state
            check(System.currentTimeMillis() < deadline) { "nothing was saved" }
            Thread.sleep(10)
        }
    }
}
