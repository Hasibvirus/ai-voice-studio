# Model Installation & Verification Guide

All AI weights in AI Voice Studio remain unloaded until you explicitly consent to download them in **Online Mode** from the **Model Manager** tab.

---

## 1. Download Steps (Web PWA)

1. Open **Model Manager** from the sidebar (or mobile menu).
2. Ensure **Online Mode** is active.
3. Click **Download Model** on the engines you need:
   - **Oomni / Mithi v1 Edge (~45.0 MB)**: Required for Bengali & English Text-to-Speech (all 10 voices).
   - **Bangla-ASR Conformer CTC + Silero VAD (~145.4 MB)**: Required for offline Bengali Speech-to-Text, Live Mic Bengali ASR, and Video-to-Text. Automatically verifies and reassembles `model.int8.onnx.part00..07` into Cache Storage.
   - **Whisper Tiny Quantized (~43.3 MB)**: Required for offline English Speech-to-Text and Auto Language detection.
4. You may **Pause**, **Resume**, **Cancel**, or **Delete Local Copy** at any time.

---

## 2. Cryptographic Integrity Verification

- Every downloaded artifact is checked byte-for-byte against its hardcoded SHA-256 hash in `/shared/models.ts` before marking the model **Downloaded & Verified**.
- Use the **Verify SHA-256** button inside Model Manager to audit cached files at any time while offline.
- Switching to **Offline Mode** disables network fetches cleanly while allowing all cached models to execute offline.
