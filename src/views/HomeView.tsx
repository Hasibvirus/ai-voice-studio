import React from 'react';
import {
  ArrowRight,
  Captions,
  Cpu,
  FolderOpen,
  HardDrive,
  Mic,
  Sliders,
  Volume2,
  Wifi,
  WifiOff,
} from 'lucide-react';
import { VERIFIED_MODELS } from '@/shared/models';
import { useStudio } from '@/src/context/StudioContext';

function formatBytes(bytes: number): string {
  if (!bytes) return '0 MB';
  const mb = bytes / (1024 * 1024);
  if (mb >= 1024) return `${(mb / 1024).toFixed(2)} GB`;
  return `${mb.toFixed(1)} MB`;
}

export const HomeView: React.FC = () => {
  const {
    t,
    setActiveNav,
    projects,
    storageSummary,
    networkMode,
    isMithiDownloaded,
    modelProgress,
    openProjectInEditor,
  } = useStudio();

  const shortcuts = [
    {
      id: 'tts' as const,
      title: t.nav.tts,
      desc: t.home.ttsCardDesc,
      icon: Volume2,
      accent: 'text-indigo-500 dark:text-indigo-400',
      primary: true,
    },
    {
      id: 'stt' as const,
      title: t.nav.stt,
      desc: t.home.sttCardDesc,
      icon: Mic,
      accent: 'text-blue-500 dark:text-blue-400',
      primary: false,
    },
    {
      id: 'subtitles' as const,
      title: t.nav.subtitles,
      desc: t.home.srtCardDesc,
      icon: Captions,
      accent: 'text-violet-500 dark:text-violet-400',
      primary: false,
    },
    {
      id: 'editor' as const,
      title: t.nav.editor,
      desc: t.home.editorCardDesc,
      icon: Sliders,
      accent: 'text-sky-500 dark:text-sky-400',
      primary: false,
    },
  ];

  const usedPercent =
    storageSummary.quotaBytes > 0
      ? Math.min(100, (storageSummary.usedBytes / storageSummary.quotaBytes) * 100)
      : 0;

  return (
    <div className="space-y-8">
      {/* Studio Overview Banner */}
      <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0D1424] p-6 lg:p-8">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-6">
          <div className="space-y-2 max-w-2xl">
            <p className="text-xs font-medium text-indigo-600 dark:text-indigo-400">
              {t.tagline}
            </p>
            <h1 className="text-2xl lg:text-3xl font-bold tracking-tight text-slate-900 dark:text-white text-balance">
              {t.home.heroTitle}
            </h1>
            <p className="text-sm lg:text-base text-slate-600 dark:text-slate-300 leading-relaxed">
              {t.home.heroSubtitle}
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-400 pt-1">
              {t.common.unlimitedLocalNotice}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={() => setActiveNav('tts')}
              className="inline-flex items-center gap-2 rounded-lg bg-indigo-600 hover:bg-indigo-500 px-5 py-2.5 text-sm font-semibold text-white transition-colors min-h-[44px] whitespace-nowrap shrink-0"
            >
              <Volume2 className="w-4 h-4" />
              <span>{t.home.createFirstTts}</span>
              <ArrowRight className="w-4 h-4" />
            </button>
            {!isMithiDownloaded && (
              <button
                type="button"
                onClick={() => setActiveNav('models')}
                className="inline-flex items-center gap-2 rounded-lg border border-slate-300 dark:border-slate-700 px-4 py-2.5 text-sm font-medium text-slate-800 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors min-h-[44px] whitespace-nowrap shrink-0"
              >
                <Cpu className="w-4 h-4" />
                <span>{t.common.noModelAction}</span>
              </button>
            )}
          </div>
        </div>
      </section>

      {/* Workspace Shortcuts */}
      <section className="space-y-4">
        <h2 className="text-base font-semibold text-slate-900 dark:text-white">
          {t.home.quickLaunchTitle}
        </h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
          {shortcuts.map((card) => {
            const Icon = card.icon;
            return (
              <button
                key={card.id}
                type="button"
                onClick={() => setActiveNav(card.id)}
                className="group text-left rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0D1424] hover:border-indigo-500/60 dark:hover:border-indigo-500/60 p-5 transition-colors flex flex-col justify-between gap-4"
              >
                <div className="space-y-3">
                  <div className="flex items-center justify-between">
                    <Icon className={`w-5 h-5 ${card.accent}`} />
                    <ArrowRight className="w-4 h-4 text-slate-400 group-hover:text-indigo-500 transition-transform group-hover:translate-x-0.5" />
                  </div>
                  <div className="space-y-1">
                    <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                      {card.title}
                    </h3>
                    <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                      {card.desc}
                    </p>
                  </div>
                </div>
              </button>
            );
          })}
        </div>
      </section>

      {/* Runtime, Storage & Recent Projects */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        {/* Local Storage & Model Status */}
        <section className="lg:col-span-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0D1424] p-6 space-y-5">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-semibold text-slate-900 dark:text-white">
              {t.home.storageAndRuntime}
            </h2>
            <div className="flex items-center gap-1.5 text-xs font-medium text-slate-600 dark:text-slate-300">
              {networkMode === 'offline' ? (
                <WifiOff className="w-3.5 h-3.5 text-amber-500" />
              ) : (
                <Wifi className="w-3.5 h-3.5 text-emerald-500" />
              )}
              <span>{networkMode === 'offline' ? t.common.offlineMode : t.common.onlineMode}</span>
            </div>
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between text-xs text-slate-600 dark:text-slate-400">
              <span className="inline-flex items-center gap-1.5">
                <HardDrive className="w-3.5 h-3.5" />
                IndexedDB & Cache Storage
              </span>
              <span className="font-mono tabular-nums">
                {formatBytes(storageSummary.usedBytes)}
                {storageSummary.quotaBytes > 0 ? ` / ${formatBytes(storageSummary.quotaBytes)}` : ''}
              </span>
            </div>
            <div className="h-2 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
              <div
                className="h-full bg-gradient-to-r from-violet-600 to-blue-500 transition-all"
                style={{ width: `${Math.max(2, usedPercent)}%` }}
              />
            </div>
            <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums pt-1">
              <span>Models: {formatBytes(storageSummary.modelsBytes)}</span>
              <span>Projects: {formatBytes(storageSummary.projectsBytes)}</span>
            </div>
          </div>

          <div className="border-t border-slate-200 dark:border-slate-800 pt-4 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                {t.home.availableModels}
              </h3>
              <button
                type="button"
                onClick={() => setActiveNav('models')}
                className="text-xs font-medium text-indigo-600 dark:text-indigo-400 hover:underline whitespace-nowrap"
              >
                {t.nav.models}
              </button>
            </div>

            <div className="divide-y divide-slate-200 dark:divide-slate-800">
              {VERIFIED_MODELS.map((model) => {
                const prog = modelProgress[model.id];
                const isDone = prog?.state === 'downloaded' && prog?.verifiedChecksums;
                return (
                  <div key={model.id} className="py-2.5 flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-slate-900 dark:text-slate-100 truncate">
                        {model.name}
                      </p>
                      <p className="text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                        {formatBytes(model.totalSizeBytes)} · {model.license} ·{' '}
                        {model.browserRunnable ? 'ONNX Web' : model.category.toUpperCase()}
                      </p>
                    </div>
                    <span
                      className={`text-xs font-medium whitespace-nowrap shrink-0 ${
                        isDone
                          ? 'text-emerald-600 dark:text-emerald-400'
                          : 'text-slate-500 dark:text-slate-400'
                      }`}
                    >
                      {isDone ? t.common.ready : t.common.notDownloaded}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>
        </section>

        {/* Recent Projects */}
        <section className="lg:col-span-7 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0D1424] p-6 flex flex-col justify-between space-y-4">
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-semibold text-slate-900 dark:text-white">
                {t.home.recentProjects}
              </h2>
              <button
                type="button"
                onClick={() => setActiveNav('projects')}
                className="text-xs font-medium text-indigo-600 dark:text-indigo-400 hover:underline whitespace-nowrap"
              >
                {t.nav.projects}
              </button>
            </div>

            {projects.length === 0 ? (
              <div className="py-12 text-center space-y-3">
                <FolderOpen className="w-8 h-8 text-slate-400 mx-auto" />
                <p className="text-sm text-slate-600 dark:text-slate-400">
                  {t.home.noProjectsYet}
                </p>
                <button
                  type="button"
                  onClick={() => setActiveNav('tts')}
                  className="inline-flex items-center gap-2 rounded-lg border border-slate-300 dark:border-slate-700 px-4 py-2 text-xs font-medium text-slate-800 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
                >
                  {t.home.createFirstTts}
                </button>
              </div>
            ) : (
              <div className="divide-y divide-slate-200 dark:divide-slate-800">
                {projects.slice(0, 5).map((project) => (
                  <div
                    key={project.id}
                    className="py-3 flex items-center justify-between gap-4"
                  >
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-slate-900 dark:text-white truncate">
                        {project.title}
                      </p>
                      <p className="text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                        {project.voiceId ?? 'audio'} · {project.language.toUpperCase()} ·{' '}
                        {project.durationSeconds.toFixed(1)}s · {project.sampleRate / 1000} kHz
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => openProjectInEditor(project)}
                      className="rounded-lg border border-slate-300 dark:border-slate-700 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0"
                    >
                      {t.projects.openInEditor}
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          <p className="text-xs text-slate-500 dark:text-slate-400 border-t border-slate-200 dark:border-slate-800 pt-3">
            {t.common.hardwareBoundNotice}
          </p>
        </section>
      </div>
    </div>
  );
};
