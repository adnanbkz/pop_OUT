# Keep model & service entry points intact
# (the VPN service is left to the manifest: the Play build has none there, so R8 drops its code).
-keep class !io.github.adnanbkz.popout.service.FocusShieldVpnService,!io.github.adnanbkz.popout.service.FocusShieldVpnService$*,io.github.adnanbkz.popout.service.** { *; }
-keep class io.github.adnanbkz.popout.MainActivity { *; }
