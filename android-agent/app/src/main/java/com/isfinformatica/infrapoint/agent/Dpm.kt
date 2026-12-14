package com.isfinformatica.infrapoint.agent

import android.app.admin.DevicePolicyManager
import android.content.ComponentName
import android.content.Context
import android.content.pm.PackageManager
import android.os.Build

/** Device-owner helpers. */
object Dpm {
    fun dpm(ctx: Context) = ctx.getSystemService(Context.DEVICE_POLICY_SERVICE) as DevicePolicyManager
    fun admin(ctx: Context) = ComponentName(ctx, AdminReceiver::class.java)
    fun isOwner(ctx: Context) = dpm(ctx).isDeviceOwnerApp(ctx.packageName)

    /** Device owner can grant its own runtime permissions — no prompts on kiosk tablets. */
    fun grantOwnPermissions(ctx: Context) {
        if (!isOwner(ctx)) return
        val perms = mutableListOf(
            android.Manifest.permission.ACCESS_FINE_LOCATION,
            android.Manifest.permission.ACCESS_COARSE_LOCATION,
        )
        if (Build.VERSION.SDK_INT >= 29) perms += android.Manifest.permission.ACCESS_BACKGROUND_LOCATION
        if (Build.VERSION.SDK_INT >= 33) perms += android.Manifest.permission.POST_NOTIFICATIONS
        perms.forEach {
            try {
                dpm(ctx).setPermissionGrantState(admin(ctx), ctx.packageName, it,
                    DevicePolicyManager.PERMISSION_GRANT_STATE_GRANTED)
            } catch (_: Exception) { }
        }
    }

    fun hasLocation(ctx: Context) =
        ctx.checkSelfPermission(android.Manifest.permission.ACCESS_FINE_LOCATION) == PackageManager.PERMISSION_GRANTED
}
