package com.isfinformatica.infrapoint.agent

import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.content.pm.ApplicationInfo
import android.content.pm.PackageInstaller
import android.content.pm.PackageManager
import org.json.JSONArray
import org.json.JSONObject
import java.io.File
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.CountDownLatch
import java.util.concurrent.TimeUnit

/** APP_INVENTORY / APPLY_APP_RULES / INSTALL_APP for Android (device owner). */
object Apps {

    /** Same shape as the Windows agent: exe = Android package name. */
    fun inventory(ctx: Context): String {
        val pm = ctx.packageManager
        val out = JSONArray()
        @Suppress("DEPRECATION")
        pm.getInstalledPackages(0).forEach { p ->
            val ai = p.applicationInfo ?: return@forEach
            val system = (ai.flags and ApplicationInfo.FLAG_SYSTEM) != 0 && (ai.flags and ApplicationInfo.FLAG_UPDATED_SYSTEM_APP) == 0
            if (system && pm.getLaunchIntentForPackage(p.packageName) == null) return@forEach
            if (p.packageName == ctx.packageName) return@forEach
            out.put(JSONObject()
                .put("name", pm.getApplicationLabel(ai).toString())
                .put("publisher", "")
                .put("version", p.versionName ?: "")
                .put("exe", p.packageName)
                .put("location", ai.sourceDir ?: "")
                .put("size_mb", ((File(ai.sourceDir ?: "").length()) / 1048576.0 * 10).toInt() / 10.0))
        }
        return out.toString()
    }

    private fun glob(s: String, pat: String): Boolean =
        Regex("^" + pat.lowercase().split("*").joinToString(".*") { Regex.escape(it) } + "$").matches(s.lowercase())

    /** blocked[].match = package name / app label / wildcard; whitelist mode = kiosk (lock task). */
    fun applyRules(ctx: Context, payload: JSONObject): String {
        if (!Dpm.isOwner(ctx)) return "FAILED app rules: agent is not device owner"
        val dpm = Dpm.dpm(ctx); val admin = Dpm.admin(ctx); val pm = ctx.packageManager
        val lines = mutableListOf<String>()
        val allowed = payload.optJSONArray("allowed").strings()
        val blocked = (0 until (payload.optJSONArray("blocked")?.length() ?: 0)).mapNotNull { payload.optJSONArray("blocked")?.optJSONObject(it) }
        @Suppress("DEPRECATION")
        val pkgs = pm.getInstalledApplications(PackageManager.MATCH_UNINSTALLED_PACKAGES)
        var hidden = 0
        var unhidden = 0
        for (ai in pkgs) {
            val pkg = ai.packageName
            if (pkg == ctx.packageName) continue
            val label = pm.getApplicationLabel(ai).toString()
            val rule = blocked.firstOrNull { r -> val m = r.optString("match"); m.isNotEmpty() && (glob(pkg, m) || glob(label, m)) }
            val isAllowed = allowed.any { glob(pkg, it) || glob(label, it) }
            val shouldHide = rule != null && !isAllowed
            val isHidden = dpm.isApplicationHidden(admin, pkg)
            if (shouldHide && !isHidden) {
                if (rule?.optString("action") == "block_and_uninstall") {
                    lines += if (uninstall(ctx, pkg)) "OK   uninstalled $label" else "FAIL uninstall $label (hidden instead)"
                }
                if (dpm.setApplicationHidden(admin, pkg, true)) hidden++
            } else if (!shouldHide && isHidden) {
                if (dpm.setApplicationHidden(admin, pkg, false)) unhidden++
            }
        }
        lines += "OK   $hidden app(s) blocked, $unhidden unblocked"
        val prefs = Prefs(ctx)
        if (payload.optString("mode") == "whitelist" && allowed.isNotEmpty()) {
            val kiosk = allowed.filter { !it.contains("*") }.toSet()
            prefs.kioskPackages = kiosk
            dpm.setLockTaskPackages(admin, (kiosk + ctx.packageName).toTypedArray())
            ctx.startActivity(Intent(ctx, KioskActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
            lines += "OK   kiosk mode: ${kiosk.size} allowed app(s)"
        } else if (prefs.kioskPackages.isNotEmpty()) {
            prefs.kioskPackages = emptySet()
            dpm.setLockTaskPackages(admin, arrayOf())
            ctx.sendBroadcast(Intent(KioskActivity.ACTION_EXIT).setPackage(ctx.packageName))
            lines += "OK   kiosk mode off"
        }
        return "APPLIED app rules\n" + lines.joinToString("\n")
    }

    private fun JSONArray?.strings(): List<String> =
        if (this == null) emptyList() else (0 until length()).map { optString(it) }.filter { it.isNotBlank() }

    // ── silent install / uninstall (device owner) ──
    val results = ConcurrentHashMap<Int, Pair<Boolean, String>>()
    val latches = ConcurrentHashMap<Int, CountDownLatch>()

    private fun waitFor(sessionId: Int, minutes: Long): Pair<Boolean, String> {
        val latch = CountDownLatch(1)
        latches[sessionId] = latch
        results[sessionId]?.let { return it }
        latch.await(minutes, TimeUnit.MINUTES)
        latches.remove(sessionId)
        return results.remove(sessionId) ?: (false to "timeout")
    }

    private fun receiver(ctx: Context, sessionId: Int) = PendingIntent.getBroadcast(
        ctx, sessionId, Intent(ctx, InstallResultReceiver::class.java).putExtra("sid", sessionId),
        PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_MUTABLE).intentSender

    fun install(ctx: Context, api: Api, prefs: Prefs, p: JSONObject): String {
        val name = File(p.optString("file_name", "app.apk")).name
        if (!name.lowercase().endsWith(".apk")) return "FAILED $name: only .apk can be installed on Android"
        val dest = File(ctx.cacheDir, "pkg_${p.optInt("deployment_id")}.apk")
        val sha = api.download("/device-agent/app-package/${p.optInt("deployment_id")}?device_id=${prefs.deviceId}&token=${prefs.agentToken}", dest)
            ?: return "FAILED download"
        val want = p.optString("sha256")
        if (want.isNotEmpty() && !want.equals(sha, true)) { dest.delete(); return "FAILED checksum mismatch — download corrupted" }
        val installer = ctx.packageManager.packageInstaller
        val params = PackageInstaller.SessionParams(PackageInstaller.SessionParams.MODE_FULL_INSTALL)
        val sid = installer.createSession(params)
        installer.openSession(sid).use { s ->
            dest.inputStream().use { input -> s.openWrite("base.apk", 0, dest.length()).use { out -> input.copyTo(out); s.fsync(out) } }
            s.commit(receiver(ctx, sid))
        }
        val (ok, msg) = waitFor(sid, 10)
        dest.delete()
        return (if (ok) "INSTALLED" else "FAILED") + " ${p.optString("app")} ${p.optString("version")} ($msg)"
    }

    private fun uninstall(ctx: Context, pkg: String): Boolean = try {
        val sid = pkg.hashCode()
        ctx.packageManager.packageInstaller.uninstall(pkg, receiver(ctx, sid))
        waitFor(sid, 2).first
    } catch (e: Exception) { false }
}
