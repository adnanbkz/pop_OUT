package io.github.adnanbkz.popout.core

/**
 * The permissions that let pop_OUT see or change what happens outside the app. Google Play asks
 * for a clear in-app explanation right before each one is requested, and users deserve it anyway.
 * Each has four short texts (see I18n): what it's called, what pop_OUT reads or does with it, that
 * it stays on the phone, and how to turn it off.
 */
enum class SensitivePermission(private val id: String) {
    USAGE_ACCESS("usage"),
    OVERLAY("overlay"),
    VPN("vpn");

    val titleKey: String get() = "disclose_${id}_title"
    val bodyKey: String get() = "disclose_${id}_body"
    val localKey: String get() = "disclose_${id}_local"
    val revokeKey: String get() = "disclose_${id}_revoke"
    val textKeys: List<String> get() = listOf(titleKey, bodyKey, localKey, revokeKey)
}

/**
 * Makes sure the explanation is shown before Android's permission screen opens. [request] only
 * shows the explanation; the system screen opens on [confirm], and never after [dismiss].
 * [onShowing] tells the UI which explanation to draw (null hides it). Pure, so it is unit-tested.
 */
class DisclosureGate(private val onShowing: (SensitivePermission?) -> Unit) {

    var showing: SensitivePermission? = null
        private set

    private var pendingLaunch: (() -> Unit)? = null

    fun request(permission: SensitivePermission, launchSystemScreen: () -> Unit) {
        showing = permission
        pendingLaunch = launchSystemScreen
        onShowing(permission)
    }

    /** The user read the explanation and chose to continue. */
    fun confirm() {
        val launch = pendingLaunch
        clear()
        launch?.invoke()
    }

    /** The user chose "Not now" or dismissed the dialog: nothing opens. */
    fun dismiss() = clear()

    private fun clear() {
        showing = null
        pendingLaunch = null
        onShowing(null)
    }
}
