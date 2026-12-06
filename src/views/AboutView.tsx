import React from 'react';
import { Code2, Cpu, ShieldCheck, Smartphone } from 'lucide-react';
import { useStudio } from '@/src/context/StudioContext';

export const AboutView: React.FC = () => {
  const { t } = useStudio();

  return (
    <div className="space-y-6 max-w-4xl">
      <div className="space-y-1">
        <h1 className="text-xl lg:text-2xl font-bold text-slate-900 dark:text-white">
          {t.nav.about}
        </h1>
        <p className="text-sm text-slate-600 dark:text-slate-400">{t.tagline}</p>
      </div>

      <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0D1424] p-6 space-y-4">
        <h2 className="text-base font-semibold text-slate-900 dark:text-white flex items-center gap-2">
          <ShieldCheck className="w-4 h-4 text-indigo-500" />
          <span>Core Product Principles</span>
        </h2>
        <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
          AI Voice Studio is engineered as a free, open-source, privacy-first audio workspace. There are zero paid AI APIs, zero mandatory API keys, zero credit/coin systems, and zero artificial character or generation limits.
        </p>
        <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
          {t.common.hardwareBoundNotice}
        </p>
      </section>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0D1424] p-5 space-y-2.5">
          <h3 className="text-sm font-semibold text-slate-900 dark:text-white flex items-center gap-2">
            <Cpu className="w-4 h-4 text-indigo-500" />
            <span>Open-Source Models & Attributions</span>
          </h3>
          <ul className="text-xs text-slate-600 dark:text-slate-300 space-y-1.5 leading-relaxed">
            <li>• Oomni/Mithi v1 Edge & v2 Flash TTS — Apache-2.0</li>
            <li>• isratarna/Bangla-ASR Conformer & Silero VAD — Apache-2.0 / MIT</li>
            <li>• OpenAI Whisper Tiny (Xenova ONNX Quantized) — MIT</li>
            <li>• AI4Bharat Indic-BERT & Kokoro-82M Vocoder — MIT / Apache-2.0</li>
            <li>• eSpeak-NG WASM (GPL-3.0) & FFmpeg.wasm (LGPL/GPL)</li>
            <li>• ONNX Runtime Web & Mobile — MIT</li>
            <li>• LAME MP3 Encoder (@breezystack/lamejs) — LGPL</li>
          </ul>
        </section>

        <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0D1424] p-5 space-y-2.5">
          <h3 className="text-sm font-semibold text-slate-900 dark:text-white flex items-center gap-2">
            <Code2 className="w-4 h-4 text-blue-500" />
            <span>Monorepo Architecture</span>
          </h3>
          <ul className="text-xs text-slate-600 dark:text-slate-300 space-y-1.5 leading-relaxed font-mono">
            <li>/src — React + TypeScript + Vite PWA</li>
            <li>/shared — Schemas, manifests, subtitles, i18n</li>
            <li>/android — Kotlin, Jetpack Compose, Room, ORT Mobile</li>
            <li>/ai-models — Model registry & license notices</li>
            <li>/docs — Architecture, build, deployment & QA reports</li>
            <li>/tests — Automated TTS, ASR, DSP & subtitle suites</li>
          </ul>
        </section>
      </div>

      <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0D1424] p-5 flex items-start gap-3">
        <Smartphone className="w-5 h-5 text-indigo-500 shrink-0 mt-0.5" />
        <div className="space-y-1">
          <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
            Android APK & Web PWA Parity
          </h3>
          <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
            The interactive browser preview is a complete Progressive Web App powered by IndexedDB, Cache Storage, Service Workers, and ONNX Runtime Web. Native Android Kotlin/Jetpack Compose source files and Gradle build scripts are maintained in <code className="font-mono">/android</code> for compilation in Android Studio.
          </p>
        </div>
      </section>
    </div>
  );
};
