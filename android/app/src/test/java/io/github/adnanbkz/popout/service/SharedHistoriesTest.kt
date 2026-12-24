package io.github.adnanbkz.popout.service

import android.app.AppOpsManager
import android.app.usage.UsageEvents
import android.app.usage.UsageStatsManager
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.os.Looper
import android.os.Process
import androidx.test.core.app.ApplicationProvider
import io.github.adnanbkz.popout.core.AppCatalog
import io.github.adnanbkz.popout.core.FocusEngine
import io.github.adnanbkz.popout.core.TickEffect
import io.github.adnanbkz.popout.core.TimePoint
import io.github.adnanbkz.popout.core.voice.PetEvent
import io.github.adnanbkz.popout.data.LocalStore
import io.github.adnanbkz.popout.data.StateCodec
import io.github.adnanbkz.popout.model.BlockMode
import io.github.adnanbkz.popout.model.Tone
import java.io.File
import java.time.Instant
import java.time.ZoneId
import java.util.TimeZone
import kotlin.math.abs
import kotlinx.coroutines.runBlocking
import org.json.JSONArray
import org.json.JSONObject
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.ParameterizedRobolectricTestRunner
import org.robolectric.ParameterizedRobolectricTestRunner.Parameters
import org.robolectric.Shadows.shadowOf
import org.robolectric.annotation.Config

/**
 * The short whole sessions that every app lives the same way (rules/cases/histories.json; rules/README.md
 * says how to read them), with this app's real checks: Android's usage events, the window AppRuntime
 * reads, the engine and the words of the pet. The test only moves the clock and opens apps.
 */
@RunWith(ParameterizedRobolectricTestRunner::class)
@Config(sdk = [35])
class SharedHistoriesTest(private val name: String) {

    private val context = ApplicationProvider.getApplicationContext<Context>()
    private val usage = shadowOf(context.getSystemService(UsageStatsManager::class.java))
    private val zoneBefore = TimeZone.getDefault()

    private val apps = mapOf(
        "work" to "com.github.android",
        "distracts" to "com.discord",
        "neither" to "com.google.android.apps.photos",
        "neutral" to "com.google.android.apps.nexuslauncher"
    )

    /** Says: the second and how. Focus: the seconds of each day. Goal: the second. */
    private data class Lived(val says: List<Pair<Int, String>>, val focus: Map<String, Int>, val goal: Int?)

    private var start = 0L
    private var second = 0
    /** When the session service looks again; it sleeps until then, whatever is opened meanwhile. */
    private var nextLook = 0
    private val says = mutableListOf<Pair<Int, String>>()
    private var goal: Int? = null

    @Before
    fun setUp() {
        AppRuntime.resetForTest()
        shadowOf(context.getSystemService(AppOpsManager::class.java)).setMode(
            AppOpsManager.OPSTR_GET_USAGE_STATS, Process.myUid(), context.packageName, AppOpsManager.MODE_ALLOWED
        )
        // An app without an icon to open it with is not a place to get lost in.
        for (app in listOf("work", "distracts", "neither").map(apps::getValue)) {
            val door = ComponentName(app, "$app.Main")
            shadowOf(context.packageManager).apply {
                addActivityIfNotPresent(door)
                addIntentFilterForActivity(door, IntentFilter(Intent.ACTION_MAIN).apply { addCategory(Intent.CATEGORY_LAUNCHER) })
            }
        }
    }

    @After
    fun cleanUp() {
        TimeZone.setDefault(zoneBefore)
        AppRuntime.resetForTest()
    }

    private fun session() = AppRuntime.session.value

    private fun startSession(history: JSONObject, shared: JSONObject) {
        val chosen = history.getJSONObject("settings")
        fun setting(key: String) = if (chosen.has(key)) chosen.get(key) else shared.getJSONObject("settings").get(key)
        TimeZone.setDefault(TimeZone.getTimeZone(history.getString("zone")))
        start = history.getLong("start")
        AppRuntime.clock = { TimePoint(start + second * 1_000L, 50_000_000L + second * 1_000L) }
        AppRuntime.today = { Instant.ofEpochMilli(AppRuntime.now().wallMs).atZone(ZoneId.systemDefault()).toLocalDate() }

        val profile = AppCatalog.newPreset("p", "P").copy(
            allowApps = listOf(apps.getValue("work")),
            distractApps = listOf(apps.getValue("distracts")),
            blockMode = BlockMode.GENTLE
        )
        LocalStore(context).save(StateCodec.defaultState().copy(presets = listOf(profile), activePresetId = profile.id))
        AppRuntime.ensureInit(context)
        AppRuntime.updateSettings {
            it.copy(
                tone = Tone.fromId(setting("tone") as String),
                graceSec = setting("graceSeconds") as Int,
                repeatSec = setting("nudgeRepeatSeconds") as Int,
                idlePauseSec = setting("idleMinutes") as Int * 60
            )
        }
        AppRuntime.startFocusSession(context, history.getString("name"), history.getInt("goalMin"))
        assertTrue("it sees the apps", session().tracking)
    }

    /** One look of the session service, and how long it sleeps after it. */
    private fun look() {
        val result = runBlocking { AppRuntime.runTick(context) } ?: return
        for (effect in result.effects) {
            if (effect is TickEffect.SessionCompleted) goal = second
            if (effect is TickEffect.Say && effect.event is PetEvent.Astray) {
                says += second to if (AppRuntime.messageFor(effect)?.clip == "curious") "asks" else "tells"
            }
        }
        val sleepMs = FocusEngine.nextWakeDelayMs(
            session(), AppRuntime.sessionPreset(), AppRuntime.state.value.settings, AppRuntime.now().elapsedMs
        )
        assertEquals("whole seconds", 0L, sleepMs % 1_000)
        nextLook = second + (sleepMs / 1_000).toInt()
    }

    /** A look of the same second goes before what happens then. */
    private fun until(at: Int) {
        while (session().active && nextLook <= at) {
            second = nextLook
            look()
        }
        second = at
    }

    private fun await(what: String, done: () -> Boolean) {
        val deadline = System.currentTimeMillis() + 5_000
        while (!done() && System.currentTimeMillis() < deadline) {
            shadowOf(Looper.getMainLooper()).idle()
            Thread.sleep(2)
        }
        assertTrue(what, done())
    }

    private fun live(history: JSONObject, shared: JSONObject): Lived {
        startSession(history, shared)
        look()
        val moments = history.getJSONArray("moments")
        val end = history.getInt("end")
        var screenOn = true
        for (i in 0 until moments.length()) {
            val moment = moments.getJSONArray(i)
            until(moment.getInt(0))
            if (!session().active) break
            when (val what = moment.getString(1)) {
                "break" -> {
                    AppRuntime.takeBreak(moment.getInt(2))
                    await("on a break") { session().breakUntilElapsedMs > 0L }
                }
                "nobody" -> {
                    // Nobody touches the phone, and its screen goes off by itself after a while.
                    val dark = second + SCREEN_OFF_SEC
                    if (dark < (moments.optJSONArray(i + 1)?.getInt(0) ?: end)) {
                        until(dark)
                        if (!session().active) break // the goal, with nobody there
                        AppRuntime.bankBeforeScreenOff(context)
                        await("counted up to here") { session().lastTickElapsedMs == AppRuntime.now().elapsedMs }
                        screenOn = false
                        nextLook = Int.MAX_VALUE
                    }
                }
                else -> {
                    @Suppress("DEPRECATION")
                    usage.addEvent(apps.getValue(what), AppRuntime.now().wallMs, UsageEvents.Event.MOVE_TO_FOREGROUND)
                    if (!screenOn) {
                        AppRuntime.resumeAfterScreenOn()
                        look()
                        screenOn = true
                    }
                }
            }
        }
        until(end)
        look()
        return Lived(says, session().focusedByDay, goal)
    }

    private fun wanted(want: JSONObject): Lived {
        val focus = want.getJSONObject("focus")
        return Lived(
            want.getJSONArray("says").let { list -> (0 until list.length()).map { list.getJSONArray(it) } }
                .map { it.getInt(0) to it.getString(1) },
            focus.keys().asSequence().associateWith(focus::getInt),
            if (want.isNull("goal")) null else want.getInt("goal")
        )
    }

    @Test
    fun itIsLivedAsInTheOtherApps() {
        val history = histories().single { it.getString("name") == name }
        val want = PHONE_ANSWERS[name] ?: wanted(history.getJSONObject("want"))
        val got = live(history, file().getJSONObject("shared"))
        val limit = PHONE_LIMITS[name] ?: Limit()
        fun near(got: Int, want: Int?, room: Int) = if (want != null && got - want in 0..room) want else got
        val seen = Lived(
            got.says.mapIndexed { i, (at, how) -> near(at, want.says.getOrNull(i)?.first, limit.late) to how },
            got.focus.mapValues { (day, seconds) -> near(seconds, want.focus[day], limit.more) },
            got.goal?.let { near(it, want.goal, limit.late) }
        )
        assertEquals("lived: $got", want, seen)
    }

    /** How many seconds [late] the phone may be, and how many [more] of focus it may count. */
    private class Limit(val late: Int = 0, val more: Int = 0)

    companion object {
        /** After how long this phone turns its screen off: a setting of Android, which the app doesn't decide. */
        private const val SCREEN_OFF_SEC = 300

        /** Where a phone can't be as fine as a computer. Everywhere else the answer is that and no other. */
        private val PHONE_LIMITS = mapOf(
            // Android doesn't say when another app comes to the front. Off the task pop_OUT looks every
            // 5 seconds, and here it has just looked when the app that is already late is opened.
            "forty seconds on neither list, and then something that distracts: it is already late" to Limit(late = 5),
            // Android doesn't say how long nobody has touched the phone: that is known when its screen goes
            // off, here after five minutes, and those minutes are already counted.
            "somebody leaves the work open and goes away" to Limit(more = 300)
        )

        /**
         * What it lives instead when a session is so short that the other apps give somebody up for gone
         * before this screen goes off. The app has no rule for that: it would need to know that nobody
         * touches the phone.
         */
        private val PHONE_ANSWERS = mapOf(
            // One reminder more, to an empty room.
            "a detour left open in a short session" to
                Lived(listOf(30 to "tells", 150 to "tells", 270 to "tells", 430 to "tells"), emptyMap(), null),
            // And here it does reach its goal alone.
            "a short session does not reach its goal with nobody there" to
                Lived(emptyList(), mapOf("2026-12-23" to 300), 300)
        )

        private fun file() = JSONObject(File("../../rules/cases/histories.json").readText())

        private fun histories(): List<JSONObject> {
            val all: JSONArray = file().getJSONArray("histories")
            return (0 until all.length()).map(all::getJSONObject)
        }

        @JvmStatic
        @Parameters(name = "{0}")
        fun names(): List<Array<Any>> {
            val names = histories().map { it.getString("name") }
            check(names.containsAll(PHONE_LIMITS.keys + PHONE_ANSWERS.keys)) { "a limit for a history that is gone" }
            return names.map { arrayOf(it) }
        }
    }
}
