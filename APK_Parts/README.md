# APK_Parts — Offline APK Split & Bit-Identical Merge Utility

## Why No `.bin` Files Are Pre-Generated Here Yet

The native Android Kotlin / Jetpack Compose / Room / ONNX Runtime Mobile source project resides in `/android`, while the web build container does **not** have a JDK, Android SDK, or Gradle toolchain installed. Because generating a fake or placeholder `.apk` would violate strict binary authenticity, no `.bin` APK slices are included until you compile the Android project locally.

---

## Step 1 — Compile the Native Android APK Locally

Run Gradle inside `/android` (or open `/android` in Android Studio):

```bash
cd android
./gradlew assembleRelease
# or debug:
./gradlew assembleDebug
```

This creates `android/app/build/outputs/apk/release/app-release.apk` (or `debug/app-debug.apk`).

---

## Step 2 — Split the APK into Exact `.bin` Chunks

From the project root:

```bash
node APK_Parts/split-apk.mjs android/app/build/outputs/apk/release/app-release.apk 20
```

This clears any old `.bin` files in `APK_Parts/`, splits the compiled APK into sequential 20 MB `.bin` files (`app-release-part-001.bin`, `002.bin`, ...), computes per-part + full-file SHA-256 checksums, and writes `APK_Parts/manifest.json`.

---

## Step 3 — Merge & Download Offline via `APK_Parts/index.html`

- **Via any local HTTP server** (`npx serve APK_Parts` or GitHub Pages): `APK_Parts/index.html` automatically fetches `manifest.json` and all `.bin` chunks in exact order, verifies every SHA-256 digest, and downloads the bit-identical `.apk`.
- **Direct offline `file://` open**: Double-click `APK_Parts/index.html` with no internet connection, click **Select APK_Parts Folder** (or drag-and-drop all `.bin` files + `manifest.json`), and click **Verify & Download Complete APK**.
