import React, { useState } from 'react';
import { HardDrive, Shield, Smartphone, Trash2 } from 'lucide-react';
import { MITHI_VOICE_PROFILES } from '@/shared/models';
import type { AudioFormat, SampleRate, VoiceId } from '@/shared/schemas';
import { useStudio } from '@/src/context/StudioContext';
import { clearTemporaryCaches, wipeAllLocalData } from '@/src/services/storageService';
import { ttsEngine } from '@/src/services/ttsEngineService';

export const SettingsView: React.FC = () => {
  const { t, settings, updateSettings, storageSummary, refreshData } = useStudio();
  const [confirmWipe, setConfirmWipe] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);

  const handleClearCache = async () => {
    await clearTemporaryCaches();
    await refreshData();
    setFeedback('Temporary runtime caches cleared. Downloaded models and projects remain intact.');
  };

  const handleWipeAll = async () => {
    ttsEngine.terminate();
    await wipeAllLocalData();
    await refreshData();
    setConfirmWipe(false);
    setFeedback('All local projects, scripts, settings, and cached models were deleted.');
  };

  return (
    <div className="space-y-6 max-w-4xl">
      <div className="space-y-1">
        <h1 className="text-xl lg:text-2xl font-bold text-slate-900 dark:text-white">
          {t.settings.title}
        </h1>
        <p className="text-sm text-slate-600 dark:text-slate-400">{t.settings.subtitle}</p>
      </div>

      {feedback && (
        <div className="rounded-xl border border-indigo-500/30 bg-indigo-500/10 px-4 py-3 text-xs text-indigo-700 dark:text-indigo-300">
          {feedback}
        </div>
      )}

      {/* Interface & Localization */}
      <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0D1424] p-6 space-y-4">
        <h2 className="text-base font-semibold text-slate-900 dark:text-white">
          {t.settings.generalTitle}
        </h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="space-y-1.5">
            <label className="text-xs font-medium text-slate-600 dark:text-slate-300">
              {t.common.languageLabel}
            </label>
            <select
              value={settings.appLanguage}
              onChange={(e) => updateSettings({ appLanguage: e.target.value as 'en' | 'bn' })}
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#070B14] px-3 py-2 text-sm text-slate-900 dark:text-white"
            >
              <option value="en">English (EN)</option>
              <option value="bn">বাংলা (Bengali)</option>
            </select>
          </div>

          <div className="space-y-1.5">
            <label className="text-xs font-medium text-slate-600 dark:text-slate-300">
              Theme
            </label>
            <select
              value={settings.theme}
              onChange={(e) => updateSettings({ theme: e.target.value as 'dark' | 'light' })}
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#070B14] px-3 py-2 text-sm text-slate-900 dark:text-white"
            >
              <option value="dark">{t.common.themeDark}</option>
              <option value="light">{t.common.themeLight}</option>
            </select>
          </div>
        </div>
      </section>

      {/* Default Audio Export */}
      <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0D1424] p-6 space-y-4">
        <h2 className="text-base font-semibold text-slate-900 dark:text-white">
          {t.settings.audioDefaultsTitle}
        </h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="space-y-1.5">
            <label className="text-xs font-medium text-slate-600 dark:text-slate-300">
              Default Format
            </label>
            <select
              value={settings.defaultAudioFormat}
              onChange={(e) => updateSettings({ defaultAudioFormat: e.target.value as AudioFormat })}
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#070B14] px-3 py-2 text-sm text-slate-900 dark:text-white"
            >
              <option value="wav">WAV (Lossless PCM)</option>
              <option value="mp3">MP3 (192 kbps LAME)</option>
            </select>
          </div>

          <div className="space-y-1.5">
            <label className="text-xs font-medium text-slate-600 dark:text-slate-300">
              Default Sample Rate
            </label>
            <select
              value={settings.defaultSampleRate}
              onChange={(e) =>
                updateSettings({ defaultSampleRate: Number(e.target.value) as SampleRate })
              }
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#070B14] px-3 py-2 text-sm text-slate-900 dark:text-white"
            >
              <option value={24000}>24,000 Hz (Native Mithi)</option>
              <option value={44100}>44,100 Hz</option>
              <option value={48000}>48,000 Hz</option>
            </select>
          </div>

          <div className="space-y-1.5">
            <label className="text-xs font-medium text-slate-600 dark:text-slate-300">
              Default Voice
            </label>
            <select
              value={settings.defaultVoiceId}
              onChange={(e) => updateSettings({ defaultVoiceId: e.target.value as VoiceId })}
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#070B14] px-3 py-2 text-sm text-slate-900 dark:text-white"
            >
              {MITHI_VOICE_PROFILES.map((v) => (
                <option key={v.id} value={v.id}>
                  {v.name} ({v.gender})
                </option>
              ))}
            </select>
          </div>

          <div className="space-y-1.5">
            <label className="text-xs font-medium text-slate-600 dark:text-slate-300">
              Default Export Target
            </label>
            <input
              type="text"
              value={settings.defaultExportFolderLabel}
              onChange={(e) => updateSettings({ defaultExportFolderLabel: e.target.value })}
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#070B14] px-3 py-2 text-sm text-slate-900 dark:text-white"
            />
          </div>
        </div>
      </section>

      {/* Hybrid Networking & Inference */}
      <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0D1424] p-6 space-y-4">
        <h2 className="text-base font-semibold text-slate-900 dark:text-white">
          {t.settings.networkTitle}
        </h2>
        <div className="space-y-3 text-sm text-slate-700 dark:text-slate-300">
          <label className="flex items-center justify-between gap-4 cursor-pointer">
            <span>Prefer Offline Mode (block model downloads, run strictly locally)</span>
            <input
              type="checkbox"
              checked={settings.preferOfflineMode}
              onChange={(e) => updateSettings({ preferOfflineMode: e.target.checked })}
              className="w-4 h-4 accent-indigo-600"
            />
          </label>
          <label className="flex items-center justify-between gap-4 cursor-pointer">
            <span>Prefer Wi-Fi / Unmetered Connection for Model Downloads</span>
            <input
              type="checkbox"
              checked={settings.wifiOnlyModelDownloads}
              onChange={(e) => updateSettings({ wifiOnlyModelDownloads: e.target.checked })}
              className="w-4 h-4 accent-indigo-600"
            />
          </label>
          <label className="flex items-center justify-between gap-4 cursor-pointer">
            <span>Prefer WebGPU Acceleration when supported (falls back to WASM CPU)</span>
            <input
              type="checkbox"
              checked={settings.preferWebGpu}
              onChange={(e) => updateSettings({ preferWebGpu: e.target.checked })}
              className="w-4 h-4 accent-indigo-600"
            />
          </label>
        </div>
      </section>

      {/* Privacy & Storage Management */}
      <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0D1424] p-6 space-y-4">
        <h2 className="text-base font-semibold text-slate-900 dark:text-white flex items-center gap-2">
          <Shield className="w-4 h-4 text-indigo-500" />
          <span>{t.settings.privacyTitle}</span>
        </h2>
        <div className="space-y-3 text-sm text-slate-700 dark:text-slate-300">
          <label className="flex items-center justify-between gap-4 cursor-pointer">
            <span>Auto-save generated audio projects to IndexedDB</span>
            <input
              type="checkbox"
              checked={settings.autoSaveProjects}
              onChange={(e) => updateSettings({ autoSaveProjects: e.target.checked })}
              className="w-4 h-4 accent-indigo-600"
            />
          </label>
          <label className="flex items-center justify-between gap-4 cursor-pointer">
            <span>Auto-save active script editor drafts locally</span>
            <input
              type="checkbox"
              checked={settings.autoSaveDrafts}
              onChange={(e) => updateSettings({ autoSaveDrafts: e.target.checked })}
              className="w-4 h-4 accent-indigo-600"
            />
          </label>
          <label className="flex items-center justify-between gap-4 cursor-pointer">
            <span>Strict Local-Only Data (never transmit audio externally)</span>
            <input
              type="checkbox"
              checked={settings.keepLocalOnly}
              onChange={(e) => updateSettings({ keepLocalOnly: e.target.checked })}
              className="w-4 h-4 accent-indigo-600"
            />
          </label>
        </div>

        <div className="border-t border-slate-200 dark:border-slate-800 pt-4 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2 text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
            <HardDrive className="w-4 h-4" />
            <span>
              {(storageSummary.usedBytes / (1024 * 1024)).toFixed(1)} MB used ·{' '}
              {storageSummary.projectCount} projects
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleClearCache}
              className="rounded-lg border border-slate-300 dark:border-slate-700 px-3.5 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              {t.settings.clearCache}
            </button>

            {confirmWipe ? (
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleWipeAll}
                  className="rounded-lg bg-red-600 hover:bg-red-500 px-3.5 py-2 text-xs font-semibold text-white"
                >
                  {t.common.confirmDelete}
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmWipe(false)}
                  className="rounded-lg border border-slate-300 dark:border-slate-700 px-3 py-2 text-xs text-slate-600 dark:text-slate-300"
                >
                  {t.common.cancel}
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setConfirmWipe(true)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-red-500/40 px-3.5 py-2 text-xs font-medium text-red-600 dark:text-red-400 hover:bg-red-500/10"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>{t.settings.wipeAllData}</span>
              </button>
            )}
          </div>
        </div>
      </section>

      {/* Platform Limitation Transparency */}
      <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0D1424] p-5 flex items-start gap-3">
        <Smartphone className="w-5 h-5 text-indigo-500 shrink-0 mt-0.5" />
        <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
          {t.settings.androidCapabilityNote}
        </p>
      </section>
    </div>
  );
};
