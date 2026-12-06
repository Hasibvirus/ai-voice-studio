import React from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  ExternalLink,
  Pause,
  Play,
  ShieldCheck,
  Trash2,
  WifiOff,
  XCircle,
} from 'lucide-react';
import { VERIFIED_MODELS } from '@/shared/models';
import { useStudio } from '@/src/context/StudioContext';

function formatMb(bytes: number): string {
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export const ModelManagerView: React.FC = () => {
  const {
    t,
    settings,
    networkMode,
    modelProgress,
    downloadModel,
    pauseDownload,
    deleteModel,
    verifyModel,
  } = useStudio();

  const [verifyFeedback, setVerifyFeedback] = React.useState<{
    modelId: string;
    ok: boolean;
    message: string;
  } | null>(null);

  return (
    <div className="space-y-6">
      <div className="space-y-1">
        <h1 className="text-xl lg:text-2xl font-bold text-slate-900 dark:text-white">
          {t.models.title}
        </h1>
        <p className="text-sm text-slate-600 dark:text-slate-400">{t.models.subtitle}</p>
      </div>

      {networkMode === 'offline' && (
        <div className="rounded-xl border border-amber-500/40 bg-amber-500/10 p-4 flex items-start gap-3">
          <WifiOff className="w-5 h-5 text-amber-500 shrink-0 mt-0.5" />
          <div className="space-y-1">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
              {t.models.offlineBlockedTitle}
            </h2>
            <p className="text-xs text-slate-700 dark:text-slate-300">
              {t.models.offlineBlockedBody}
            </p>
          </div>
        </div>
      )}

      <div className="space-y-5">
        {VERIFIED_MODELS.map((model) => {
          const prog = modelProgress[model.id];
          const state = prog?.state ?? 'not_downloaded';
          const downloadedBytes = prog?.downloadedBytes ?? 0;
          const totalBytes = prog?.totalBytes || model.totalSizeBytes;
          const percent = totalBytes > 0 ? Math.min(100, (downloadedBytes / totalBytes) * 100) : 0;

          return (
            <article
              key={model.id}
              className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0D1424] p-6 space-y-5"
            >
              <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-4">
                <div className="space-y-2 max-w-3xl">
                  <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400 font-mono">
                    <span>{model.category.toUpperCase()}</span>
                    <span>·</span>
                    <span>v{model.version}</span>
                    <span>·</span>
                    <span>{model.license}</span>
                    <span>·</span>
                    <span>{model.sampleRate / 1000} kHz</span>
                  </div>
                  <h2 className="text-lg font-semibold text-slate-900 dark:text-white">
                    {model.name}
                  </h2>
                  <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                    {settings.appLanguage === 'bn' ? model.descriptionBn : model.descriptionEn}
                  </p>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    {settings.appLanguage === 'bn' ? model.browserNoteBn : model.browserNoteEn}
                  </p>
                </div>

                {/* Action Controls */}
                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  {state === 'not_downloaded' && (
                    <button
                      type="button"
                      disabled={networkMode === 'offline'}
                      onClick={() => downloadModel(model.id)}
                      className="inline-flex items-center gap-2 rounded-lg bg-indigo-600 hover:bg-indigo-500 disabled:opacity-40 disabled:pointer-events-none px-4 py-2 text-xs font-semibold text-white transition-colors min-h-[40px] whitespace-nowrap"
                    >
                      <Download className="w-4 h-4" />
                      <span>{t.models.downloadModel}</span>
                    </button>
                  )}

                  {(state === 'downloading' || state === 'verifying') && (
                    <>
                      <button
                        type="button"
                        onClick={() => pauseDownload(model.id)}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 px-3.5 py-2 text-xs font-medium text-slate-800 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 min-h-[40px] whitespace-nowrap"
                      >
                        <Pause className="w-3.5 h-3.5" />
                        <span>{t.models.pauseDownload}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => deleteModel(model.id)}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-red-500/40 px-3.5 py-2 text-xs font-medium text-red-600 dark:text-red-400 hover:bg-red-500/10 min-h-[40px] whitespace-nowrap"
                      >
                        <XCircle className="w-3.5 h-3.5" />
                        <span>{t.models.cancelDownload}</span>
                      </button>
                    </>
                  )}

                  {(state === 'paused' || state === 'error') && (
                    <>
                      <button
                        type="button"
                        disabled={networkMode === 'offline'}
                        onClick={() => downloadModel(model.id)}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 disabled:opacity-40 px-4 py-2 text-xs font-semibold text-white min-h-[40px] whitespace-nowrap"
                      >
                        <Play className="w-3.5 h-3.5" />
                        <span>{t.models.resumeDownload}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => deleteModel(model.id)}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-red-500/40 px-3.5 py-2 text-xs font-medium text-red-600 dark:text-red-400 hover:bg-red-500/10 min-h-[40px] whitespace-nowrap"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        <span>{t.models.deleteModel}</span>
                      </button>
                    </>
                  )}

                  {state === 'downloaded' && (
                    <>
                      <button
                        type="button"
                        onClick={async () => {
                          const res = await verifyModel(model.id);
                          setVerifyFeedback({ modelId: model.id, ...res });
                        }}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 px-3.5 py-2 text-xs font-medium text-slate-800 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 min-h-[40px] whitespace-nowrap"
                      >
                        <ShieldCheck className="w-3.5 h-3.5 text-emerald-500" />
                        <span>{t.models.verifyChecksum}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => deleteModel(model.id)}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-red-500/40 px-3.5 py-2 text-xs font-medium text-red-600 dark:text-red-400 hover:bg-red-500/10 min-h-[40px] whitespace-nowrap"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        <span>{t.models.deleteModel}</span>
                      </button>
                    </>
                  )}
                </div>
              </div>

              {/* Download Progress Bar */}
              {state !== 'not_downloaded' && (
                <div className="space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <span className="inline-flex items-center gap-1.5 font-medium text-slate-700 dark:text-slate-200">
                      {state === 'downloaded' && (
                        <CheckCircle2 className="w-4 h-4 text-emerald-500" />
                      )}
                      {state === 'error' && <AlertTriangle className="w-4 h-4 text-red-500" />}
                      <span>
                        {state === 'downloaded'
                          ? t.common.downloaded
                          : state === 'verifying'
                          ? `${t.common.verifying}: ${prog?.currentArtifact ?? ''}`
                          : state === 'downloading'
                          ? `${t.common.downloading}: ${prog?.currentArtifact ?? ''}`
                          : state === 'paused'
                          ? t.common.paused
                          : prog?.errorMessage || t.common.error}
                      </span>
                    </span>
                    <span className="font-mono tabular-nums text-slate-600 dark:text-slate-400">
                      {formatMb(downloadedBytes)} / {formatMb(totalBytes)} ({percent.toFixed(0)}%)
                    </span>
                  </div>
                  <div className="h-2 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
                    <div
                      className={`h-full transition-all ${
                        state === 'error'
                          ? 'bg-red-500'
                          : state === 'downloaded'
                          ? 'bg-emerald-500'
                          : 'bg-gradient-to-r from-violet-600 to-blue-500'
                      }`}
                      style={{ width: `${percent}%` }}
                    />
                  </div>
                </div>
              )}

              {verifyFeedback?.modelId === model.id && (
                <div
                  className={`rounded-lg border px-3.5 py-2.5 text-xs ${
                    verifyFeedback.ok
                      ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
                      : 'border-red-500/40 bg-red-500/10 text-red-700 dark:text-red-300'
                  }`}
                >
                  {verifyFeedback.message}
                </div>
              )}

              {/* Specs Grid */}
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-4 border-t border-slate-200 dark:border-slate-800 pt-4 text-xs">
                <div>
                  <p className="text-slate-500 dark:text-slate-400">{t.models.sizeLabel}</p>
                  <p className="font-mono tabular-nums font-medium text-slate-900 dark:text-slate-100 mt-0.5">
                    {formatMb(model.totalSizeBytes)}
                  </p>
                </div>
                <div>
                  <p className="text-slate-500 dark:text-slate-400">{t.models.storageLabel}</p>
                  <p className="font-mono tabular-nums font-medium text-slate-900 dark:text-slate-100 mt-0.5">
                    {formatMb(model.storageRequiredBytes)} (RAM {model.minRamMb} MB+)
                  </p>
                </div>
                <div>
                  <p className="text-slate-500 dark:text-slate-400">{t.models.languagesLabel}</p>
                  <p className="font-medium text-slate-900 dark:text-slate-100 mt-0.5">
                    {model.languages.slice(0, 5).join(', ').toUpperCase()}
                    {model.languages.length > 5 ? ` +${model.languages.length - 5}` : ''}
                  </p>
                </div>
                <div>
                  <p className="text-slate-500 dark:text-slate-400">{t.models.devicesLabel}</p>
                  <p className="font-medium text-slate-900 dark:text-slate-100 mt-0.5">
                    {model.supportedDevices.join(', ')}
                  </p>
                </div>
                <div>
                  <p className="text-slate-500 dark:text-slate-400">Repository & License</p>
                  <a
                    href={model.repositoryUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 font-medium text-indigo-600 dark:text-indigo-400 hover:underline mt-0.5"
                  >
                    <span>
                      {model.repositoryUrl.includes('github.com') ? 'GitHub Repository' : 'Hugging Face'}
                    </span>
                    <ExternalLink className="w-3 h-3" />
                  </a>
                </div>
              </div>

              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Attribution: {model.attribution}
              </p>
            </article>
          );
        })}
      </div>
    </div>
  );
};
