# AI Voice Studio — Monorepo Architecture (Stages 1–4)

## 1. Platform Directory Structure

| Directory | Responsibility | Stack |
|---|---|---|
| `/src`, `/public` | Responsive Offline-First Web PWA | React 19, TypeScript, Vite, Tailwind v4, Workbox Service Worker, IndexedDB (`idb`), ONNX Runtime Web, FFmpeg WASM, LAME MP3 |
| `/shared` | Platform-neutral contracts & utilities | Zod-free TS schemas, verified SHA-256 model manifests, 10 voice profiles, Unicode text chunker, SRT/VTT/TXT subtitle utilities, EN/BN i18n dictionary |
| `/android` | Native Android source structure | Kotlin, Jetpack Compose Material 3, Room (`StudioDatabase` v2), WorkManager, Storage Access Framework, MediaExtractor/MediaCodec/MediaMuxer, ONNX Runtime Mobile |
| `/ai-models` | Verified license & registry index | Apache-2.0, MIT, GPL-3.0 notices |
| `/docs` | Technical & user guides | Architecture, Android build, Web/GitHub Pages deploy, licenses, model setup, limitations, verified test report |
| `/tests` | Automated TypeScript QA suite | `npx tsx tests/run-tests.ts` |

---

## 2. Offline Inference Pipeline

### Text-to-Speech (TTS)
1. **Normalization & Chunking** (`/shared/textChunker.ts`): Splits multi-paragraph Bengali/English scripts cleanly on sentence & clause punctuation (`।`, `॥`, `.`, `!`, `?`, `;`).
2. **Local Worker Inference** (`/public/tts-worker.mjs`): Loads cached `Oomni/mithi-v1-edge` ONNX graphs (`bert.onnx`, `reader.onnx`, `writer_mem.onnx`, `writer_kv.onnx`, `decoder.onnx`) + `eSpeak-NG` WASM from Cache Storage into a background Web Worker.
3. **Concatenation & Export** (`/src/services/audioCodec.ts`): Applies configurable paragraph pauses, pitch/speed tuning, and exports 24 kHz–48 kHz RIFF PCM WAV or MP3 (`@breezystack/lamejs`).

### Speech-to-Text (STT)
1. **Media Decode** (`/src/services/ffmpegService.ts`): Uses Web Audio API for standard audio containers and local `FFmpeg WASM` (`/public/ffmpeg/`) for MP4, MOV, MKV, AAC, M4A, and FLAC audio extraction at 16 kHz mono.
2. **Pre-filtering & VAD** (`/public/asr/asr-core.mjs`): Optional 80 Hz 2nd-order Butterworth high-pass filter followed by `Silero VAD v4` (`silero_vad.onnx`) producing exact `startSec` / `endSec` sample boundaries.
3. **ASR Routing** (`/public/asr/asr-worker.mjs`):
   - **Bengali (`bn`)**: `isratarna/Bangla-ASR` Conformer CTC int8 (`model.int8.onnx` assembled from 8 verified SHA-256 parts) with NeMo 80-bin log-mel features and SentencePiece CTC decoding (`tokens.txt`).
   - **English (`en`) / Auto (`auto`) / Mixed**: `Xenova/whisper-tiny` quantized encoder + KV-cached merged decoder with real softmax token confidence calculation.

---

## 3. Data & Privacy Architecture

- **IndexedDB (`ai_voice_studio_db`, v2)**: Stores projects (`projects`), raw Float32 PCM buffers (`audioBlobs`), script drafts (`drafts`), history (`scriptHistory`), model progress (`modelProgress`), and user preferences (`settings`).
- **Cache Storage (`ai-voice-studio-models-v1`)**: Stores user-consented ONNX weights and runtime blobs with per-file SHA-256 integrity checks.
- **Zero Forced Cloud Telemetry**: Video, microphone audio, and scripts stay strictly in device memory/storage unless exported manually by the user via Backup JSON.
