# AI Voice Studio — Web PWA Workspace

The React + TypeScript + Vite Progressive Web App lives at the repository root (`/index.html`, `/src`, `/public`, `/vite.config.ts`) so Vite and `vite-plugin-pwa` serve directly on port 3000.

Key Web Modules:
- `/src/App.tsx`: Responsive studio shell, navigation, PWA install button, and theme/language controls
- `/src/context/StudioContext.tsx`: Hybrid Offline/Online controller, IndexedDB state, and model readiness
- `/src/services/storageService.ts`: IndexedDB (`ai_voice_studio_db`) projects, audio blobs, script history, settings, and JSON backups
- `/src/services/modelManagerService.ts`: Streaming Hugging Face downloader with pause/resume, SHA-256 checksum verification, and CacheStorage persistence
- `/src/services/ttsEngineService.ts`: Typed Web Worker client for `public/mithi/mithi-worker.mjs`
- `/src/services/audioCodec.ts`: 24 kHz WAV RIFF/LIST encoder, LAME MP3 encoder (`@breezystack/lamejs`), waveform peak extraction, trimming, and normalization
- `/public/mithi/`: Dedicated ONNX Runtime Web + Pyodide + eSpeak-NG offline workers
