import { openDB, type DBSchema, type IDBPDatabase } from 'idb';
import type {
  AudioProjectRecord,
  BackupConflictStrategy,
  BackupInspectionResult,
  ModelDownloadProgress,
  ScriptHistoryEntry,
  StorageSummary,
  StudioBackupPayload,
  UserSettings,
  VoiceId,
} from '@/shared/schemas';

export const MODEL_CACHE_NAME = 'ai-voice-studio-models-v1';

interface StoredAudioBlob {
  id: string;
  data: ArrayBuffer;
  mimeType: string;
  sampleRate: number;
  updatedAt: number;
}

interface StoredDraft {
  id: string;
  text: string;
  language: 'bn' | 'en';
  voiceId: VoiceId;
  updatedAt: number;
}

interface StudioDB extends DBSchema {
  projects: {
    key: string;
    value: AudioProjectRecord;
    indexes: { 'by-updated': number };
  };
  audioBlobs: {
    key: string;
    value: StoredAudioBlob;
  };
  scriptHistory: {
    key: string;
    value: ScriptHistoryEntry;
    indexes: { 'by-saved': number };
  };
  modelProgress: {
    key: string;
    value: ModelDownloadProgress;
  };
  settings: {
    key: string;
    value: UserSettings;
  };
  drafts: {
    key: string;
    value: StoredDraft;
  };
}

export const DEFAULT_USER_SETTINGS: UserSettings = {
  appLanguage: 'en',
  theme: 'dark',
  defaultAudioFormat: 'wav',
  defaultSampleRate: 24000,
  defaultVoiceId: 'jahnavi',
  defaultExportFolderLabel: 'Browser Downloads / Device Storage',
  preferOfflineMode: false,
  wifiOnlyModelDownloads: false,
  preferWebGpu: true,
  autoSaveProjects: true,
  autoSaveDrafts: true,
  keepLocalOnly: true,
  allowOptionalCloudBackup: false,
};

let dbPromise: Promise<IDBPDatabase<StudioDB>> | null = null;

export function getStudioDb(): Promise<IDBPDatabase<StudioDB>> {
  if (!dbPromise) {
    dbPromise = openDB<StudioDB>('ai_voice_studio_db', 2, {
      upgrade(db) {
        if (!db.objectStoreNames.contains('projects')) {
          const store = db.createObjectStore('projects', { keyPath: 'id' });
          store.createIndex('by-updated', 'updatedAt');
        }
        if (!db.objectStoreNames.contains('audioBlobs')) {
          db.createObjectStore('audioBlobs', { keyPath: 'id' });
        }
        if (!db.objectStoreNames.contains('scriptHistory')) {
          const hist = db.createObjectStore('scriptHistory', { keyPath: 'id' });
          hist.createIndex('by-saved', 'savedAt');
        }
        if (!db.objectStoreNames.contains('modelProgress')) {
          db.createObjectStore('modelProgress', { keyPath: 'modelId' });
        }
        if (!db.objectStoreNames.contains('settings')) {
          db.createObjectStore('settings');
        }
        if (!db.objectStoreNames.contains('drafts')) {
          db.createObjectStore('drafts', { keyPath: 'id' });
        }
      },
    });
  }
  return dbPromise;
}

export async function loadSettings(): Promise<UserSettings> {
  const db = await getStudioDb();
  const stored = await db.get('settings', 'user_settings');
  return stored ? { ...DEFAULT_USER_SETTINGS, ...stored } : DEFAULT_USER_SETTINGS;
}

export async function saveSettings(settings: UserSettings): Promise<void> {
  const db = await getStudioDb();
  await db.put('settings', settings, 'user_settings');
}

export async function loadDraft(): Promise<StoredDraft | undefined> {
  const db = await getStudioDb();
  return db.get('drafts', 'tts_active_draft');
}

export async function saveDraft(draft: Omit<StoredDraft, 'id'>): Promise<void> {
  const db = await getStudioDb();
  await db.put('drafts', { ...draft, id: 'tts_active_draft' });
}

export async function listProjects(): Promise<AudioProjectRecord[]> {
  const db = await getStudioDb();
  const all = await db.getAll('projects');
  return all.sort((a, b) => b.updatedAt - a.updatedAt);
}

export async function saveProject(
  project: AudioProjectRecord,
  audioData?: { buffer: ArrayBuffer; mimeType: string; sampleRate: number }
): Promise<void> {
  const db = await getStudioDb();
  const tx = db.transaction(['projects', 'audioBlobs'], 'readwrite');
  await tx.objectStore('projects').put(project);
  if (audioData && project.audioBlobId) {
    await tx.objectStore('audioBlobs').put({
      id: project.audioBlobId,
      data: audioData.buffer,
      mimeType: audioData.mimeType,
      sampleRate: audioData.sampleRate,
      updatedAt: Date.now(),
    });
  }
  await tx.done;
}

export async function updateProjectMetadata(
  projectId: string,
  patch: Partial<AudioProjectRecord>
): Promise<AudioProjectRecord | null> {
  const db = await getStudioDb();
  const existing = await db.get('projects', projectId);
  if (!existing) return null;
  const updated: AudioProjectRecord = {
    ...existing,
    ...patch,
    id: existing.id,
    updatedAt: Date.now(),
  };
  await db.put('projects', updated);
  return updated;
}

export async function duplicateProjectRecord(projectId: string): Promise<AudioProjectRecord | null> {
  const db = await getStudioDb();
  const existing = await db.get('projects', projectId);
  if (!existing) return null;

  const now = Date.now();
  const newId = `proj_${now}_${Math.random().toString(36).slice(2, 6)}`;
  const newBlobId = existing.audioBlobId ? `blob_${newId}` : undefined;

  const clone: AudioProjectRecord = {
    ...existing,
    id: newId,
    title: `${existing.title} (Copy)`,
    audioBlobId: newBlobId,
    createdAt: now,
    updatedAt: now,
  };

  const existingBlob = existing.audioBlobId
    ? await db.get('audioBlobs', existing.audioBlobId)
    : undefined;

  const tx = db.transaction(['projects', 'audioBlobs'], 'readwrite');
  await tx.objectStore('projects').put(clone);
  if (existingBlob && newBlobId) {
    await tx.objectStore('audioBlobs').put({
      id: newBlobId,
      data: existingBlob.data.slice(0),
      mimeType: existingBlob.mimeType,
      sampleRate: existingBlob.sampleRate,
      updatedAt: now,
    });
  }
  await tx.done;
  return clone;
}

export async function getProjectAudio(blobId: string): Promise<StoredAudioBlob | undefined> {
  const db = await getStudioDb();
  return db.get('audioBlobs', blobId);
}

export async function deleteProject(projectId: string): Promise<void> {
  const db = await getStudioDb();
  const project = await db.get('projects', projectId);
  const tx = db.transaction(['projects', 'audioBlobs'], 'readwrite');
  await tx.objectStore('projects').delete(projectId);
  if (project?.audioBlobId) {
    await tx.objectStore('audioBlobs').delete(project.audioBlobId);
  }
  await tx.done;
}

export async function listScriptHistory(): Promise<ScriptHistoryEntry[]> {
  const db = await getStudioDb();
  const items = await db.getAll('scriptHistory');
  return items.sort((a, b) => b.savedAt - a.savedAt).slice(0, 60);
}

export async function addScriptHistory(entry: ScriptHistoryEntry): Promise<void> {
  const db = await getStudioDb();
  const existing = await listScriptHistory();
  if (existing.length > 0 && existing[0].text.trim() === entry.text.trim()) {
    return;
  }
  await db.put('scriptHistory', entry);
  if (existing.length >= 60) {
    const oldest = existing.slice(59);
    const tx = db.transaction('scriptHistory', 'readwrite');
    for (const item of oldest) {
      await tx.store.delete(item.id);
    }
    await tx.done;
  }
}

export async function deleteScriptHistoryEntry(id: string): Promise<void> {
  const db = await getStudioDb();
  await db.delete('scriptHistory', id);
}

export async function getModelProgressRecord(
  modelId: string
): Promise<ModelDownloadProgress | undefined> {
  const db = await getStudioDb();
  return db.get('modelProgress', modelId);
}

export async function saveModelProgressRecord(progress: ModelDownloadProgress): Promise<void> {
  const db = await getStudioDb();
  await db.put('modelProgress', progress);
}

export async function deleteModelProgressRecord(modelId: string): Promise<void> {
  const db = await getStudioDb();
  await db.delete('modelProgress', modelId);
}

export async function getStorageSummary(): Promise<StorageSummary> {
  const db = await getStudioDb();
  const [projects, blobs, history] = await Promise.all([
    db.getAll('projects'),
    db.getAll('audioBlobs'),
    db.getAll('scriptHistory'),
  ]);

  const projectsBytes = blobs.reduce((acc, b) => acc + b.data.byteLength, 0);

  let modelsBytes = 0;
  if (typeof caches !== 'undefined') {
    try {
      const cache = await caches.open(MODEL_CACHE_NAME);
      const keys = await cache.keys();
      for (const req of keys) {
        const res = await cache.match(req);
        if (res) {
          const cl = res.headers.get('content-length');
          if (cl) {
            modelsBytes += Number(cl) || 0;
          } else {
            const ab = await res.clone().arrayBuffer();
            modelsBytes += ab.byteLength;
          }
        }
      }
    } catch {
      // Cache estimation unavailable
    }
  }

  let usedBytes = projectsBytes + modelsBytes;
  let quotaBytes = 0;
  if (typeof navigator !== 'undefined' && navigator.storage?.estimate) {
    try {
      const est = await navigator.storage.estimate();
      usedBytes = est.usage ?? usedBytes;
      quotaBytes = est.quota ?? 0;
    } catch {
      // ignore
    }
  }

  return {
    usedBytes,
    quotaBytes,
    modelsBytes,
    projectsBytes,
    cacheBytes: Math.max(0, usedBytes - projectsBytes - modelsBytes),
    projectCount: projects.length,
    historyCount: history.length,
  };
}

function arrayBufferToBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  let binary = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}

function base64ToArrayBuffer(base64: string): ArrayBuffer {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes.buffer;
}

export async function exportStudioBackup(options?: {
  includeAudio?: boolean;
}): Promise<StudioBackupPayload> {
  const includeAudio = options?.includeAudio !== false;
  const db = await getStudioDb();
  const [settings, projects, scriptHistory, blobs] = await Promise.all([
    loadSettings(),
    listProjects(),
    listScriptHistory(),
    includeAudio ? db.getAll('audioBlobs') : Promise.resolve([]),
  ]);

  const audioBlobsBase64: StudioBackupPayload['audioBlobsBase64'] = {};
  if (includeAudio) {
    for (const blob of blobs) {
      audioBlobsBase64[blob.id] = {
        mimeType: blob.mimeType,
        sampleRate: blob.sampleRate,
        base64: arrayBufferToBase64(blob.data),
      };
    }
  }

  return {
    schemaVersion: 2,
    appName: 'AI Voice Studio',
    appVersion: '4.0.0',
    exportedAt: Date.now(),
    includesAudio: includeAudio,
    settings,
    projects,
    scriptHistory,
    audioBlobsBase64,
  };
}

export async function inspectStudioBackup(rawText: string): Promise<{
  inspection: BackupInspectionResult;
  payload: StudioBackupPayload | null;
}> {
  try {
    const parsed = JSON.parse(rawText) as StudioBackupPayload;
    if (
      !parsed ||
      (parsed.schemaVersion !== 1 && parsed.schemaVersion !== 2) ||
      !Array.isArray(parsed.projects)
    ) {
      return {
        inspection: {
          valid: false,
          schemaVersion: 0,
          exportedAt: 0,
          includesAudio: false,
          projectCount: 0,
          historyCount: 0,
          audioBlobCount: 0,
          estimatedBytes: rawText.length,
          duplicateIds: [],
          projectsPreview: [],
          error: 'Unrecognized backup schema version or malformed project list.',
        },
        payload: null,
      };
    }

    const existing = await listProjects();
    const existingIds = new Set(existing.map((p) => p.id));
    const duplicateIds = parsed.projects
      .filter((p) => existingIds.has(p.id))
      .map((p) => p.id);

    const blobKeys = Object.keys(parsed.audioBlobsBase64 || {});

    return {
      inspection: {
        valid: true,
        schemaVersion: parsed.schemaVersion,
        exportedAt: parsed.exportedAt || 0,
        includesAudio: parsed.includesAudio ?? blobKeys.length > 0,
        projectCount: parsed.projects.length,
        historyCount: Array.isArray(parsed.scriptHistory) ? parsed.scriptHistory.length : 0,
        audioBlobCount: blobKeys.length,
        estimatedBytes: rawText.length,
        duplicateIds,
        projectsPreview: parsed.projects.slice(0, 12).map((p) => ({
          id: p.id,
          title: p.title,
          type: p.type,
          updatedAt: p.updatedAt,
          language: p.language,
        })),
      },
      payload: parsed,
    };
  } catch (err) {
    return {
      inspection: {
        valid: false,
        schemaVersion: 0,
        exportedAt: 0,
        includesAudio: false,
        projectCount: 0,
        historyCount: 0,
        audioBlobCount: 0,
        estimatedBytes: rawText.length,
        duplicateIds: [],
        projectsPreview: [],
        error: err instanceof Error ? err.message : 'Invalid JSON backup file.',
      },
      payload: null,
    };
  }
}

export async function importStudioBackup(
  payload: StudioBackupPayload,
  conflictStrategy: BackupConflictStrategy = 'overwrite'
): Promise<{ imported: number; skipped: number }> {
  if (
    !payload ||
    (payload.schemaVersion !== 1 && payload.schemaVersion !== 2) ||
    !Array.isArray(payload.projects)
  ) {
    throw new Error('Invalid AI Voice Studio backup file.');
  }

  const db = await getStudioDb();
  const existingIds = new Set((await db.getAll('projects')).map((p) => p.id));

  let imported = 0;
  let skipped = 0;

  const tx = db.transaction(['projects', 'audioBlobs', 'scriptHistory'], 'readwrite');
  for (const project of payload.projects) {
    const isDup = existingIds.has(project.id);
    if (isDup && conflictStrategy === 'skip') {
      skipped++;
      continue;
    }

    let targetProject = project;
    let targetBlobId = project.audioBlobId;
    if (isDup && conflictStrategy === 'keep_both') {
      const suffix = `${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 5)}`;
      const newId = `${project.id}_restored_${suffix}`;
      targetBlobId = project.audioBlobId ? `blob_${newId}` : undefined;
      targetProject = {
        ...project,
        id: newId,
        title: `${project.title} (Restored)`,
        audioBlobId: targetBlobId,
      };
    }

    await tx.objectStore('projects').put(targetProject);
    if (project.audioBlobId && targetBlobId && payload.audioBlobsBase64?.[project.audioBlobId]) {
      const b = payload.audioBlobsBase64[project.audioBlobId];
      await tx.objectStore('audioBlobs').put({
        id: targetBlobId,
        data: base64ToArrayBuffer(b.base64),
        mimeType: b.mimeType,
        sampleRate: b.sampleRate,
        updatedAt: Date.now(),
      });
    }
    imported++;
  }
  for (const item of payload.scriptHistory || []) {
    await tx.objectStore('scriptHistory').put(item);
  }
  await tx.done;
  return { imported, skipped };
}

export async function clearTemporaryCaches(): Promise<void> {
  if (typeof caches !== 'undefined') {
    const names = await caches.keys();
    for (const name of names) {
      if (name !== MODEL_CACHE_NAME) {
        await caches.delete(name);
      }
    }
  }
}

export async function wipeAllLocalData(): Promise<void> {
  const db = await getStudioDb();
  const tx = db.transaction(
    ['projects', 'audioBlobs', 'scriptHistory', 'modelProgress', 'settings', 'drafts'],
    'readwrite'
  );
  await Promise.all([
    tx.objectStore('projects').clear(),
    tx.objectStore('audioBlobs').clear(),
    tx.objectStore('scriptHistory').clear(),
    tx.objectStore('modelProgress').clear(),
    tx.objectStore('settings').clear(),
    tx.objectStore('drafts').clear(),
  ]);
  await tx.done;
  if (typeof caches !== 'undefined') {
    const names = await caches.keys();
    await Promise.all(names.map((n) => caches.delete(n)));
  }
}
