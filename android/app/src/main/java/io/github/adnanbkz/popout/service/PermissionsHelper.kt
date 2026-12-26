package io.github.adnanbkz.popout.service

import android.Manifest
import android.app.AppOpsManager
import android.app.usage.UsageStatsManager
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.drawable.BitmapDrawable
import android.graphics.drawable.Drawable
import android.net.Uri
import android.net.VpnService
import android.os.Build
import android.os.Process
import android.provider.Settings
import android.util.LruCache
import androidx.compose.ui.graphics.ImageBitmap
import androidx.compose.ui.graphics.asImageBitmap
import androidx.core.content.ContextCompat
import io.github.adnanbkz.popout.BuildConfig
import io.github.adnanbkz.popout.core.ShieldValidator
import io.github.adnanbkz.popout.model.InstalledAppInfo

data class PermissionSnapshot(
    val overlay: Boolean,
    val usageStats: Boolean,
    val notifications: Boolean,
    /** The user agreed to Full Shield's local VPN. */
    val vpnAllowed: Boolean
)

object PermissionsHelper {

    private val iconCache = LruCache<String, ImageBitmap>(120)
    private val labelCache = LruCache<String, String>(200)

    fun snapshot(context: Context): PermissionSnapshot = PermissionSnapshot(
        overlay = hasOverlayPermission(context),
        usageStats = hasUsageStatsPermission(context),
        notifications = hasNotificationPermission(context),
        vpnAllowed = hasVpnConsent(context)
    )

    fun hasOverlayPermission(context: Context): Boolean =
        Settings.canDrawOverlays(context)

    fun hasUsageStatsPermission(context: Context): Boolean {
        val appOps = context.getSystemService(Context.APP_OPS_SERVICE) as? AppOpsManager ?: return false
        val mode = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            appOps.unsafeCheckOpNoThrow(
                AppOpsManager.OPSTR_GET_USAGE_STATS,
                Process.myUid(),
                context.packageName
            )
        } else {
            @Suppress("DEPRECATION")
            appOps.checkOpNoThrow(
                AppOpsManager.OPSTR_GET_USAGE_STATS,
                Process.myUid(),
                context.packageName
            )
        }
        if (mode == AppOpsManager.MODE_ALLOWED) return true
        if (mode == AppOpsManager.MODE_DEFAULT) {
            return try {
                val usm = context.getSystemService(Context.USAGE_STATS_SERVICE) as? UsageStatsManager
                    ?: return false
                val now = System.currentTimeMillis()
                val stats = usm.queryUsageStats(UsageStatsManager.INTERVAL_DAILY, now - 3600_000L, now)
                !stats.isNullOrEmpty()
            } catch (_: Exception) {
                false
            }
        }
        return false
    }

    fun hasNotificationPermission(context: Context): Boolean {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.TIRAMISU) return true
        return ContextCompat.checkSelfPermission(
            context,
            Manifest.permission.POST_NOTIFICATIONS
        ) == PackageManager.PERMISSION_GRANTED
    }

    /**
     * Whether the user has agreed to Full Shield's VPN. Reads Android's own record of that answer.
     * [takeOverVpn] looks like the way to ask, but it acts: it disconnects any other VPN.
     */
    fun hasVpnConsent(context: Context): Boolean = BuildConfig.NETWORK_BLOCK && try {
        val appOps = context.getSystemService(Context.APP_OPS_SERVICE) as AppOpsManager
        val mode = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            appOps.unsafeCheckOpNoThrow(OPSTR_ACTIVATE_VPN, Process.myUid(), context.packageName)
        } else {
            @Suppress("DEPRECATION")
            appOps.checkOpNoThrow(OPSTR_ACTIVATE_VPN, Process.myUid(), context.packageName)
        }
        mode == AppOpsManager.MODE_ALLOWED
    } catch (_: Exception) {
        false
    }

    /**
     * Makes pop_OUT the phone's VPN app, or returns the consent screen to open first. Android allows
     * one VPN at a time, so this disconnects the user's own. Call it only right after the user turned
     * Full Shield on, never to look at the state ([hasVpnConsent]) or to bring the shield back.
     */
    fun takeOverVpn(context: Context): Intent? = try {
        if (BuildConfig.NETWORK_BLOCK) VpnService.prepare(context) else null
    } catch (_: Exception) {
        null
    }

    // The name of Android's record of the VPN consent. The constant itself isn't in the public SDK.
    private const val OPSTR_ACTIVATE_VPN = "android:activate_vpn"

    fun openOverlaySettings(context: Context) {
        val intent = Intent(
            Settings.ACTION_MANAGE_OVERLAY_PERMISSION,
            Uri.parse("package:${context.packageName}")
        ).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        startActivitySafe(context, intent)
    }

    fun openUsageStatsSettings(context: Context) {
        val intent = Intent(Settings.ACTION_USAGE_ACCESS_SETTINGS)
            .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        startActivitySafe(context, intent)
    }

    fun openAppNotificationSettings(context: Context) {
        val intent = Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS)
            .putExtra(Settings.EXTRA_APP_PACKAGE, context.packageName)
            .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        startActivitySafe(context, intent)
    }

    /** How to open [packageName]; null when it has no icon of its own (or isn't on this phone). */
    fun launchIntent(context: Context, packageName: String): Intent? = try {
        context.packageManager.getLaunchIntentForPackage(packageName)
    } catch (_: Exception) {
        null
    }

    /** What opens the app for the task the person was in, or pop_OUT if there was none. */
    fun wayBack(context: Context, packageName: String?): Intent =
        (packageName?.let { launchIntent(context, it) } ?: SessionNotification.openToday(context))
            .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_SINGLE_TOP or Intent.FLAG_ACTIVITY_REORDER_TO_FRONT)

    /** From the background Android only allows this to an app that may draw over others. */
    fun openApp(context: Context, packageName: String?) {
        try {
            context.startActivity(wayBack(context, packageName))
        } catch (_: Exception) {
            // Uninstalled a moment ago, or Android refused: the person is still where they were.
        }
    }

    private fun startActivitySafe(context: Context, intent: Intent) {
        try {
            context.startActivity(intent)
        } catch (_: Exception) {
            try {
                context.startActivity(
                    Intent(Settings.ACTION_SETTINGS).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                )
            } catch (_: Exception) {
                // Ignore if device restricts settings intent
            }
        }
    }

    fun loadInstalledLauncherApps(context: Context): List<InstalledAppInfo> {
        return try {
            val pm = context.packageManager
            val queryIntent = Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_LAUNCHER)
            val resolved = pm.queryIntentActivities(queryIntent, 0)
            val seen = HashSet<String>()
            val list = ArrayList<InstalledAppInfo>(resolved.size)
            for (ri in resolved) {
                val pkg = ri.activityInfo?.packageName ?: continue
                if (pkg == ShieldValidator.SELF_PACKAGE) continue
                if (!seen.add(pkg)) continue
                val label = ri.loadLabel(pm)?.toString()?.trim().orEmpty().ifEmpty { pkg }
                list += InstalledAppInfo(packageName = pkg, label = label)
            }
            list.sortedBy { it.label.lowercase() }
        } catch (_: Exception) {
            emptyList()
        }
    }

    /**
     * Whether [packageName] is on this phone (and visible to pop_OUT). Full Shield and the profile
     * editor both use this one check, so the editor describes what the shield will really do.
     */
    fun isPackageInstalled(context: Context, packageName: String): Boolean = try {
        context.packageManager.getApplicationInfo(packageName, 0)
        true
    } catch (_: Exception) {
        false
    }

    fun loadAppLabel(context: Context, packageName: String): String? {
        labelCache.get(packageName)?.let { return it }
        return try {
            val pm = context.packageManager
            val appInfo = pm.getApplicationInfo(packageName, 0)
            val resolved = pm.getApplicationLabel(appInfo)?.toString()?.trim()?.takeIf { it.isNotEmpty() }
            if (resolved != null) {
                labelCache.put(packageName, resolved)
            }
            resolved
        } catch (_: Exception) {
            null
        }
    }

    fun loadAppIconBitmap(context: Context, packageName: String, sizePx: Int = 96): ImageBitmap? {
        iconCache.get(packageName)?.let { return it }
        return try {
            val drawable = context.packageManager.getApplicationIcon(packageName)
            val bmp = drawableToBitmap(drawable, sizePx)
            val img = bmp.asImageBitmap()
            iconCache.put(packageName, img)
            img
        } catch (_: Exception) {
            null
        }
    }

    private fun drawableToBitmap(drawable: Drawable, sizePx: Int): Bitmap {
        if (drawable is BitmapDrawable && drawable.bitmap != null) {
            return Bitmap.createScaledBitmap(drawable.bitmap, sizePx, sizePx, true)
        }
        val bitmap = Bitmap.createBitmap(sizePx, sizePx, Bitmap.Config.ARGB_8888)
        val canvas = Canvas(bitmap)
        drawable.setBounds(0, 0, canvas.width, canvas.height)
        drawable.draw(canvas)
        return bitmap
    }
}
