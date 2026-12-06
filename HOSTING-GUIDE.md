# AI Voice Studio — cPanel & Custom Domain Hosting Guide

AI Voice Studio builds into a **100% static Progressive Web App (PWA)** powered by HTML, CSS, JavaScript ES modules, WebAssembly (`ONNX Runtime Web`, `FFmpeg WASM`), IndexedDB, and Cache Storage. **No Node.js server, PHP script, database server, or API key is required on your web host at runtime.**

---

## 1. Upload `AI-Voice-Studio-Hosting.zip` to `public_html`

1. Log in to **cPanel** and open **File Manager**.
2. Click **Settings** (top-right) and check **Show Hidden Files (dotfiles)** so `.htaccess` is visible.
3. Navigate to `public_html/` (or the Document Root assigned to your custom domain/subdomain).
   - Remove any temporary placeholder files (such as `default.html` or an old site) so `index.html` is not shadowed.
4. Click **Upload** and upload **`AI-Voice-Studio-Hosting.zip`**.
5. Right-click **`AI-Voice-Studio-Hosting.zip`** -> **Extract** -> extract directly into `/public_html`.
6. Verify at `/public_html` that these files appear right at the top level (NOT inside a `dist/` subfolder):
   - `index.html`
   - `.htaccess`
   - `manifest.webmanifest`
   - `sw.js` & `registerSW.js`
   - `assets/`
   - `ort/`, `ffmpeg/`, `asr/`, `mithi/`
   - `icon.svg`, `pwa-192x192.png`, `pwa-512x512.png`, `apple-touch-icon.png`
7. Delete `AI-Voice-Studio-Hosting.zip` from `public_html` after extracting to save disk quota.

---

## 2. Configure HTTPS / SSL (Required for PWA & Microphone)

Modern browsers strictly enforce **HTTPS (`https://`)** for both **Service Worker / PWA installation** and **Microphone recording / Live Speech-to-Text (`getUserMedia`)**.

1. In cPanel, open **SSL/TLS Status** (or **Let's Encrypt SSL** / **AutoSSL**) and issue an SSL certificate for `yourdomain.com` and `www.yourdomain.com`.
2. In **cPanel -> Domains -> Force HTTPS Redirect**, toggle HTTPS redirection ON for your domain — **OR** edit `/public_html/.htaccess` and uncomment lines 8–10:
   ```apache
   RewriteCond %{HTTPS} !=on
   RewriteCond %{HTTP:X-Forwarded-Proto} !https
   RewriteRule ^ https://%{HTTP_HOST}%{REQUEST_URI} [L,R=301]
   ```
   *(If you proxy DNS through Cloudflare, set Cloudflare SSL/TLS mode to **Full (strict)** to avoid redirect loops.)*

---

## 3. External Model Hosting & Runtime Requirements

- **Zero Paid Backend APIs:** All Text-to-Speech (`Mithi v1 Edge`), Speech-to-Text (`Bangla-ASR Conformer`, `Whisper Tiny ONNX`), Subtitle generation, and Audio editing/conversion execute strictly inside the visitor's browser.
- **External Static Model Downloads:** Your cPanel host does **not** store the ~234 MB of neural network weights. Only when the user clicks **Download Model** inside **Model Manager** does the browser stream verified weights directly from:
  - `https://huggingface.co/` (`Oomni/mithi-v1-edge`, `Xenova/whisper-tiny`)
  - `https://raw.githubusercontent.com/` (`isratarna/Bangla-ASR`)
  - `https://cdn.jsdelivr.net/pyodide/` (Pyodide runtime used inside the Mithi normaliser)
- **Self-Hosting Models (Optional):** If deploying on a restricted intranet without external internet, download the artifact files listed in `shared/models.ts` and update their URLs to serve from a folder on your domain before rebuilding.
- **No Server-Side Execution:** `AI-Voice-Studio-Hosting.zip` will **not** run Node.js `server` tasks; any native Android APK compilation requires running Android Studio/Gradle locally against `/android` inside `AI-Voice-Studio-Source.zip`.

---

## 4. Post-Deploy Verification Checklist

Open `https://yourdomain.com/` in a fresh browser window and verify:

1. **HTTPS Lock Icon:** Confirmed `https://` active with no mixed-content errors.
2. **MIMEType Check (DevTools -> Network):** Confirm `.mjs` and `.wasm` files return `200 OK` with `application/javascript` and `application/wasm` MIME types (`.htaccess` configures this automatically for Apache).
3. **Model Download & Inference:** Open **Model Manager** -> download **Oomni / Mithi v1 Edge** (~45 MB) -> open **Text to Speech** -> synthesize Bengali & English audio -> verify WAV/MP3 export.
4. **Microphone & STT:** Open **Speech to Text** -> click **Start Mic Recording** or **Start Live Transcription** -> verify the HTTPS browser permission prompt opens and records audio locally.
5. **PWA Install & Offline Test:** Install the app via browser address bar icon, toggle **Offline Mode** in the sidebar (or disable Wi-Fi), reload, and confirm cached models run cleanly offline.
6. **Direct Sub-route Test:** Visit `https://yourdomain.com/speech-to-text` and confirm Apache returns `index.html` cleanly with zero `404` errors.

---

## 5. Rebuilding from Source (`AI-Voice-Studio-Source.zip`)

If you customize UI, voices, or model URLs on your local computer:

```bash
unzip AI-Voice-Studio-Source.zip -d ai-voice-studio-src
cd ai-voice-studio-src
npm install
npm run build
```

Upload the contents of `dist/` (making sure `.htaccess` is included) to your domain's `public_html/`.
