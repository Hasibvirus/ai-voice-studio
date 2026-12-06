import React, { useMemo, useState } from 'react';
import {
  Captions,
  Copy,
  Download,
  Edit3,
  FolderOpen,
  LayoutGrid,
  List,
  RefreshCw,
  Search,
  Sliders,
  Star,
  Trash2,
  Upload,
} from 'lucide-react';
import { MITHI_VOICE_PROFILES } from '@/shared/models';
import type {
  AudioProjectRecord,
  BackupConflictStrategy,
  BackupInspectionResult,
  StudioBackupPayload,
} from '@/shared/schemas';
import { useStudio } from '@/src/context/StudioContext';
import {
  exportStudioBackup,
  importStudioBackup,
  inspectStudioBackup,
} from '@/src/services/storageService';

type CategoryFilter = 'all' | AudioProjectRecord['type'];
type DateFilter = 'all' | 'today' | '7d' | '30d';

export const ProjectsView: React.FC = () => {
  const {
    t,
    projects,
    updateProjectMeta,
    duplicateProject,
    removeProject,
    openProjectInEditor,
    sendToSubtitleStudio,
    regenerateTtsFromProject,
    refreshData,
    setActiveNav,
  } = useStudio();

  const [searchQuery, setSearchQuery] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<CategoryFilter>('all');
  const [voiceFilter, setVoiceFilter] = useState<string>('all');
  const [dateFilter, setDateFilter] = useState<DateFilter>('all');
  const [favoritesOnly, setFavoritesOnly] = useState(false);
  const [viewMode, setViewMode] = useState<'list' | 'grid'>('list');

  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameText, setRenameText] = useState('');
  const [pendingDeleteId, setPendingDeleteId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  // Backup & Restore state
  const [includeAudioInBackup, setIncludeAudioInBackup] = useState(true);
  const [pendingRestore, setPendingRestore] = useState<{
    inspection: BackupInspectionResult;
    payload: StudioBackupPayload;
    fileName: string;
  } | null>(null);
  const [conflictStrategy, setConflictStrategy] = useState<BackupConflictStrategy>('keep_both');

  const filteredProjects = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const now = Date.now();
    const cutoff =
      dateFilter === 'today'
        ? now - 24 * 60 * 60 * 1000
        : dateFilter === '7d'
        ? now - 7 * 24 * 60 * 60 * 1000
        : dateFilter === '30d'
        ? now - 30 * 24 * 60 * 60 * 1000
        : 0;

    return projects.filter((p) => {
      if (categoryFilter !== 'all' && p.type !== categoryFilter) return false;
      if (voiceFilter !== 'all' && (p.voiceId || 'none') !== voiceFilter) return false;
      if (favoritesOnly && !p.isFavorite) return false;
      if (cutoff > 0 && p.updatedAt < cutoff) return false;
      if (q) {
        const hay = `${p.title} ${p.scriptText} ${p.voiceId ?? ''} ${p.tags.join(' ')}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [projects, searchQuery, categoryFilter, voiceFilter, favoritesOnly, dateFilter]);

  const handleExportBackup = async () => {
    try {
      const payload = await exportStudioBackup({ includeAudio: includeAudioInBackup });
      const jsonText = JSON.stringify(payload);
      const suggestedName = `ai-voice-studio-backup-${new Date().toISOString().slice(0, 10)}.json`;

      // Try File System Access API picker where supported (secure user-chosen directory), else Blob download
      const win = window as unknown as {
        showSaveFilePicker?: (opts: unknown) => Promise<{
          createWritable: () => Promise<{ write: (data: string) => Promise<void>; close: () => Promise<void> }>;
        }>;
      };
      if (typeof win.showSaveFilePicker === 'function') {
        try {
          const handle = await win.showSaveFilePicker({
            suggestedName,
            types: [{ description: 'AI Voice Studio Backup JSON', accept: { 'application/json': ['.json'] } }],
          });
          const writable = await handle.createWritable();
          await writable.write(jsonText);
          await writable.close();
          setFeedback(
            `Saved backup (${payload.projects.length} projects, ${
              includeAudioInBackup ? 'with audio' : 'metadata only'
            }).`
          );
          return;
        } catch (err) {
          if (err instanceof DOMException && err.name === 'AbortError') return;
        }
      }

      const blob = new Blob([jsonText], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = suggestedName;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      setFeedback(
        `Exported backup (${payload.projects.length} projects, ${
          includeAudioInBackup ? 'with audio buffers' : 'metadata only'
        }).`
      );
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : 'Failed to export backup.');
    }
  };

  const handleInspectBackupFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const text = await file.text();
      const { inspection, payload } = await inspectStudioBackup(text);
      if (!inspection.valid || !payload) {
        setFeedback(inspection.error || 'Invalid backup JSON file.');
        return;
      }
      setPendingRestore({ inspection, payload, fileName: file.name });
      setFeedback(null);
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : 'Unable to read backup file.');
    }
  };

  const handleApplyRestore = async () => {
    if (!pendingRestore) return;
    try {
      const res = await importStudioBackup(pendingRestore.payload, conflictStrategy);
      await refreshData();
      setFeedback(`Restore complete: imported ${res.imported} project(s), skipped ${res.skipped}.`);
      setPendingRestore(null);
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : 'Restore failed.');
    }
  };

  const handleCommitRename = async (id: string) => {
    const trimmed = renameText.trim();
    if (trimmed) {
      await updateProjectMeta(id, { title: trimmed });
      setFeedback(`Renamed project to "${trimmed}".`);
    }
    setRenamingId(null);
  };

  return (
    <div className="space-y-6">
      {/* Header + Backup Actions */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl lg:text-2xl font-bold text-slate-900 dark:text-white">
            {t.projects.title}
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-400">{t.projects.subtitle}</p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <label className="inline-flex items-center gap-1.5 text-xs text-slate-600 dark:text-slate-300 mr-1 cursor-pointer">
            <input
              type="checkbox"
              checked={includeAudioInBackup}
              onChange={(e) => setIncludeAudioInBackup(e.target.checked)}
              className="rounded accent-indigo-600"
            />
            <span>{t.projects.includeAudioToggle}</span>
          </label>

          <button
            type="button"
            onClick={handleExportBackup}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 px-3.5 py-2 text-xs font-medium text-slate-800 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" />
            <span>{t.projects.exportBackup}</span>
          </button>

          <label className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 px-3.5 py-2 text-xs font-semibold text-white cursor-pointer whitespace-nowrap">
            <Upload className="w-3.5 h-3.5" />
            <span>{t.projects.importBackup}</span>
            <input
              type="file"
              accept="application/json,.json"
              onChange={handleInspectBackupFile}
              className="hidden"
            />
          </label>
        </div>
      </div>

      {feedback && (
        <div className="rounded-xl border border-indigo-500/30 bg-indigo-500/10 px-4 py-3 text-xs text-indigo-700 dark:text-indigo-300">
          {feedback}
        </div>
      )}

      {/* Restore Preview Modal/Card */}
      {pendingRestore && (
        <section className="rounded-xl border border-amber-500/40 bg-white dark:bg-[#0D1424] p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
                {t.projects.restorePreviewTitle}: {pendingRestore.fileName}
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Schema v{pendingRestore.inspection.schemaVersion} ·{' '}
                {pendingRestore.inspection.projectCount} projects ·{' '}
                {pendingRestore.inspection.audioBlobCount} audio tracks ·{' '}
                {(pendingRestore.inspection.estimatedBytes / 1024).toFixed(1)} KB
                {pendingRestore.inspection.duplicateIds.length > 0
                  ? ` · ${pendingRestore.inspection.duplicateIds.length} duplicate ID(s) detected`
                  : ''}
              </p>
            </div>
            <button
              type="button"
              onClick={() => setPendingRestore(null)}
              className="text-xs text-slate-500 hover:text-slate-900 dark:hover:text-white"
            >
              {t.common.cancel}
            </button>
          </div>

          {pendingRestore.inspection.projectsPreview.length > 0 && (
            <div className="max-h-36 overflow-y-auto rounded-lg border border-slate-200 dark:border-slate-800 divide-y divide-slate-200 dark:divide-slate-800 text-xs">
              {pendingRestore.inspection.projectsPreview.map((item) => (
                <div key={item.id} className="px-3 py-2 flex items-center justify-between gap-3">
                  <span className="font-medium text-slate-800 dark:text-slate-200 truncate">
                    {item.title}
                  </span>
                  <span className="font-mono text-slate-500 shrink-0">
                    {item.type.toUpperCase()} · {item.language.toUpperCase()}
                  </span>
                </div>
              ))}
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            <label className="flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300">
              <span>{t.projects.conflictStrategyLabel}:</span>
              <select
                value={conflictStrategy}
                onChange={(e) => setConflictStrategy(e.target.value as BackupConflictStrategy)}
                className="rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#070B14] px-2.5 py-1.5 text-xs"
              >
                <option value="keep_both">Keep Both (Clone with new ID)</option>
                <option value="overwrite">Overwrite Existing</option>
                <option value="skip">Skip Duplicates</option>
              </select>
            </label>

            <button
              type="button"
              onClick={handleApplyRestore}
              className="rounded-lg bg-emerald-600 hover:bg-emerald-500 px-4 py-2 text-xs font-semibold text-white"
            >
              Confirm & Restore Backup
            </button>
          </div>
        </section>
      )}

      {/* Search & Filter Toolbar */}
      {projects.length > 0 && (
        <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0D1424] p-4 flex flex-wrap items-center gap-3">
          <div className="relative flex-1 min-w-[200px]">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={t.projects.searchPlaceholder}
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#070B14] pl-8 pr-3 py-2 text-xs text-slate-900 dark:text-slate-100"
            />
          </div>

          <select
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value as CategoryFilter)}
            className="rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#070B14] px-2.5 py-2 text-xs text-slate-800 dark:text-slate-200"
          >
            <option value="all">{t.projects.allTypes}</option>
            <option value="tts">TTS</option>
            <option value="stt">Speech to Text</option>
            <option value="subtitle">Subtitles</option>
            <option value="edited_audio">Audio Editor</option>
          </select>

          <select
            value={voiceFilter}
            onChange={(e) => setVoiceFilter(e.target.value)}
            className="rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#070B14] px-2.5 py-2 text-xs text-slate-800 dark:text-slate-200"
          >
            <option value="all">All Voices</option>
            {MITHI_VOICE_PROFILES.map((v) => (
              <option key={v.id} value={v.id}>
                {v.name} ({v.nameBn})
              </option>
            ))}
          </select>

          <select
            value={dateFilter}
            onChange={(e) => setDateFilter(e.target.value as DateFilter)}
            className="rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#070B14] px-2.5 py-2 text-xs text-slate-800 dark:text-slate-200"
          >
            <option value="all">Any Date</option>
            <option value="today">Last 24 Hours</option>
            <option value="7d">Last 7 Days</option>
            <option value="30d">Last 30 Days</option>
          </select>

          <button
            type="button"
            onClick={() => setFavoritesOnly((prev) => !prev)}
            className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-2 text-xs font-medium transition-colors ${
              favoritesOnly
                ? 'border-amber-500/60 bg-amber-500/15 text-amber-600 dark:text-amber-300'
                : 'border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300'
            }`}
          >
            <Star className={`w-3.5 h-3.5 ${favoritesOnly ? 'fill-amber-400 text-amber-400' : ''}`} />
            <span>{t.projects.favoritesOnly}</span>
          </button>

          <div className="flex items-center border border-slate-300 dark:border-slate-700 rounded-lg overflow-hidden">
            <button
              type="button"
              onClick={() => setViewMode('list')}
              aria-label="List view"
              className={`p-2 ${
                viewMode === 'list'
                  ? 'bg-indigo-600 text-white'
                  : 'text-slate-500 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <List className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => setViewMode('grid')}
              aria-label="Grid view"
              className={`p-2 ${
                viewMode === 'grid'
                  ? 'bg-indigo-600 text-white'
                  : 'text-slate-500 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <LayoutGrid className="w-3.5 h-3.5" />
            </button>
          </div>
        </section>
      )}

      {/* Project List / Grid */}
      {projects.length === 0 ? (
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0D1424] p-12 text-center space-y-4">
          <FolderOpen className="w-8 h-8 text-slate-400 mx-auto" />
          <div className="space-y-1">
            <h2 className="text-base font-semibold text-slate-900 dark:text-white">
              {t.projects.emptyTitle}
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">{t.projects.emptyBody}</p>
          </div>
          <button
            type="button"
            onClick={() => setActiveNav('tts')}
            className="rounded-lg bg-indigo-600 hover:bg-indigo-500 px-4 py-2 text-xs font-semibold text-white"
          >
            {t.home.createFirstTts}
          </button>
        </div>
      ) : filteredProjects.length === 0 ? (
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0D1424] p-10 text-center space-y-2">
          <p className="text-sm font-medium text-slate-700 dark:text-slate-300">
            No saved projects match your current filters.
          </p>
        </div>
      ) : (
        <div
          className={
            viewMode === 'grid'
              ? 'grid grid-cols-1 md:grid-cols-2 gap-4'
              : 'rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0D1424] divide-y divide-slate-200 dark:divide-slate-800'
          }
        >
          {filteredProjects.map((project) => (
            <div
              key={project.id}
              className={
                viewMode === 'grid'
                  ? 'rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0D1424] p-5 flex flex-col justify-between gap-4'
                  : 'p-4 lg:p-5 flex flex-col xl:flex-row xl:items-center justify-between gap-4'
              }
            >
              <div className="min-w-0 space-y-1.5 flex-1">
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => updateProjectMeta(project.id, { isFavorite: !project.isFavorite })}
                    aria-label="Toggle favorite"
                    className="text-slate-400 hover:text-amber-400 shrink-0"
                  >
                    <Star
                      className={`w-4 h-4 ${
                        project.isFavorite ? 'fill-amber-400 text-amber-400' : ''
                      }`}
                    />
                  </button>

                  {renamingId === project.id ? (
                    <div className="flex items-center gap-1.5 flex-1">
                      <input
                        type="text"
                        value={renameText}
                        onChange={(e) => setRenameText(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') handleCommitRename(project.id);
                          if (e.key === 'Escape') setRenamingId(null);
                        }}
                        autoFocus
                        className="rounded border border-indigo-500 bg-slate-50 dark:bg-[#070B14] px-2 py-1 text-xs text-slate-900 dark:text-white flex-1"
                      />
                      <button
                        type="button"
                        onClick={() => handleCommitRename(project.id)}
                        className="rounded bg-indigo-600 px-2.5 py-1 text-xs font-semibold text-white"
                      >
                        OK
                      </button>
                    </div>
                  ) : (
                    <h2 className="text-sm font-semibold text-slate-900 dark:text-white truncate">
                      {project.title}
                    </h2>
                  )}
                </div>

                <p className="text-xs text-slate-500 dark:text-slate-400 line-clamp-2">
                  {project.scriptText}
                </p>
                <p className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
                  {project.type.toUpperCase()} · {project.voiceId ?? 'local'} ·{' '}
                  {project.language.toUpperCase()} · {project.durationSeconds.toFixed(1)}s ·{' '}
                  {new Date(project.updatedAt).toLocaleDateString()}
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                {project.audioBlobId && (
                  <button
                    type="button"
                    onClick={() => openProjectInEditor(project)}
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-300 dark:border-slate-700 px-2.5 py-1.5 text-xs font-medium text-slate-800 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap"
                  >
                    <Sliders className="w-3.5 h-3.5" />
                    <span>{t.projects.openInEditor}</span>
                  </button>
                )}

                {(project.subtitles?.length || project.transcriptData) && (
                  <button
                    type="button"
                    onClick={() =>
                      sendToSubtitleStudio({
                        title: project.title,
                        cues: project.subtitles,
                        segments: project.transcriptData?.segments,
                        projectId: project.id,
                      })
                    }
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-300 dark:border-slate-700 px-2.5 py-1.5 text-xs font-medium text-slate-800 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap"
                  >
                    <Captions className="w-3.5 h-3.5" />
                    <span>Subtitles</span>
                  </button>
                )}

                {project.type === 'tts' && (
                  <button
                    type="button"
                    onClick={() => regenerateTtsFromProject(project)}
                    className="inline-flex items-center gap-1 rounded-lg border border-indigo-500/40 bg-indigo-500/10 px-2.5 py-1.5 text-xs font-medium text-indigo-700 dark:text-indigo-300 hover:bg-indigo-500/20 whitespace-nowrap"
                  >
                    <RefreshCw className="w-3.5 h-3.5" />
                    <span>{t.projects.regenerateTts}</span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => {
                    setRenamingId(project.id);
                    setRenameText(project.title);
                  }}
                  title={t.common.rename}
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-300 dark:border-slate-700 p-1.5 text-xs text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
                >
                  <Edit3 className="w-3.5 h-3.5" />
                </button>

                <button
                  type="button"
                  onClick={async () => {
                    await duplicateProject(project.id);
                    setFeedback(`Duplicated "${project.title}".`);
                  }}
                  title={t.common.duplicate}
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-300 dark:border-slate-700 p-1.5 text-xs text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
                >
                  <Copy className="w-3.5 h-3.5" />
                </button>

                {pendingDeleteId === project.id ? (
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => {
                        removeProject(project.id);
                        setPendingDeleteId(null);
                      }}
                      className="rounded-lg bg-red-600 hover:bg-red-500 px-2.5 py-1.5 text-xs font-semibold text-white"
                    >
                      {t.common.confirmDelete}
                    </button>
                    <button
                      type="button"
                      onClick={() => setPendingDeleteId(null)}
                      className="rounded-lg border border-slate-300 dark:border-slate-700 px-2 py-1.5 text-xs text-slate-600 dark:text-slate-300"
                    >
                      {t.common.cancel}
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => setPendingDeleteId(project.id)}
                    title={t.common.delete}
                    className="inline-flex items-center gap-1 rounded-lg border border-red-500/40 p-1.5 text-xs text-red-600 dark:text-red-400 hover:bg-red-500/10"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
