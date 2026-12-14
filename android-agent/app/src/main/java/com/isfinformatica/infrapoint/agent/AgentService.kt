package com.isfinformatica.infrapoint.agent

import android.annotation.SuppressLint
import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.Service
import android.content.Context
import android.content.Intent
import android.content.pm.ServiceInfo
import android.location.Location
import android.location.LocationListener
import android.location.LocationManager
import android.os.Build
import android.os.IBinder
import android.os.Looper
import android.provider.Settings
import org.json.JSONObject
import java.util.concurrent.Executors
import java.util.concurrent.TimeUnit

/**
 * Foreground agent: every 30 s ping + fetch commands; health every 10 min;
 * GPS location every N min (server checks the geofence).
 */
class AgentService : Service() {
    private val exec = Executors.newSingleThreadScheduledExecutor()
    private var lastHealth = 0L
    private var lastLocationSent = 0L
    private var lastLock = 0L
    private var wasOutside = false
    @Volatile private var lastFix: Location? = null

    private val listener = LocationListener { loc ->
        if (lastFix == null || loc.accuracy <= (lastFix?.accuracy ?: Float.MAX_VALUE) || loc.time - (lastFix?.time ?: 0) > 60_000) lastFix = loc
    }

    override fun onBind(intent: Intent?): IBinder? = null

    override fun onCreate() {
        super.onCreate()
        startAsForeground()
        startLocation()
        exec.scheduleWithFixedDelay({ tick() }, 2, 30, TimeUnit.SECONDS)
    }

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        if (intent?.getBooleanExtra("sync_now", false) == true) exec.execute { lastHealth = 0; tick() }
        return START_STICKY
    }

    override fun onDestroy() {
        exec.shutdownNow()
        try { (getSystemService(LOCATION_SERVICE) as LocationManager).removeUpdates(listener) } catch (_: Exception) { }
        super.onDestroy()
    }

    private fun startAsForeground() {
        val nm = getSystemService(NotificationManager::class.java)
        nm.createNotificationChannel(NotificationChannel(CH, "Device management", NotificationManager.IMPORTANCE_MIN))
        val n = Notification.Builder(this, CH)
            .setSmallIcon(R.drawable.ic_agent)
            .setContentTitle("InfraPoint")
            .setContentText("This device is managed by your organisation")
            .setOngoing(true).build()
        try {
            if (Build.VERSION.SDK_INT >= 29 && Dpm.hasLocation(this)) startForeground(1, n, ServiceInfo.FOREGROUND_SERVICE_TYPE_LOCATION)
            else startForeground(1, n)
        } catch (e: Exception) {
            Prefs(this).lastError = "foreground: ${e.message}"
        }
    }

    @SuppressLint("MissingPermission")
    private fun startLocation() {
        Dpm.grantOwnPermissions(this)
        if (!Dpm.hasLocation(this)) return
        val lm = getSystemService(LOCATION_SERVICE) as LocationManager
        val ms = Prefs(this).locationIntervalMin * 60_000L / 2
        for (p in listOf(LocationManager.GPS_PROVIDER, LocationManager.NETWORK_PROVIDER)) {
            try {
                if (lm.isProviderEnabled(p)) lm.requestLocationUpdates(p, ms.coerceAtLeast(30_000L), 0f, listener, Looper.getMainLooper())
                lm.getLastKnownLocation(p)?.let { if (lastFix == null) lastFix = it }
            } catch (_: Exception) { }
        }
    }

    private fun tick() {
        val prefs = Prefs(this)
        if (prefs.apiUrl.isEmpty()) return
        val api = Api(prefs.apiUrl)
        try {
            if (!prefs.enrolled) { if (!enroll(api, prefs)) return }
            val ping = api.post("/device-agent/ping", JSONObject().put("device_id", prefs.deviceId).put("token", prefs.agentToken))
            if (ping.code == 401) {          // device deleted / re-enrolled elsewhere -> enroll again
                prefs.deviceId = 0; prefs.agentToken = ""; return
            }
            if (!ping.ok) { prefs.lastError = "ping ${ping.code}"; return }
            runCommands(api, prefs)
            timeFence(api, prefs)
            val now = System.currentTimeMillis()
            if (now - lastHealth > 10 * 60_000L) { sendHealth(api, prefs); lastHealth = now }
            if (now - lastLocationSent > prefs.locationIntervalMin * 60_000L) {
                lastFix?.let { loc ->
                    val r = api.post("/device-agent/location", JSONObject().put("device_id", prefs.deviceId).put("token", prefs.agentToken)
                        .put("lat", loc.latitude).put("lng", loc.longitude).put("accuracy", loc.accuracy.toDouble()))
                    if (r.ok) lastLocationSent = now
                }
            }
            prefs.lastSync = now
            prefs.lastError = ""
        } catch (e: Exception) {
            prefs.lastError = e.message ?: e.toString()
        }
    }

    private fun enroll(api: Api, prefs: Prefs): Boolean {
        if (prefs.enrollToken.isEmpty()) return false
        @SuppressLint("HardwareIds")
        val androidId = Settings.Secure.getString(contentResolver, Settings.Secure.ANDROID_ID) ?: ""
        val serial = try { if (Dpm.isOwner(this) && Build.VERSION.SDK_INT >= 26) Build.getSerial() else "" } catch (e: Exception) { "" }
        val r = api.post("/device-agent/android/enroll", JSONObject()
            .put("token", prefs.enrollToken).put("serial", serial.ifEmpty { androidId }).put("androidId", androidId)
            .put("model", Build.MODEL).put("manufacturer", Build.MANUFACTURER).put("androidVersion", Build.VERSION.RELEASE))
        if (!r.ok) { prefs.lastError = "enroll: " + (r.json().optString("detail").ifEmpty { "HTTP ${r.code}" }); return false }
        val j = r.json()
        prefs.deviceId = j.optInt("device_id")
        prefs.agentToken = j.optString("agent_token")
        prefs.deviceName = j.optString("device_name")
        if (j.optString("api").isNotEmpty()) prefs.apiUrl = j.optString("api")
        prefs.locationIntervalMin = j.optInt("location_interval_min", prefs.locationIntervalMin)
        lastHealth = 0
        return true
    }

    private fun sendHealth(api: Api, prefs: Prefs) {
        api.post("/device-agent/health", JSONObject().put("device_id", prefs.deviceId).put("token", prefs.agentToken)
            .put("health", Health.collect(this)))
    }

    private fun timeFence(api: Api, prefs: Prefs) {
        val out = PolicyEngine.outsideHours(this)
        if (out && PolicyEngine.lockAfterHours(this) && Dpm.isOwner(this) && System.currentTimeMillis() - lastLock > 5 * 60_000L) {
            lastLock = System.currentTimeMillis()
            try { Dpm.dpm(this).lockNow() } catch (_: Exception) { }
        }
        if (out != wasOutside) { wasOutside = out; sendHealth(api, prefs) }
    }

    private fun runCommands(api: Api, prefs: Prefs) {
        val r = api.get("/device-agent/commands/${prefs.deviceId}", mapOf("X-Agent-Token" to prefs.agentToken))
        if (!r.ok) return
        val list = r.json().optJSONArray("commands") ?: return
        for (i in 0 until list.length()) {
            val c = list.optJSONObject(i) ?: continue
            val payload = try { JSONObject(c.optString("payload_json", "{}").ifEmpty { "{}" }) } catch (e: Exception) { JSONObject() }
            val type = c.optString("command_type")
            val result = try { execute(type, payload, api, prefs) } catch (e: Exception) { "Error: ${e.message}" }
            val failed = result.startsWith("FAILED") || result.startsWith("Error") || result.startsWith("Unknown command") ||
                (type == "INSTALL_APP" && !result.startsWith("INSTALLED"))
            api.post("/device-agent/command-result/${c.optInt("id")}", JSONObject().put("token", prefs.agentToken)
                .put("result", result).put("status", if (failed) "failed" else "done"))
            if (type == "REMOTE_WIPE" && !failed && payload.optBoolean("full", false)) wipeNow(payload)
        }
    }

    private fun execute(type: String, p: JSONObject, api: Api, prefs: Prefs): String {
        val dpm = Dpm.dpm(this)
        return when (type) {
            "APPLY_POLICY" -> PolicyEngine(this).apply(p)
            "APP_INVENTORY" -> Apps.inventory(this)
            "APPLY_APP_RULES" -> Apps.applyRules(this, p)
            "INSTALL_APP" -> Apps.install(this, api, prefs, p)
            "HEALTH_CHECK" -> { sendHealth(api, prefs); "DONE health reported" }
            "LOCK" -> { dpm.lockNow(); "Device locked" }
            "RESTART" -> if (Dpm.isOwner(this)) { exec.schedule({ dpm.reboot(Dpm.admin(this)) }, 5, TimeUnit.SECONDS); "Restarting in 5 seconds..." }
                         else "FAILED restart needs device owner"
            // Same as the Windows agent: scoped wipe (managed files + lock). Factory reset only with payload "full": true.
            "REMOTE_WIPE" -> when {
                p.optBoolean("full", false) && Dpm.isOwner(this) -> "WIPING device (factory reset)"
                p.optBoolean("full", false) -> "FAILED factory reset needs device owner"
                else -> {
                    val removed = listOf(cacheDir, filesDir).sumOf { d -> d.listFiles()?.count { it.deleteRecursively() } ?: 0 }
                    dpm.lockNow()
                    "WIPED managed data: $removed item(s) removed, device locked"
                }
            }
            "SYSTEM_INFO" -> Health.collect(this).put("model", Build.MODEL).put("manufacturer", Build.MANUFACTURER)
                .put("sdk", Build.VERSION.SDK_INT).put("serialOrId", prefs.deviceName).toString(2)
            "NETWORK_INFO" -> networkInfo()
            "LOCATE" -> lastFix?.let { "Last fix: ${it.latitude}, ${it.longitude} ±${it.accuracy.toInt()} m" } ?: "No GPS fix yet"
            else -> "Unknown command: $type"
        }
    }

    private fun networkInfo(): String = try {
        val wm = applicationContext.getSystemService(WIFI_SERVICE) as android.net.wifi.WifiManager
        @Suppress("DEPRECATION") val info = wm.connectionInfo
        @Suppress("DEPRECATION") "Wi-Fi: ${info.ssid} · RSSI ${info.rssi} dBm · link ${info.linkSpeed} Mbps"
    } catch (e: Exception) { "Network info unavailable: ${e.message}" }

    private fun wipeNow(p: JSONObject) {
        exec.schedule({
            try {
                if (Build.VERSION.SDK_INT >= 28) Dpm.dpm(this).wipeData(0, p.optString("reason", "Remote wipe from InfraPoint").take(200))
                else Dpm.dpm(this).wipeData(0)
            } catch (_: Exception) { }
        }, 3, TimeUnit.SECONDS)
    }

    companion object {
        private const val CH = "agent"
        fun start(ctx: Context, syncNow: Boolean = false) {
            val i = Intent(ctx, AgentService::class.java).putExtra("sync_now", syncNow)
            try { ctx.startForegroundService(i) } catch (e: Exception) { Prefs(ctx).lastError = "start: ${e.message}" }
        }
    }
}
