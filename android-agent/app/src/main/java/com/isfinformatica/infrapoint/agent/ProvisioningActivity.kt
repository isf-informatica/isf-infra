package com.isfinformatica.infrapoint.agent

import android.app.Activity
import android.app.admin.DevicePolicyManager
import android.content.Intent
import android.os.Build
import android.os.Bundle
import android.os.PersistableBundle

/**
 * Android 12+ QR provisioning asks the DPC two things:
 *  GET_PROVISIONING_MODE      -> we answer "fully managed device"
 *  ADMIN_POLICY_COMPLIANCE    -> we finish setup (grant permissions, start the agent)
 */
class ProvisioningActivity : Activity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        val extras: PersistableBundle? = if (Build.VERSION.SDK_INT >= 33)
            intent.getParcelableExtra(DevicePolicyManager.EXTRA_PROVISIONING_ADMIN_EXTRAS_BUNDLE, PersistableBundle::class.java)
        else @Suppress("DEPRECATION") intent.getParcelableExtra(DevicePolicyManager.EXTRA_PROVISIONING_ADMIN_EXTRAS_BUNDLE)
        Prefs(this).saveProvisioningExtras(extras?.getString("enroll_url"), extras?.getString("enroll_token"),
            extras?.getString("location_interval_min"))

        when (intent.action) {
            DevicePolicyManager.ACTION_GET_PROVISIONING_MODE -> {
                val result = Intent()
                if (Build.VERSION.SDK_INT >= 29) {
                    result.putExtra(DevicePolicyManager.EXTRA_PROVISIONING_MODE,
                        DevicePolicyManager.PROVISIONING_MODE_FULLY_MANAGED_DEVICE)
                }
                setResult(RESULT_OK, result)
            }
            else -> {   // ADMIN_POLICY_COMPLIANCE
                Dpm.grantOwnPermissions(this)
                AgentService.start(this)
                setResult(RESULT_OK)
            }
        }
        finish()
    }
}
