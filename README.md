# AI Voice Studio

**Tagline:** *Your Voice, Your Creativity, Unlimited Possibilities.*

AI Voice Studio is an offline-first, open-source voice & media creation platform supporting **Bengali** and **English** across a responsive **Web PWA** (`/src`) and a native **Android Kotlin / Jetpack Compose / Room / ONNX Runtime Mobile** architecture (`/android`).

---

## Key Features (Stages 1–4)

- **100% Free & Local On-Device AI**: No paid APIs, no mandatory API keys, no credit/coin/subscription gates, and no artificial generation quotas.
- **Bengali & English Text-to-Speech (`Oomni/Mithi v1 Edge`)**:
  - 10 distinct speakers (Satvik, Anirban, Nakul, Vasant, Siddhant, Charvi, Ahana, Vaidehi, Malini, Jahnavi) at 24 kHz mono.
  - Intelligent Bengali (`।`) & English script chunking, speed, pitch shift, volume gain, paragraph pauses, multi-segment queue, and WAV/MP3 export.
- **Offline Speech-to-Text (`isratarna/Bangla-ASR` + `Silero VAD` + `Whisper Tiny ONNX`)**:
  - Dedicated audio import (`MP3`, `WAV`, `M4A`, `AAC`, `OGG`, `FLAC`, `WebM`) and local video-to-audio extraction (`MP4`, `MOV`, `MKV`, `WebM`) using Web Audio + local `FFmpeg WASM`.
  - Standard microphone recorder (record, pause, resume, stop) and offline VAD-chunked live microphone transcription.
  - Preserves raw vs. edited transcript with undo/redo, sentence/paragraph splitting, Bengali `।` punctuation & digit normalization, find/replace, and `.TXT`/`.SRT`/`.VTT` export.
- **Subtitle Studio & Synchronized Video Preview**:
  - Import/export `.SRT`, `.VTT`, `.TXT`; inline cue timing/text edit, merge, split, timing offset shift, overlap detection & repair, configurable wrapping (`maxCharsPerLine`, `maxLines`, `minDurationMs`, `maxDurationMs`), and interactive local `<video>` live subtitle overlay.
- **Advanced Audio Editor & Local Format Converter**:
  - Non-destructive 20-step Undo/Redo history, clickable waveform playhead seek, Trim, Cut Selection, Split at Playhead, Track Merge (local file or saved project), RMS/VAD Silence Removal, 80 Hz High-Pass & Noise-Floor Denoise, Peak Normalize, Speed Adjustment, Independent Fade-In/Out, and multi-format converter (`WAV`, `MP3`, `OGG`, `FLAC`, `M4A`, `AAC`, `WebM`).
- **Unified Project Vault & Portable Backups**:
  - Search, category/voice/date/favorites filters, grid/list views, star favorite, rename, duplicate, Regenerate TTS, JSON Backup Export (with optional audio buffers), and Restore Validation Preview with `skip | overwrite | keep_both` conflict handling.

---

## Quick Start (Web Application)

```bash
npm install
npm run dev
```

Open `http://localhost:3000`. Run verification checks:

```bash
npx tsx tests/run-tests.ts
npm run lint
npm run build
```

See `/docs/WEB_DEPLOYMENT_GUIDE.md` for GitHub Pages (`VITE_BASE_PATH`) and static PWA deployment instructions, and `/docs/ANDROID_BUILD_GUIDE.md` for building the native Android APK in Android Studio.
