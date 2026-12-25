package io.github.adnanbkz.popout.ui.profiles

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.semantics.selected
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.dp
import io.github.adnanbkz.popout.core.AppCatalog
import io.github.adnanbkz.popout.core.PresetRules
import io.github.adnanbkz.popout.core.SensitivePermission
import io.github.adnanbkz.popout.core.ShieldValidator
import io.github.adnanbkz.popout.model.BlockMode
import io.github.adnanbkz.popout.model.InstalledAppInfo
import io.github.adnanbkz.popout.model.PersistedState
import io.github.adnanbkz.popout.model.Preset
import io.github.adnanbkz.popout.service.PermissionSnapshot
import io.github.adnanbkz.popout.ui.AppActions
import io.github.adnanbkz.popout.ui.kit.AppIcon
import io.github.adnanbkz.popout.ui.kit.AskFirst
import io.github.adnanbkz.popout.ui.kit.ButtonKind
import io.github.adnanbkz.popout.ui.kit.Chips
import io.github.adnanbkz.popout.ui.kit.Field
import io.github.adnanbkz.popout.ui.kit.Hint
import io.github.adnanbkz.popout.ui.kit.IconButton
import io.github.adnanbkz.popout.ui.kit.Page
import io.github.adnanbkz.popout.ui.kit.Part
import io.github.adnanbkz.popout.ui.kit.PixelButton
import io.github.adnanbkz.popout.ui.kit.PixelDialog
import io.github.adnanbkz.popout.ui.kit.PixelIcon
import io.github.adnanbkz.popout.ui.kit.Retro
import io.github.adnanbkz.popout.ui.kit.Strip
import io.github.adnanbkz.popout.ui.kit.SwitchRow
import io.github.adnanbkz.popout.ui.kit.Title
import io.github.adnanbkz.popout.ui.kit.Words
import io.github.adnanbkz.popout.ui.kit.appName
import io.github.adnanbkz.popout.ui.kit.card
import io.github.adnanbkz.popout.ui.kit.rememberInstalledApps
import io.github.adnanbkz.popout.ui.kit.tr

private enum class Asking { NEW, RENAME, DELETE, GOOD_APP, BAD_APP }

/** Two lists for each kind of task: what goes with it, and what distracts from it. */
@Composable
fun ProfilesScreen(state: PersistedState, preset: Preset, canDelete: Boolean, permissions: PermissionSnapshot, actions: AppActions) {
    var asking by rememberSaveable { mutableStateOf<Asking?>(null) }
    val installed = rememberInstalledApps()
    val lang = Retro.lang
    val name = AppCatalog.profileName(preset, lang)
    val edit = { change: (Preset) -> Preset -> actions.editProfile(preset.id, change) }

    Page {
        Title(tr("navPresets"))
        Chips(
            label = tr("profile"),
            options = state.presets.map { it.id to AppCatalog.profileName(it, lang) },
            chosen = preset.id,
            onChoose = actions::chooseProfile
        )
        PixelButton(tr("profileNew"), { asking = Asking.NEW }, icon = PixelIcon.PLUS, tiny = true)

        AppBox(PixelIcon.CHECK, tr("listGood"), tr("listGoodEmpty"), preset.allowApps, installed, { asking = Asking.GOOD_APP }) { pkg ->
            AppRow(pkg, installed, onRemove = { edit { it.copy(allowApps = it.allowApps - pkg) } })
        }
        AppBox(PixelIcon.CLOSE, tr("listBad"), tr("listBadEmpty"), PresetRules.badApps(preset), installed, { asking = Asking.BAD_APP }) { pkg ->
            AppRow(
                pkg, installed,
                locked = PresetRules.isLocked(preset, pkg),
                onLock = { on -> edit { PresetRules.withLock(it, pkg, on) } },
                onRemove = { edit { it.copy(distractApps = it.distractApps - pkg, blockApps = it.blockApps - pkg) } }
            )
        }
        Hint(tr("lockHint"))
        SwitchRow(
            tr("unlisted"), on = !preset.countOtherApps, hint = tr("unlistedHint"),
            onChange = { on -> edit { it.copy(countOtherApps = !on) } }
        )
        Locks(preset, permissions, edit, actions)
        if (preset.blockMode == BlockMode.STRICT_SHIELD) Addresses(preset, edit)

        Part(tr("profileMore")) {
            PixelButton(tr("profileRename"), { asking = Asking.RENAME }, icon = PixelIcon.PENCIL, tiny = true)
            PixelButton(tr("profileDelete"), { asking = Asking.DELETE }, icon = PixelIcon.TRASH, tiny = true, enabled = canDelete)
            if (!canDelete && state.presets.size > 1) Hint(tr("profileInUse"))
        }
    }

    val close = { asking = null }
    when (asking) {
        Asking.NEW -> NameDialog(tr("profileNew"), tr("profileNewHint"), "", tr("profileCreate"), close, actions::createProfile)
        Asking.RENAME -> NameDialog(tr("profileRename"), null, name, tr("save"), close) { new -> edit { it.copy(name = new) } }
        Asking.DELETE -> AskFirst(
            tr("profileDeleteTitle", "name" to name), tr("profileDeleteText"), tr("profileDelete"), tr("keepIt"),
            onYes = {
                close()
                actions.deleteProfile(preset.id)
            },
            onNo = close
        )
        Asking.GOOD_APP -> AddAppDialog(tr("addGoodTitle", "name" to name), installed, { PresetRules.isGood(preset, it) }, onClose = close) { pkg ->
            edit { PresetRules.withGoodApp(it, pkg) }
        }
        Asking.BAD_APP -> AddAppDialog(
            tr("addBadTitle", "name" to name),
            // Android itself needs these, so the engine never treats them as a distraction.
            installed?.filterNot { ShieldValidator.isProtectedPackage(it.packageName) },
            { PresetRules.isBad(preset, it) }, onClose = close
        ) { pkg -> edit { PresetRules.withBadApp(it, pkg) } }
        null -> Unit
    }
}

@Composable
private fun AppBox(
    icon: PixelIcon,
    title: String,
    empty: String,
    apps: List<String>,
    installed: List<InstalledAppInfo>?,
    onAdd: () -> Unit,
    row: @Composable (String) -> Unit
) {
    Column(Modifier.fillMaxWidth().card().padding(horizontal = 14.dp, vertical = 14.dp)) {
        Row(
            Modifier.padding(horizontal = 4.dp),
            horizontalArrangement = Arrangement.spacedBy(8.dp), verticalAlignment = Alignment.CenterVertically
        ) {
            PixelIcon(icon, ink = if (icon == PixelIcon.CHECK) Retro.palette.okInk else Retro.palette.badInk)
            Title(title, style = Retro.letters.heading)
        }
        var all by rememberSaveable { mutableStateOf(false) }
        val (here, missing) = apps.partition { isHere(it, installed) }
        if (here.isEmpty()) Hint(empty, Modifier.padding(horizontal = 4.dp, vertical = 8.dp))
        Column(Modifier.padding(top = 8.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
            here.forEach { row(it) }
            // The profiles come with well-known apps; the ones this phone doesn't have wait here.
            if (all) missing.forEach { row(it) }
        }
        if (missing.isNotEmpty() && !all) {
            PixelButton(tr("notHere", "n" to missing.size), { all = true }, kind = ButtonKind.PLAIN, icon = PixelIcon.NEXT, tiny = true)
        }
        PixelButton(
            tr("addApp"), onAdd, Modifier.padding(top = 6.dp), icon = PixelIcon.PLUS, tiny = true,
            description = "$title: ${tr("addApp")}"
        )
    }
}

/** The apps of the phone take a moment to read; until then none is said to be missing. */
private fun isHere(packageName: String, installed: List<InstalledAppInfo>?): Boolean =
    installed == null || installed.any { it.packageName.equals(packageName, ignoreCase = true) }

@Composable
private fun AppRow(
    packageName: String,
    installed: List<InstalledAppInfo>?,
    locked: Boolean = false,
    onLock: ((Boolean) -> Unit)? = null,
    onRemove: () -> Unit
) {
    val name = appName(packageName, installed)
    Row(
        Modifier.fillMaxWidth().padding(vertical = 2.dp),
        horizontalArrangement = Arrangement.spacedBy(8.dp), verticalAlignment = Alignment.CenterVertically
    ) {
        AppIcon(packageName)
        Column(Modifier.weight(1f)) {
            Words(name, maxLines = 2)
            if (!isHere(packageName, installed)) Hint(tr("notInstalled"))
        }
        if (onLock != null) {
            IconButton(
                PixelIcon.LOCK, tr("lockIt", "name" to name), { onLock(!locked) },
                Modifier.semantics { selected = locked },
                kind = if (locked) ButtonKind.MAIN else ButtonKind.PLAIN,
                ink = if (locked) null else Retro.palette.muted
            )
        }
        IconButton(PixelIcon.CLOSE, tr("removeItem", "name" to name), onRemove, kind = ButtonKind.PLAIN, ink = Retro.palette.muted)
    }
}

/** What happens when an app with a lock is opened, and what that needs from the phone. */
@Composable
private fun Locks(preset: Preset, permissions: PermissionSnapshot, edit: ((Preset) -> Preset) -> Unit, actions: AppActions) {
    Part(tr("blockTitle")) {
        Chips(
            label = tr("blockTitle"),
            options = BlockMode.available.map { mode ->
                mode to tr(
                    when (mode) {
                        BlockMode.GENTLE -> "blockNudge"
                        BlockMode.SOFT_APP -> "blockBack"
                        BlockMode.STRICT_SHIELD -> "blockCut"
                    }
                )
            },
            chosen = preset.blockMode
        ) { mode ->
            edit { it.copy(blockMode = mode) }
            if (mode == BlockMode.STRICT_SHIELD) actions.cutNetwork(preset.id)
        }
        Hint(
            tr(
                when (preset.blockMode) {
                    BlockMode.GENTLE -> "blockNudgeHint"
                    BlockMode.SOFT_APP -> "blockBackHint"
                    BlockMode.STRICT_SHIELD -> "blockCutHint"
                }
            )
        )
        val brings = preset.blockMode != BlockMode.GENTLE && preset.blockApps.isNotEmpty()
        if (brings && !permissions.usageStats) Need("needsUsage") { actions.ask(SensitivePermission.USAGE_ACCESS) }
        if (brings && !permissions.overlay) Need("needsOverlay") { actions.ask(SensitivePermission.OVERLAY) }
        if (preset.blockMode == BlockMode.STRICT_SHIELD && !permissions.vpnAllowed) Need("permVpnHint") { actions.ask(SensitivePermission.VPN) }
    }
}

@Composable
private fun Need(key: String, onAllow: () -> Unit) {
    Strip(warn = true) {
        PixelIcon(PixelIcon.WARN)
        Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
            Words(tr(key))
            PixelButton(tr("allow"), onAllow, tiny = true)
        }
    }
}

@Composable
private fun NameDialog(title: String, hint: String?, name: String, yes: String, onClose: () -> Unit, onSave: (String) -> Unit) {
    var text by rememberSaveable { mutableStateOf(name) }
    PixelDialog(
        title = title,
        onClose = onClose,
        buttons = {
            PixelButton(
                yes,
                {
                    onSave(text.trim())
                    onClose()
                },
                Modifier.fillMaxWidth(), kind = ButtonKind.MAIN, enabled = text.isNotBlank()
            )
            PixelButton(tr("notNow"), onClose, Modifier.fillMaxWidth(), kind = ButtonKind.PLAIN)
        }
    ) {
        if (hint != null) Hint(hint)
        Field(text, { text = it.take(AppCatalog.MAX_PROFILE_NAME) }, tr("profileName"), Modifier.fillMaxWidth())
    }
}
