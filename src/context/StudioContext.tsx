import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { TRANSLATIONS, type TranslationDictionary } from '@/shared/i18n';
import { VERIFIED_MODELS } from '@/shared/models';
import type {
  AudioProjectRecord,
  ModelDownloadProgress,
  NavSectionId,
  NetworkMode,
  ScriptHistoryEntry,
  StorageSummary,
  SubtitleCue,
  TranscriptSegment,
  UserSettings,
  VoiceId,
  VoiceSynthesisSettings,
} from '@/shared/schemas';
import { useOnlineStatus } from '@/src/hooks/useOnlineStatus';
import { asrEngine } from '@/src/services/asrEngineService';
import {
  cancelAndDeleteModel,
  loadInitialModelStatuses,
  pauseModelDownload,
  startOrResumeModelDownload,
  verifyModelCachedFiles,
} from '@/src/services/modelManagerService';
import {
  addScriptHistory,
  DEFAULT_USER_SETTINGS,
  deleteProject,
  deleteScriptHistoryEntry,
  duplicateProjectRecord,
  getProjectAudio,
  getStorageSummary,
  listProjects,
  listScriptHistory,
  loadSettings,
  saveProject,
  saveSettings,
  updateProjectMetadata,
} from '@/src/services/storageService';
import { ttsEngine } from '@/src/services/ttsEngineService';

export interface EditorAudioPayload {
  title: string;
  samples: Float32Array;
  sampleRate: number;
  projectId?: string;
}

export interface QueuedSubtitlePayload {
  title: string;
  segments?: TranscriptSegment[];
  cues?: SubtitleCue[];
  videoFile?: File | null;
  projectId?: string;
}

export interface QueuedTtsRegenPayload {
  title: string;
  text: string;
  language: 'bn' | 'en';
  voiceId: VoiceId;
  voiceSettings?: VoiceSynthesisSettings;
}

interface StudioContextValue {
  activeNav: NavSectionId;
  setActiveNav: (nav: NavSectionId) => void;
  settings: UserSettings;
  updateSettings: (partial: Partial<UserSettings>) => Promise<void>;
  t: TranslationDictionary;
  browserOnline: boolean;
  networkMode: NetworkMode;
  modelProgress: Record<string, ModelDownloadProgress>;
  isMithiDownloaded: boolean;
  isBanglaAsrDownloaded: boolean;
  isWhisperDownloaded: boolean;
  downloadModel: (modelId: string) => Promise<void>;
  pauseDownload: (modelId: string) => Promise<void>;
  deleteModel: (modelId: string) => Promise<void>;
  verifyModel: (modelId: string) => Promise<{ ok: boolean; message: string }>;
  projects: AudioProjectRecord[];
  scriptHistory: ScriptHistoryEntry[];
  storageSummary: StorageSummary;
  refreshData: () => Promise<void>;
  saveAudioProject: (
    project: AudioProjectRecord,
    samples?: Float32Array,
    sampleRate?: number
  ) => Promise<void>;
  updateProjectMeta: (id: string, patch: Partial<AudioProjectRecord>) => Promise<void>;
  duplicateProject: (id: string) => Promise<void>;
  removeProject: (id: string) => Promise<void>;
  recordScriptHistory: (text: string, language: 'bn' | 'en', voiceId: VoiceId) => Promise<void>;
  removeScriptHistory: (id: string) => Promise<void>;
  editorAudio: EditorAudioPayload | null;
  setEditorAudio: (payload: EditorAudioPayload | null) => void;
  openProjectInEditor: (project: AudioProjectRecord) => Promise<void>;
  openSamplesInEditor: (payload: EditorAudioPayload) => void;
  queuedSubtitles: QueuedSubtitlePayload | null;
  clearQueuedSubtitles: () => void;
  sendToSubtitleStudio: (payload: QueuedSubtitlePayload) => void;
  queuedVoiceId: VoiceId | null;
  clearQueuedVoiceId: () => void;
  useVoiceInTts: (voiceId: VoiceId) => void;
  queuedTtsRegen: QueuedTtsRegenPayload | null;
  clearQueuedTtsRegen: () => void;
  regenerateTtsFromProject: (project: AudioProjectRecord) => void;
  bannerError: string | null;
  setBannerError: (msg: string | null) => void;
}

const StudioContext = createContext<StudioContextValue | null>(null);

export const StudioProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [activeNav, setActiveNav] = useState<NavSectionId>('home');
  const [settings, setSettings] = useState<UserSettings>(DEFAULT_USER_SETTINGS);
  const [modelProgress, setModelProgress] = useState<Record<string, ModelDownloadProgress>>({});
  const [projects, setProjects] = useState<AudioProjectRecord[]>([]);
  const [scriptHistory, setScriptHistory] = useState<ScriptHistoryEntry[]>([]);
  const [storageSummary, setStorageSummary] = useState<StorageSummary>({
    usedBytes: 0,
    quotaBytes: 0,
    modelsBytes: 0,
    projectsBytes: 0,
    cacheBytes: 0,
    projectCount: 0,
    historyCount: 0,
  });
  const [editorAudio, setEditorAudio] = useState<EditorAudioPayload | null>(null);
  const [queuedSubtitles, setQueuedSubtitles] = useState<QueuedSubtitlePayload | null>(null);
  const [queuedVoiceId, setQueuedVoiceId] = useState<VoiceId | null>(null);
  const [queuedTtsRegen, setQueuedTtsRegen] = useState<QueuedTtsRegenPayload | null>(null);
  const [bannerError, setBannerError] = useState<string | null>(null);

  const browserOnline = useOnlineStatus();
  const networkMode: NetworkMode =
    !browserOnline || settings.preferOfflineMode ? 'offline' : 'online';

  const t = useMemo(() => TRANSLATIONS[settings.appLanguage], [settings.appLanguage]);

  const refreshData = useCallback(async () => {
    const [loadedSettings, statuses, projectList, historyList, summary] = await Promise.all([
      loadSettings(),
      loadInitialModelStatuses(),
      listProjects(),
      listScriptHistory(),
      getStorageSummary(),
    ]);
    setSettings(loadedSettings);
    setModelProgress(statuses);
    setProjects(projectList);
    setScriptHistory(historyList);
    setStorageSummary(summary);
  }, []);

  useEffect(() => {
    refreshData().catch((err) => {
      setBannerError(err instanceof Error ? err.message : 'Failed to initialize local database');
    });
  }, [refreshData]);

  useEffect(() => {
    const isDark = settings.theme === 'dark';
    document.documentElement.classList.toggle('dark', isDark);
    const metaTheme = document.querySelector('meta[name="theme-color"]');
    if (metaTheme) {
      metaTheme.setAttribute('content', isDark ? '#080D1A' : '#F8FAFC');
    }
  }, [settings.theme]);

  const updateSettings = useCallback(
    async (partial: Partial<UserSettings>) => {
      const next = { ...settings, ...partial };
      setSettings(next);
      await saveSettings(next);
    },
    [settings]
  );

  const isMithiDownloaded = useMemo(() => {
    const p = modelProgress['mithi-v1-edge'];
    return Boolean(p && p.state === 'downloaded' && p.verifiedChecksums);
  }, [modelProgress]);

  const isBanglaAsrDownloaded = useMemo(() => {
    const p = modelProgress['bangla-asr-conformer'];
    return Boolean(p && p.state === 'downloaded' && p.verifiedChecksums);
  }, [modelProgress]);

  const isWhisperDownloaded = useMemo(() => {
    const p = modelProgress['whisper-tiny-onnx'];
    return Boolean(p && p.state === 'downloaded' && p.verifiedChecksums);
  }, [modelProgress]);

  const downloadModel = useCallback(
    async (modelId: string) => {
      const manifest = VERIFIED_MODELS.find((m) => m.id === modelId);
      if (!manifest) return;
      setBannerError(null);
      try {
        await startOrResumeModelDownload(manifest, {
          isOfflineMode: networkMode === 'offline',
          onProgress: (prog) => {
            setModelProgress((prev) => ({ ...prev, [modelId]: prog }));
          },
        });
        const summary = await getStorageSummary();
        setStorageSummary(summary);
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        if (msg === 'OFFLINE_MODE_ACTIVE') {
          setBannerError(t.errors.offlineDownloadBlocked);
        } else if (msg === 'INSUFFICIENT_STORAGE') {
          setBannerError(t.errors.insufficientStorage);
        } else {
          setBannerError(msg);
        }
      }
    },
    [networkMode, t.errors.insufficientStorage, t.errors.offlineDownloadBlocked]
  );

  const pauseDownload = useCallback(async (modelId: string) => {
    await pauseModelDownload(modelId);
  }, []);

  const deleteModel = useCallback(async (modelId: string) => {
    const manifest = VERIFIED_MODELS.find((m) => m.id === modelId);
    if (!manifest) return;
    if (modelId === 'mithi-v1-edge') {
      ttsEngine.terminate();
    } else if (modelId === 'bangla-asr-conformer' || modelId === 'whisper-tiny-onnx') {
      asrEngine.terminate();
    }
    const reset = await cancelAndDeleteModel(manifest);
    setModelProgress((prev) => ({ ...prev, [modelId]: reset }));
    setStorageSummary(await getStorageSummary());
  }, []);

  const verifyModel = useCallback(
    async (modelId: string): Promise<{ ok: boolean; message: string }> => {
      const manifest = VERIFIED_MODELS.find((m) => m.id === modelId);
      if (!manifest) return { ok: false, message: 'Unknown model ID.' };
      const { complete, missingIds, runtimeAssetsMissing } = await verifyModelCachedFiles(manifest);
      if (!complete) {
        setModelProgress((prev) => ({
          ...prev,
          [modelId]: {
            ...(prev[modelId] || {
              modelId,
              downloadedBytes: 0,
              totalBytes: manifest.totalSizeBytes,
              currentArtifact: null,
              completedArtifactIds: [],
              updatedAt: Date.now(),
            }),
            state: 'error',
            verifiedChecksums: false,
            errorMessage: `Missing or corrupt cached artifacts (${missingIds.join(', ')}). Resume download to repair.`,
          },
        }));
        return {
          ok: false,
          message: `Verification failed: missing or invalid ${missingIds.join(', ')}.`,
        };
      }
      if (runtimeAssetsMissing > 0) {
        return {
          ok: true,
          message: `All ${manifest.artifacts.length} model artifacts verified. (${runtimeAssetsMissing} optional runtime cache files will warm on next online run.)`,
        };
      }
      return {
        ok: true,
        message: `All ${manifest.artifacts.length} model artifacts and offline runtime files verified cleanly.`,
      };
    },
    []
  );

  const saveAudioProject = useCallback(
    async (project: AudioProjectRecord, samples?: Float32Array, sampleRate?: number) => {
      const audioData =
        samples && samples.length > 0 && project.audioBlobId
          ? {
              buffer: new Float32Array(samples).buffer,
              mimeType: 'audio/x-float32-pcm',
              sampleRate: sampleRate || project.sampleRate || 24000,
            }
          : undefined;
      await saveProject(project, audioData);
      const [projectList, summary] = await Promise.all([listProjects(), getStorageSummary()]);
      setProjects(projectList);
      setStorageSummary(summary);
    },
    []
  );

  const updateProjectMeta = useCallback(
    async (id: string, patch: Partial<AudioProjectRecord>) => {
      await updateProjectMetadata(id, patch);
      setProjects(await listProjects());
    },
    []
  );

  const duplicateProject = useCallback(async (id: string) => {
    await duplicateProjectRecord(id);
    const [projectList, summary] = await Promise.all([listProjects(), getStorageSummary()]);
    setProjects(projectList);
    setStorageSummary(summary);
  }, []);

  const removeProject = useCallback(async (id: string) => {
    await deleteProject(id);
    const [projectList, summary] = await Promise.all([listProjects(), getStorageSummary()]);
    setProjects(projectList);
    setStorageSummary(summary);
  }, []);

  const recordScriptHistory = useCallback(
    async (text: string, language: 'bn' | 'en', voiceId: VoiceId) => {
      const trimmed = text.trim();
      if (!trimmed) return;
      await addScriptHistory({
        id: `hist_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
        text: trimmed,
        language,
        voiceId,
        wordCount: trimmed.split(/\s+/).filter(Boolean).length,
        charCount: trimmed.length,
        savedAt: Date.now(),
      });
      setScriptHistory(await listScriptHistory());
    },
    []
  );

  const removeScriptHistory = useCallback(async (id: string) => {
    await deleteScriptHistoryEntry(id);
    setScriptHistory(await listScriptHistory());
  }, []);

  const openProjectInEditor = useCallback(async (project: AudioProjectRecord) => {
    if (!project.audioBlobId) {
      if (project.subtitles?.length || project.transcriptData) {
        setQueuedSubtitles({
          title: project.title,
          cues: project.subtitles,
          segments: project.transcriptData?.segments,
          projectId: project.id,
        });
        setActiveNav('subtitles');
        return;
      }
      setBannerError('This project does not have an attached local audio recording.');
      return;
    }
    const stored = await getProjectAudio(project.audioBlobId);
    if (!stored) {
      setBannerError('Local audio buffer for this project was not found in IndexedDB.');
      return;
    }
    const samples = new Float32Array(stored.data);
    setEditorAudio({
      title: project.title,
      samples,
      sampleRate: stored.sampleRate || project.sampleRate || 24000,
      projectId: project.id,
    });
    setActiveNav('editor');
  }, []);

  const openSamplesInEditor = useCallback((payload: EditorAudioPayload) => {
    setEditorAudio(payload);
    setActiveNav('editor');
  }, []);

  const clearQueuedSubtitles = useCallback(() => setQueuedSubtitles(null), []);

  const sendToSubtitleStudio = useCallback((payload: QueuedSubtitlePayload) => {
    setQueuedSubtitles(payload);
    setActiveNav('subtitles');
  }, []);

  const clearQueuedVoiceId = useCallback(() => setQueuedVoiceId(null), []);

  const useVoiceInTts = useCallback((voiceId: VoiceId) => {
    setQueuedVoiceId(voiceId);
    setActiveNav('tts');
  }, []);

  const clearQueuedTtsRegen = useCallback(() => setQueuedTtsRegen(null), []);

  const regenerateTtsFromProject = useCallback((project: AudioProjectRecord) => {
    setQueuedTtsRegen({
      title: project.title,
      text: project.scriptText,
      language: project.language,
      voiceId: project.voiceId || settings.defaultVoiceId,
      voiceSettings: project.voiceSettings,
    });
    setActiveNav('tts');
  }, [settings.defaultVoiceId]);

  return (
    <StudioContext.Provider
      value={{
        activeNav,
        setActiveNav,
        settings,
        updateSettings,
        t,
        browserOnline,
        networkMode,
        modelProgress,
        isMithiDownloaded,
        isBanglaAsrDownloaded,
        isWhisperDownloaded,
        downloadModel,
        pauseDownload,
        deleteModel,
        verifyModel,
        projects,
        scriptHistory,
        storageSummary,
        refreshData,
        saveAudioProject,
        updateProjectMeta,
        duplicateProject,
        removeProject,
        recordScriptHistory,
        removeScriptHistory,
        editorAudio,
        setEditorAudio,
        openProjectInEditor,
        openSamplesInEditor,
        queuedSubtitles,
        clearQueuedSubtitles,
        sendToSubtitleStudio,
        queuedVoiceId,
        clearQueuedVoiceId,
        useVoiceInTts,
        queuedTtsRegen,
        clearQueuedTtsRegen,
        regenerateTtsFromProject,
        bannerError,
        setBannerError,
      }}
    >
      {children}
    </StudioContext.Provider>
  );
};

export function useStudio(): StudioContextValue {
  const ctx = useContext(StudioContext);
  if (!ctx) throw new Error('useStudio must be used inside StudioProvider');
  return ctx;
}
