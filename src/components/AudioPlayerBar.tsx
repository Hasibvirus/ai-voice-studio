import React, { useEffect, useRef, useState } from 'react';
import { Download, Pause, Play, Share2, Square } from 'lucide-react';
import {
  encodeMp3Mono,
  encodeWavMono,
  resampleMonoPcm,
} from '@/src/services/audioCodec';
import type { SampleRate } from '@/shared/schemas';
import { WaveformCanvas } from './WaveformCanvas';

interface AudioPlayerBarProps {
  samples: Float32Array | null;
  sampleRate: number;
  fileNameBase: string;
  metadata?: { title?: string; artist?: string; comment?: string };
  exportSampleRate?: SampleRate;
  onSaveProject?: () => void;
  saveLabel?: string;
  labels: {
    play: string;
    pause: string;
    stop: string;
    exportWav: string;
    exportMp3: string;
    share: string;
    playbackSpeed: string;
  };
  onError?: (message: string) => void;
}

function formatTime(sec: number): string {
  if (!Number.isFinite(sec) || sec < 0) return '00:00';
  const mins = Math.floor(sec / 60);
  const secs = Math.floor(sec % 60);
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export const AudioPlayerBar: React.FC<AudioPlayerBarProps> = ({
  samples,
  sampleRate,
  fileNameBase,
  metadata,
  exportSampleRate = 24000,
  onSaveProject,
  saveLabel,
  labels,
  onError,
}) => {
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentSec, setCurrentSec] = useState(0);
  const [playbackRate, setPlaybackRate] = useState(1);
  const [exportingFormat, setExportingFormat] = useState<'wav' | 'mp3' | null>(null);

  const audioCtxRef = useRef<AudioContext | null>(null);
  const sourceRef = useRef<AudioBufferSourceNode | null>(null);
  const rafRef = useRef<number | null>(null);
  const offsetSecRef = useRef(0);
  const startedAtRef = useRef(0);

  const durationSec = samples && sampleRate > 0 ? samples.length / sampleRate : 0;

  const stopPlayback = (resetPosition = true) => {
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (sourceRef.current) {
      try {
        sourceRef.current.onended = null;
        sourceRef.current.stop();
        sourceRef.current.disconnect();
      } catch {
        // ignore
      }
      sourceRef.current = null;
    }
    setIsPlaying(false);
    if (resetPosition) {
      offsetSecRef.current = 0;
      setCurrentSec(0);
    }
  };

  useEffect(() => {
    stopPlayback(true);
    return () => {
      stopPlayback(true);
      if (audioCtxRef.current) {
        audioCtxRef.current.close().catch(() => {});
        audioCtxRef.current = null;
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [samples, sampleRate]);

  const startFromOffset = async (startOffset: number, rate = playbackRate) => {
    if (!samples || samples.length === 0) return;
    stopPlayback(false);

    if (!audioCtxRef.current || audioCtxRef.current.state === 'closed') {
      audioCtxRef.current = new AudioContext();
    }
    const ctx = audioCtxRef.current;
    if (ctx.state === 'suspended') {
      await ctx.resume();
    }

    const buffer = ctx.createBuffer(1, samples.length, sampleRate);
    buffer.getChannelData(0).set(samples);

    const src = ctx.createBufferSource();
    src.buffer = buffer;
    src.playbackRate.value = rate;
    src.connect(ctx.destination);

    const clampedOffset = Math.max(0, Math.min(durationSec - 0.01, startOffset));
    offsetSecRef.current = clampedOffset;
    startedAtRef.current = ctx.currentTime;

    src.onended = () => {
      if (sourceRef.current === src) {
        stopPlayback(true);
      }
    };

    sourceRef.current = src;
    src.start(0, clampedOffset);
    setIsPlaying(true);

    const tick = () => {
      if (!audioCtxRef.current || !sourceRef.current) return;
      const elapsed = (audioCtxRef.current.currentTime - startedAtRef.current) * rate;
      const pos = Math.min(durationSec, offsetSecRef.current + elapsed);
      setCurrentSec(pos);
      if (pos < durationSec && sourceRef.current) {
        rafRef.current = requestAnimationFrame(tick);
      }
    };
    rafRef.current = requestAnimationFrame(tick);
  };

  const handleTogglePlay = async () => {
    if (!samples || samples.length === 0) return;
    if (isPlaying) {
      if (audioCtxRef.current) {
        const elapsed = (audioCtxRef.current.currentTime - startedAtRef.current) * playbackRate;
        offsetSecRef.current = Math.min(durationSec, offsetSecRef.current + elapsed);
        setCurrentSec(offsetSecRef.current);
      }
      stopPlayback(false);
    } else {
      await startFromOffset(offsetSecRef.current, playbackRate);
    }
  };

  const handleSeek = (ratio: number) => {
    if (!samples || durationSec <= 0) return;
    const target = ratio * durationSec;
    offsetSecRef.current = target;
    setCurrentSec(target);
    if (isPlaying) {
      startFromOffset(target, playbackRate);
    }
  };

  const handleRateChange = (nextRate: number) => {
    setPlaybackRate(nextRate);
    if (isPlaying) {
      const currentPos =
        audioCtxRef.current
          ? Math.min(
              durationSec,
              offsetSecRef.current +
                (audioCtxRef.current.currentTime - startedAtRef.current) * playbackRate
            )
          : currentSec;
      startFromOffset(currentPos, nextRate);
    }
  };

  const triggerDownload = (blob: Blob, ext: string) => {
    const safeName = (fileNameBase.trim() || 'ai-voice-studio-audio').replace(/[^\w\-\u0980-\u09FF]+/g, '_');
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${safeName}.${ext}`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const handleExport = (format: 'wav' | 'mp3') => {
    if (!samples || samples.length === 0) return;
    setExportingFormat(format);
    try {
      const targetRate = exportSampleRate || sampleRate;
      const prepared =
        targetRate !== sampleRate ? resampleMonoPcm(samples, sampleRate, targetRate) : samples;
      const blob =
        format === 'wav'
          ? encodeWavMono(prepared, targetRate, metadata)
          : encodeMp3Mono(prepared, targetRate, 192);
      triggerDownload(blob, format);
    } catch (err) {
      onError?.(err instanceof Error ? err.message : 'Audio encoding failed');
    } finally {
      setExportingFormat(null);
    }
  };

  const handleShare = async () => {
    if (!samples || samples.length === 0) return;
    try {
      const blob = encodeWavMono(samples, sampleRate, metadata);
      const safeName = (fileNameBase.trim() || 'ai-voice-studio-audio').replace(/[^\w\-\u0980-\u09FF]+/g, '_');
      const file = new File([blob], `${safeName}.wav`, { type: 'audio/wav' });
      if (navigator.share && navigator.canShare?.({ files: [file] })) {
        await navigator.share({
          title: metadata?.title || 'AI Voice Studio Audio',
          files: [file],
        });
      } else {
        triggerDownload(blob, 'wav');
      }
    } catch {
      // User cancelled share sheet
    }
  };

  const progressRatio = durationSec > 0 ? currentSec / durationSec : 0;

  return (
    <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0D1424] p-4 space-y-4">
      <div className="rounded-lg bg-slate-100 dark:bg-[#070B14] px-3 py-2 border border-slate-200/80 dark:border-slate-800/80">
        <WaveformCanvas
          samples={samples}
          progressRatio={progressRatio}
          height={84}
          onSeek={handleSeek}
          isPlaying={isPlaying}
        />
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <button
            type="button"
            disabled={!samples || samples.length === 0}
            onClick={handleTogglePlay}
            className="inline-flex items-center gap-2 rounded-lg bg-indigo-600 hover:bg-indigo-500 disabled:opacity-40 disabled:pointer-events-none px-4 py-2 text-sm font-medium text-white transition-colors min-h-[40px] whitespace-nowrap shrink-0"
          >
            {isPlaying ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4" />}
            {isPlaying ? labels.pause : labels.play}
          </button>

          <button
            type="button"
            disabled={!samples || samples.length === 0}
            onClick={() => stopPlayback(true)}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 px-3 py-2 text-sm font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-40 disabled:pointer-events-none transition-colors min-h-[40px] whitespace-nowrap shrink-0"
          >
            <Square className="w-3.5 h-3.5" />
            {labels.stop}
          </button>

          <span className="ml-2 font-mono text-xs tabular-nums text-slate-600 dark:text-slate-400 whitespace-nowrap">
            {formatTime(currentSec)} / {formatTime(durationSec)} · {Math.round(sampleRate / 1000)} kHz
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <label className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-400">
            <span className="whitespace-nowrap">{labels.playbackSpeed}</span>
            <select
              value={playbackRate}
              onChange={(e) => handleRateChange(Number(e.target.value))}
              className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B1120] px-2.5 py-1.5 text-xs font-mono text-slate-900 dark:text-slate-100"
            >
              <option value={0.75}>0.75x</option>
              <option value={0.9}>0.90x</option>
              <option value={1}>1.00x</option>
              <option value={1.15}>1.15x</option>
              <option value={1.25}>1.25x</option>
              <option value={1.5}>1.50x</option>
            </select>
          </label>

          <button
            type="button"
            disabled={!samples || samples.length === 0 || exportingFormat !== null}
            onClick={() => handleExport('wav')}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 px-3 py-2 text-xs font-medium text-slate-800 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-40 disabled:pointer-events-none transition-colors min-h-[40px] whitespace-nowrap shrink-0"
          >
            <Download className="w-3.5 h-3.5" />
            {labels.exportWav}
          </button>

          <button
            type="button"
            disabled={!samples || samples.length === 0 || exportingFormat !== null}
            onClick={() => handleExport('mp3')}
            className="inline-flex items-center gap-1.5 rounded-lg border border-indigo-500/40 bg-indigo-500/10 px-3 py-2 text-xs font-medium text-indigo-700 dark:text-indigo-300 hover:bg-indigo-500/20 disabled:opacity-40 disabled:pointer-events-none transition-colors min-h-[40px] whitespace-nowrap shrink-0"
          >
            <Download className="w-3.5 h-3.5" />
            {labels.exportMp3}
          </button>

          <button
            type="button"
            disabled={!samples || samples.length === 0}
            onClick={handleShare}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-40 disabled:pointer-events-none transition-colors min-h-[40px] whitespace-nowrap shrink-0"
          >
            <Share2 className="w-3.5 h-3.5" />
            {labels.share}
          </button>

          {onSaveProject && saveLabel && (
            <button
              type="button"
              disabled={!samples || samples.length === 0}
              onClick={onSaveProject}
              className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 px-3.5 py-2 text-xs font-semibold hover:opacity-90 disabled:opacity-40 disabled:pointer-events-none transition-opacity min-h-[40px] whitespace-nowrap shrink-0"
            >
              {saveLabel}
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
