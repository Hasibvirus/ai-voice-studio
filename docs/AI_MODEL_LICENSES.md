# Open-Source Model Licenses & Attributions

AI Voice Studio strictly bundles or downloads permissive open-source models and codecs. Zero proprietary APIs or paid tokens are used.

| Component / Model | Repository / Source | License | Role in Studio |
|---|---|---|---|
| **Oomni / Mithi v1 Edge** | `Oomni/mithi-v1-edge` (Hugging Face) | Apache-2.0 | 10-voice Bengali & English 24 kHz ONNX TTS (`browserRunnable: true`) |
| **isratarna / Bangla-ASR** | `github.com/isratarna/Bangla-ASR` / `kazalbrur/bangla-asr-conformer-120m-dialects` | Apache-2.0 / MIT | Bangladeshi standard & dialect Bengali int8 Conformer CTC ASR (`browserRunnable: true`) |
| **Silero VAD v4** | `snakers4/silero-vad` (bundled via Bangla-ASR) | MIT | On-device voice activity detection & speech timestamp segmentation |
| **OpenAI Whisper Tiny (Xenova)** | `Xenova/whisper-tiny` (Hugging Face) | MIT | Quantized encoder + KV-cached ONNX decoder for English/auto ASR (`browserRunnable: true`) |
| **Oomni / Mithi v2 Flash** | `Oomni/mithi-v2-flash` (Hugging Face) | Apache-2.0 | High-capacity Python `bf16` reference model (desktop Python only) |
| **ONNX Runtime Web & Mobile** | `microsoft/onnxruntime` | MIT | Web & Android local neural inference runtime |
| **FFmpeg WASM Core** | `@ffmpeg/ffmpeg` / `@ffmpeg/core` | LGPL-2.1 / GPL | Local browser video audio extraction & multi-format conversion |
| **eSpeak-NG WASM** | `espeak-ng` | GPL-3.0 | Grapheme-to-phoneme preprocessing used inside Mithi Web TTS |
| **LAME MP3 Encoder** | `@breezystack/lamejs` | LGPL | Client-side MP3 encoding |
