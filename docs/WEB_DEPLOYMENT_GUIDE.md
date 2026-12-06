# Web & GitHub Pages Deployment Guide

## 1. Local Production Build

```bash
npm install
npm run build
npx vite preview --port 3000
```

Outputs static assets to `dist/`, including:
- `dist/ort/*.wasm` (ONNX Runtime Web)
- `dist/ffmpeg/*` (FFmpeg WASM single-threaded core + worker)
- `dist/asr/*.mjs` (Bangla-ASR & Whisper Web Worker modules)
- `dist/sw.js` & `dist/manifest.webmanifest` (Workbox PWA service worker & manifest)

---

## 2. Subpath Deployment (GitHub Pages)

`vite.config.ts` reads `VITE_BASE_PATH` so all asset URLs, `%BASE_URL%` links, Workbox routes, FFmpeg worker URLs, and PWA `start_url`/`scope` work under repository subpaths:

```bash
VITE_BASE_PATH=/ai-voice-studio/ npm run build
```

Upload the resulting `dist/` directory via GitHub Actions (`actions/deploy-pages`) or `gh-pages`. Ensure `.nojekyll` is present or Actions deploys `dist/` directly.

---

## 3. Static Hosts (Cloudflare Pages, Vercel, Netlify)

- **Build command:** `npm run build`
- **Publish directory:** `dist`
- **HTTPS Requirement:** Browser `navigator.mediaDevices.getUserMedia` (Live Speech to Text & Mic Recorder) and Service Worker registration require `https://` in production (`http://localhost` is exempt during local development).
- **Single-Threaded WASM Compatibility:** Both ONNX Runtime Web (`numThreads = 1` fallback) and `@ffmpeg/core@0.12.10` run in single-threaded WASM without requiring `SharedArrayBuffer` / strict COOP+COEP headers that would otherwise block cross-origin model fetches.
