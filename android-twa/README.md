# Course Studio Android TWA (`com.ragavendra.coursestudio`)

This directory contains the Google **Bubblewrap** Trusted Web Activity (TWA) project wrapping:
- **Production URL:** `https://wcag-authoring-tool.onrender.com`
- **Package ID:** `com.ragavendra.coursestudio`

## 1. Download a Ready `.apk` / `.aab` from GitHub Actions
Every push to `android-twa/` (or manual trigger in **Actions -> Build Android TWA (APK & AAB) -> Run workflow**) produces downloadable artifacts:
- `CourseStudio-release.apk` — shareable `.apk` you can install directly on Android devices.
- `CourseStudio-release.aab` — Android App Bundle for Google Play Console.

## 2. Full-Screen Verification (`/.well-known/assetlinks.json`)
Your server automatically serves `/.well-known/assetlinks.json` from [server/index.js](../server/index.js).
- When using your own signing key (or Google Play App Signing), copy the **SHA-256 certificate fingerprint** and set it on Render:
  - `ANDROID_SHA256_FINGERPRINTS` = `AA:BB:CC:...` (comma-separated if multiple)
  - `ANDROID_PACKAGE_NAME` = `com.ragavendra.coursestudio` (default)

## 3. Permanent Play Store Signing Key (Recommended before Play Store Launch)
Generate a permanent upload keystore on your computer (keep it safe & **never commit it to GitHub**):
```bash
keytool -genkeypair -v -keystore course-studio-upload.keystore -alias coursestudio \
  -keyalg RSA -keysize 2048 -validity 10000
```
Then add these 4 GitHub Repository Secrets (**Settings -> Secrets and variables -> Actions**):
1. `ANDROID_KEYSTORE_BASE64` — Base64 of `course-studio-upload.keystore`
2. `ANDROID_KEYSTORE_PASSWORD` — your keystore password
3. `ANDROID_KEY_ALIAS` — `coursestudio`
4. `ANDROID_KEY_PASSWORD` — your key password
