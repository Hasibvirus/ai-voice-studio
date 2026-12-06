export type AppLanguage = 'en' | 'bn';
export type AppTheme = 'dark' | 'light';
export type NetworkMode = 'offline' | 'online';
export type AudioFormat = 'wav' | 'mp3';
export type ExtendedAudioFormat = 'wav' | 'mp3' | 'ogg' | 'flac' | 'm4a' | 'aac' | 'webm';
export type SampleRate = 16000 | 22050 | 24000 | 44100 | 48000;

export type NavSectionId =
  | 'home'
  | 'tts'
  | 'stt'
  | 'subtitles'
  | 'editor'
  | 'projects'
  | 'voices'
  | 'models'
  | 'settings'
  | 'about';

export type ModelCategory = 'tts' | 'stt';
export type RuntimeCompatibility = 'web-onnx' | 'android-onnx' | 'python-desktop';

export type ModelDownloadState =
  | 'not_downloaded'
  | 'downloading'
  | 'paused'
  | 'verifying'
  | 'downloaded'
  | 'error';

export type ModelLoadState = 'unloaded' | 'loading' | 'ready' | 'error';

export type SynthesisScope = 'sentence' | 'paragraph' | 'full_script';

export type ProcessingStage =
  | 'idle'
  | 'initializing_engine'
  | 'chunking_text'
  | 'synthesizing'
  | 'encoding'
  | 'transcribing'
  | 'extracting_audio'
  | 'converting'
  | 'completed'
  | 'cancelled'
  | 'error';

export interface ModelArtifact {
  id: string;
  path: string;
  url: string;
  sizeBytes: number;
  sha256: string;
  gzipCompressed: boolean;
  cacheKey: string;
  requiredForOffline: boolean;
}

export interface ModelManifest {
  id: string;
  name: string;
  version: string;
  category: ModelCategory;
  descriptionEn: string;
  descriptionBn: string;
  repositoryUrl: string;
  license: string;
  licenseUrl: string;
  attribution: string;
  totalSizeBytes: number;
  storageRequiredBytes: number;
  minRamMb: number;
  sampleRate: number;
  languages: string[];
  supportedDevices: ('web' | 'android' | 'desktop')[];
  runtimeCompatibility: RuntimeCompatibility[];
  browserRunnable: boolean;
  browserNoteEn: string;
  browserNoteBn: string;
  voicesIncluded: string[];
  assembledCacheKey?: string;
  assembleArtifactIds?: string[];
  artifacts: ModelArtifact[];
}

export interface ModelDownloadProgress {
  modelId: string;
  state: ModelDownloadState;
  downloadedBytes: number;
  totalBytes: number;
  currentArtifact: string | null;
  completedArtifactIds: string[];
  verifiedChecksums: boolean;
  errorMessage?: string;
  updatedAt: number;
}

export type VoiceGender = 'male' | 'female';
export type VoiceId =
  | 'satvik'
  | 'anirban'
  | 'nakul'
  | 'vasant'
  | 'siddhant'
  | 'charvi'
  | 'ahana'
  | 'vaidehi'
  | 'malini'
  | 'jahnavi';

export interface VoiceProfile {
  id: VoiceId;
  name: string;
  nameBn: string;
  gender: VoiceGender;
  modelId: string;
  languages: ('bn' | 'en' | 'hi' | 'indic')[];
  sinceVersion: 'v1' | 'v2';
  accentColor: string;
  sampleTextBn: string;
  sampleTextEn: string;
  timbreNoteEn: string;
  timbreNoteBn: string;
}

export interface QualityBenchmarkScript {
  id: string;
  categoryKey:
    | 'standard_bn'
    | 'conversational_bn'
    | 'educational_bn'
    | 'news_bn'
    | 'mixed_bn_en'
    | 'numbers_dates'
    | 'punctuation'
    | 'long_paragraph';
  titleEn: string;
  titleBn: string;
  language: 'bn' | 'en';
  text: string;
}

export interface ExportSpecification {
  format: AudioFormat | ExtendedAudioFormat;
  sampleRate: SampleRate;
  channels: 1 | 2;
  mp3BitrateKbps: 64 | 128 | 192 | 256 | 320;
  fileName: string;
  metadata: {
    title: string;
    artist: string;
    voice: string;
    language: string;
    model: string;
    license: string;
  };
}

export type AsrLanguageMode = 'bn' | 'en' | 'mixed' | 'auto';
export type AsrEngineId = 'bangla-asr-conformer' | 'whisper-tiny-onnx';

export interface TranscriptSegment {
  id: string;
  startSec: number;
  endSec: number;
  text: string;
  rawText: string;
  engine: AsrEngineId;
  language: 'bn' | 'en' | 'mixed';
  /** Populated strictly from genuine model log-probabilities when available. */
  confidence?: number;
}

export interface TranscriptDocument {
  id: string;
  sourceName: string;
  sourceType: 'audio' | 'video' | 'mic';
  languageMode: AsrLanguageMode;
  rawText: string;
  editedText: string;
  segments: TranscriptSegment[];
  durationSeconds: number;
  createdAt: number;
  updatedAt: number;
}

export interface SubtitleCue {
  id: string;
  startMs: number;
  endMs: number;
  text: string;
  confidence?: number;
}

export interface SubtitleSettings {
  maxCharsPerLine: number;
  maxLines: number;
  minDurationMs: number;
  maxDurationMs: number;
  gapMs: number;
  fontFamily: 'sans' | 'bengali' | 'mono';
  fontSizePx: number;
  offsetMs: number;
}

export interface VoiceSynthesisSettings {
  speed: number;
  pitchShift: number;
  outputVolume: number;
  paragraphPauseMs: number;
}

export interface AudioProjectRecord {
  id: string;
  title: string;
  type: 'tts' | 'stt' | 'subtitle' | 'edited_audio';
  language: 'bn' | 'en';
  voiceId?: VoiceId;
  modelId?: string;
  scriptText: string;
  durationSeconds: number;
  sampleRate: number;
  format: AudioFormat | ExtendedAudioFormat;
  audioBlobId?: string;
  createdAt: number;
  updatedAt: number;
  tags: string[];
  isFavorite?: boolean;
  voiceSettings?: VoiceSynthesisSettings;
  transcriptData?: TranscriptDocument;
  subtitles?: SubtitleCue[];
  subtitleSettings?: SubtitleSettings;
}

export interface ScriptHistoryEntry {
  id: string;
  text: string;
  language: 'bn' | 'en';
  voiceId: VoiceId;
  wordCount: number;
  charCount: number;
  savedAt: number;
}

export interface TextChunk {
  index: number;
  paragraphIndex: number;
  text: string;
  isParagraphEnd: boolean;
}

export interface SegmentStatus {
  index: number;
  paragraphIndex: number;
  text: string;
  status: 'pending' | 'processing' | 'completed' | 'failed';
  durationSeconds?: number;
  error?: string;
}

export interface AudioTask {
  id: string;
  type: 'tts' | 'stt' | 'subtitle' | 'audio_process' | 'audio_convert';
  status: ProcessingStage;
  progress: number;
  completedSegments: number;
  totalSegments: number;
  startedAt: number;
  finishedAt?: number;
  errorMessage?: string;
}

export interface UserSettings {
  appLanguage: AppLanguage;
  theme: AppTheme;
  defaultAudioFormat: AudioFormat;
  defaultSampleRate: SampleRate;
  defaultVoiceId: VoiceId;
  defaultExportFolderLabel: string;
  preferOfflineMode: boolean;
  wifiOnlyModelDownloads: boolean;
  preferWebGpu: boolean;
  autoSaveProjects: boolean;
  autoSaveDrafts: boolean;
  keepLocalOnly: boolean;
  allowOptionalCloudBackup: boolean;
}

export interface StorageSummary {
  usedBytes: number;
  quotaBytes: number;
  modelsBytes: number;
  projectsBytes: number;
  cacheBytes: number;
  projectCount: number;
  historyCount: number;
}

export type BackupConflictStrategy = 'skip' | 'overwrite' | 'keep_both';

export interface StudioBackupPayload {
  schemaVersion: 1 | 2;
  appName?: string;
  appVersion?: string;
  exportedAt: number;
  includesAudio?: boolean;
  settings: UserSettings;
  projects: AudioProjectRecord[];
  scriptHistory: ScriptHistoryEntry[];
  audioBlobsBase64: Record<string, { mimeType: string; sampleRate: number; base64: string }>;
}

export interface BackupInspectionResult {
  valid: boolean;
  schemaVersion: number;
  exportedAt: number;
  includesAudio: boolean;
  projectCount: number;
  historyCount: number;
  audioBlobCount: number;
  estimatedBytes: number;
  duplicateIds: string[];
  projectsPreview: Pick<AudioProjectRecord, 'id' | 'title' | 'type' | 'updatedAt' | 'language'>[];
  error?: string;
}
