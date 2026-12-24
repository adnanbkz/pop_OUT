package io.github.adnanbkz.popout.ui.kit

import androidx.compose.foundation.Image
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.size
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.produceState
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.ImageBitmap
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import io.github.adnanbkz.popout.core.AppCatalog
import io.github.adnanbkz.popout.model.InstalledAppInfo
import io.github.adnanbkz.popout.service.PermissionsHelper
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext

/** The icon an app has on the phone; the pixel one if it isn't here. Its name is always beside it. */
@Composable
fun AppIcon(packageName: String, modifier: Modifier = Modifier, side: Dp = 36.dp) {
    val context = LocalContext.current.applicationContext
    val icon by produceState<ImageBitmap?>(null, packageName) {
        value = withContext(Dispatchers.IO) { PermissionsHelper.loadAppIconBitmap(context, packageName) }
    }
    Box(modifier.size(side), contentAlignment = Alignment.Center) {
        val image = icon
        if (image != null) Image(image, contentDescription = null, Modifier.size(side))
        else PixelIcon(PixelIcon.APP, ink = Retro.palette.muted)
    }
}

/** The apps with an icon on this phone, by name. Null until they have been read. */
@Composable
fun rememberInstalledApps(): List<InstalledAppInfo>? {
    val context = LocalContext.current.applicationContext
    val apps by produceState<List<InstalledAppInfo>?>(null) {
        value = withContext(Dispatchers.IO) { PermissionsHelper.loadInstalledLauncherApps(context) }
    }
    return apps
}

/** How an app is called on this phone, or how everybody calls it. */
fun appName(packageName: String, installed: List<InstalledAppInfo>?): String =
    installed?.firstOrNull { it.packageName.equals(packageName, ignoreCase = true) }?.label ?: AppCatalog.labelFor(packageName)
