package io.github.adnanbkz.popout.ui.settings

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.widthIn
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.unit.dp
import io.github.adnanbkz.popout.BuildConfig
import io.github.adnanbkz.popout.core.LanguageResolver
import io.github.adnanbkz.popout.core.SensitivePermission
import io.github.adnanbkz.popout.core.Waits
import io.github.adnanbkz.popout.core.voice.Durations
import io.github.adnanbkz.popout.model.Lang
import io.github.adnanbkz.popout.model.PetSize
import io.github.adnanbkz.popout.model.Settings
import io.github.adnanbkz.popout.model.ShieldRuntimeStatus
import io.github.adnanbkz.popout.model.Tone
import io.github.adnanbkz.popout.service.AppLanguage
import io.github.adnanbkz.popout.service.PermissionSnapshot
import io.github.adnanbkz.popout.ui.AppActions
import io.github.adnanbkz.popout.ui.kit.ButtonKind
import io.github.adnanbkz.popout.ui.kit.Chips
import io.github.adnanbkz.popout.ui.kit.Hint
import io.github.adnanbkz.popout.ui.kit.Page
import io.github.adnanbkz.popout.ui.kit.Part
import io.github.adnanbkz.popout.ui.kit.PixelButton
import io.github.adnanbkz.popout.ui.kit.PixelDialog
import io.github.adnanbkz.popout.ui.kit.PixelIcon
import io.github.adnanbkz.popout.ui.kit.Retro
import io.github.adnanbkz.popout.ui.kit.Stepper
import io.github.adnanbkz.popout.ui.kit.Strip
import io.github.adnanbkz.popout.ui.kit.SwitchRow
import io.github.adnanbkz.popout.ui.kit.Title
import io.github.adnanbkz.popout.ui.kit.Words
import io.github.adnanbkz.popout.ui.kit.tr

@Composable
fun SettingsScreen(settings: Settings, permissions: PermissionSnapshot, shield: ShieldRuntimeStatus, actions: AppActions) {
    var licences by rememberSaveable { mutableStateOf(false) }
    Page {
        Title(tr("navSettings"))
        if (shield.vpnActive) {
            Strip {
                PixelIcon(PixelIcon.SHIELD)
                Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
                    Words(tr("shieldOnHint"))
                    PixelButton(tr("shieldRestore"), actions::removeBlock, tiny = true)
                }
            }
        }
        Part(tr("placeTitle")) {
            PlacePicker(settings.theme) { theme -> actions.change { it.copy(theme = theme) } }
        }
        Language(settings, actions)
        Outside(settings, permissions, actions)
        Reminders(settings, actions)
        Part(tr("navPets")) {
            SwitchRow(tr("stillPet"), settings.calmPet, { on -> actions.change { it.copy(calmPet = on) } }, hint = tr("stillPetHint"))
            SwitchRow(tr("haptics"), settings.hapticsEnabled, { on -> actions.change { it.copy(hapticsEnabled = on) } }, hint = tr("hapticsHint"))
        }
        Part(tr("permTitle")) { PermissionRows(permissions, actions, network = BuildConfig.NETWORK_BLOCK) }
        Part(tr("privacyTitle"), hint = tr("privacyHint")) {
            Hint(tr("privacyKeeps"))
            PixelButton(tr("privacyRead"), actions::readPolicy, icon = PixelIcon.GLOBE, tiny = true)
        }
        Part(tr("licences"), hint = tr("licencesHint")) {
            PixelButton(tr("licences"), { licences = true }, icon = PixelIcon.INFO, tiny = true)
        }
    }
    if (licences) Licences { licences = false }
}

@Composable
private fun Language(settings: Settings, actions: AppActions) {
    val context = LocalContext.current
    val phone = remember(settings) { LanguageResolver.fromDeviceTags(AppLanguage.deviceTags(context)) }
    val follow: Lang? = null
    Part(tr("languageLabel")) {
        Chips(
            label = tr("languageLabel"),
            options = listOf(follow to tr("langPhone", "lang" to phone.nativeName)) + Lang.entries.map { it to it.nativeName },
            chosen = settings.lang.takeUnless { settings.langAuto },
            onChoose = actions::setLanguage
        )
    }
}

/** The floating pet. */
@Composable
private fun Outside(settings: Settings, permissions: PermissionSnapshot, actions: AppActions) {
    Part(tr("setOutside")) {
        SwitchRow(
            tr("floatPet"), settings.floatingPetEnabled, { on -> actions.change { it.copy(floatingPetEnabled = on) } },
            hint = tr(if (settings.floatingPetEnabled) "floatPetHint" else "floatPetOffHint")
        )
        if (!settings.floatingPetEnabled) return@Part
        if (!permissions.overlay) {
            Strip {
                Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
                    Words(tr("permOverlayHint"))
                    PixelButton(tr("allow"), { actions.ask(SensitivePermission.OVERLAY) }, tiny = true)
                }
            }
        }
        Words(tr("petSizeLabel"))
        Chips(
            label = tr("petSizeLabel"),
            options = listOf(PetSize.S to tr("petSizeSm"), PetSize.M to tr("petSizeMd"), PetSize.L to tr("petSizeLg")),
            chosen = settings.floatingPetSize
        ) { size -> actions.change { it.copy(floatingPetSize = size) } }
        SwitchRow(tr("floatTime"), settings.floatingPetShowTimer, { on -> actions.change { it.copy(floatingPetShowTimer = on) } })
        if (permissions.overlay) PixelButton(tr("toneTry"), actions::tryFloatingPet, icon = PixelIcon.PAW, tiny = true)
    }
}

/** How much, and how soon, the pet insists. */
@Composable
private fun Reminders(settings: Settings, actions: AppActions) {
    Part(tr("setReminders")) {
        Chips(
            label = tr("toneLabel"),
            options = listOf(Tone.SOFT to tr("toneSoft"), Tone.NORMAL to tr("toneNormal"), Tone.FIRM to tr("toneFirm")),
            chosen = settings.tone
        ) { tone -> actions.change { it.copy(tone = tone) } }
        Hint(
            tr(
                when (settings.tone) {
                    Tone.SOFT -> "toneSoftHint"
                    Tone.NORMAL -> "toneNormalHint"
                    Tone.FIRM -> "toneFirmHint"
                }
            )
        )
        Wait(tr("graceLabel"), tr("graceHint"), settings.graceSec, Waits.GRACE) { sec -> actions.change { it.copy(graceSec = sec) } }
        Wait(tr("repeatLabel"), null, settings.repeatSec, Waits.REPEAT) { sec -> actions.change { it.copy(repeatSec = sec) } }
    }
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun Wait(label: String, hint: String?, seconds: Int, steps: List<Int>, onChange: (Int) -> Unit) {
    Column(verticalArrangement = Arrangement.spacedBy(4.dp)) {
        FlowRow(
            Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.spacedBy(12.dp),
            verticalArrangement = Arrangement.spacedBy(4.dp),
            itemVerticalAlignment = Alignment.CenterVertically
        ) {
            Words(label, Modifier.widthIn(min = 150.dp).weight(1f))
            val less = Waits.less(steps, seconds)
            val more = Waits.more(steps, seconds)
            Stepper(
                Durations.short(Retro.lang, seconds),
                lessName = "${tr("less")}: $label",
                moreName = "${tr("more")}: $label",
                onLess = less?.let { { onChange(it) } },
                onMore = more?.let { { onChange(it) } }
            )
        }
        // Below, with the whole width: beside the buttons it was a tall narrow column.
        if (hint != null) Hint(hint)
    }
}

/** The licences of what others made and the app carries, as their authors wrote them. */
@Composable
private fun Licences(onClose: () -> Unit) {
    val assets = LocalContext.current.assets
    val text = remember {
        fun read(name: String) = assets.open("licences/$name.txt").bufferedReader().use { it.readText() }
        "Jersey 10, 15, 20\n\n${read("jersey")}\n\nAndroidX, Jetpack Compose, Kotlin, kotlinx.coroutines\n\n${read("apache")}"
    }
    PixelDialog(
        title = tr("licences"),
        onClose = onClose,
        buttons = { PixelButton(tr("close"), onClose, Modifier.fillMaxWidth(), kind = ButtonKind.MAIN) }
    ) { Words(text, style = Retro.letters.label) }
}
