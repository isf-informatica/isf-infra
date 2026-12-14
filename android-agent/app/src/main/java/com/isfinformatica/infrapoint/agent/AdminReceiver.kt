package com.isfinformatica.infrapoint.agent

import android.app.admin.DeviceAdminReceiver
import android.app.admin.DevicePolicyManager
import android.content.Context
import android.content.Intent
import android.os.Build
import android.os.PersistableBundle

class AdminReceiver : DeviceAdminReceiver() {

    override fun onProfileProvisioningComplete(context: Context, intent: Intent) {
        val extras: PersistableBundle? = if (Build.VERSION.SDK_INT >= 33)
            intent.getParcelableExtra(DevicePolicyManager.EXTRA_PROVISIONING_ADMIN_EXTRAS_BUNDLE, PersistableBundle::class.java)
        else @Suppress("DEPRECATION") intent.getParcelableExtra(DevicePolicyManager.EXTRA_PROVISIONING_ADMIN_EXTRAS_BUNDLE)
        Prefs(context).saveProvisioningExtras(extras?.getString("enroll_url"), extras?.getString("enroll_token"),
            extras?.getString("location_interval_min"))
        Dpm.grantOwnPermissions(context)
        AgentService.start(context)
    }

    override fun onEnabled(context: Context, intent: Intent) {
        AgentService.start(context)
    }
}
