package io.github.adnanbkz.popout.ui.profiles

import androidx.compose.foundation.clickable
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.defaultMinSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.LazyListScope
import androidx.compose.foundation.lazy.items
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.dp
import io.github.adnanbkz.popout.core.AppCatalog
import io.github.adnanbkz.popout.model.InstalledAppInfo
import io.github.adnanbkz.popout.ui.kit.AppIcon
import io.github.adnanbkz.popout.ui.kit.Field
import io.github.adnanbkz.popout.ui.kit.Hint
import io.github.adnanbkz.popout.ui.kit.PixelButton
import io.github.adnanbkz.popout.ui.kit.PixelDialog
import io.github.adnanbkz.popout.ui.kit.PixelIcon
import io.github.adnanbkz.popout.ui.kit.Retro
import io.github.adnanbkz.popout.ui.kit.Title
import io.github.adnanbkz.popout.ui.kit.Words
import io.github.adnanbkz.popout.ui.kit.ignoresDoubleTaps
import io.github.adnanbkz.popout.ui.kit.tr

/** The apps of the phone first, then well-known ones that aren't on it. Several can be added in a row. */
@Composable
internal fun AddAppDialog(
    title: String,
    installed: List<InstalledAppInfo>?,
    already: (String) -> Boolean,
    onClose: () -> Unit,
    onAdd: (String) -> Unit
) {
    var query by rememberSaveable { mutableStateOf("") }
    val here = remember(installed, query) { installed.orEmpty().filter { it.label.contains(query.trim(), ignoreCase = true) } }
    val known = remember(installed, query) {
        AppCatalog.popularApps
            .filter { app -> installed.orEmpty().none { it.packageName.equals(app.packageName, ignoreCase = true) } }
            .filter { it.name.contains(query.trim(), ignoreCase = true) }
            .map { InstalledAppInfo(it.packageName, it.name) }
    }
    val hereTitle = tr("appsHere")
    val knownTitle = tr("addKnown")
    PixelDialog(
        title = title,
        onClose = onClose,
        scrolls = false,
        buttons = { PixelButton(tr("close"), onClose, Modifier.fillMaxWidth()) }
    ) {
        Field(query, { query = it }, tr("searchApps"), Modifier.fillMaxWidth(), icon = PixelIcon.SEARCH)
        LazyColumn(Modifier.fillMaxWidth().heightIn(max = 420.dp)) {
            if (installed == null) item { Hint(tr("oneMoment")) }
            section(hereTitle, here, already, onAdd)
            section(knownTitle, known, already, onAdd)
            if (installed != null && here.isEmpty() && known.isEmpty()) item { Hint(tr("appsNone")) }
        }
    }
}

private fun LazyListScope.section(title: String, apps: List<InstalledAppInfo>, already: (String) -> Boolean, onAdd: (String) -> Unit) {
    if (apps.isEmpty()) return
    item(key = title) { Title(title, Modifier.padding(top = 8.dp, bottom = 4.dp), style = Retro.letters.heading) }
    items(apps, key = { it.packageName }) { app ->
        AppChoice(app, added = already(app.packageName)) { onAdd(app.packageName) }
    }
}

@Composable
private fun AppChoice(app: InstalledAppInfo, added: Boolean, onAdd: () -> Unit) {
    val name = tr("addThis", "name" to app.label)
    val touch = remember { MutableInteractionSource() }
    Row(
        Modifier
            .fillMaxWidth()
            .defaultMinSize(minHeight = 52.dp)
            .ignoresDoubleTaps(app.packageName)
            .clickable(touch, indication = null, enabled = !added, role = Role.Button, onClick = onAdd)
            .semantics { if (!added) contentDescription = name },
        horizontalArrangement = Arrangement.spacedBy(12.dp),
        verticalAlignment = Alignment.CenterVertically
    ) {
        AppIcon(app.packageName)
        Words(app.label, Modifier.weight(1f), maxLines = 2)
        PixelIcon(if (added) PixelIcon.CHECK else PixelIcon.PLUS, ink = if (added) Retro.palette.okInk else Retro.palette.muted)
    }
}
