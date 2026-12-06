# Known Limitations & Platform Boundaries

1. **APK Compilation Outside Container**: The native Android project under `/android` contains full Kotlin, Jetpack Compose, Room v2, WorkManager, and ONNX Runtime Mobile source code, but Android SDK/Gradle is not installed in the web container. Generating a binary `.apk` requires building `/android` in Android Studio.
2. **Hardware-Bound Execution Speed & Memory**: There are no artificial character, minute, or quota limits. Practical throughput depends on device CPU cores, WASM heap (`~1–2 GB` browser tab ceiling for large multi-minute WAV extractions), RAM, storage quota, and battery.
3. **Browser Codec Support**:
   - Web Audio API decodes `WAV`, `MP3`, `OGG`, and `MP4` near-instantly; `MKV`, `MOV`, `AAC`, `M4A`, and `FLAC` fall back automatically to local `@ffmpeg/core` (~31 MB WASM).
   - FFmpeg single-threaded WASM inside iframes without COOP/COEP headers prioritizes stability and browser compatibility over multi-core speed; converting very long (>20 minute) multi-track files can take tens of seconds on mobile devices.
4. **Bengali vs. English Model Specialization**:
   - `isratarna/Bangla-ASR` is specialized exclusively for Bengali (`bn`) speech and outputs unpunctuated Bengali script (use the built-in Bengali Punctuation & `।` Cleanup toggle to normalize).
   - `Xenova/whisper-tiny` handles English (`en`) reliably on-device, but transliterates/drops accuracy on Bengali speech — keep Language Mode set to `Bengali` for Bengali recordings.
5. **No Speaker Diarization Model**: The app does not ship a dedicated neural speaker diarization model; therefore speaker labels are intentionally omitted rather than faked.
6. **Live Microphone Streaming Cadence**: Browser live transcription runs windowed local Silero VAD + Conformer/Whisper passes (~every 480–1200 ms) rather than cloud streaming, so partial text updates depend on CPU speed.
