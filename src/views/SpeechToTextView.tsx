import React, { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  Captions,
  Check,
  Copy,
  Cpu,
  Download,
  FileAudio,
  Film,
  Loader2,
  Mic,
  MicOff,
  Pause,
  Play,
  Radio,
  Redo2,
  Replace,
  RotateCcw,
  Save,
  Sparkles,
  Square,
  Trash2,
  Undo2,
  Upload,
  XCircle,
} from 'lucide-react';
import type {
  AsrLanguageMode,
  AudioProjectRecord,
  TranscriptDocument,
  TranscriptSegment,
} from '@/shared/schemas';
import {
  applyBengaliPunctuationAndCleanup,
  cuesToSrt,
  cuesToVtt,
  formatSrtTimestamp,
  segmentsToSubtitleCues,
} from '@/shared/subtitleUtils';
import { AudioPlayerBar } from '@/src/components/AudioPlayerBar';
import { useStudio } from '@/src/context/StudioContext';
import { asrEngine } from '@/src/services/asrEngineService';
import { resampleMonoPcm } from '@/src/services/audioCodec';
import { ffmpegService } from '@/src/services/ffmpegService';

function downloadText(content: string, filename: string) {
  const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

async function openLocalMicrophoneStream(): Promise<MediaStream> {
  if (typeof window !== 'undefined' && !window.isSecureContext) {
    throw new Error(
      'Microphone access requires a secure HTTPS connection (e.g., https://yourdomain.com). Enable SSL/HTTPS in cPanel and reload.'
    );
  }
  if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
    throw new Error(
      'This browser does not expose navigator.mediaDevices.getUserMedia(). Ensure you are using HTTPS on a modern browser.'
    );
  }
  try {
    return await navigator.mediaDevices.getUserMedia({ audio: true });
  } catch (err) {
    const name = err instanceof DOMException ? err.name : '';
    if (name === 'NotAllowedError' || name === 'PermissionDeniedError') {
      throw new Error(
        'Microphone permission was denied. Click the lock/camera icon in your browser address bar, set Microphone to Allow, and try again.'
      );
    }
    if (name === 'NotFoundError' || name === 'DevicesNotFoundError') {
      throw new Error(
        'No microphone device was detected. Connect or enable an audio input device and retry.'
      );
    }
    if (name === 'NotReadableError' || name === 'TrackStartError') {
      throw new Error(
        'Your microphone is currently busy or locked by another application. Close other audio apps and retry.'
      );
    }
    throw err instanceof Error ? err : new Error('Unable to access microphone.');
  }
}

export const SpeechToTextView: React.FC = () => {
  const {
    t,
    settings,
    isBanglaAsrDownloaded,
    isWhisperDownloaded,
    setActiveNav,
    saveAudioProject,
    sendToSubtitleStudio,
  } = useStudio();

  const [sourceTab, setSourceTab] = useState<'audio' | 'video' | 'live'>('audio');
  const [languageMode, setLanguageMode] = useState<AsrLanguageMode>('bn');
  const [applyPunctuation, setApplyPunctuation] = useState<boolean>(true);
  const [enableNoiseFilter, setEnableNoiseFilter] = useState<boolean>(true);
  const [digitStyle, setDigitStyle] = useState<'keep' | 'bn' | 'en'>('keep');

  // Imported / recorded audio buffer at 16 kHz for ASR & preview
  const [pcm16k, setPcm16k] = useState<Float32Array | null>(null);
  const [sourceName, setSourceName] = useState<string>('speech-recording');
  const [sourceType, setSourceType] = useState<'audio' | 'video' | 'mic'>('audio');
  const [attachedVideoFile, setAttachedVideoFile] = useState<File | null>(null);
  const [decodeStatus, setDecodeStatus] = useState<string | null>(null);

  // Recorder state (Audio & Mic tab)
  const [recState, setRecState] = useState<'idle' | 'recording' | 'paused'>('idle');
  const [recSeconds, setRecSeconds] = useState<number>(0);
  const recChunksRef = useRef<Float32Array[]>([]);
  const recTimerRef = useRef<number | null>(null);
  const recPausedRef = useRef<boolean>(false);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const micStreamRef = useRef<MediaStream | null>(null);
  const processorRef = useRef<ScriptProcessorNode | null>(null);

  // Live streaming ASR state
  const [liveActive, setLiveActive] = useState<boolean>(false);
  const [liveDurationSec, setLiveDurationSec] = useState<number>(0);
  const [vadSpeaking, setVadSpeaking] = useState<boolean>(false);
  const [vadProb, setVadProb] = useState<number>(0);
  const [livePartial, setLivePartial] = useState<string>('');
  const liveTimerRef = useRef<number | null>(null);

  // Transcription task state
  const [isProcessing, setIsProcessing] = useState<boolean>(false);
  const [progress, setProgress] = useState<number>(0);
  const [stageMessage, setStageMessage] = useState<string>('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [feedbackMsg, setFeedbackMsg] = useState<string | null>(null);

  // Transcript data & undo/redo editor
  const [segments, setSegments] = useState<TranscriptSegment[]>([]);
  const [rawTranscript, setRawTranscript] = useState<string>('');
  const [editedTranscript, setEditedTranscript] = useState<string>('');
  const [transcriptViewMode, setTranscriptViewMode] = useState<'edited' | 'raw'>('edited');
  const [undoStack, setUndoStack] = useState<string[]>([]);
  const [redoStack, setRedoStack] = useState<string[]>([]);

  // Find & Replace
  const [findQuery, setFindQuery] = useState<string>('');
  const [replaceQuery, setReplaceQuery] = useState<string>('');

  const editorTextareaRef = useRef<HTMLTextAreaElement | null>(null);

  const stopMicHardware = () => {
    if (recTimerRef.current) {
      window.clearInterval(recTimerRef.current);
      recTimerRef.current = null;
    }
    if (liveTimerRef.current) {
      window.clearInterval(liveTimerRef.current);
      liveTimerRef.current = null;
    }
    if (processorRef.current) {
      processorRef.current.disconnect();
      processorRef.current = null;
    }
    if (audioCtxRef.current) {
      audioCtxRef.current.close().catch(() => {});
      audioCtxRef.current = null;
    }
    if (micStreamRef.current) {
      micStreamRef.current.getTracks().forEach((tr) => tr.stop());
      micStreamRef.current = null;
    }
  };

  useEffect(() => {
    return () => {
      stopMicHardware();
    };
  }, []);

  const commitEdit = (nextText: string) => {
    if (nextText === editedTranscript) return;
    setUndoStack((prev) => [...prev.slice(-29), editedTranscript]);
    setRedoStack([]);
    setEditedTranscript(nextText);
  };

  const handleUndo = () => {
    if (undoStack.length === 0) return;
    const prev = undoStack[undoStack.length - 1];
    setUndoStack((s) => s.slice(0, -1));
    setRedoStack((r) => [...r, editedTranscript]);
    setEditedTranscript(prev);
  };

  const handleRedo = () => {
    if (redoStack.length === 0) return;
    const next = redoStack[redoStack.length - 1];
    setRedoStack((r) => r.slice(0, -1));
    setUndoStack((s) => [...s, editedTranscript]);
    setEditedTranscript(next);
  };

  const ensureRequiredAsrModels = async (): Promise<void> => {
    const needBangla = languageMode === 'bn' || languageMode === 'mixed' || languageMode === 'auto';
    const needWhisper = languageMode === 'en' || languageMode === 'mixed' || languageMode === 'auto';

    if (languageMode === 'bn' && !isBanglaAsrDownloaded) {
      throw new Error(
        'Bangla-ASR Conformer (~145 MB) is not downloaded yet. Open Model Manager to download it.'
      );
    }
    if (languageMode === 'en' && !isWhisperDownloaded) {
      throw new Error(
        'Whisper Tiny ONNX (~43 MB) is not downloaded yet. Open Model Manager to download it.'
      );
    }
    if ((languageMode === 'mixed' || languageMode === 'auto') && !isBanglaAsrDownloaded && !isWhisperDownloaded) {
      throw new Error(t.stt.missingModelWarning);
    }

    await asrEngine.ensureInitialized({
      loadBangla: needBangla && isBanglaAsrDownloaded,
      loadWhisper: needWhisper && isWhisperDownloaded,
      onStage: (stage) => setStageMessage(stage),
    });
  };

  const handleMediaImport = async (file: File, kind: 'audio' | 'video') => {
    setErrorMsg(null);
    setFeedbackMsg(null);
    setIsProcessing(true);
    setProgress(0.1);
    setSourceName(file.name.replace(/\.[^.]+$/, ''));
    setSourceType(kind);
    setAttachedVideoFile(kind === 'video' ? file : null);

    try {
      const decoded = await ffmpegService.decodeMediaToMonoPcm(file, 16000, {
        preferFfmpeg: kind === 'video',
        onProgress: (ratio, msg) => {
          setProgress(ratio * 0.4);
          setDecodeStatus(msg);
        },
      });
      setPcm16k(decoded.samples);
      setDecodeStatus(
        `Decoded ${decoded.durationSeconds.toFixed(1)}s mono @ 16 kHz${decoded.usedFfmpeg ? ' (FFmpeg WASM)' : ' (Web Audio)'}`
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to decode media file locally.');
    } finally {
      setIsProcessing(false);
      setProgress(0);
    }
  };

  // --- Standard Mic Recorder (Record / Pause / Resume / Stop -> Preview & Transcribe) ---
  const handleStartRecorder = async () => {
    setErrorMsg(null);
    setFeedbackMsg(null);
    try {
      const stream = await openLocalMicrophoneStream();
      micStreamRef.current = stream;
      const ctx = new AudioContext();
      audioCtxRef.current = ctx;
      const source = ctx.createMediaStreamSource(stream);
      const proc = ctx.createScriptProcessor(4096, 1, 1);
      processorRef.current = proc;

      recChunksRef.current = [];
      recPausedRef.current = false;
      setRecSeconds(0);
      setSourceType('mic');
      setSourceName(`mic-recording-${new Date().toISOString().slice(11, 19).replace(/:/g, '-')}`);
      setAttachedVideoFile(null);

      proc.onaudioprocess = (ev) => {
        if (recPausedRef.current) return;
        const input = ev.inputBuffer.getChannelData(0);
        const down = resampleMonoPcm(new Float32Array(input), ctx.sampleRate, 16000);
        recChunksRef.current.push(down);
      };

      source.connect(proc);
      proc.connect(ctx.destination);
      setRecState('recording');
      recTimerRef.current = window.setInterval(() => {
        if (!recPausedRef.current) setRecSeconds((s) => s + 1);
      }, 1000);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Microphone permission denied.');
    }
  };

  const handlePauseResumeRecorder = () => {
    if (recState === 'recording') {
      recPausedRef.current = true;
      setRecState('paused');
    } else if (recState === 'paused') {
      recPausedRef.current = false;
      setRecState('recording');
    }
  };

  const handleStopRecorder = () => {
    stopMicHardware();
    setRecState('idle');
    const chunks = recChunksRef.current;
    const total = chunks.reduce((a, c) => a + c.length, 0);
    if (total === 0) return;
    const merged = new Float32Array(total);
    let offset = 0;
    for (const c of chunks) {
      merged.set(c, offset);
      offset += c.length;
    }
    setPcm16k(merged);
    setDecodeStatus(`Recorded ${(total / 16000).toFixed(1)}s @ 16 kHz`);
  };

  // --- Batch File / Recorded Audio Transcription ---
  const handleTranscribeBuffer = async () => {
    if (!pcm16k || pcm16k.length === 0) {
      setErrorMsg('Import an audio/video file or record microphone audio first.');
      return;
    }
    setErrorMsg(null);
    setFeedbackMsg(null);
    setIsProcessing(true);
    setProgress(0.05);
    setSegments([]);

    try {
      await ensureRequiredAsrModels();
      setStageMessage('Running VAD & on-device ASR recognition...');

      const accumulated: TranscriptSegment[] = [];
      const res = await asrEngine.transcribeFilePcm({
        samples16k: pcm16k,
        languageMode,
        applyNoiseFilter: enableNoiseFilter,
        events: {
          onProgress: (phase, ratio) => {
            setProgress(ratio);
            setStageMessage(
              phase === 'vad'
                ? 'Detecting speech segments (Silero VAD)...'
                : 'Decoding speech tokens locally...'
            );
          },
          onSegment: (seg) => {
            accumulated.push(seg);
            setSegments([...accumulated]);
          },
        },
      });

      const finalSegments = res.segments.map((seg) => {
        const cleaned = applyPunctuation
          ? applyBengaliPunctuationAndCleanup(seg.rawText, {
              ensureDari: seg.language !== 'en',
              digitStyle,
            })
          : seg.rawText;
        return { ...seg, text: cleaned };
      });

      setSegments(finalSegments);
      const rawAll = finalSegments.map((s) => s.rawText).join(' ').trim();
      const cleanAll = finalSegments.map((s) => s.text).join('\n').trim();
      setRawTranscript(rawAll);
      setEditedTranscript(cleanAll);
      setUndoStack([]);
      setRedoStack([]);
      setStageMessage('Completed local transcription.');
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      if (msg === 'TRANSCRIPTION_CANCELLED') {
        setStageMessage('Transcription cancelled.');
      } else {
        setErrorMsg(msg);
      }
    } finally {
      setIsProcessing(false);
    }
  };

  // --- Live Streaming Mic ASR ---
  const handleToggleLiveMic = async () => {
    if (liveActive) {
      stopMicHardware();
      setLiveActive(false);
      await asrEngine.stopLiveMic().catch(() => {});
      setLivePartial('');
      return;
    }

    setErrorMsg(null);
    setFeedbackMsg(null);
    try {
      setIsProcessing(true);
      await ensureRequiredAsrModels();
      setIsProcessing(false);

      const stream = await openLocalMicrophoneStream();
      micStreamRef.current = stream;
      const ctx = new AudioContext();
      audioCtxRef.current = ctx;
      const source = ctx.createMediaStreamSource(stream);
      const proc = ctx.createScriptProcessor(2048, 1, 1);
      processorRef.current = proc;

      setSourceType('mic');
      setSourceName(`live-asr-${new Date().toISOString().slice(11, 19).replace(/:/g, '-')}`);
      setLiveDurationSec(0);
      setLivePartial('');

      await asrEngine.startLiveMic({
        languageMode,
        applyNoiseFilter: enableNoiseFilter,
        events: {
          onVadState: (speaking, prob) => {
            setVadSpeaking(speaking);
            setVadProb(prob);
          },
          onMicPartial: (txt) => setLivePartial(txt),
          onMicFinal: (seg) => {
            const cleanedText = applyPunctuation
              ? applyBengaliPunctuationAndCleanup(seg.rawText, {
                  ensureDari: seg.language !== 'en',
                  digitStyle,
                })
              : seg.rawText;
            const formattedSeg = { ...seg, text: cleanedText };
            setSegments((prev) => [...prev, formattedSeg]);
            setRawTranscript((prev) => (prev ? `${prev} ${seg.rawText}` : seg.rawText));
            setEditedTranscript((prev) => (prev ? `${prev}\n${cleanedText}` : cleanedText));
            setLivePartial('');
          },
        },
      });

      let batch: Float32Array[] = [];
      let batchCount = 0;
      proc.onaudioprocess = (ev) => {
        const input = ev.inputBuffer.getChannelData(0);
        const down = resampleMonoPcm(new Float32Array(input), ctx.sampleRate, 16000);
        batch.push(down);
        batchCount += down.length;
        if (batchCount >= 1600) {
          const merged = new Float32Array(batchCount);
          let off = 0;
          for (const b of batch) {
            merged.set(b, off);
            off += b.length;
          }
          asrEngine.sendLiveMicPcmChunk(merged);
          batch = [];
          batchCount = 0;
        }
      };

      source.connect(proc);
      proc.connect(ctx.destination);
      setLiveActive(true);
      liveTimerRef.current = window.setInterval(() => {
        setLiveDurationSec((s) => s + 1);
      }, 1000);
    } catch (err) {
      stopMicHardware();
      setLiveActive(false);
      setIsProcessing(false);
      setErrorMsg(err instanceof Error ? err.message : 'Unable to start live transcription.');
    }
  };

  // --- Editor Transformation Tools ---
  const handleSentenceSplit = () => {
    const next = editedTranscript
      .replace(/\s+/g, ' ')
      .replace(/([।॥.!?])\s+/g, '$1\n')
      .trim();
    commitEdit(next);
  };

  const handleParagraphSplit = () => {
    const sentences = editedTranscript
      .split(/\n+/)
      .map((s) => s.trim())
      .filter(Boolean);
    const grouped: string[] = [];
    for (let i = 0; i < sentences.length; i += 3) {
      grouped.push(sentences.slice(i, i + 3).join(' '));
    }
    commitEdit(grouped.join('\n\n'));
  };

  const handleApplyCleanupsNow = () => {
    const next = applyBengaliPunctuationAndCleanup(editedTranscript, {
      ensureDari: languageMode !== 'en',
      digitStyle,
    });
    commitEdit(next);
  };

  const handleFindReplace = () => {
    if (!findQuery) return;
    const escaped = findQuery.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const next = editedTranscript.replace(new RegExp(escaped, 'g'), replaceQuery);
    commitEdit(next);
  };

  const handleSaveTranscriptProject = async () => {
    if (!editedTranscript.trim() && segments.length === 0) return;
    const projId = `proj_${Date.now()}`;
    const doc: TranscriptDocument = {
      id: `tr_${projId}`,
      sourceName,
      sourceType,
      languageMode,
      rawText: rawTranscript,
      editedText: editedTranscript,
      segments,
      durationSeconds: pcm16k ? pcm16k.length / 16000 : liveDurationSec,
      createdAt: Date.now(),
      updatedAt: Date.now(),
    };

    const cues =
      segments.length > 0
        ? segmentsToSubtitleCues(segments)
        : editedTranscript
            .split('\n')
            .filter(Boolean)
            .map((line, i) => ({
              id: `cue_${i}`,
              startMs: i * 3500,
              endMs: (i + 1) * 3500 - 150,
              text: line,
            }));

    const record: AudioProjectRecord = {
      id: projId,
      title: sourceName || 'Transcript Project',
      type: 'stt',
      language: languageMode === 'en' ? 'en' : 'bn',
      modelId: languageMode === 'en' ? 'whisper-tiny-onnx' : 'bangla-asr-conformer',
      scriptText: editedTranscript,
      durationSeconds: doc.durationSeconds,
      sampleRate: 16000,
      format: 'wav',
      audioBlobId: pcm16k ? `blob_${projId}` : undefined,
      createdAt: Date.now(),
      updatedAt: Date.now(),
      tags: ['stt', languageMode],
      transcriptData: doc,
      subtitles: cues,
    };

    await saveAudioProject(record, pcm16k ?? undefined, 16000);
    setFeedbackMsg(
      settings.appLanguage === 'bn'
        ? 'ট্রান্সক্রিপ্ট প্রজেক্ট IndexedDB-তে সংরক্ষিত হয়েছে।'
        : 'Transcript project saved privately in IndexedDB.'
    );
  };

  const handleSendToSubtitles = () => {
    const editedLines = editedTranscript.split('\n').map((l) => l.trim()).filter(Boolean);
    const updatedSegments: TranscriptSegment[] =
      segments.length > 0
        ? segments.map((seg, i) => ({
            ...seg,
            text: editedLines[i] || seg.text,
          }))
        : editedLines.map((line, i) => ({
            id: `manual_${i}`,
            startSec: i * 3.5,
            endSec: (i + 1) * 3.5 - 0.1,
            text: line,
            rawText: line,
            engine: languageMode === 'en' ? 'whisper-tiny-onnx' : 'bangla-asr-conformer',
            language: languageMode === 'en' ? 'en' : 'bn',
          }));

    sendToSubtitleStudio({
      title: sourceName || 'Subtitles',
      segments: updatedSegments,
      videoFile: attachedVideoFile,
    });
  };

  const exportSubtitlesFromTranscript = (fmt: 'txt' | 'srt' | 'vtt') => {
    if (fmt === 'txt') {
      downloadText(editedTranscript, `${sourceName || 'transcript'}.txt`);
      return;
    }
    const cues = segmentsToSubtitleCues(
      segments.length > 0
        ? segments
        : editedTranscript
            .split('\n')
            .filter(Boolean)
            .map((line, i) => ({
              id: `line_${i}`,
              startSec: i * 3.5,
              endSec: (i + 1) * 3.5 - 0.1,
              text: line,
              rawText: line,
              engine: 'bangla-asr-conformer' as const,
              language: 'bn' as const,
            }))
    );
    const payload = fmt === 'srt' ? cuesToSrt(cues) : cuesToVtt(cues);
    downloadText(payload, `${sourceName || 'transcript'}.${fmt}`);
  };

  const formatTimer = (sec: number) =>
    `${String(Math.floor(sec / 60)).padStart(2, '0')}:${String(sec % 60).padStart(2, '0')}`;

  const anyAsrReady = isBanglaAsrDownloaded || isWhisperDownloaded;

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-xl lg:text-2xl font-bold text-slate-900 dark:text-white">
            {t.stt.title}
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-400">{t.stt.subtitle}</p>
        </div>
        <div className="flex items-center gap-3 shrink-0">
          <span className="text-xs font-mono text-slate-500 dark:text-slate-400">
            Bangla-ASR: {isBanglaAsrDownloaded ? t.common.ready : t.common.notDownloaded} · Whisper:{' '}
            {isWhisperDownloaded ? t.common.ready : t.common.notDownloaded}
          </span>
          <button
            type="button"
            onClick={() => setActiveNav('models')}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 px-3 py-1.5 text-xs font-medium text-slate-800 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap"
          >
            <Cpu className="w-3.5 h-3.5" />
            <span>{t.nav.models}</span>
          </button>
        </div>
      </div>

      {!anyAsrReady && (
        <div className="rounded-xl border border-amber-500/40 bg-amber-500/10 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-2.5 text-xs text-slate-700 dark:text-slate-200">
            <AlertCircle className="w-4 h-4 text-amber-500 shrink-0 mt-0.5" />
            <span>{t.stt.missingModelWarning}</span>
          </div>
          <button
            type="button"
            onClick={() => setActiveNav('models')}
            className="rounded-lg bg-indigo-600 hover:bg-indigo-500 px-3.5 py-2 text-xs font-semibold text-white whitespace-nowrap shrink-0"
          >
            {t.tts.goToModelManager}
          </button>
        </div>
      )}

      {errorMsg && (
        <div className="rounded-xl border border-red-500/40 bg-red-500/10 p-3.5 flex items-center justify-between gap-3 text-xs text-red-700 dark:text-red-300">
          <div className="flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{errorMsg}</span>
          </div>
          <button type="button" onClick={() => setErrorMsg(null)} className="underline">
            Dismiss
          </button>
        </div>
      )}

      {feedbackMsg && (
        <div className="rounded-xl border border-emerald-500/40 bg-emerald-500/10 p-3.5 flex items-center gap-2 text-xs text-emerald-700 dark:text-emerald-300">
          <Check className="w-4 h-4 shrink-0" />
          <span>{feedbackMsg}</span>
        </div>
      )}

      {/* Main Input & Engine Settings Grid */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        {/* Left: Audio / Video / Live Mic Input */}
        <section className="xl:col-span-7 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0D1424] p-5 space-y-5">
          <div className="flex flex-wrap items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-[#070B14] w-fit">
            {(
              [
                ['audio', t.stt.audioTab, FileAudio],
                ['video', t.stt.videoTab, Film],
                ['live', t.stt.liveMicTab, Radio],
              ] as const
            ).map(([key, label, Icon]) => (
              <button
                key={key}
                type="button"
                onClick={() => setSourceTab(key)}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap ${
                  sourceTab === key
                    ? 'bg-white dark:bg-[#162038] text-slate-900 dark:text-white shadow-sm'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                <span>{label}</span>
              </button>
            ))}
          </div>

          {sourceTab === 'audio' && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center gap-3">
                <label className="inline-flex items-center gap-2 rounded-lg bg-indigo-600 hover:bg-indigo-500 px-4 py-2.5 text-xs font-semibold text-white cursor-pointer min-h-[42px]">
                  <Upload className="w-4 h-4" />
                  <span>{t.stt.importAudio}</span>
                  <input
                    type="file"
                    accept="audio/*,.mp3,.wav,.m4a,.aac,.ogg,.flac,.webm"
                    className="hidden"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      e.target.value = '';
                      if (f) handleMediaImport(f, 'audio');
                    }}
                  />
                </label>

                {recState === 'idle' ? (
                  <button
                    type="button"
                    onClick={handleStartRecorder}
                    className="inline-flex items-center gap-2 rounded-lg border border-slate-300 dark:border-slate-700 px-4 py-2.5 text-xs font-semibold text-slate-800 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 min-h-[42px]"
                  >
                    <Mic className="w-4 h-4 text-red-500" />
                    <span>{t.stt.recordStart}</span>
                  </button>
                ) : (
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="inline-flex items-center gap-1.5 font-mono text-xs text-red-500 px-2">
                      <span className="w-2 h-2 rounded-full bg-red-500 animate-pulse" />
                      {formatTimer(recSeconds)}
                    </span>
                    <button
                      type="button"
                      onClick={handlePauseResumeRecorder}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 px-3 py-2 text-xs font-medium text-slate-800 dark:text-slate-200"
                    >
                      {recState === 'paused' ? (
                        <>
                          <Play className="w-3.5 h-3.5" />
                          <span>{t.stt.recordResume}</span>
                        </>
                      ) : (
                        <>
                          <Pause className="w-3.5 h-3.5" />
                          <span>{t.stt.recordPause}</span>
                        </>
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={handleStopRecorder}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-red-600 hover:bg-red-500 px-3 py-2 text-xs font-semibold text-white"
                    >
                      <Square className="w-3.5 h-3.5" />
                      <span>{t.stt.recordStop}</span>
                    </button>
                  </div>
                )}
              </div>
            </div>
          )}

          {sourceTab === 'video' && (
            <div className="space-y-3">
              <label className="inline-flex items-center gap-2 rounded-lg bg-indigo-600 hover:bg-indigo-500 px-4 py-2.5 text-xs font-semibold text-white cursor-pointer min-h-[42px]">
                <Film className="w-4 h-4" />
                <span>{t.stt.importVideo}</span>
                <input
                  type="file"
                  accept="video/*,.mp4,.mov,.mkv,.webm,.avi"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    e.target.value = '';
                    if (f) handleMediaImport(f, 'video');
                  }}
                />
              </label>
              <p className="text-xs text-slate-500 dark:text-slate-400">{t.stt.privacyNote}</p>
            </div>
          )}

          {sourceTab === 'live' && (
            <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#070B14] p-4 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="space-y-0.5">
                  <div className="flex items-center gap-2 text-xs font-semibold text-slate-900 dark:text-white">
                    <span
                      className={`w-2.5 h-2.5 rounded-full ${
                        liveActive
                          ? vadSpeaking
                            ? 'bg-emerald-500 animate-pulse'
                            : 'bg-indigo-500'
                          : 'bg-slate-400'
                      }`}
                    />
                    <span>
                      {liveActive
                        ? vadSpeaking
                          ? `Listening · Speech Detected (VAD ${(vadProb * 100).toFixed(0)}%)`
                          : 'Mic Open · Waiting for Speech'
                        : 'On-Device Streaming ASR Ready'}
                    </span>
                  </div>
                  <p className="font-mono text-xs text-slate-500 tabular-nums">
                    Duration: {formatTimer(liveDurationSec)} · Local Engine (Zero Cloud Speech API)
                  </p>
                </div>

                <button
                  type="button"
                  onClick={handleToggleLiveMic}
                  className={`inline-flex items-center gap-2 rounded-lg px-4 py-2.5 text-xs font-semibold text-white min-h-[42px] ${
                    liveActive ? 'bg-red-600 hover:bg-red-500' : 'bg-indigo-600 hover:bg-indigo-500'
                  }`}
                >
                  {liveActive ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
                  <span>{liveActive ? t.stt.liveStop : t.stt.liveStart}</span>
                </button>
              </div>

              {livePartial && (
                <div className="rounded-lg border border-indigo-500/30 bg-indigo-500/10 p-3 text-sm text-slate-800 dark:text-indigo-200">
                  <span className="text-[11px] font-mono uppercase text-indigo-500 block mb-1">
                    Live Partial Hypothesis
                  </span>
                  {livePartial}
                </div>
              )}
            </div>
          )}

          {decodeStatus && (
            <p className="text-xs font-mono text-slate-600 dark:text-slate-300">
              {sourceName} · {decodeStatus}
            </p>
          )}

          {/* Audio Preview Player when decoded PCM exists */}
          {pcm16k && (
            <AudioPlayerBar
              samples={pcm16k}
              sampleRate={16000}
              exportSampleRate={16000}
              fileNameBase={sourceName}
              labels={{
                play: t.common.play,
                pause: t.common.pause,
                stop: t.common.stop,
                exportWav: 'Download 16k WAV',
                exportMp3: 'Export MP3',
                share: t.common.share,
                playbackSpeed: 'Playback Speed',
              }}
              onError={setErrorMsg}
            />
          )}
        </section>

        {/* Right: ASR Engine Configuration & Progress */}
        <section className="xl:col-span-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0D1424] p-5 space-y-4">
          <h2 className="text-base font-semibold text-slate-900 dark:text-white">
            Recognition Settings & Controls
          </h2>

          <div className="space-y-1.5">
            <label className="text-xs font-medium text-slate-600 dark:text-slate-300">
              {t.stt.languageLabel}
            </label>
            <select
              value={languageMode}
              onChange={(e) => setLanguageMode(e.target.value as AsrLanguageMode)}
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#070B14] px-3 py-2 text-sm text-slate-900 dark:text-white"
            >
              <option value="bn">{t.stt.langBn}</option>
              <option value="en">{t.stt.langEn}</option>
              <option value="mixed">{t.stt.langMixed}</option>
              <option value="auto">{t.stt.langAuto}</option>
            </select>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs text-slate-700 dark:text-slate-300">
            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={enableNoiseFilter}
                onChange={(e) => setEnableNoiseFilter(e.target.checked)}
                className="rounded accent-indigo-600"
              />
              <span>{t.stt.enableNoiseFilter}</span>
            </label>
            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={applyPunctuation}
                onChange={(e) => setApplyPunctuation(e.target.checked)}
                className="rounded accent-indigo-600"
              />
              <span>{t.stt.applyPunctuation}</span>
            </label>
          </div>

          <div className="space-y-1.5">
            <label className="text-xs font-medium text-slate-600 dark:text-slate-300">
              {t.stt.digitStyleLabel}
            </label>
            <select
              value={digitStyle}
              onChange={(e) => setDigitStyle(e.target.value as 'keep' | 'bn' | 'en')}
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#070B14] px-3 py-2 text-xs text-slate-900 dark:text-white"
            >
              <option value="keep">Keep As Recognized</option>
              <option value="bn">Convert Numbers to Bengali (০১২৩)</option>
              <option value="en">Convert Numbers to English (0123)</option>
            </select>
          </div>

          {sourceTab !== 'live' && (
            <div className="flex flex-wrap items-center gap-2 pt-1">
              <button
                type="button"
                disabled={isProcessing || !pcm16k}
                onClick={handleTranscribeBuffer}
                className="flex-1 inline-flex items-center justify-center gap-2 rounded-lg bg-indigo-600 hover:bg-indigo-500 disabled:opacity-40 px-4 py-2.5 text-sm font-semibold text-white min-h-[42px] whitespace-nowrap"
              >
                {isProcessing ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Sparkles className="w-4 h-4" />
                )}
                <span>{t.stt.transcribeNow}</span>
              </button>

              {isProcessing && (
                <button
                  type="button"
                  onClick={() => asrEngine.cancelTranscription()}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-red-500/40 bg-red-500/10 px-3 py-2.5 text-xs font-semibold text-red-600 dark:text-red-400 min-h-[42px]"
                >
                  <XCircle className="w-4 h-4" />
                  <span>{t.common.cancel}</span>
                </button>
              )}

              {!isProcessing && errorMsg && pcm16k && (
                <button
                  type="button"
                  onClick={handleTranscribeBuffer}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-amber-500/40 bg-amber-500/10 px-3 py-2.5 text-xs font-semibold text-amber-600 dark:text-amber-400 min-h-[42px]"
                >
                  <RotateCcw className="w-4 h-4" />
                  <span>{t.common.retry}</span>
                </button>
              )}
            </div>
          )}

          {(isProcessing || progress > 0 || stageMessage) && (
            <div className="space-y-1.5">
              <div className="flex justify-between text-xs text-slate-500 dark:text-slate-400">
                <span>{stageMessage}</span>
                {progress > 0 && (
                  <span className="font-mono tabular-nums">{Math.round(progress * 100)}%</span>
                )}
              </div>
              {progress > 0 && (
                <div className="h-2 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
                  <div
                    className="h-full bg-gradient-to-r from-violet-600 to-blue-500 transition-all"
                    style={{ width: `${Math.min(100, progress * 100)}%` }}
                  />
                </div>
              )}
            </div>
          )}
        </section>
      </div>

      {/* Professional Transcription Editor */}
      <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0D1424] p-5 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="flex items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-[#070B14] w-fit">
            <button
              type="button"
              onClick={() => setTranscriptViewMode('edited')}
              className={`px-3 py-1.5 rounded-md text-xs font-medium ${
                transcriptViewMode === 'edited'
                  ? 'bg-white dark:bg-[#162038] text-slate-900 dark:text-white shadow-sm'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              {t.stt.editedTranscript}
            </button>
            <button
              type="button"
              onClick={() => setTranscriptViewMode('raw')}
              className={`px-3 py-1.5 rounded-md text-xs font-medium ${
                transcriptViewMode === 'raw'
                  ? 'bg-white dark:bg-[#162038] text-slate-900 dark:text-white shadow-sm'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              {t.stt.rawTranscript}
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              disabled={undoStack.length === 0}
              onClick={handleUndo}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-300 dark:border-slate-700 px-2.5 py-1.5 text-xs disabled:opacity-40 text-slate-700 dark:text-slate-200"
            >
              <Undo2 className="w-3.5 h-3.5" />
              <span>{t.common.undo}</span>
            </button>
            <button
              type="button"
              disabled={redoStack.length === 0}
              onClick={handleRedo}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-300 dark:border-slate-700 px-2.5 py-1.5 text-xs disabled:opacity-40 text-slate-700 dark:text-slate-200"
            >
              <Redo2 className="w-3.5 h-3.5" />
              <span>{t.common.redo}</span>
            </button>
            <button
              type="button"
              onClick={handleSentenceSplit}
              className="rounded-lg border border-slate-300 dark:border-slate-700 px-2.5 py-1.5 text-xs text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              {t.stt.sentenceSplit}
            </button>
            <button
              type="button"
              onClick={handleParagraphSplit}
              className="rounded-lg border border-slate-300 dark:border-slate-700 px-2.5 py-1.5 text-xs text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              {t.stt.paragraphSplit}
            </button>
            <button
              type="button"
              onClick={handleApplyCleanupsNow}
              className="rounded-lg border border-slate-300 dark:border-slate-700 px-2.5 py-1.5 text-xs text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              । Punctuation
            </button>
            <button
              type="button"
              onClick={() => navigator.clipboard?.writeText(editedTranscript)}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-300 dark:border-slate-700 px-2.5 py-1.5 text-xs text-slate-700 dark:text-slate-200"
            >
              <Copy className="w-3.5 h-3.5" />
              <span>{t.common.copyAll}</span>
            </button>
            <button
              type="button"
              onClick={() => {
                editorTextareaRef.current?.focus();
                editorTextareaRef.current?.select();
              }}
              className="rounded-lg border border-slate-300 dark:border-slate-700 px-2.5 py-1.5 text-xs text-slate-700 dark:text-slate-200"
            >
              {t.common.selectAll}
            </button>
            <button
              type="button"
              onClick={() => {
                commitEdit('');
                setSegments([]);
                setRawTranscript('');
              }}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-300 dark:border-slate-700 px-2.5 py-1.5 text-xs text-red-600 dark:text-red-400"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>{t.common.clear}</span>
            </button>
          </div>
        </div>

        {/* Search & Replace */}
        <div className="flex flex-wrap items-center gap-2">
          <input
            type="text"
            value={findQuery}
            onChange={(e) => setFindQuery(e.target.value)}
            placeholder="Find text..."
            className="rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#070B14] px-3 py-1.5 text-xs text-slate-900 dark:text-white"
          />
          <input
            type="text"
            value={replaceQuery}
            onChange={(e) => setReplaceQuery(e.target.value)}
            placeholder="Replace with..."
            className="rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#070B14] px-3 py-1.5 text-xs text-slate-900 dark:text-white"
          />
          <button
            type="button"
            onClick={handleFindReplace}
            className="inline-flex items-center gap-1 rounded-lg border border-slate-300 dark:border-slate-700 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <Replace className="w-3.5 h-3.5" />
            <span>{t.subtitles.replaceAll}</span>
          </button>
        </div>

        {transcriptViewMode === 'edited' ? (
          <textarea
            ref={editorTextareaRef}
            rows={8}
            value={editedTranscript}
            onChange={(e) => commitEdit(e.target.value)}
            placeholder="Recognized Bengali, English, or mixed text appears here automatically and can be edited freely..."
            className="w-full rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#070B14] p-4 text-sm lg:text-base text-slate-900 dark:text-slate-100 leading-relaxed focus:outline-none focus:ring-2 focus:ring-indigo-500"
          />
        ) : (
          <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#070B14] p-4 text-sm text-slate-700 dark:text-slate-300 whitespace-pre-wrap min-h-[180px]">
            {rawTranscript || 'No raw transcript recorded yet.'}
          </div>
        )}

        {/* Export & Handoff Footer */}
        <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={!editedTranscript.trim()}
              onClick={handleSaveTranscriptProject}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 px-3.5 py-2 text-xs font-semibold text-slate-800 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-40"
            >
              <Save className="w-3.5 h-3.5" />
              <span>{t.common.save}</span>
            </button>
            <button
              type="button"
              disabled={!editedTranscript.trim() && segments.length === 0}
              onClick={handleSendToSubtitles}
              className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 disabled:opacity-40 px-4 py-2 text-xs font-semibold text-white"
            >
              <Captions className="w-3.5 h-3.5" />
              <span>{t.stt.sendToSubtitles}</span>
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={!editedTranscript.trim()}
              onClick={() => exportSubtitlesFromTranscript('txt')}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-300 dark:border-slate-700 px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 disabled:opacity-40"
            >
              <Download className="w-3.5 h-3.5" />
              <span>{t.stt.exportTxt}</span>
            </button>
            <button
              type="button"
              disabled={!editedTranscript.trim()}
              onClick={() => exportSubtitlesFromTranscript('srt')}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-300 dark:border-slate-700 px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 disabled:opacity-40"
            >
              <Download className="w-3.5 h-3.5" />
              <span>{t.stt.exportSrt}</span>
            </button>
            <button
              type="button"
              disabled={!editedTranscript.trim()}
              onClick={() => exportSubtitlesFromTranscript('vtt')}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-300 dark:border-slate-700 px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 disabled:opacity-40"
            >
              <Download className="w-3.5 h-3.5" />
              <span>{t.stt.exportVtt}</span>
            </button>
          </div>
        </div>

        {/* Timestamped Segments List (Genuine timestamps & model token probability) */}
        {segments.length > 0 && (
          <div className="border-t border-slate-200 dark:border-slate-800 pt-4 space-y-2.5">
            <h3 className="text-xs font-semibold text-slate-700 dark:text-slate-300">
              Timestamped Speech Segments ({segments.length})
            </h3>
            <div className="max-h-64 overflow-y-auto divide-y divide-slate-200 dark:divide-slate-800 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#070B14] px-3">
              {segments.map((seg) => (
                <div key={seg.id} className="py-2.5 flex flex-col sm:flex-row sm:items-start justify-between gap-2">
                  <div className="space-y-0.5">
                    <div className="flex flex-wrap items-center gap-2 font-mono text-[11px] text-indigo-500 tabular-nums">
                      <span>
                        {formatSrtTimestamp(seg.startSec * 1000)} → {formatSrtTimestamp(seg.endSec * 1000)}
                      </span>
                      <span className="text-slate-500">· {seg.engine}</span>
                      {typeof seg.confidence === 'number' && (
                        <span className="text-emerald-600 dark:text-emerald-400">
                          · conf {(seg.confidence * 100).toFixed(0)}%
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-slate-800 dark:text-slate-200 leading-relaxed">
                      {seg.text}
                    </p>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </section>
    </div>
  );
};
