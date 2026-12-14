# InfraPoint Android Agent (Device Owner)

Native Kotlin MDM agent for Android 8+ tablets / phones. It has no third-party libraries: only the Android SDK, `org.json` and `HttpURLConnection`.
It talks to the same backend as the Windows agent (`/easyreach/device-agent/...`).

> **Status (14 Dec 2026):** code written, **not yet compiled or tested on a device**. The build machine could not reach `dl.google.com` / Maven.
> Build it once in Android Studio (or after allowing those domains), then test on one tablet before rolling out.

## What it does

| Poster point | On Android |
|---|---|
| Enrollment & provisioning | QR code (factory reset → tap 6× → scan) or `adb shell dpm set-device-owner`. The device enrolls itself with the code. |
| Configuration / security policy | camera, screenshots, USB/SD, Bluetooth, factory reset, unknown sources, developer options, hotspot; screen lock + min PIN length, auto-lock, wipe after N failed unlocks |
| Wi-Fi fencing | Android 13+: SSID allow-list (`WifiSsidPolicy`). Older versions lock Wi-Fi settings instead. |
| Time fencing | after-hours flag in the health report; if the policy says "lock", the device locks outside working hours |
| App management | inventory, block (hide) / block + uninstall, **kiosk mode** (whitelist → lock-task launcher), silent APK install with SHA-256 check |
| Monitoring | health every 10 min: battery, encryption, security-patch age, OS / model, after-hours |
| Geolocation & geofencing | GPS every N min → server checks the institution geofence → enter / exit alerts |
| Remote support | LOCK, RESTART, LOCATE, SYSTEM_INFO, NETWORK_INFO, HEALTH_CHECK |
| Remote wipe | Same as Windows: removes managed data and locks the device. A factory reset runs only when the payload has `"full": true`. |

Package: `com.isfinformatica.infrapoint.agent` · admin: `com.isfinformatica.infrapoint.agent/.AdminReceiver`

## Build

```bash
cd android-agent
# one-time: create a release keystore (keep it safe, every update must use the same key)
keytool -genkeypair -v -keystore infrapoint-agent.jks -alias infrapoint -keyalg RSA -keysize 2048 -validity 10000
cat > keystore.properties <<EOF
storeFile=/full/path/infrapoint-agent.jks
storePassword=YOUR_PASSWORD
keyAlias=infrapoint
keyPassword=YOUR_PASSWORD
EOF
gradle wrapper --gradle-version 8.9      # once, or open the folder in Android Studio
./gradlew assembleRelease
# APK: app/build/outputs/apk/release/app-release.apk
```

## Signature checksum (needed for the QR code)

```bash
keytool -list -v -keystore infrapoint-agent.jks -alias infrapoint | grep "SHA256:" \
 | sed 's/.*SHA256: //' | xxd -r -p | base64 | tr '+/' '-_' | tr -d '='
```

## Publish

1. Upload `app-release.apk` to a public **https** URL (office server, S3, or a GitHub release).
2. In InfraPoint, go to **MDM → Device Enrollment → (institution) → Enroll Android (QR) → Agent settings**. Paste the APK link and the signature checksum. Optionally add the setup Wi-Fi.
3. Generate the QR. One QR enrolls many devices, up to the limit you set.

## Enroll

**QR (recommended):** factory-reset the tablet, tap the welcome screen 6 times, then scan the QR.

**adb (testing):**
```bash
adb install app-release.apk
adb shell dpm set-device-owner com.isfinformatica.infrapoint.agent/.AdminReceiver
```
Then open **InfraPoint Agent**, enter the server (`https://…/easyreach`) and the enrollment code, and tap **Enroll / Sync now**.

## Test checklist (first device)

- [ ] Device appears in InfraDC → Devices as Android and shows as online
- [ ] Battery / encryption / OS show in Device details within 10 min
- [ ] Push an Android policy with the camera off → camera blocked, rollout shows done
- [ ] Set an institution geofence, walk outside it → "Geofence exit" alert
- [ ] App rules: block an app → icon disappears; whitelist mode → kiosk launcher
- [ ] LOCK / RESTART from Remote management
