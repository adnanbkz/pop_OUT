// Runs on a computer against the library built for it: node crates/popout-ffi/build.mjs --test
// The rules have their own tests in Rust. This checks that Kotlin reaches them and that nothing
// changes on the way: accents, nulls, long lists, errors and several threads.
import io.github.adnanbkz.popout.rules.ActiveWindow
import io.github.adnanbkz.popout.rules.BlockMode
import io.github.adnanbkz.popout.rules.BrainEvent
import io.github.adnanbkz.popout.rules.ClockChange
import io.github.adnanbkz.popout.rules.DailyStat
import io.github.adnanbkz.popout.rules.FinishAnswer
import io.github.adnanbkz.popout.rules.Preset
import io.github.adnanbkz.popout.rules.Reason
import io.github.adnanbkz.popout.rules.RuleSettings
import io.github.adnanbkz.popout.rules.Rules
import io.github.adnanbkz.popout.rules.RulesException
import io.github.adnanbkz.popout.rules.Session
import io.github.adnanbkz.popout.rules.Status
import io.github.adnanbkz.popout.rules.Tone
import io.github.adnanbkz.popout.rules.Verdict
import io.github.adnanbkz.popout.rules.WindowEvaluation
import java.time.Duration
import java.time.Instant
import java.time.ZoneId
import java.time.ZonedDateTime
import kotlin.concurrent.thread

/** How the clock of [zone] runs around [now]. The same function as in the README. */
fun clockAround(now: Instant, zone: ZoneId): List<ClockChange> {
    val start = now.minus(Duration.ofDays(3))
    val end = now.plus(Duration.ofDays(3))
    val minutes = { at: Instant -> zone.rules.getOffset(at).totalSeconds / 60 }
    val changes = generateSequence(zone.rules.nextTransition(start)) { zone.rules.nextTransition(it.instant) }
        .takeWhile { it.instant < end }
        .map { ClockChange(it.instant.toEpochMilli(), minutes(it.instant)) }
    return listOf(ClockChange(start.toEpochMilli(), minutes(start))) + changes
}

var checks = 0

fun <T> same(got: T, expected: T) {
    checks++
    check(got == expected) { "expected $expected\n     got $got" }
}

val preset = Preset(
    id = "estudio", name = "Estudio ✍️", emoji = "📚", apps = listOf("com.notas.app"),
    browserKeywords = emptyList(), blockedKeywords = listOf("com.video.app"), blockedIps = null,
    allowUnknownBrowsers = false, allowUnknownApps = null
)
val settings = RuleSettings(listOf(preset), 8, 60, 2.0, BlockMode.SHIELD, Tone.NORMAL)

fun app(pkg: String, name: String, idle: Long = 0) = ActiveWindow(pkg, name, false, idle)

fun verdict(verdict: Verdict, name: String, reason: Reason) =
    WindowEvaluation(verdict, name, name, reason == Reason.BLOCKED, reason)

fun main() {
    val madrid = ZoneId.of("Europe/Madrid")
    // The night the clock goes back in Madrid: 25 October 2026 has 25 hours.
    val start = ZonedDateTime.of(2026, 10, 24, 23, 50, 0, 0, madrid).toInstant()
    val t = start.toEpochMilli()
    val rules = Rules(clockAround(start, madrid))

    same(rules.localDateKey(t), "2026-10-24")
    same(rules.localDateKey(t + 25 * 3_600_000), "2026-10-25")
    same(rules.localDateKey(t + 25 * 3_600_000 + 600_000), "2026-10-26")

    // A session that Android watches by package name.
    var session = rules.createSession(preset, "Leer 三 páginas 😀", 25, t, null)
    val notes = verdict(Verdict.FOCUS, "Notas", Reason.ALLOWED)
    val video = verdict(Verdict.DISTRACTED, "Vídeo", Reason.BLOCKED)
    session = rules.evaluateTickWithVerdict(session, settings, app("com.notas.app", "Notas"), notes, t).session
    session = rules.evaluateTickWithVerdict(session, settings, app("com.video.app", "Vídeo"), video, t + 60_000).session
    same(session.status, Status.DISTRACTED)
    same(session.focusedMs, 60_000)
    same(session.task, "Leer 三 páginas 😀")
    same(session.distractions.map { it.name to it.count }, listOf("Vídeo" to 1L))
    val wait = rules.nextDeadline(session, settings, app("com.video.app", "Vídeo"), t + 60_000)
    same(wait?.delayMs, 8_000)
    val nudge = rules.evaluateTickWithVerdict(session, settings, app("com.video.app", "Vídeo"), video, t + 68_000)
    val said = nudge.events.single() as BrainEvent.Distracted
    same(listOf(said.target, said.task, said.soft), listOf("Vídeo", "Leer 三 páginas 😀", false))

    // Saved, and back after the app was closed for ten seconds.
    val saved = rules.sessionToJson(nudge.session, false)
    same(saved.contains("\"currentTarget\":\"\""), true)
    same(rules.restoreSession(saved, t + 78_000, null).session?.focusedMs, 60_000)
    same(rules.restoreSession("{ broken", t, null).discard, true)

    // Tasks, statistics and a list as long as it gets.
    val day = rules.localDateKey(t)
    val added = rules.addTask(emptyList(), "a", "  Comprar   pan ", day)!!
    same(added.task.text, "Comprar pan")
    same(rules.addTask(added.tasks, "b", "   ", day), null)
    val credited = rules.creditTask(added.tasks, "a", 1_500_000, "estudio", 25, day, 1_500_000)
    same(rules.workedOnDay(credited.single(), day), 1_500_000)
    same(rules.workedOnDay(credited.single(), "2026-10-25"), 0)
    same(rules.forgetMissingPresets(credited, emptyList()).single().presetId, null)
    same(rules.answerFinish(credited, "a", FinishAnswer.ALMOST, t).again, 10)
    same(rules.setTaskDone(credited, "a", true, t).single().doneAt, t)
    val history = (0..59L).map {
        DailyStat(rules.localDateKey(t - it * 86_400_000), 1_200_000, 1, 0, emptyList())
    }
    same(rules.computeDiary(history, t).chain, 60)
    same(rules.weekOf(history, t, 0, 1).days.size, 7)

    // By name, and what happens when it is wrong.
    same(rules.callJson("normalizeEntry", "[\"  GitHub.com \"]"), "\"github.com\"")
    val error = runCatching { rules.callJson("resumeSession", "[null, 1]") }.exceptionOrNull()
    same((error as RulesException.Refused).reason, "resumeSession: argument 1 is not a session")

    // Eight threads at once, 2,000 checks each, all with the same end.
    val ends = arrayOfNulls<Session>(8)
    ends.indices.map { i ->
        thread {
            var s = rules.createSession(preset, "x", 600, t, null)
            for (step in 1..2_000) {
                val (win, what) = if (step % 9 < 6) app("com.notas.app", "Notas") to notes else app("com.video.app", "Vídeo") to video
                s = rules.evaluateTickWithVerdict(s, settings, win, what, t + step * 7_000L).session
            }
            ends[i] = s
        }
    }.forEach { it.join() }
    same(ends.toSet().size, 1)

    val times = 20_000
    val began = System.nanoTime()
    repeat(times) { rules.evaluateTickWithVerdict(nudge.session, settings, null, video, t + 69_000) }
    val each = (System.nanoTime() - began) / 1_000 / times
    rules.close()
    println("Kotlin: $checks checks, $each µs for each evaluateTick")
}
