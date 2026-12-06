import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  Check,
  ClipboardPaste,
  Cpu,
  History,
  Loader2,
  Play,
  RotateCcw,
  Sparkles,
  Trash2,
  Volume2,
  XCircle,
} from 'lucide-react';
import { MITHI_VOICE_PROFILES, VOICE_QUALITY_BENCHMARKS } from '@/shared/models';
import type {
  AudioProjectRecord,
  ProcessingStage,
  SegmentStatus,
  SynthesisScope,
  VoiceId,
} from '@/shared/schemas';
import { analyzeTextStats, chunkScriptText } from '@/shared/textChunker';
import { AudioPlayerBar } from '@/src/components/AudioPlayerBar';
import { useStudio } from '@/src/context/StudioContext';
import { applyGainAndNormalize, joinAudioSegments } from '@/src/services/audioCodec';
import { loadDraft, saveDraft } from '@/src/services/storageService';
import { ttsEngine } from '@/src/services/ttsEngineService';

export const TextToSpeechView: React.FC = () => {
  const {
    t,
    settings,
    isMithiDownloaded,
    setActiveNav,
    saveAudioProject,
    recordScriptHistory,
    scriptHistory,
    removeScriptHistory,
    openSamplesInEditor,
    queuedVoiceId,
    clearQueuedVoiceId,
    queuedTtsRegen,
    clearQueuedTtsRegen,
  } = useStudio();

  const [text, setText] = useState<string>(
    'স্বাগতম এআই ভয়েস স্টুডিওতে। আপনার কণ্ঠ, আপনার সৃজনশীলতা, অসীম সম্ভাবনা। আজ আমরা সম্পূর্ণ অফলাইনে বাংলা ও ইংরেজি ভয়েস তৈরি করছি।'
  );
  const [synthLang, setSynthLang] = useState<'bn' | 'en'>('bn');
  const [selectedVoice, setSelectedVoice] = useState<VoiceId>(
    queuedVoiceId || settings.defaultVoiceId
  );
  const [speechSpeed, setSpeechSpeed] = useState<number>(1.0);
  const [pitchShift, setPitchShift] = useState<number>(0.6);
  const [outputVolume, setOutputVolume] = useState<number>(1.0);
  const [paragraphPauseMs, setParagraphPauseMs] = useState<number>(450);
  const [scope, setScope] = useState<SynthesisScope>('full_script');
  const [fileNameBase, setFileNameBase] = useState<string>('bengali-narration');

  const [activeEditorTab, setActiveEditorTab] = useState<'write' | 'chunks' | 'history' | 'quality'>('write');
  const [stage, setStage] = useState<ProcessingStage>('idle');
  const [initMessage, setInitMessage] = useState<string>('');
  const [executionProvider, setExecutionProvider] = useState<'webgpu' | 'wasm' | null>(null);
  const [segmentQueue, setSegmentQueue] = useState<SegmentStatus[]>([]);
  const [completedBuffers, setCompletedBuffers] = useState<
    Record<number, { samples: Float32Array; isParagraphEnd: boolean }>
  >({});
  const [rawMasterAudio, setRawMasterAudio] = useState<Float32Array | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [saveFeedback, setSaveFeedback] = useState<string | null>(null);
  const [previewingVoiceId, setPreviewingVoiceId] = useState<VoiceId | null>(null);

  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const activeSegmentIdRef = useRef<number | null>(null);
  const cancelledRef = useRef<boolean>(false);
  const voiceTouchedRef = useRef<boolean>(Boolean(queuedVoiceId || queuedTtsRegen));

  // Restore saved draft once on mount (skipped if regenerating a project)
  useEffect(() => {
    if (queuedTtsRegen) return;
    loadDraft()
      .then((draft) => {
        if (draft && draft.text.trim()) {
          setText(draft.text);
          setSynthLang(draft.language);
          if (!queuedVoiceId && !voiceTouchedRef.current) {
            voiceTouchedRef.current = true;
            setSelectedVoice(draft.voiceId);
          }
        }
      })
      .catch(() => {});
  }, [queuedVoiceId, queuedTtsRegen]);

  useEffect(() => {
    if (!voiceTouchedRef.current && !queuedVoiceId && !queuedTtsRegen) {
      setSelectedVoice(settings.defaultVoiceId);
    }
  }, [settings.defaultVoiceId, queuedVoiceId, queuedTtsRegen]);

  useEffect(() => {
    if (queuedVoiceId) {
      voiceTouchedRef.current = true;
      setSelectedVoice(queuedVoiceId);
      clearQueuedVoiceId();
    }
  }, [queuedVoiceId, clearQueuedVoiceId]);

  useEffect(() => {
    if (queuedTtsRegen) {
      voiceTouchedRef.current = true;
      setText(queuedTtsRegen.text);
      setSynthLang(queuedTtsRegen.language);
      setSelectedVoice(queuedTtsRegen.voiceId);
      setFileNameBase(queuedTtsRegen.title);
      if (queuedTtsRegen.voiceSettings) {
        setSpeechSpeed(queuedTtsRegen.voiceSettings.speed);
        setPitchShift(queuedTtsRegen.voiceSettings.pitchShift);
        setOutputVolume(queuedTtsRegen.voiceSettings.outputVolume);
        setParagraphPauseMs(queuedTtsRegen.voiceSettings.paragraphPauseMs);
      }
      clearQueuedTtsRegen();
    }
  }, [queuedTtsRegen, clearQueuedTtsRegen]);

  const masterAudio = useMemo(() => {
    if (!rawMasterAudio) return null;
    return applyGainAndNormalize(rawMasterAudio, {
      gain: outputVolume,
      normalizePeak: false,
    });
  }, [rawMasterAudio, outputVolume]);

  // Debounced autosave draft
  useEffect(() => {
    if (!settings.autoSaveDrafts) return;
    const handle = setTimeout(() => {
      saveDraft({
        text,
        language: synthLang,
        voiceId: selectedVoice,
        updatedAt: Date.now(),
      }).catch(() => {});
    }, 500);
    return () => clearTimeout(handle);
  }, [text, synthLang, selectedVoice, settings.autoSaveDrafts]);

  const stats = useMemo(() => analyzeTextStats(text), [text]);
  const allChunks = useMemo(() => chunkScriptText(text, 220), [text]);

  const targetChunks = useMemo(() => {
    if (allChunks.length === 0) return [];
    if (scope === 'sentence') return [allChunks[0]];
    if (scope === 'paragraph') {
      const firstPara = allChunks[0].paragraphIndex;
      return allChunks.filter((c) => c.paragraphIndex === firstPara);
    }
    return allChunks;
  }, [allChunks, scope]);

  const maleVoices = useMemo(
    () => MITHI_VOICE_PROFILES.filter((v) => v.gender === 'male'),
    []
  );
  const femaleVoices = useMemo(
    () => MITHI_VOICE_PROFILES.filter((v) => v.gender === 'female'),
    []
  );

  const ensureEngineReady = async () => {
    if (!isMithiDownloaded) {
      throw new Error(t.errors.modelUnavailable);
    }
    if (ttsEngine.getLoadState() === 'ready') {
      const info = ttsEngine.getEngineInfo();
      if (info) setExecutionProvider(info.executionProvider);
      return;
    }

    setStage('initializing_engine');
    setInitMessage(
      settings.appLanguage === 'bn'
        ? 'অন-ডিভাইস Mithi ONNX ইঞ্জিন চালু হচ্ছে...'
        : 'Initializing on-device Mithi ONNX runtime & text normaliser...'
    );

    const unsub = ttsEngine.onInitProgress((stageName) => {
      const map: Record<string, string> = {
        reading_cache:
          settings.appLanguage === 'bn'
            ? 'ক্যাশ স্টোরেজ থেকে মডেল ফাইল লোড হচ্ছে...'
            : 'Reading verified ONNX graphs from Cache Storage...',
        loading_onnx:
          settings.appLanguage === 'bn'
            ? 'ONNX Runtime সেশন তৈরি হচ্ছে...'
            : 'Creating ONNX Runtime inference sessions...',
        loading_frontend:
          settings.appLanguage === 'bn'
            ? 'Maya নর্মালাইজার ও espeak-ng প্রস্তুত হচ্ছে...'
            : 'Preparing Maya normaliser & espeak-ng WASM...',
      };
      setInitMessage(map[stageName] || stageName);
    });

    try {
      const info = await ttsEngine.initialize({ preferWebGpu: settings.preferWebGpu });
      setExecutionProvider(info.executionProvider);
    } finally {
      unsub();
    }
  };

  const runSequentialSynthesis = async (
    chunksToRun: typeof targetChunks,
    existingBuffers: Record<number, { samples: Float32Array; isParagraphEnd: boolean }>
  ) => {
    cancelledRef.current = false;
    setErrorMessage(null);
    setSaveFeedback(null);

    try {
      await ensureEngineReady();
      setStage('synthesizing');

      const workingBuffers: Record<number, { samples: Float32Array; isParagraphEnd: boolean }> = {
        ...existingBuffers,
      };

      for (const chunk of chunksToRun) {
        if (cancelledRef.current) {
          setStage('cancelled');
          return;
        }
        if (workingBuffers[chunk.index]) {
          continue;
        }

        setSegmentQueue((prev) =>
          prev.map((s) => (s.index === chunk.index ? { ...s, status: 'processing', error: undefined } : s))
        );

        try {
          const handle = await ttsEngine.synthesizeSegment({
            text: chunk.text,
            lang: synthLang,
            voice: selectedVoice,
            speed: speechSpeed,
            pitchShiftSemitones: pitchShift,
          });
          activeSegmentIdRef.current = handle.id;
          const res = await handle.promise;
          activeSegmentIdRef.current = null;

          workingBuffers[chunk.index] = {
            samples: res.audio,
            isParagraphEnd: chunk.isParagraphEnd,
          };
          setCompletedBuffers({ ...workingBuffers });

          setSegmentQueue((prev) =>
            prev.map((s) =>
              s.index === chunk.index
                ? { ...s, status: 'completed', durationSeconds: res.durationSeconds }
                : s
            )
          );
        } catch (segErr) {
          activeSegmentIdRef.current = null;
          const msg = segErr instanceof Error ? segErr.message : String(segErr);
          if (msg === 'SYNTHESIS_CANCELLED' || cancelledRef.current) {
            setSegmentQueue((prev) =>
              prev.map((s) => (s.index === chunk.index ? { ...s, status: 'pending' } : s))
            );
            setStage('cancelled');
            break;
          }
          setSegmentQueue((prev) =>
            prev.map((s) =>
              s.index === chunk.index ? { ...s, status: 'failed', error: msg } : s
            )
          );
          setErrorMessage(msg);
          setStage('error');
          return;
        }
      }

      // Stitch completed segments in paragraph order
      const ordered = targetChunks
        .map((c) => workingBuffers[c.index])
        .filter((b): b is { samples: Float32Array; isParagraphEnd: boolean } => Boolean(b));

      if (ordered.length > 0) {
        const joined = joinAudioSegments(ordered, 24000, 150, paragraphPauseMs);
        setRawMasterAudio(joined);
        const gained = applyGainAndNormalize(joined, {
          gain: outputVolume,
          normalizePeak: false,
        });

        if (!cancelledRef.current && ordered.length === targetChunks.length) {
          setStage('completed');
          await recordScriptHistory(text, synthLang, selectedVoice);
          if (settings.autoSaveProjects) {
            const projId = `proj_${Date.now()}`;
            const record: AudioProjectRecord = {
              id: projId,
              title: fileNameBase.trim() || `TTS ${selectedVoice}`,
              type: 'tts',
              language: synthLang,
              voiceId: selectedVoice,
              modelId: 'mithi-v1-edge',
              scriptText: text,
              durationSeconds: gained.length / 24000,
              sampleRate: 24000,
              format: settings.defaultAudioFormat,
              audioBlobId: `blob_${projId}`,
              createdAt: Date.now(),
              updatedAt: Date.now(),
              tags: [selectedVoice, synthLang],
              voiceSettings: {
                speed: speechSpeed,
                pitchShift,
                outputVolume,
                paragraphPauseMs,
              },
            };
            await saveAudioProject(record, gained, 24000);
          }
        }
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      setErrorMessage(msg);
      setStage('error');
    }
  };

  const handleGenerate = async () => {
    if (!text.trim()) {
      setErrorMessage(t.errors.emptyText);
      return;
    }
    if (!isMithiDownloaded) {
      setErrorMessage(t.errors.modelUnavailable);
      return;
    }

    const initialQueue: SegmentStatus[] = targetChunks.map((c) => ({
      index: c.index,
      paragraphIndex: c.paragraphIndex,
      text: c.text,
      status: 'pending',
    }));
    setSegmentQueue(initialQueue);
    setCompletedBuffers({});
    setRawMasterAudio(null);

    await runSequentialSynthesis(targetChunks, {});
  };

  const handleRetryFailed = async () => {
    if (targetChunks.length === 0) return;
    await runSequentialSynthesis(targetChunks, completedBuffers);
  };

  const handleCancel = () => {
    cancelledRef.current = true;
    if (activeSegmentIdRef.current !== null) {
      ttsEngine.cancelSegment(activeSegmentIdRef.current);
    }
    setStage('cancelled');
  };

  const handlePreviewVoiceSample = async (voiceId: VoiceId) => {
    const profile = MITHI_VOICE_PROFILES.find((v) => v.id === voiceId);
    if (!profile) return;
    voiceTouchedRef.current = true;
    setSelectedVoice(voiceId);

    if (!isMithiDownloaded) {
      setErrorMessage(t.errors.modelUnavailable);
      return;
    }

    setPreviewingVoiceId(voiceId);
    setErrorMessage(null);
    try {
      await ensureEngineReady();
      const sampleText = synthLang === 'en' ? profile.sampleTextEn : profile.sampleTextBn;
      const handle = await ttsEngine.synthesizeSegment({
        text: sampleText,
        lang: synthLang,
        voice: voiceId,
        speed: speechSpeed,
        pitchShiftSemitones: pitchShift,
      });
      activeSegmentIdRef.current = handle.id;
      const res = await handle.promise;
      activeSegmentIdRef.current = null;
      setRawMasterAudio(res.audio);
      setStage('completed');
    } catch (err) {
      activeSegmentIdRef.current = null;
      const msg = err instanceof Error ? err.message : String(err);
      if (msg !== 'SYNTHESIS_CANCELLED') {
        setErrorMessage(msg);
      }
      setStage('error');
    } finally {
      setPreviewingVoiceId(null);
    }
  };

  const handlePaste = async () => {
    try {
      const clip = await navigator.clipboard.readText();
      if (clip) setText((prev) => (prev ? `${prev}\n${clip}` : clip));
    } catch {
      textareaRef.current?.focus();
    }
  };

  const handleSaveManualProject = async () => {
    if (!masterAudio || masterAudio.length === 0) return;
    const projId = `proj_${Date.now()}`;
    const record: AudioProjectRecord = {
      id: projId,
      title: fileNameBase.trim() || `TTS ${selectedVoice}`,
      type: 'tts',
      language: synthLang,
      voiceId: selectedVoice,
      modelId: 'mithi-v1-edge',
      scriptText: text,
      durationSeconds: masterAudio.length / 24000,
      sampleRate: 24000,
      format: settings.defaultAudioFormat,
      audioBlobId: `blob_${projId}`,
      createdAt: Date.now(),
      updatedAt: Date.now(),
      tags: [selectedVoice, synthLang],
      voiceSettings: {
        speed: speechSpeed,
        pitchShift,
        outputVolume,
        paragraphPauseMs,
      },
    };
    await saveAudioProject(record, masterAudio, 24000);
    setSaveFeedback(
      settings.appLanguage === 'bn'
        ? 'প্রজেক্টটি স্থানীয় IndexedDB-তে সংরক্ষিত হয়েছে।'
        : 'Saved privately to My Projects (IndexedDB).'
    );
  };

  const isBusy = stage === 'initializing_engine' || stage === 'synthesizing';
  const completedCount = segmentQueue.filter((s) => s.status === 'completed').length;
  const hasIncomplete = segmentQueue.some((s) => s.status === 'failed' || s.status === 'pending');

  const renderVoiceCard = (voice: (typeof MITHI_VOICE_PROFILES)[number]) => {
    const isSelected = selectedVoice === voice.id;
    const isPreviewing = previewingVoiceId === voice.id;
    return (
      <div
        key={voice.id}
        onClick={() => setSelectedVoice(voice.id)}
        role="button"
        tabIndex={0}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            setSelectedVoice(voice.id);
          }
        }}
        className={`rounded-xl border p-3.5 transition-colors cursor-pointer space-y-2.5 ${
          isSelected
            ? 'border-indigo-500 bg-indigo-500/10 dark:bg-indigo-500/15'
            : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0D1424] hover:border-slate-300 dark:hover:border-slate-700'
        }`}
      >
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <span className="text-sm font-semibold text-slate-900 dark:text-white">
                {settings.appLanguage === 'bn' ? `${voice.nameBn} (${voice.name})` : voice.name}
              </span>
              {isSelected && <Check className="w-4 h-4 text-indigo-500 shrink-0" />}
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {voice.gender === 'male'
                ? settings.appLanguage === 'bn'
                  ? 'পুরুষ'
                  : 'Male'
                : settings.appLanguage === 'bn'
                ? 'নারী'
                : 'Female'}{' '}
              · {isMithiDownloaded ? t.common.ready : t.common.notDownloaded}
            </p>
          </div>
          <button
            type="button"
            disabled={isBusy || isPreviewing}
            onClick={(e) => {
              e.stopPropagation();
              handlePreviewVoiceSample(voice.id);
            }}
            className="inline-flex items-center gap-1 rounded-lg border border-slate-300 dark:border-slate-700 px-2.5 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-40 whitespace-nowrap shrink-0"
          >
            {isPreviewing ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Play className="w-3.5 h-3.5" />
            )}
            <span>{t.tts.previewSample}</span>
          </button>
        </div>

        <p className="text-xs text-slate-600 dark:text-slate-300 line-clamp-2 leading-relaxed">
          {synthLang === 'en' ? voice.sampleTextEn : voice.sampleTextBn}
        </p>
      </div>
    );
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-xl lg:text-2xl font-bold text-slate-900 dark:text-white">
            {t.tts.title}
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-400">{t.tts.subtitle}</p>
        </div>
        <div className="flex items-center gap-2 text-xs font-mono text-slate-600 dark:text-slate-300">
          <Cpu className="w-4 h-4 text-indigo-500" />
          <span>
            {executionProvider
              ? `ORT ${executionProvider.toUpperCase()} · 24 kHz`
              : isMithiDownloaded
              ? 'Mithi v1 Edge Ready'
              : 'Model Required'}
          </span>
        </div>
      </div>

      {/* Model Missing Callout */}
      {!isMithiDownloaded && (
        <div className="rounded-xl border border-amber-500/40 bg-amber-500/10 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <AlertCircle className="w-5 h-5 text-amber-500 shrink-0 mt-0.5" />
            <div className="space-y-1">
              <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
                {t.tts.downloadRequiredTitle}
              </h2>
              <p className="text-xs text-slate-700 dark:text-slate-300 leading-relaxed">
                {t.tts.downloadRequiredBody}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setActiveNav('models')}
            className="rounded-lg bg-indigo-600 hover:bg-indigo-500 px-4 py-2 text-xs font-semibold text-white transition-colors whitespace-nowrap shrink-0 min-h-[40px]"
          >
            {t.tts.goToModelManager}
          </button>
        </div>
      )}

      {errorMessage && (
        <div className="rounded-xl border border-red-500/40 bg-red-500/10 p-4 flex items-start justify-between gap-3">
          <div className="flex items-start gap-2.5 text-sm text-red-700 dark:text-red-300">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{errorMessage}</span>
          </div>
          <button
            type="button"
            onClick={() => setErrorMessage(null)}
            className="text-xs text-red-600 dark:text-red-400 hover:underline shrink-0"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Main Split Workspace: Text Editor + Controls */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        {/* Left: Script Editor & Chunk/History/Quality Tabs */}
        <div className="xl:col-span-7 space-y-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0D1424] p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-[#070B14]">
              {(
                [
                  ['write', 'Script Editor'],
                  ['chunks', t.tts.formattingPreview],
                  ['history', t.tts.scriptHistory],
                  ['quality', 'Quality Tests'],
                ] as const
              ).map(([tabKey, label]) => (
                <button
                  key={tabKey}
                  type="button"
                  onClick={() => setActiveEditorTab(tabKey)}
                  className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                    activeEditorTab === tabKey
                      ? 'bg-white dark:bg-[#162038] text-slate-900 dark:text-white shadow-sm'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>

            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={handlePaste}
                className="inline-flex items-center gap-1 rounded-lg border border-slate-300 dark:border-slate-700 px-2.5 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap"
              >
                <ClipboardPaste className="w-3.5 h-3.5" />
                {t.tts.paste}
              </button>
              <button
                type="button"
                onClick={() => {
                  textareaRef.current?.focus();
                  textareaRef.current?.select();
                }}
                className="rounded-lg border border-slate-300 dark:border-slate-700 px-2.5 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap"
              >
                {t.tts.selectAll}
              </button>
              <button
                type="button"
                onClick={() => setText('')}
                className="inline-flex items-center gap-1 rounded-lg border border-slate-300 dark:border-slate-700 px-2.5 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap"
              >
                <Trash2 className="w-3.5 h-3.5" />
                {t.tts.clear}
              </button>
            </div>
          </div>

          {activeEditorTab === 'write' && (
            <textarea
              ref={textareaRef}
              value={text}
              onChange={(e) => setText(e.target.value)}
              rows={11}
              placeholder={t.tts.editorPlaceholder}
              className="w-full rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#070B14] p-4 text-sm lg:text-base text-slate-900 dark:text-slate-100 leading-relaxed focus:outline-none focus:ring-2 focus:ring-indigo-500 resize-y"
            />
          )}

          {activeEditorTab === 'chunks' && (
            <div className="max-h-72 overflow-y-auto divide-y divide-slate-200 dark:divide-slate-800 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#070B14] p-3">
              {allChunks.length === 0 ? (
                <p className="text-xs text-slate-500 py-8 text-center">{t.errors.emptyText}</p>
              ) : (
                allChunks.map((c) => (
                  <div key={c.index} className="py-2.5 flex items-start gap-3">
                    <span className="font-mono text-xs tabular-nums text-indigo-500 shrink-0 pt-0.5">
                      #{c.index + 1} · P{c.paragraphIndex + 1}
                    </span>
                    <p className="text-xs text-slate-700 dark:text-slate-300 leading-relaxed">
                      {c.text}
                    </p>
                  </div>
                ))
              )}
            </div>
          )}

          {activeEditorTab === 'history' && (
            <div className="max-h-72 overflow-y-auto divide-y divide-slate-200 dark:divide-slate-800 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#070B14] p-3">
              {scriptHistory.length === 0 ? (
                <div className="py-8 text-center space-y-2">
                  <History className="w-6 h-6 text-slate-400 mx-auto" />
                  <p className="text-xs text-slate-500">{t.tts.noHistory}</p>
                </div>
              ) : (
                scriptHistory.map((item) => (
                  <div key={item.id} className="py-2.5 flex items-start justify-between gap-3">
                    <button
                      type="button"
                      onClick={() => {
                        setText(item.text);
                        setSynthLang(item.language);
                        setSelectedVoice(item.voiceId);
                        setActiveEditorTab('write');
                      }}
                      className="text-left min-w-0 flex-1 space-y-1 hover:opacity-80"
                    >
                      <p className="text-xs text-slate-800 dark:text-slate-200 line-clamp-2">
                        {item.text}
                      </p>
                      <p className="text-[11px] font-mono tabular-nums text-slate-500">
                        {item.voiceId} · {item.language.toUpperCase()} · {item.wordCount} words
                      </p>
                    </button>
                    <button
                      type="button"
                      onClick={() => removeScriptHistory(item.id)}
                      className="p-1.5 text-slate-400 hover:text-red-500 shrink-0"
                      aria-label="Delete history entry"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))
              )}
            </div>
          )}

          {activeEditorTab === 'quality' && (
            <div className="space-y-2 max-h-72 overflow-y-auto pr-1">
              <p className="text-xs text-slate-500 dark:text-slate-400 pb-1">
                {t.tts.benchmarkDesc}
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {VOICE_QUALITY_BENCHMARKS.map((bench) => (
                  <button
                    key={bench.id}
                    type="button"
                    onClick={() => {
                      setText(bench.text);
                      setSynthLang(bench.language);
                      setActiveEditorTab('write');
                    }}
                    className="text-left rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#070B14] hover:border-indigo-500/60 p-3 space-y-1 transition-colors"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-slate-900 dark:text-white">
                        {settings.appLanguage === 'bn' ? bench.titleBn : bench.titleEn}
                      </span>
                      <Sparkles className="w-3.5 h-3.5 text-indigo-500 shrink-0" />
                    </div>
                    <p className="text-xs text-slate-600 dark:text-slate-400 line-clamp-2">
                      {bench.text}
                    </p>
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Counters Bar */}
          <div className="flex flex-wrap items-center justify-between gap-3 pt-1 text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
            <div className="flex flex-wrap items-center gap-4">
              <span>
                {t.tts.words}: <strong className="text-slate-900 dark:text-slate-200">{stats.words}</strong>
              </span>
              <span>
                {t.tts.characters}:{' '}
                <strong className="text-slate-900 dark:text-slate-200">{stats.characters}</strong>
              </span>
              <span>
                {t.tts.sentences}:{' '}
                <strong className="text-slate-900 dark:text-slate-200">{stats.sentences}</strong>
              </span>
              <span>
                {t.tts.paragraphs}:{' '}
                <strong className="text-slate-900 dark:text-slate-200">{stats.paragraphs}</strong>
              </span>
            </div>
            <span>No character quota · {allChunks.length} segment(s)</span>
          </div>
        </div>

        {/* Right: Synthesis Controls */}
        <div className="xl:col-span-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0D1424] p-5 space-y-5">
          <h2 className="text-base font-semibold text-slate-900 dark:text-white">
            {t.tts.controlsTitle}
          </h2>

          {/* Synthesis Language & Scope */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <label className="text-xs font-medium text-slate-700 dark:text-slate-300">
                {t.tts.languageMode}
              </label>
              <div className="grid grid-cols-2 gap-1 p-1 rounded-lg bg-slate-100 dark:bg-[#070B14]">
                <button
                  type="button"
                  onClick={() => setSynthLang('bn')}
                  className={`py-2 rounded-md text-xs font-medium transition-colors ${
                    synthLang === 'bn'
                      ? 'bg-indigo-600 text-white'
                      : 'text-slate-600 dark:text-slate-400'
                  }`}
                >
                  {t.tts.bengali}
                </button>
                <button
                  type="button"
                  onClick={() => setSynthLang('en')}
                  className={`py-2 rounded-md text-xs font-medium transition-colors ${
                    synthLang === 'en'
                      ? 'bg-indigo-600 text-white'
                      : 'text-slate-600 dark:text-slate-400'
                  }`}
                >
                  {t.tts.english}
                </button>
              </div>
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-medium text-slate-700 dark:text-slate-300">
                {t.tts.generationScope}
              </label>
              <select
                value={scope}
                onChange={(e) => setScope(e.target.value as SynthesisScope)}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#070B14] px-3 py-2 text-xs font-medium text-slate-900 dark:text-slate-100 min-h-[38px]"
              >
                <option value="sentence">{t.tts.scopeSentence}</option>
                <option value="paragraph">{t.tts.scopeParagraph}</option>
                <option value="full_script">{t.tts.scopeFull}</option>
              </select>
            </div>
          </div>

          {/* Sliders */}
          <div className="space-y-4">
            <div className="space-y-1">
              <div className="flex justify-between text-xs">
                <span className="text-slate-700 dark:text-slate-300">{t.tts.speechSpeed}</span>
                <span className="font-mono tabular-nums text-indigo-600 dark:text-indigo-400">
                  {speechSpeed.toFixed(2)}x
                </span>
              </div>
              <input
                type="range"
                min={0.7}
                max={1.4}
                step={0.05}
                value={speechSpeed}
                onChange={(e) => setSpeechSpeed(Number(e.target.value))}
                className="w-full accent-indigo-600"
              />
            </div>

            <div className="space-y-1">
              <div className="flex justify-between text-xs">
                <span className="text-slate-700 dark:text-slate-300">{t.tts.pitchShift}</span>
                <span className="font-mono tabular-nums text-indigo-600 dark:text-indigo-400">
                  {pitchShift >= 0 ? `+${pitchShift.toFixed(1)}` : pitchShift.toFixed(1)} st
                </span>
              </div>
              <input
                type="range"
                min={-4}
                max={4}
                step={0.2}
                value={pitchShift}
                onChange={(e) => setPitchShift(Number(e.target.value))}
                className="w-full accent-indigo-600"
              />
            </div>

            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-1">
                <div className="flex justify-between text-xs">
                  <span className="text-slate-700 dark:text-slate-300">{t.tts.outputVolume}</span>
                  <span className="font-mono tabular-nums text-indigo-600 dark:text-indigo-400">
                    {Math.round(outputVolume * 100)}%
                  </span>
                </div>
                <input
                  type="range"
                  min={0.5}
                  max={1.5}
                  step={0.05}
                  value={outputVolume}
                  onChange={(e) => setOutputVolume(Number(e.target.value))}
                  className="w-full accent-indigo-600"
                />
              </div>

              <div className="space-y-1">
                <div className="flex justify-between text-xs">
                  <span className="text-slate-700 dark:text-slate-300">{t.tts.paragraphPause}</span>
                  <span className="font-mono tabular-nums text-indigo-600 dark:text-indigo-400">
                    {paragraphPauseMs} ms
                  </span>
                </div>
                <input
                  type="range"
                  min={150}
                  max={1500}
                  step={50}
                  value={paragraphPauseMs}
                  onChange={(e) => setParagraphPauseMs(Number(e.target.value))}
                  className="w-full accent-indigo-600"
                />
              </div>
            </div>
          </div>

          <div className="space-y-1.5">
            <label className="text-xs font-medium text-slate-700 dark:text-slate-300">
              {t.tts.outputFilename}
            </label>
            <input
              type="text"
              value={fileNameBase}
              onChange={(e) => setFileNameBase(e.target.value)}
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#070B14] px-3 py-2 text-sm text-slate-900 dark:text-slate-100"
            />
          </div>

          {/* Primary Action Buttons */}
          <div className="flex flex-wrap items-center gap-2.5 pt-1">
            <button
              type="button"
              disabled={isBusy || !text.trim()}
              onClick={handleGenerate}
              className="flex-1 inline-flex items-center justify-center gap-2 rounded-lg bg-indigo-600 hover:bg-indigo-500 disabled:opacity-40 disabled:pointer-events-none px-4 py-2.5 text-sm font-semibold text-white transition-colors min-h-[44px] whitespace-nowrap"
            >
              {isBusy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Volume2 className="w-4 h-4" />}
              <span>
                {isBusy
                  ? stage === 'initializing_engine'
                    ? t.common.loading
                    : `${t.tts.generatingProgress} (${completedCount}/${targetChunks.length})`
                  : t.tts.generateButton}
              </span>
            </button>

            {isBusy && (
              <button
                type="button"
                onClick={handleCancel}
                className="inline-flex items-center gap-1.5 rounded-lg border border-red-500/40 bg-red-500/10 px-3.5 py-2.5 text-xs font-semibold text-red-600 dark:text-red-400 hover:bg-red-500/20 min-h-[44px] whitespace-nowrap shrink-0"
              >
                <XCircle className="w-4 h-4" />
                <span>{t.common.cancel}</span>
              </button>
            )}

            {!isBusy && (stage === 'error' || stage === 'cancelled') && hasIncomplete && (
              <button
                type="button"
                onClick={handleRetryFailed}
                className="inline-flex items-center gap-1.5 rounded-lg border border-amber-500/40 bg-amber-500/10 px-3.5 py-2.5 text-xs font-semibold text-amber-600 dark:text-amber-400 hover:bg-amber-500/20 min-h-[44px] whitespace-nowrap shrink-0"
              >
                <RotateCcw className="w-4 h-4" />
                <span>{t.common.retry}</span>
              </button>
            )}
          </div>

          {stage === 'initializing_engine' && initMessage && (
            <p className="text-xs text-indigo-600 dark:text-indigo-400">{initMessage}</p>
          )}
        </div>
      </div>

      {/* Segment Queue Progress (shown when synthesis ran) */}
      {segmentQueue.length > 0 && (
        <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0D1424] p-5 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
              {t.tts.segmentQueue}
            </h2>
            <span className="font-mono text-xs tabular-nums text-slate-500 dark:text-slate-400">
              {completedCount} / {segmentQueue.length} completed
            </span>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5 max-h-52 overflow-y-auto">
            {segmentQueue.map((seg) => (
              <div
                key={seg.index}
                className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#070B14] px-3 py-2 flex items-center justify-between gap-2"
              >
                <div className="min-w-0">
                  <p className="text-xs text-slate-800 dark:text-slate-200 truncate">{seg.text}</p>
                  <p className="text-[11px] font-mono tabular-nums text-slate-500">
                    #{seg.index + 1} · {seg.status}
                    {seg.durationSeconds ? ` · ${seg.durationSeconds.toFixed(1)}s` : ''}
                  </p>
                </div>
                {seg.status === 'processing' && (
                  <Loader2 className="w-3.5 h-3.5 text-indigo-500 animate-spin shrink-0" />
                )}
                {seg.status === 'completed' && (
                  <Check className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                )}
                {seg.status === 'failed' && (
                  <AlertCircle className="w-3.5 h-3.5 text-red-500 shrink-0" />
                )}
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Master Audio Player & Export */}
      <section className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-base font-semibold text-slate-900 dark:text-white">
            {t.tts.playbackTitle}
          </h2>
          <div className="flex items-center gap-3">
            {saveFeedback && (
              <span className="text-xs text-emerald-600 dark:text-emerald-400">{saveFeedback}</span>
            )}
            {masterAudio && (
              <button
                type="button"
                onClick={() =>
                  openSamplesInEditor({
                    title: fileNameBase.trim() || `TTS ${selectedVoice}`,
                    samples: masterAudio,
                    sampleRate: 24000,
                  })
                }
                className="text-xs font-medium text-indigo-600 dark:text-indigo-400 hover:underline whitespace-nowrap"
              >
                {t.projects.openInEditor}
              </button>
            )}
          </div>
        </div>

        <AudioPlayerBar
          samples={masterAudio}
          sampleRate={24000}
          exportSampleRate={settings.defaultSampleRate}
          fileNameBase={fileNameBase}
          metadata={{
            title: fileNameBase,
            artist: `AI Voice Studio · ${selectedVoice}`,
            comment: 'Synthesized locally with Oomni/Mithi v1 Edge (Apache-2.0)',
          }}
          onSaveProject={handleSaveManualProject}
          saveLabel={t.common.save}
          labels={{
            play: t.common.play,
            pause: t.common.pause,
            stop: t.common.stop,
            exportWav: t.common.exportWav,
            exportMp3: t.common.exportMp3,
            share: t.common.share,
            playbackSpeed: t.tts.playbackSpeed,
          }}
          onError={setErrorMessage}
        />
      </section>

      {/* Ten Voice Profiles (5 Male + 5 Female) */}
      <section className="space-y-5">
        <div className="flex items-center justify-between">
          <h2 className="text-base font-semibold text-slate-900 dark:text-white">
            {t.tts.voiceSection}
          </h2>
          <button
            type="button"
            onClick={() => setActiveNav('voices')}
            className="text-xs font-medium text-indigo-600 dark:text-indigo-400 hover:underline whitespace-nowrap"
          >
            {t.nav.voices}
          </button>
        </div>

        <div className="space-y-3">
          <h3 className="text-xs font-semibold text-slate-600 dark:text-slate-400">
            {t.common.maleVoices} (5)
          </h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5 gap-3">
            {maleVoices.map(renderVoiceCard)}
          </div>
        </div>

        <div className="space-y-3">
          <h3 className="text-xs font-semibold text-slate-600 dark:text-slate-400">
            {t.common.femaleVoices} (5)
          </h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5 gap-3">
            {femaleVoices.map(renderVoiceCard)}
          </div>
        </div>
      </section>
    </div>
  );
};
