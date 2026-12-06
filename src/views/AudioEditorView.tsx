import React, { useEffect, useRef, useState } from 'react';
import {
  AudioLines,
  Download,
  FileAudio,
  Layers,
  Redo2,
  RotateCcw,
  Scissors,
  Share2,
  Sliders,
  Sparkles,
  Split,
  Trash2,
  Undo2,
  Upload,
  VolumeX,
  Wand2,
} from 'lucide-react';
import type { AudioProjectRecord, ExtendedAudioFormat, SampleRate } from '@/shared/schemas';
import { AudioPlayerBar } from '@/src/components/AudioPlayerBar';
import { WaveformCanvas } from '@/src/components/WaveformCanvas';
import { useStudio } from '@/src/context/StudioContext';
import {
  applyFadeInOut,
  applyGainAndNormalize,
  applySpectralNoiseReduction,
  changeAudioSpeedResample,
  cutAudioRange,
  mergeAudioTracks,
  removeSilenceSegments,
  resampleMonoPcm,
  splitAudioAtRatio,
  trimAudioBuffer,
} from '@/src/services/audioCodec';
import { ffmpegService } from '@/src/services/ffmpegService';
import { getProjectAudio } from '@/src/services/storageService';

interface EditorSnapshot {
  samples: Float32Array;
  sampleRate: number;
  label: string;
}

const FORMAT_OPTIONS: { id: ExtendedAudioFormat; label: string; lossy: boolean }[] = [
  { id: 'wav', label: 'WAV (Uncompressed PCM)', lossy: false },
  { id: 'mp3', label: 'MP3 (MPEG Layer-3)', lossy: true },
  { id: 'ogg', label: 'OGG (Vorbis)', lossy: true },
  { id: 'flac', label: 'FLAC (Lossless)', lossy: false },
  { id: 'm4a', label: 'M4A (AAC Container)', lossy: true },
  { id: 'aac', label: 'AAC (Raw ADTS)', lossy: true },
  { id: 'webm', label: 'WebM (Opus)', lossy: true },
];

export const AudioEditorView: React.FC = () => {
  const { t, settings, projects, editorAudio, setEditorAudio, saveAudioProject } = useStudio();

  const [history, setHistory] = useState<EditorSnapshot[]>(() =>
    editorAudio
      ? [
          {
            samples: editorAudio.samples,
            sampleRate: editorAudio.sampleRate,
            label: 'Initial Track',
          },
        ]
      : []
  );
  const [historyIdx, setHistoryIdx] = useState<number>(editorAudio ? 0 : -1);
  const [title, setTitle] = useState<string>(editorAudio?.title ?? 'Edited Audio Track');

  const [trimStartRatio, setTrimStartRatio] = useState<number>(0);
  const [trimEndRatio, setTrimEndRatio] = useState<number>(1);
  const [playheadRatio, setPlayheadRatio] = useState<number>(0.5);

  const [gain, setGain] = useState<number>(1.0);
  const [normalizePeak, setNormalizePeak] = useState<boolean>(false);
  const [fadeInMs, setFadeInMs] = useState<number>(25);
  const [fadeOutMs, setFadeOutMs] = useState<number>(25);
  const [speedMultiplier, setSpeedMultiplier] = useState<number>(1.0);
  const [denoiseStrength, setDenoiseStrength] = useState<number>(0.6);

  const [splitPartB, setSplitPartB] = useState<{
    samples: Float32Array;
    sampleRate: number;
    title: string;
  } | null>(null);
  const [selectedMergeProjectId, setSelectedMergeProjectId] = useState<string>('');

  // Converter state
  const [targetFormat, setTargetFormat] = useState<ExtendedAudioFormat>(
    settings.defaultAudioFormat
  );
  const [bitrateKbps, setBitrateKbps] = useState<64 | 128 | 192 | 256 | 320>(192);
  const [targetSampleRate, setTargetSampleRate] = useState<SampleRate>(settings.defaultSampleRate);
  const [targetChannels, setTargetChannels] = useState<1 | 2>(1);
  const [converting, setConverting] = useState<boolean>(false);
  const [convertProgress, setConvertProgress] = useState<number>(0);
  const [convertedOutput, setConvertedOutput] = useState<{
    url: string;
    blob: Blob;
    filename: string;
    mimeType: string;
  } | null>(null);
  const cancelConvertRef = useRef<boolean>(false);

  const [decodingMedia, setDecodingMedia] = useState<boolean>(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const currentSnapshot = historyIdx >= 0 && history[historyIdx] ? history[historyIdx] : null;
  const workingSamples = currentSnapshot?.samples ?? null;
  const sampleRate = currentSnapshot?.sampleRate ?? 24000;
  const durationSec = workingSamples ? workingSamples.length / sampleRate : 0;

  useEffect(() => {
    if (editorAudio) {
      setHistory([
        {
          samples: editorAudio.samples,
          sampleRate: editorAudio.sampleRate,
          label: 'Loaded Track',
        },
      ]);
      setHistoryIdx(0);
      setTitle(editorAudio.title);
      setTrimStartRatio(0);
      setTrimEndRatio(1);
      setPlayheadRatio(0.5);
      setGain(1.0);
      setNormalizePeak(false);
      setFadeInMs(25);
      setFadeOutMs(25);
      setSpeedMultiplier(1.0);
      setSplitPartB(null);
      setStatusMsg(null);
      setErrorMsg(null);
    }
  }, [editorAudio]);

  useEffect(() => {
    return () => {
      if (convertedOutput?.url) {
        URL.revokeObjectURL(convertedOutput.url);
      }
    };
  }, [convertedOutput]);

  const pushSnapshot = (samples: Float32Array, nextRate: number, label: string) => {
    if (samples.length === 0) {
      setErrorMsg('Operation resulted in an empty audio buffer.');
      return;
    }
    setHistory((prev) => {
      const sliced = prev.slice(0, historyIdx + 1);
      const next = [...sliced, { samples, sampleRate: nextRate, label }];
      // Cap history at 20 steps to control RAM usage
      return next.length > 20 ? next.slice(next.length - 20) : next;
    });
    setHistoryIdx((prev) => Math.min(19, prev + 1));
    setTrimStartRatio(0);
    setTrimEndRatio(1);
    setErrorMsg(null);
    setStatusMsg(`Applied: ${label} (${(samples.length / nextRate).toFixed(2)}s)`);
  };

  const handleUndo = () => {
    if (historyIdx > 0) {
      setHistoryIdx((prev) => prev - 1);
      setStatusMsg(`Reverted to: ${history[historyIdx - 1]?.label ?? 'Previous'}`);
    }
  };

  const handleRedo = () => {
    if (historyIdx < history.length - 1) {
      setHistoryIdx((prev) => prev + 1);
      setStatusMsg(`Restored: ${history[historyIdx + 1]?.label ?? 'Next'}`);
    }
  };

  const handleReset = () => {
    if (history.length === 0) return;
    setHistoryIdx(0);
    setTrimStartRatio(0);
    setTrimEndRatio(1);
    setPlayheadRatio(0.5);
    setGain(1.0);
    setNormalizePeak(false);
    setFadeInMs(25);
    setFadeOutMs(25);
    setSpeedMultiplier(1.0);
    setSplitPartB(null);
    setStatusMsg('Restored initial unedited track.');
  };

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setErrorMsg(null);
    setStatusMsg(null);
    setDecodingMedia(true);
    try {
      const decoded = await ffmpegService.decodeMediaToMonoPcm(file, 24000, {
        onProgress: (_, msg) => setStatusMsg(msg),
      });
      const cleanName = file.name.replace(/\.[^.]+$/, '');
      setEditorAudio({
        title: cleanName,
        samples: decoded.samples,
        sampleRate: decoded.sampleRate,
      });
      setStatusMsg(
        `Loaded "${file.name}" (${decoded.durationSeconds.toFixed(2)}s · ${decoded.sampleRate} Hz${
          decoded.usedFfmpeg ? ' via FFmpeg WASM' : ' via Web Audio'
        }).`
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to decode media file.');
    } finally {
      setDecodingMedia(false);
    }
  };

  const handleTrimKeepSelection = () => {
    if (!workingSamples) return;
    const startSec = Math.min(trimStartRatio, trimEndRatio - 0.01) * durationSec;
    const endSec = Math.max(trimEndRatio, trimStartRatio + 0.01) * durationSec;
    const trimmed = trimAudioBuffer(workingSamples, sampleRate, startSec, endSec);
    pushSnapshot(trimmed, sampleRate, 'Trim to Selection');
  };

  const handleCutSelection = () => {
    if (!workingSamples) return;
    if (trimStartRatio <= 0.005 && trimEndRatio >= 0.995) {
      setErrorMsg('Narrow Trim Start / Trim End before cutting so part of the track remains.');
      return;
    }
    const startSec = trimStartRatio * durationSec;
    const endSec = trimEndRatio * durationSec;
    const cut = cutAudioRange(workingSamples, sampleRate, startSec, endSec);
    pushSnapshot(cut, sampleRate, 'Cut Selected Region');
  };

  const handleSplitAtPlayhead = () => {
    if (!workingSamples) return;
    const clampedRatio = Math.max(0.05, Math.min(0.95, playheadRatio));
    const [partA, partB] = splitAudioAtRatio(workingSamples, clampedRatio);
    setSplitPartB({
      samples: partB,
      sampleRate,
      title: `${title} (Part 2)`,
    });
    pushSnapshot(partA, sampleRate, `Split at ${(clampedRatio * durationSec).toFixed(2)}s (Keeping Part 1)`);
  };

  const handleSwapToSplitPartB = () => {
    if (!splitPartB || !workingSamples) return;
    const currentCopy = { samples: workingSamples, sampleRate, title };
    pushSnapshot(splitPartB.samples, splitPartB.sampleRate, 'Loaded Split Part 2');
    setSplitPartB(currentCopy);
  };

  const handleMergeLocalFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !workingSamples) return;
    setDecodingMedia(true);
    setErrorMsg(null);
    try {
      const decoded = await ffmpegService.decodeMediaToMonoPcm(file, sampleRate);
      const merged = mergeAudioTracks([workingSamples, decoded.samples], 80, sampleRate);
      pushSnapshot(merged, sampleRate, `Merged "${file.name}"`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to merge audio file.');
    } finally {
      setDecodingMedia(false);
    }
  };

  const handleMergeSavedProject = async () => {
    if (!workingSamples || !selectedMergeProjectId) return;
    const proj = projects.find((p) => p.id === selectedMergeProjectId);
    if (!proj?.audioBlobId) return;
    const blob = await getProjectAudio(proj.audioBlobId);
    if (!blob) {
      setErrorMsg('Audio buffer not found for the selected project.');
      return;
    }
    const raw = new Float32Array(blob.data);
    const aligned =
      blob.sampleRate !== sampleRate ? resampleMonoPcm(raw, blob.sampleRate, sampleRate) : raw;
    const merged = mergeAudioTracks([workingSamples, aligned], 100, sampleRate);
    pushSnapshot(merged, sampleRate, `Merged "${proj.title}"`);
  };

  const handleApplyGainFadeSpeed = () => {
    if (!workingSamples) return;
    let processed: Float32Array = workingSamples;
    if (Math.abs(speedMultiplier - 1) >= 0.01) {
      processed = changeAudioSpeedResample(processed, speedMultiplier);
    }
    processed = applyGainAndNormalize(processed, { gain, normalizePeak });
    if (fadeInMs > 0 || fadeOutMs > 0) {
      processed = applyFadeInOut(processed, sampleRate, fadeInMs, fadeOutMs);
    }
    pushSnapshot(processed, sampleRate, 'Gain / Fade / Speed Pass');
    setGain(1.0);
    setSpeedMultiplier(1.0);
    setNormalizePeak(false);
  };

  const handleRemoveSilence = () => {
    if (!workingSamples) return;
    const tightened = removeSilenceSegments(workingSamples, sampleRate, {
      thresholdDb: -38,
      minSilenceMs: 320,
      padMs: 80,
    });
    const savedSec = (workingSamples.length - tightened.length) / sampleRate;
    if (savedSec <= 0.05) {
      setStatusMsg('No extended silence (>320 ms) found to remove.');
      return;
    }
    pushSnapshot(tightened, sampleRate, `Silence Removed (-${savedSec.toFixed(2)}s)`);
  };

  const handleNoiseReduce = () => {
    if (!workingSamples) return;
    const denoised = applySpectralNoiseReduction(workingSamples, sampleRate, denoiseStrength);
    pushSnapshot(denoised, sampleRate, `High-Pass & Noise Gate (${Math.round(denoiseStrength * 100)}%)`);
  };

  const handleConvertFormat = async () => {
    if (!workingSamples || workingSamples.length === 0) return;
    cancelConvertRef.current = false;
    setConverting(true);
    setConvertProgress(0.05);
    setErrorMsg(null);
    if (convertedOutput?.url) {
      URL.revokeObjectURL(convertedOutput.url);
      setConvertedOutput(null);
    }

    try {
      const res = await ffmpegService.convertAudioFormat(workingSamples, sampleRate, {
        format: targetFormat,
        targetSampleRate,
        channels: targetChannels,
        bitrateKbps,
        title,
        onProgress: (ratio) => {
          if (!cancelConvertRef.current) setConvertProgress(ratio);
        },
      });
      if (cancelConvertRef.current) return;
      const safeName = (title.trim() || 'ai-voice-studio-converted').replace(
        /[^\w\-\u0980-\u09FF]+/g,
        '_'
      );
      const url = URL.createObjectURL(res.blob);
      setConvertedOutput({
        url,
        blob: res.blob,
        filename: `${safeName}.${res.extension}`,
        mimeType: res.mimeType,
      });
      setStatusMsg(
        `Converted locally to .${res.extension.toUpperCase()} (${(res.blob.size / 1024).toFixed(
          1
        )} KB).`
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Format conversion failed.');
    } finally {
      setConverting(false);
    }
  };

  const handleShareConverted = async () => {
    if (!convertedOutput) return;
    try {
      const file = new File([convertedOutput.blob], convertedOutput.filename, {
        type: convertedOutput.mimeType,
      });
      if (navigator.share && navigator.canShare?.({ files: [file] })) {
        await navigator.share({ title, files: [file] });
      } else {
        const a = document.createElement('a');
        a.href = convertedOutput.url;
        a.download = convertedOutput.filename;
        a.click();
      }
    } catch {
      // User dismissed share
    }
  };

  const handleSaveEditedProject = async () => {
    if (!workingSamples || workingSamples.length === 0) return;
    const projId = `proj_${Date.now()}`;
    const record: AudioProjectRecord = {
      id: projId,
      title: title.trim() || 'Edited Audio',
      type: 'edited_audio',
      language: settings.appLanguage,
      scriptText: `Edited locally (${history[historyIdx]?.label ?? 'DSP'})`,
      durationSeconds: workingSamples.length / sampleRate,
      sampleRate,
      format: settings.defaultAudioFormat,
      audioBlobId: `blob_${projId}`,
      createdAt: Date.now(),
      updatedAt: Date.now(),
      tags: ['edited'],
    };
    await saveAudioProject(record, workingSamples, sampleRate);
    setStatusMsg('Saved edited audio track to My Projects.');
  };

  const mergeableProjects = projects.filter((p) => Boolean(p.audioBlobId));
  const selectedFormatMeta = FORMAT_OPTIONS.find((f) => f.id === targetFormat);

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-xl lg:text-2xl font-bold text-slate-900 dark:text-white">
            {t.editor.title}
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-400">{t.editor.subtitle}</p>
        </div>

        <label className="inline-flex items-center gap-2 rounded-lg bg-indigo-600 hover:bg-indigo-500 px-4 py-2 text-xs font-semibold text-white cursor-pointer transition-colors min-h-[40px] whitespace-nowrap shrink-0">
          <Upload className="w-4 h-4" />
          <span>{decodingMedia ? t.common.loading : 'Import Audio / Video'}</span>
          <input
            type="file"
            accept="audio/*,video/*,.wav,.mp3,.m4a,.aac,.ogg,.flac,.mp4,.mov,.mkv,.webm"
            onChange={handleFileUpload}
            className="hidden"
          />
        </label>
      </div>

      {errorMsg && (
        <div className="rounded-xl border border-red-500/40 bg-red-500/10 p-3.5 text-xs text-red-700 dark:text-red-300">
          {errorMsg}
        </div>
      )}

      {!workingSamples ? (
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0D1424] p-12 text-center space-y-4">
          <Sliders className="w-8 h-8 text-slate-400 mx-auto" />
          <div className="space-y-1 max-w-md mx-auto">
            <h2 className="text-base font-semibold text-slate-900 dark:text-white">
              No audio loaded in editor
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Import WAV, MP3, M4A, AAC, OGG, FLAC, or MP4/MOV/MKV locally, or open a saved project from My Projects or Text to Speech.
            </p>
          </div>
        </div>
      ) : (
        <>
          {/* Section 1: Waveform, Timeline Selection & Undo/Redo */}
          <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0D1424] p-5 space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-3">
                <input
                  type="text"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  className="rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#070B14] px-3 py-2 text-sm font-medium text-slate-900 dark:text-white sm:w-72"
                />
                <span className="font-mono text-xs tabular-nums text-slate-500 dark:text-slate-400">
                  {durationSec.toFixed(2)}s · {sampleRate} Hz · Step {historyIdx + 1}/{history.length}
                </span>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={historyIdx <= 0}
                  onClick={handleUndo}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-40"
                >
                  <Undo2 className="w-3.5 h-3.5" />
                  <span>{t.common.undo}</span>
                </button>
                <button
                  type="button"
                  disabled={historyIdx >= history.length - 1}
                  onClick={handleRedo}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-40"
                >
                  <Redo2 className="w-3.5 h-3.5" />
                  <span>{t.common.redo}</span>
                </button>
                <button
                  type="button"
                  disabled={historyIdx === 0}
                  onClick={handleReset}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-40"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>Reset</span>
                </button>
              </div>
            </div>

            <div className="space-y-1.5">
              <div className="rounded-lg bg-slate-100 dark:bg-[#070B14] p-3 border border-slate-200 dark:border-slate-800">
                <WaveformCanvas
                  samples={workingSamples}
                  progressRatio={playheadRatio}
                  trimStartRatio={trimStartRatio}
                  trimEndRatio={trimEndRatio}
                  onSeek={setPlayheadRatio}
                  height={116}
                />
              </div>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Click anywhere on the waveform to position the blue split playhead ({(playheadRatio * durationSec).toFixed(2)}s).
              </p>
            </div>

            {/* Range + Split / Cut Actions */}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div className="space-y-1">
                <div className="flex justify-between text-xs">
                  <span className="text-slate-600 dark:text-slate-300">Selection Start</span>
                  <span className="font-mono tabular-nums text-indigo-500">
                    {(trimStartRatio * durationSec).toFixed(2)}s
                  </span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={0.96}
                  step={0.01}
                  value={trimStartRatio}
                  onChange={(e) =>
                    setTrimStartRatio(Math.min(Number(e.target.value), trimEndRatio - 0.02))
                  }
                  className="w-full accent-indigo-600"
                />
              </div>

              <div className="space-y-1">
                <div className="flex justify-between text-xs">
                  <span className="text-slate-600 dark:text-slate-300">Selection End</span>
                  <span className="font-mono tabular-nums text-indigo-500">
                    {(trimEndRatio * durationSec).toFixed(2)}s
                  </span>
                </div>
                <input
                  type="range"
                  min={0.04}
                  max={1}
                  step={0.01}
                  value={trimEndRatio}
                  onChange={(e) =>
                    setTrimEndRatio(Math.max(Number(e.target.value), trimStartRatio + 0.02))
                  }
                  className="w-full accent-indigo-600"
                />
              </div>

              <div className="flex flex-wrap items-end gap-2">
                <button
                  type="button"
                  onClick={handleTrimKeepSelection}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 px-3 py-2 text-xs font-semibold text-white"
                >
                  <Scissors className="w-3.5 h-3.5" />
                  <span>Keep Selection</span>
                </button>
                <button
                  type="button"
                  onClick={handleCutSelection}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-red-500/40 bg-red-500/10 hover:bg-red-500/20 px-3 py-2 text-xs font-semibold text-red-600 dark:text-red-300"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>{t.editor.cutSelection}</span>
                </button>
                <button
                  type="button"
                  onClick={handleSplitAtPlayhead}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 px-3 py-2 text-xs font-medium text-slate-800 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
                >
                  <Split className="w-3.5 h-3.5" />
                  <span>{t.editor.splitAtCursor}</span>
                </button>
              </div>
            </div>

            {splitPartB && (
              <div className="rounded-lg border border-indigo-500/30 bg-indigo-500/10 p-3 flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="text-indigo-700 dark:text-indigo-200">
                  Split buffer stored: Part 2 ({(splitPartB.samples.length / splitPartB.sampleRate).toFixed(2)}s).
                </span>
                <button
                  type="button"
                  onClick={handleSwapToSplitPartB}
                  className="rounded-lg bg-indigo-600 hover:bg-indigo-500 px-3 py-1.5 text-xs font-semibold text-white"
                >
                  Switch Active Track to Part 2
                </button>
              </div>
            )}

            {/* Section 2: DSP Cleaning, Silence Removal & Merge */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 pt-4 border-t border-slate-200 dark:border-slate-800">
              {/* Dynamics, Speed & Fades */}
              <div className="space-y-3">
                <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  {t.editor.advancedTools}
                </h2>
                <div className="grid grid-cols-2 gap-3">
                  <div className="space-y-1">
                    <div className="flex justify-between text-xs">
                      <span className="text-slate-600 dark:text-slate-300">Gain</span>
                      <span className="font-mono text-indigo-500">{Math.round(gain * 100)}%</span>
                    </div>
                    <input
                      type="range"
                      min={0.25}
                      max={2.0}
                      step={0.05}
                      value={gain}
                      onChange={(e) => setGain(Number(e.target.value))}
                      className="w-full accent-indigo-600"
                    />
                  </div>
                  <div className="space-y-1">
                    <div className="flex justify-between text-xs">
                      <span className="text-slate-600 dark:text-slate-300">{t.editor.speedLabel}</span>
                      <span className="font-mono text-indigo-500">{speedMultiplier.toFixed(2)}x</span>
                    </div>
                    <input
                      type="range"
                      min={0.7}
                      max={1.5}
                      step={0.05}
                      value={speedMultiplier}
                      onChange={(e) => setSpeedMultiplier(Number(e.target.value))}
                      className="w-full accent-indigo-600"
                    />
                  </div>
                  <div className="space-y-1">
                    <div className="flex justify-between text-xs">
                      <span className="text-slate-600 dark:text-slate-300">{t.editor.fadeInLabel}</span>
                      <span className="font-mono text-indigo-500">{fadeInMs} ms</span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={1000}
                      step={25}
                      value={fadeInMs}
                      onChange={(e) => setFadeInMs(Number(e.target.value))}
                      className="w-full accent-indigo-600"
                    />
                  </div>
                  <div className="space-y-1">
                    <div className="flex justify-between text-xs">
                      <span className="text-slate-600 dark:text-slate-300">{t.editor.fadeOutLabel}</span>
                      <span className="font-mono text-indigo-500">{fadeOutMs} ms</span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={1000}
                      step={25}
                      value={fadeOutMs}
                      onChange={(e) => setFadeOutMs(Number(e.target.value))}
                      className="w-full accent-indigo-600"
                    />
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                  <label className="inline-flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={normalizePeak}
                      onChange={(e) => setNormalizePeak(e.target.checked)}
                      className="rounded accent-indigo-600"
                    />
                    <span>{t.editor.normalizePeak}</span>
                  </label>
                  <button
                    type="button"
                    onClick={handleApplyGainFadeSpeed}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 px-3.5 py-2 text-xs font-semibold hover:opacity-90"
                  >
                    <Wand2 className="w-3.5 h-3.5" />
                    <span>Apply Gain / Speed / Fades</span>
                  </button>
                </div>
              </div>

              {/* Cleanup & Track Merge */}
              <div className="space-y-3">
                <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  Noise Gate, Silence Removal & Track Merging
                </h2>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <button
                    type="button"
                    onClick={handleRemoveSilence}
                    className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 px-3 py-2 text-xs font-medium text-slate-800 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
                  >
                    <VolumeX className="w-3.5 h-3.5 text-blue-500" />
                    <span>{t.editor.removeSilence}</span>
                  </button>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={handleNoiseReduce}
                      className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 px-3 py-2 text-xs font-medium text-slate-800 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
                    >
                      <Sparkles className="w-3.5 h-3.5 text-violet-500" />
                      <span>{t.editor.noiseReduce}</span>
                    </button>
                    <span className="font-mono text-[11px] text-slate-500 w-9 text-right">
                      {Math.round(denoiseStrength * 100)}%
                    </span>
                  </div>
                </div>

                <div className="space-y-1">
                  <label className="text-[11px] text-slate-500 dark:text-slate-400">
                    Noise Gate Strength ({Math.round(denoiseStrength * 100)}%)
                  </label>
                  <input
                    type="range"
                    min={0.2}
                    max={0.95}
                    step={0.05}
                    value={denoiseStrength}
                    onChange={(e) => setDenoiseStrength(Number(e.target.value))}
                    className="w-full accent-indigo-600"
                  />
                </div>

                <div className="flex flex-wrap items-center gap-2 pt-1">
                  <label className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 px-3 py-2 text-xs font-medium text-slate-800 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer">
                    <Layers className="w-3.5 h-3.5 text-indigo-500" />
                    <span>{t.editor.mergeTrack}</span>
                    <input
                      type="file"
                      accept="audio/*,video/*"
                      onChange={handleMergeLocalFile}
                      className="hidden"
                    />
                  </label>

                  {mergeableProjects.length > 0 && (
                    <div className="flex items-center gap-1.5 flex-1 min-w-[200px]">
                      <select
                        value={selectedMergeProjectId}
                        onChange={(e) => setSelectedMergeProjectId(e.target.value)}
                        className="flex-1 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#070B14] px-2.5 py-2 text-xs text-slate-800 dark:text-slate-100 min-w-0"
                      >
                        <option value="">Append saved project...</option>
                        {mergeableProjects.map((p) => (
                          <option key={p.id} value={p.id}>
                            {p.title} ({p.durationSeconds.toFixed(1)}s)
                          </option>
                        ))}
                      </select>
                      <button
                        type="button"
                        disabled={!selectedMergeProjectId}
                        onClick={handleMergeSavedProject}
                        className="rounded-lg border border-slate-300 dark:border-slate-700 px-3 py-2 text-xs font-medium text-slate-800 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-40"
                      >
                        Append
                      </button>
                    </div>
                  )}
                </div>
              </div>
            </div>

            {statusMsg && (
              <p className="text-xs text-emerald-600 dark:text-emerald-400 flex items-center gap-1.5">
                <AudioLines className="w-3.5 h-3.5" />
                <span>{statusMsg}</span>
              </p>
            )}
          </section>

          {/* Master Player & Standard Export */}
          <AudioPlayerBar
            samples={workingSamples}
            sampleRate={sampleRate}
            exportSampleRate={settings.defaultSampleRate}
            fileNameBase={title}
            metadata={{ title, artist: 'AI Voice Studio Editor' }}
            onSaveProject={handleSaveEditedProject}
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
            onError={setErrorMsg}
          />

          {/* Section 3: Local Audio Format Converter */}
          <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0D1424] p-5 space-y-4">
            <div className="space-y-1">
              <h2 className="text-base font-semibold text-slate-900 dark:text-white flex items-center gap-2">
                <FileAudio className="w-4 h-4 text-indigo-500" />
                <span>{t.editor.converterTitle}</span>
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">{t.editor.converterSubtitle}</p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              <div className="space-y-1">
                <label className="text-xs text-slate-600 dark:text-slate-300">
                  {t.editor.targetFormat}
                </label>
                <select
                  value={targetFormat}
                  onChange={(e) => setTargetFormat(e.target.value as ExtendedAudioFormat)}
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#070B14] px-3 py-2 text-xs font-medium text-slate-900 dark:text-slate-100"
                >
                  {FORMAT_OPTIONS.map((opt) => (
                    <option key={opt.id} value={opt.id}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1">
                <label className="text-xs text-slate-600 dark:text-slate-300">
                  {t.editor.sampleRateLabel}
                </label>
                <select
                  value={targetSampleRate}
                  onChange={(e) => setTargetSampleRate(Number(e.target.value) as SampleRate)}
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#070B14] px-3 py-2 text-xs font-mono text-slate-900 dark:text-slate-100"
                >
                  <option value={16000}>16000 Hz (ASR / Voice)</option>
                  <option value={22050}>22050 Hz</option>
                  <option value={24000}>24000 Hz (Studio Native)</option>
                  <option value={44100}>44100 Hz (CD Quality)</option>
                  <option value={48000}>48000 Hz (Broadcast / Video)</option>
                </select>
              </div>

              <div className="space-y-1">
                <label className="text-xs text-slate-600 dark:text-slate-300">
                  {t.editor.bitrateLabel}
                </label>
                <select
                  disabled={!selectedFormatMeta?.lossy}
                  value={bitrateKbps}
                  onChange={(e) =>
                    setBitrateKbps(Number(e.target.value) as 64 | 128 | 192 | 256 | 320)
                  }
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#070B14] px-3 py-2 text-xs font-mono text-slate-900 dark:text-slate-100 disabled:opacity-45"
                >
                  <option value={64}>64 kbps</option>
                  <option value={128}>128 kbps</option>
                  <option value={192}>192 kbps</option>
                  <option value={256}>256 kbps</option>
                  <option value={320}>320 kbps</option>
                </select>
              </div>

              <div className="space-y-1">
                <label className="text-xs text-slate-600 dark:text-slate-300">
                  {t.editor.channelsLabel}
                </label>
                <select
                  value={targetChannels}
                  onChange={(e) => setTargetChannels(Number(e.target.value) as 1 | 2)}
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#070B14] px-3 py-2 text-xs text-slate-900 dark:text-slate-100"
                >
                  <option value={1}>Mono (1 Channel)</option>
                  <option value={2}>Dual-Mono Stereo (2 Channels)</option>
                </select>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <button
                type="button"
                disabled={converting}
                onClick={handleConvertFormat}
                className="inline-flex items-center gap-2 rounded-lg bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 px-4 py-2 text-xs font-semibold text-white min-h-[40px]"
              >
                <FileAudio className="w-4 h-4" />
                <span>{converting ? 'Converting Locally...' : t.editor.convertButton}</span>
              </button>

              {converting && (
                <button
                  type="button"
                  onClick={() => {
                    cancelConvertRef.current = true;
                    setConverting(false);
                  }}
                  className="rounded-lg border border-red-500/40 px-3 py-2 text-xs font-medium text-red-600 dark:text-red-300"
                >
                  {t.common.cancel}
                </button>
              )}
            </div>

            {converting && (
              <div className="space-y-1">
                <div className="flex justify-between text-xs font-mono text-slate-500">
                  <span>Encoding .{targetFormat.toUpperCase()} via local WASM</span>
                  <span>{Math.round(convertProgress * 100)}%</span>
                </div>
                <div className="h-2 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
                  <div
                    className="h-full bg-gradient-to-r from-violet-600 to-blue-500 transition-all"
                    style={{ width: `${Math.round(convertProgress * 100)}%` }}
                  />
                </div>
              </div>
            )}

            {convertedOutput && (
              <div className="rounded-lg border border-emerald-500/40 bg-emerald-500/10 p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <p className="text-xs font-semibold text-emerald-700 dark:text-emerald-300">
                      Ready: {convertedOutput.filename}
                    </p>
                    <p className="text-[11px] font-mono text-slate-600 dark:text-slate-400">
                      {convertedOutput.mimeType} · {(convertedOutput.blob.size / 1024).toFixed(1)} KB
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <a
                      href={convertedOutput.url}
                      download={convertedOutput.filename}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 px-3.5 py-2 text-xs font-semibold text-white"
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span>Download</span>
                    </a>
                    <button
                      type="button"
                      onClick={handleShareConverted}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0D1424] px-3 py-2 text-xs font-medium text-slate-800 dark:text-slate-200"
                    >
                      <Share2 className="w-3.5 h-3.5" />
                      <span>{t.common.share}</span>
                    </button>
                  </div>
                </div>
                <audio controls src={convertedOutput.url} className="w-full h-9" />
              </div>
            )}
          </section>
        </>
      )}
    </div>
  );
};
