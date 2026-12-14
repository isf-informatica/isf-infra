package com.isfinformatica.infrapoint.agent

import android.app.Activity
import android.graphics.Color
import android.os.Bundle
import android.text.InputType
import android.widget.Button
import android.widget.EditText
import android.widget.LinearLayout
import android.widget.TextView
import java.text.DateFormat
import java.util.Date

/**
 * Status screen + manual enrollment (for devices set up with
 *   adb shell dpm set-device-owner com.isfinformatica.infrapoint.agent/.AdminReceiver
 * instead of the QR code).
 */
class MainActivity : Activity() {
    private lateinit var status: TextView

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        val p = Prefs(this)
        val col = LinearLayout(this).apply { orientation = LinearLayout.VERTICAL; setPadding(48, 64, 48, 48); setBackgroundColor(Color.parseColor("#E8E8E3")) }
        col.addView(TextView(this).apply { text = "InfraPoint Agent"; textSize = 22f; setTextColor(Color.parseColor("#1A1A18")) })
        status = TextView(this).apply { textSize = 14f; setTextColor(Color.parseColor("#5C5C57")); setPadding(0, 24, 0, 24) }
        col.addView(status)
        val url = EditText(this).apply { hint = "Server, e.g. https://…/easyreach"; setText(p.apiUrl); inputType = InputType.TYPE_TEXT_VARIATION_URI }
        val code = EditText(this).apply { hint = "Enrollment code (EN…)"; setText(p.enrollToken); inputType = InputType.TYPE_TEXT_FLAG_CAP_CHARACTERS }
        col.addView(url); col.addView(code)
        col.addView(Button(this).apply {
            text = "Enroll / Sync now"
            setOnClickListener {
                if (url.text.isNotBlank()) p.apiUrl = url.text.toString()
                if (code.text.isNotBlank() && code.text.toString().trim().uppercase() != p.enrollToken) {
                    p.enrollToken = code.text.toString(); p.deviceId = 0; p.agentToken = ""
                }
                AgentService.start(this@MainActivity, syncNow = true)
                status.postDelayed({ refresh() }, 4000)
            }
        })
        setContentView(col)
        Dpm.grantOwnPermissions(this)
        if (!Dpm.isOwner(this) && checkSelfPermission(android.Manifest.permission.ACCESS_FINE_LOCATION) != android.content.pm.PackageManager.PERMISSION_GRANTED) {
            requestPermissions(arrayOf(android.Manifest.permission.ACCESS_FINE_LOCATION), 1)
        }
        AgentService.start(this)
    }

    override fun onResume() { super.onResume(); refresh() }

    private fun refresh() {
        val p = Prefs(this)
        status.text = buildString {
            appendLine(if (Dpm.isOwner(this@MainActivity)) "✔ Device owner (fully managed)" else "⚠ Not device owner — enroll with the QR code for full control")
            appendLine(if (p.enrolled) "✔ Enrolled as ${p.deviceName} (#${p.deviceId})" else "✖ Not enrolled")
            appendLine("Server: ${p.apiUrl.ifEmpty { "—" }}")
            appendLine("Last sync: ${if (p.lastSync > 0) DateFormat.getDateTimeInstance().format(Date(p.lastSync)) else "never"}")
            appendLine("GPS every ${p.locationIntervalMin} min")
            if (p.lastError.isNotEmpty()) appendLine("Last error: ${p.lastError}")
        }
    }
}
