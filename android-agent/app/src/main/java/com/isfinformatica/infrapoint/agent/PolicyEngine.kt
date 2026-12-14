package com.isfinformatica.infrapoint.agent

import android.app.admin.DevicePolicyManager
import android.content.Context
import android.net.wifi.WifiSsid
import android.app.admin.WifiSsidPolicy
import android.os.Build
import android.os.UserManager
import org.json.JSONObject
import java.util.Calendar
import java.util.Locale

/**
 * APPLY_POLICY on Android — same settings JSON as the InfraPoint policy editor.
 * restrictions: true = allowed, false = blocked. Result text matches the Windows agent
 * ("APPLIED|FAILED policy '…'\nOK …") so rollout / compliance tracking works unchanged.
 */
class PolicyEngine(private val ctx: Context) {
    private val dpm = Dpm.dpm(ctx)
    private val admin = Dpm.admin(ctx)
    private val lines = mutableListOf<String>()
    private var failed = false

    private fun step(name: String, fn: () -> Unit) {
        try { fn(); lines += "OK   $name" } catch (e: Exception) { failed = true; lines += "FAIL $name: ${e.message}" }
    }

    private fun restrict(key: String, blocked: Boolean) {
        if (blocked) dpm.addUserRestriction(admin, key) else dpm.clearUserRestriction(admin, key)
    }

    fun apply(payload: JSONObject): String {
        if (!Dpm.isOwner(ctx)) return "FAILED policy '${payload.optString("policy")}': agent is not device owner (enroll with QR code)"
        val s = payload.optJSONObject("settings") ?: JSONObject()

        s.optJSONObject("restrictions")?.let { r ->
            val rules = listOf(
                Triple("camera", "Camera") { b: Boolean -> dpm.setCameraDisabled(admin, b) },
                Triple("screenshot", "Screenshots") { b: Boolean -> dpm.setScreenCaptureDisabled(admin, b) },
                Triple("usbStorage", "USB file transfer / SD card") { b: Boolean ->
                    restrict(UserManager.DISALLOW_USB_FILE_TRANSFER, b); restrict(UserManager.DISALLOW_MOUNT_PHYSICAL_MEDIA, b) },
                Triple("bluetooth", "Bluetooth") { b: Boolean -> restrict(UserManager.DISALLOW_BLUETOOTH, b) },
                Triple("factoryReset", "Factory reset") { b: Boolean -> restrict(UserManager.DISALLOW_FACTORY_RESET, b) },
                Triple("unknownSources", "Install from unknown sources") { b: Boolean -> restrict(UserManager.DISALLOW_INSTALL_UNKNOWN_SOURCES, b) },
                Triple("developerOptions", "Developer options / USB debugging") { b: Boolean -> restrict(UserManager.DISALLOW_DEBUGGING_FEATURES, b) },
                Triple("hotspot", "Hotspot / tethering") { b: Boolean -> restrict(UserManager.DISALLOW_CONFIG_TETHERING, b) },
            )
            for ((k, label, fn) in rules) {
                if (!r.has(k)) continue
                val allowed = r.optBoolean(k, true)
                step("$label ${if (allowed) "allowed" else "blocked"}") { fn(!allowed) }
            }
        }

        s.optJSONObject("security")?.let { sec ->
            if (sec.optBoolean("screenLock", false)) {
                val len = sec.optInt("pinLength", 4)
                step("Screen lock required (min $len digits)") {
                    if (Build.VERSION.SDK_INT >= 31) {
                        dpm.setRequiredPasswordComplexity(
                            if (len >= 6) DevicePolicyManager.PASSWORD_COMPLEXITY_MEDIUM else DevicePolicyManager.PASSWORD_COMPLEXITY_LOW)
                    } else {
                        @Suppress("DEPRECATION")
                        dpm.setPasswordQuality(admin, DevicePolicyManager.PASSWORD_QUALITY_NUMERIC_COMPLEX)
                        @Suppress("DEPRECATION")
                        dpm.setPasswordMinimumLength(admin, len)
                    }
                }
                val mins = sec.optInt("autoLockMins", 0)
                if (mins > 0) step("Auto-lock after $mins min") { dpm.setMaximumTimeToLock(admin, mins * 60_000L) }
                val tries = sec.optInt("maxFailedAttempts", 0)
                if (tries > 0) step("Wipe after $tries failed unlocks") { dpm.setMaximumFailedPasswordsForWipe(admin, tries) }
            } else if (sec.has("screenLock")) {
                step("Screen lock not required") {
                    if (Build.VERSION.SDK_INT >= 31) dpm.setRequiredPasswordComplexity(DevicePolicyManager.PASSWORD_COMPLEXITY_NONE)
                    else @Suppress("DEPRECATION") dpm.setPasswordQuality(admin, DevicePolicyManager.PASSWORD_QUALITY_UNSPECIFIED)
                }
            }
            if (sec.has("encryptExternal")) lines += "SKIP encrypt external storage (blocked via USB/SD restriction instead)"
            if (sec.optBoolean("threatProtection", false)) {
                step("Threat protection: installs from unknown sources blocked") {
                    restrict(UserManager.DISALLOW_INSTALL_UNKNOWN_SOURCES, true)
                }
            }
        }

        s.optJSONObject("network")?.let { n ->
            if (n.has("wifiFencing")) {
                val ssids = (0 until (n.optJSONArray("ssids")?.length() ?: 0))
                    .mapNotNull { n.optJSONArray("ssids")?.optString(it)?.trim() }.filter { it.isNotEmpty() }
                if (n.optBoolean("wifiFencing") && ssids.isNotEmpty()) {
                    if (Build.VERSION.SDK_INT >= 33) {
                        step("Wi-Fi fencing: only ${ssids.joinToString()}") {
                            val set = ssids.map { WifiSsid.fromBytes(it.toByteArray()) }.toSet()
                            dpm.wifiSsidPolicy = WifiSsidPolicy(WifiSsidPolicy.WIFI_SSID_POLICY_TYPE_ALLOWLIST, set)
                        }
                    } else {
                        step("Wi-Fi settings locked (SSID allow-list needs Android 13+)") {
                            restrict(UserManager.DISALLOW_CONFIG_WIFI, true)
                        }
                    }
                } else {
                    step("Wi-Fi fencing off") {
                        if (Build.VERSION.SDK_INT >= 33) dpm.wifiSsidPolicy = null
                        restrict(UserManager.DISALLOW_CONFIG_WIFI, false)
                    }
                }
            }
        }

        s.optJSONObject("timeFencing")?.let { tf ->
            step("Time fencing " + if (tf.optBoolean("enabled")) "${tf.optString("start")}-${tf.optString("end")}, after hours: ${tf.optString("afterHours")}" else "off") {
                Prefs(ctx).timeFenceJson = tf.toString()
            }
        }

        s.optJSONObject("geofence")?.let { g ->
            if (g.optBoolean("enabled")) {
                val mins = g.optInt("intervalMins", 15)
                step("GPS reporting every $mins min") { Prefs(ctx).locationIntervalMin = mins }
            }
        }

        val head = if (failed) "FAILED" else "APPLIED"
        return "$head policy '${payload.optString("policy")}' v${payload.optInt("version")}\n" + lines.joinToString("\n")
    }

    companion object {
        /** true = outside allowed working hours (per saved time-fence). */
        fun outsideHours(ctx: Context): Boolean {
            val raw = Prefs(ctx).timeFenceJson
            if (raw.isEmpty()) return false
            return try {
                val tf = JSONObject(raw)
                if (!tf.optBoolean("enabled")) return false
                val now = Calendar.getInstance()
                val day = now.getDisplayName(Calendar.DAY_OF_WEEK, Calendar.SHORT, Locale.ENGLISH) ?: ""
                val days = tf.optJSONArray("days")
                val dayOk = days == null || (0 until days.length()).any { days.optString(it) == day }
                val hm = String.format(Locale.US, "%02d:%02d", now.get(Calendar.HOUR_OF_DAY), now.get(Calendar.MINUTE))
                !(dayOk && hm >= tf.optString("start", "00:00") && hm <= tf.optString("end", "23:59"))
            } catch (e: Exception) { false }
        }

        fun lockAfterHours(ctx: Context): Boolean = try {
            JSONObject(Prefs(ctx).timeFenceJson).optString("afterHours") == "lock"
        } catch (e: Exception) { false }
    }
}
