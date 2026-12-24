package io.github.adnanbkz.popout

import io.github.adnanbkz.popout.core.voice.Brain
import io.github.adnanbkz.popout.core.voice.Durations
import io.github.adnanbkz.popout.core.voice.LinePicker
import io.github.adnanbkz.popout.core.voice.Lines
import io.github.adnanbkz.popout.core.voice.PetEvent
import io.github.adnanbkz.popout.core.voice.label
import io.github.adnanbkz.popout.model.Lang
import io.github.adnanbkz.popout.model.PetAnswer
import io.github.adnanbkz.popout.model.Tone
import java.io.File
import kotlin.random.Random
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

/** What the pet says and does, with the real words of the five languages. */
class BrainTest {

    private val lines = Lang.entries.associateWith { Lines.parse(File("../../pets/voices/${it.code}.json").readText()) }
    private val brain = Brain(lines::getValue, LinePicker(Random(3)))
    private val scene = Brain.Scene(Lang.EN, "Essay", profile = "Study")

    private val astray = PetEvent.Astray(
        "YouTube", "com.google.android.youtube", asks = false, reminders = 0, visits = 1, focusedMin = 12, awaySec = 9
    )

    private val everything = listOf(
        astray, astray.copy(reminders = 1), astray.copy(reminders = 2), astray.copy(visits = 3), astray.copy(focusedMin = 60),
        astray.copy(asks = true), astray.copy(asks = true, reminders = 1),
        PetEvent.Blocked("TikTok", "com.zhiliaoapp.musically"), PetEvent.Blocked("TikTok", "com.zhiliaoapp.musically", breakJustEnded = true),
        PetEvent.Back(10), PetEvent.BreakOver(10), PetEvent.PauseReminder(15), PetEvent.Milestone(50, 12), PetEvent.Done(25),
        PetEvent.Finished, PetEvent.Stopped(3), PetEvent.Started(25), PetEvent.Hello, PetEvent.Working, PetEvent.Cheer,
        PetEvent.Pat, PetEvent.Feed, PetEvent.Test("YouTube")
    )

    @Test
    fun everyVoiceHasWordsForEverythingInEveryLanguage() {
        val voices = listOf("sunny", "calm", "nerdy", "dramatic", "sleepy", "coach", "nobody knows")
        for (lang in Lang.entries) for (voice in voices) for (tone in Tone.entries) for (event in everything) repeat(4) {
            val said = brain.react(event, scene.copy(lang = lang, voice = voice, tone = tone))
            val where = "${lang.code} $voice $tone $event: ${said.text}"
            assertTrue(where, said.text.isNotBlank())
            assertFalse(where, "{" in said.text || "{" in said.about.orEmpty())
            assertTrue(where, said.showMs in 1_000L..Brain.STAYS_MS)
        }
    }

    @Test
    fun noLineUsesTheNarrowSpaceTheFontLacks() {
        val narrow = Lines.parse("""{"all":{"pause":["On y va\u202F?"]}}""")
        assertEquals(listOf("On y va\u00A0?"), narrow.pool("sunny", "pause"))
        for (event in everything) repeat(20) { assertFalse('\u202F' in brain.react(event, scene.copy(lang = Lang.FR)).text) }
    }

    @Test
    fun aNumberAndItsUnitStayOnTheSameLine() {
        // Found in the review: "The rest is 1" and, alone on the next line, "min."
        val apart = Regex("""\d \p{L}""")
        for (lang in Lang.entries) for (voice in listOf("sunny", "calm", "nerdy", "dramatic", "sleepy", "coach")) for (event in everything) repeat(6) {
            val said = brain.react(event, scene.copy(lang = lang, voice = voice))
            for (words in listOf(said.text, said.about.orEmpty())) assertFalse("${lang.code} $voice: $words", apart.containsMatchIn(words))
        }
        // The names people give are left as they are.
        val named = List(40) { brain.react(PetEvent.Started(25), scene.copy(task = "Read 3 books")).text }
        assertTrue(named.any { "Read 3 books" in it })
    }

    @Test
    fun nobodyIsToldThatZeroMinutesCount() {
        // Found on the emulator: "Okay, those 0 min are yours to keep."
        for (lang in Lang.entries) for (voice in listOf("sunny", "calm", "nerdy", "dramatic", "sleepy", "coach")) repeat(12) {
            val said = brain.react(PetEvent.Stopped(0), scene.copy(lang = lang, voice = voice)).text
            assertTrue("${lang.code} $voice", said.isNotBlank())
            assertFalse(said, "0" in said)
        }
        assertTrue(List(40) { brain.react(PetEvent.Stopped(3), scene).text }.any { "3\u00A0min" in it })
    }

    @Test
    fun withoutATaskItStillMakesSense() {
        val lineWithTask = generateSequence { brain.react(PetEvent.Working, scene.copy(task = "  ")).text }.take(40)
        assertTrue(lineWithTask.none { "“”" in it || "{" in it })
    }

    @Test
    fun theFirstReminderIsKindAndTheNextOnesFirmer() {
        fun clip(event: PetEvent.Astray, tone: Tone = Tone.NORMAL) = brain.react(event, scene.copy(tone = tone)).clip
        assertEquals("tap", clip(astray))
        assertEquals("point", clip(astray.copy(reminders = 1)))
        assertEquals("upset", clip(astray.copy(reminders = 2)))
        assertEquals("the third time it says so", "point", clip(astray.copy(visits = 3)))
        assertEquals("after a long while, maybe it is tiredness", "stretch", clip(astray.copy(focusedMin = 50)))
        // Gentle: never upset, never keeping count.
        assertEquals("point", clip(astray.copy(reminders = 2), Tone.SOFT))
        assertEquals("tap", clip(astray.copy(visits = 5), Tone.SOFT))
        // Asking has a face of its own, not one that tells off.
        assertEquals("curious", clip(astray.copy(asks = true)))
    }

    @Test
    fun aReminderSaysWhatItIsAboutAndOffersTheFourAnswers() {
        val said = brain.react(astray, scene, nowMs = 5L)
        assertEquals("YouTube, 9\u00A0s off task", said.about)
        assertEquals("com.google.android.youtube", said.pkg)
        assertEquals(5L, said.createdAtMs)
        assertEquals(
            listOf("Take me back", "Give me 5 min", "It’s for the task", "Always goes with “Study”"),
            said.answers.map { it.label(Lang.EN, "Study") }
        )
    }

    @Test
    fun aLockedAppIsOfferedJustOnceInWordsThatSaySo() {
        // Review P2: "It's for the task" was offered over a locked app and then did nothing, because
        // a lock wins over the session's list. What it can do is let them in once, so it says that.
        val said = brain.react(PetEvent.Blocked("TikTok", "com.zhiliaoapp.musically"), scene)
        assertEquals(setOf(PetAnswer.FIVE_MINUTES, PetAnswer.JUST_ONCE), said.answers)
        assertEquals("Just this once", PetAnswer.JUST_ONCE.label(Lang.EN, "Study"))
        assertNotEquals(PetAnswer.JUST_ONCE.label(Lang.ES, ""), PetAnswer.FOR_THE_TASK.label(Lang.ES, ""))
        assertNull(said.about)
        assertEquals("The break is over", brain.react(PetEvent.Blocked("TikTok", "x", breakJustEnded = true), scene).about)
    }

    @Test
    fun aForgottenPauseCanGoOnBeKeptOrEnd() {
        val said = brain.react(PetEvent.PauseReminder(15), scene)
        assertEquals(setOf(PetAnswer.CARRY_ON, PetAnswer.STAY_PAUSED, PetAnswer.STOP), said.answers)
        assertNull("it isn't about an app", said.pkg)
    }

    @Test
    fun itNeverSaysTheSameTwiceInARow() {
        val said = List(200) { brain.react(PetEvent.Pat, scene).text }
        assertTrue(said.zipWithNext().none { (a, b) -> a == b })
        assertEquals("", LinePicker().pick(emptyList(), emptyMap()))
    }

    @Test
    fun timesReadNaturally() {
        assertEquals("40 s", Durations.short(Lang.EN, 40))
        assertEquals("0 s", Durations.short(Lang.EN, -3))
        assertEquals("2 min", Durations.short(Lang.EN, 135))
        assertEquals("0 min", Durations.minutes(Lang.EN, 0))
        assertEquals("2 h", Durations.minutes(Lang.EN, 120))
        assertEquals("1 h 5 min", Durations.minutes(Lang.EN, 65))
        assertEquals("25:00", Durations.clock(1_500))
        assertEquals("0:09", Durations.clock(9))
        assertEquals("100:00", Durations.clock(6_000))
    }
}
