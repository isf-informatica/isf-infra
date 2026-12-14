package com.isfinformatica.infrapoint.agent

import android.app.Activity
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.graphics.Color
import android.os.Build
import android.os.Bundle
import android.view.Gravity
import android.widget.Button
import android.widget.LinearLayout
import android.widget.ScrollView
import android.widget.TextView

/** Kiosk (lock task) launcher: only the allowed apps from the app whitelist can be opened. */
class KioskActivity : Activity() {
    private val exit = object : BroadcastReceiver() {
        override fun onReceive(c: Context, i: Intent) { try { stopLockTask() } catch (_: Exception) { }; finish() }
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        val pkgs = Prefs(this).kioskPackages
        if (pkgs.isEmpty()) { finish(); return }
        if (Build.VERSION.SDK_INT >= 33) registerReceiver(exit, IntentFilter(ACTION_EXIT), RECEIVER_NOT_EXPORTED)
        else registerReceiver(exit, IntentFilter(ACTION_EXIT))
        val col = LinearLayout(this).apply { orientation = LinearLayout.VERTICAL; setPadding(48, 64, 48, 48); setBackgroundColor(Color.parseColor("#E8E8E3")) }
        col.addView(TextView(this).apply { text = "InfraPoint · Managed device"; textSize = 20f; setTextColor(Color.parseColor("#1A1A18")) })
        pkgs.sorted().forEach { pkg ->
            val label = try { packageManager.getApplicationLabel(packageManager.getApplicationInfo(pkg, 0)).toString() } catch (e: Exception) { null }
            val launch = packageManager.getLaunchIntentForPackage(pkg)
            if (label != null && launch != null) col.addView(Button(this).apply {
                text = label; gravity = Gravity.START or Gravity.CENTER_VERTICAL
                setOnClickListener { startActivity(launch) }
            })
        }
        setContentView(ScrollView(this).apply { addView(col) })
        try { startLockTask() } catch (_: Exception) { }
    }

    override fun onDestroy() { try { unregisterReceiver(exit) } catch (_: Exception) { }; super.onDestroy() }

    @Deprecated("Kiosk: back does nothing")
    override fun onBackPressed() { }

    companion object { const val ACTION_EXIT = "com.isfinformatica.infrapoint.agent.KIOSK_EXIT" }
}
