# Android Build Guide (Native Kotlin / Jetpack Compose)

> **Important Note on Build Environment:** The cloud web sandbox where this repository was generated does not contain the Android SDK or Android Gradle Build Tools. All native Kotlin/Compose source files and Gradle manifests under `/android` must be compiled locally in Android Studio or a CI runner with Android SDK 35.

---

## 1. Prerequisites

- **Android Studio:** Ladybug (2024.2+) or newer
- **JDK:** Java 17 (configured in `android/app/build.gradle.kts`)
- **Android SDK:** Compile & Target SDK 35, Min SDK 26 (Android 8.0 Oreo+)

---

## 2. Native Module Structure (`/android/app/src/main/java/com/aivoicestudio/`)

- `MainActivity.kt` & `ui/AiVoiceStudioApp.kt` — Jetpack Compose Material 3 dark-theme host with TTS, STT, Subtitles, Editor, and Projects screens.
- `tts/MithiOnnxEngine.kt` & `worker/TtsSynthesisWorker.kt` — `onnxruntime-android:1.20.1` inference, `AudioFocusRequest`, and Storage Access Framework (SAF) WAV export.
- `asr/BanglaConformerAsrEngine.kt` — On-device `isratarna/Bangla-ASR` Conformer CTC + `silero_vad.onnx` VAD interval detection + real softmax confidence scoring.
- `subtitle/SubtitleGenerator.kt` — `.SRT` & `.VTT` generation, overlap repair, and line wrapping.
- `audio/AudioConverterManager.kt` — Platform `MediaExtractor` + `MediaCodec` audio extraction from MP4/MOV/MKV/MP3/AAC, 80 Hz high-pass DSP, RMS silence removal, and hardware AAC `.m4a` export via `MediaMuxer`.
- `data/StudioDatabase.kt` — Room v2 (`audio_projects`, `model_status`) with `MIGRATION_1_2` storing favorites, transcripts, and subtitle cues.

---

## 3. Building the Signed or Debug APK

1. Open the `/android` folder directly in Android Studio (`File -> Open -> ai-voice-studio/android`).
2. Allow Gradle Sync to resolve Compose BOM, Room + KSP, WorkManager, and `com.microsoft.onnxruntime:onnxruntime-android:1.20.1`.
3. Run via CLI from `/android`:
   ```bash
   ./gradlew assembleDebug
   ```
   Debug APK output: `android/app/build/outputs/apk/debug/app-debug.apk`.
4. Ensure on-device model weights (`mithi-v1-edge`, `bangla-asr-conformer`) are downloaded to `context.filesDir/models/` via `WorkManager` after explicit user consent.
