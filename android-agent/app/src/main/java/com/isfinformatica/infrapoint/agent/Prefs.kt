package com.isfinformatica.infrapoint.agent

import android.content.Context
import android.content.SharedPreferences

/** Agent state: server URL, enrollment, device credentials and last applied policy bits. */
class Prefs(ctx: Context) {
    private val sp: SharedPreferences = ctx.getSharedPreferences("agent", Context.MODE_PRIVATE)

    var apiUrl: String
        get() = sp.getString("api", "") ?: ""
        set(v) = sp.edit().putString("api", v.trim().trimEnd('/')).apply()
    var enrollToken: String
        get() = sp.getString("enroll_token", "") ?: ""
        set(v) = sp.edit().putString("enroll_token", v.trim().uppercase()).apply()
    var deviceId: Int
        get() = sp.getInt("device_id", 0)
        set(v) = sp.edit().putInt("device_id", v).apply()
    var agentToken: String
        get() = sp.getString("agent_token", "") ?: ""
        set(v) = sp.edit().putString("agent_token", v).apply()
    var deviceName: String
        get() = sp.getString("device_name", "") ?: ""
        set(v) = sp.edit().putString("device_name", v).apply()
    var locationIntervalMin: Int
        get() = sp.getInt("loc_min", 10)
        set(v) = sp.edit().putInt("loc_min", v.coerceIn(1, 240)).apply()
    var timeFenceJson: String
        get() = sp.getString("time_fence", "") ?: ""
        set(v) = sp.edit().putString("time_fence", v).apply()
    var kioskPackages: Set<String>
        get() = sp.getStringSet("kiosk", emptySet()) ?: emptySet()
        set(v) = sp.edit().putStringSet("kiosk", v).apply()
    var lastSync: Long
        get() = sp.getLong("last_sync", 0L)
        set(v) = sp.edit().putLong("last_sync", v).apply()
    var lastError: String
        get() = sp.getString("last_error", "") ?: ""
        set(v) = sp.edit().putString("last_error", v).apply()

    val enrolled: Boolean get() = deviceId > 0 && agentToken.isNotEmpty() && apiUrl.isNotEmpty()

    /** Values from the QR code (PROVISIONING_ADMIN_EXTRAS_BUNDLE). */
    fun saveProvisioningExtras(url: String?, token: String?, locMin: String?) {
        if (!url.isNullOrBlank()) apiUrl = url
        if (!token.isNullOrBlank()) enrollToken = token
        locMin?.toIntOrNull()?.let { locationIntervalMin = it }
    }
}
