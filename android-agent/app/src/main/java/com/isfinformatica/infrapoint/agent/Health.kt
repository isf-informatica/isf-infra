package com.isfinformatica.infrapoint.agent

import android.app.admin.DevicePolicyManager
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.os.BatteryManager
import android.os.Build
import android.provider.Settings
import org.json.JSONObject
import java.text.SimpleDateFormat
import java.util.Locale

/** Health report — same keys as the Windows agent (/device-agent/health). */
object Health {
    fun collect(ctx: Context): JSONObject {
        val h = JSONObject()
        try {
            val b = ctx.registerReceiver(null, IntentFilter(Intent.ACTION_BATTERY_CHANGED))
            val level = b?.getIntExtra(BatteryManager.EXTRA_LEVEL, -1) ?: -1
            val scale = b?.getIntExtra(BatteryManager.EXTRA_SCALE, 100) ?: 100
            if (level >= 0) h.put("battery", level * 100 / scale.coerceAtLeast(1))
        } catch (_: Exception) { }
        try {
            val st = Dpm.dpm(ctx).storageEncryptionStatus
            h.put("diskEncrypted", st == DevicePolicyManager.ENCRYPTION_STATUS_ACTIVE ||
                st == DevicePolicyManager.ENCRYPTION_STATUS_ACTIVE_PER_USER)
        } catch (_: Exception) { }
        try {   // Android security patch level -> "OS update pending" after 30 days (server rule)
            val d = SimpleDateFormat("yyyy-MM-dd", Locale.US).parse(Build.VERSION.SECURITY_PATCH)
            if (d != null) h.put("lastPatchDays", ((System.currentTimeMillis() - d.time) / 86_400_000L).toInt())
        } catch (_: Exception) { }
        h.put("osVersion", "Android ${Build.VERSION.RELEASE} · ${Build.MANUFACTURER} ${Build.MODEL}")
        try {
            val name = Settings.Global.getString(ctx.contentResolver, Settings.Global.DEVICE_NAME)
            if (!name.isNullOrBlank()) h.put("user", name)
        } catch (_: Exception) { }
        h.put("afterHours", PolicyEngine.outsideHours(ctx))
        h.put("deviceOwner", Dpm.isOwner(ctx))
        return h
    }
}
