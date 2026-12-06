import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Captions,
  Check,
  Download,
  Film,
  Merge,
  Pause,
  Play,
  Plus,
  Replace,
  Save,
  Scissors,
  Sliders,
  Trash2,
  Upload,
  Wand2,
} from 'lucide-react';
import type { AudioProjectRecord, SubtitleCue, SubtitleSettings } from '@/shared/schemas';
import {
  cuesToSrt,
  cuesToTxt,
  cuesToVtt,
  DEFAULT_SUBTITLE_SETTINGS,
  detectSubtitleOverlaps,
  formatSrtTimestamp,
  mergeCueWithNext,
  normalizeAndFixOverlaps,
  parseSrtOrVtt,
  parseTimestampToMs,
  segmentsToSubtitleCues,
  shiftCuesOffset,
  splitCueAtMidpoint,
  wrapSubtitleLines,
} from '@/shared/subtitleUtils';
import { useStudio } from '@/src/context/StudioContext';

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

export const SubtitleStudioView: React.FC = () => {
  const {
    t,
    settings,
    queuedSubtitles,
    clearQueuedSubtitles,
    saveAudioProject,
  } = useStudio();

  const [projectTitle, setProjectTitle] = useState<string>('studio-subtitles');
  const [cues, setCues] = useState<SubtitleCue[]>([
    {
      id: 'cue_1',
      startMs: 0,
      endMs: 3200,
      text: 'স্বাগতম এআই ভয়েস স্টুডিওতে।',
    },
    {
      id: 'cue_2',
      startMs: 3350,
      endMs: 6800,
      text: 'Your Voice, Your Creativity, Unlimited Possibilities.',
    },
  ]);
  const [subSettings, setSubSettings] = useState<SubtitleSettings>(DEFAULT_SUBTITLE_SETTINGS);
  const [shiftInputMs, setShiftInputMs] = useState<number>(250);
  const [searchTerm, setSearchTerm] = useState<string>('');
  const [replaceTerm, setReplaceTerm] = useState<string>('');
  const [includeTxtTimestamps, setIncludeTxtTimestamps] = useState<boolean>(true);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  // Local Video Preview State
  const [videoUrl, setVideoUrl] = useState<string | null>(null);
  const [videoName, setVideoName] = useState<string | null>(null);
  const [isVideoPlaying, setIsVideoPlaying] = useState<boolean>(false);
  const [currentTimeMs, setCurrentTimeMs] = useState<number>(0);
  const [videoDurationMs, setVideoDurationMs] = useState<number>(0);
  const videoRef = useRef<HTMLVideoElement | null>(null);

  useEffect(() => {
    if (!queuedSubtitles) return;
    setProjectTitle(queuedSubtitles.title || 'Subtitles');
    if (queuedSubtitles.cues && queuedSubtitles.cues.length > 0) {
      setCues(queuedSubtitles.cues);
    } else if (queuedSubtitles.segments && queuedSubtitles.segments.length > 0) {
      setCues(segmentsToSubtitleCues(queuedSubtitles.segments, subSettings));
    }
    if (queuedSubtitles.videoFile) {
      const nextUrl = URL.createObjectURL(queuedSubtitles.videoFile);
      setVideoUrl((prev) => {
        if (prev) URL.revokeObjectURL(prev);
        return nextUrl;
      });
      setVideoName(queuedSubtitles.videoFile.name);
    }
    clearQueuedSubtitles();
  }, [queuedSubtitles, clearQueuedSubtitles]);

  useEffect(() => {
    return () => {
      if (videoUrl) URL.revokeObjectURL(videoUrl);
    };
  }, [videoUrl]);

  const overlappingIds = useMemo(() => new Set(detectSubtitleOverlaps(cues)), [cues]);

  const effectiveCues = useMemo(
    () =>
      cues.map((c) => ({
        ...c,
        startMs: Math.max(0, c.startMs + subSettings.offsetMs),
        endMs: Math.max(200, c.endMs + subSettings.offsetMs),
      })),
    [cues, subSettings.offsetMs]
  );

  const activeCue = useMemo(
    () =>
      effectiveCues.find(
        (c) => currentTimeMs >= c.startMs && currentTimeMs <= c.endMs
      ) || null,
    [effectiveCues, currentTimeMs]
  );

  const filteredCues = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    if (!q) return cues;
    return cues.filter((c) => c.text.toLowerCase().includes(q));
  }, [cues, searchTerm]);

  const srtPreview = useMemo(() => cuesToSrt(effectiveCues), [effectiveCues]);

  const handleLoadVideoFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const url = URL.createObjectURL(file);
    setVideoUrl((prev) => {
      if (prev) URL.revokeObjectURL(prev);
      return url;
    });
    setVideoName(file.name);
    setCurrentTimeMs(0);
  };

  const handleImportSrtOrVtt = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const content = await file.text();
    const parsed = parseSrtOrVtt(content);
    if (parsed.length > 0) {
      setCues(parsed);
      setProjectTitle(file.name.replace(/\.[^.]+$/, ''));
      setStatusMessage(`Imported ${parsed.length} subtitle cues from ${file.name}.`);
    } else {
      setStatusMessage('No valid SRT or WebVTT cues found in file.');
    }
  };

  const handleSeekVideoTo = (ms: number) => {
    setCurrentTimeMs(ms);
    if (videoRef.current) {
      videoRef.current.currentTime = ms / 1000;
    }
  };

  const handleTogglePlayVideo = () => {
    const v = videoRef.current;
    if (!v) return;
    if (v.paused) {
      v.play().catch(() => {});
      setIsVideoPlaying(true);
    } else {
      v.pause();
      setIsVideoPlaying(false);
    }
  };

  const handleAutoSegmentAndWrap = () => {
    setCues((prev) =>
      normalizeAndFixOverlaps(
        prev.map((c) => ({
          ...c,
          text: wrapSubtitleLines(c.text, subSettings.maxCharsPerLine, subSettings.maxLines),
          endMs: Math.min(
            c.startMs + subSettings.maxDurationMs,
            Math.max(c.startMs + subSettings.minDurationMs, c.endMs)
          ),
        })),
        subSettings.gapMs,
        subSettings.minDurationMs
      )
    );
    setStatusMessage('Applied line-wrapping, duration bounds, and overlap repair.');
  };

  const handleReplaceAllCues = () => {
    if (!searchTerm) return;
    const escaped = searchTerm.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const re = new RegExp(escaped, 'g');
    setCues((prev) => prev.map((c) => ({ ...c, text: c.text.replace(re, replaceTerm) })));
    setStatusMessage(`Replaced occurrences of "${searchTerm}".`);
  };

  const handleSaveSubtitleProject = async () => {
    const projId = `proj_${Date.now()}`;
    const maxEndSec = effectiveCues.reduce((m, c) => Math.max(m, c.endMs / 1000), 0);
    const record: AudioProjectRecord = {
      id: projId,
      title: projectTitle.trim() || 'Subtitle Project',
      type: 'subtitle',
      language: settings.appLanguage,
      scriptText: cuesToTxt(effectiveCues, false),
      durationSeconds: maxEndSec,
      sampleRate: 16000,
      format: 'wav',
      createdAt: Date.now(),
      updatedAt: Date.now(),
      tags: ['subtitle', `${effectiveCues.length} cues`],
      subtitles: effectiveCues,
      subtitleSettings: subSettings,
    };
    await saveAudioProject(record);
    setStatusMessage('Saved subtitle project to My Projects.');
  };

  const fontClass =
    subSettings.fontFamily === 'mono'
      ? 'font-mono'
      : subSettings.fontFamily === 'bengali'
      ? 'font-sans tracking-normal'
      : 'font-sans';

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-xl lg:text-2xl font-bold text-slate-900 dark:text-white">
            {t.subtitles.title}
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-400">{t.subtitles.subtitle}</p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <label className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 px-3 py-2 text-xs font-medium text-slate-800 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer whitespace-nowrap">
            <Upload className="w-3.5 h-3.5" />
            <span>{t.subtitles.importSrt}</span>
            <input
              type="file"
              accept=".srt,.vtt,text/vtt,application/x-subrip"
              onChange={handleImportSrtOrVtt}
              className="hidden"
            />
          </label>
          <button
            type="button"
            onClick={handleSaveSubtitleProject}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 px-3 py-2 text-xs font-medium text-slate-800 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap"
          >
            <Save className="w-3.5 h-3.5" />
            <span>{t.common.save}</span>
          </button>
          <button
            type="button"
            onClick={() => downloadText(srtPreview, `${projectTitle || 'subtitles'}.srt`)}
            className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 px-3.5 py-2 text-xs font-semibold text-white whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" />
            <span>.SRT</span>
          </button>
          <button
            type="button"
            onClick={() => downloadText(cuesToVtt(effectiveCues), `${projectTitle || 'subtitles'}.vtt`)}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 px-3 py-2 text-xs font-medium text-slate-800 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" />
            <span>.VTT</span>
          </button>
          <button
            type="button"
            onClick={() =>
              downloadText(
                cuesToTxt(effectiveCues, includeTxtTimestamps),
                `${projectTitle || 'subtitles'}.txt`
              )
            }
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 px-3 py-2 text-xs font-medium text-slate-800 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" />
            <span>.TXT</span>
          </button>
        </div>
      </div>

      {statusMessage && (
        <div className="rounded-xl border border-emerald-500/40 bg-emerald-500/10 px-4 py-2.5 text-xs text-emerald-700 dark:text-emerald-300 flex items-center gap-2">
          <Check className="w-4 h-4 shrink-0" />
          <span>{statusMessage}</span>
        </div>
      )}

      {overlappingIds.size > 0 && (
        <div className="rounded-xl border border-amber-500/40 bg-amber-500/10 px-4 py-2.5 flex items-center justify-between gap-3 text-xs text-amber-700 dark:text-amber-300">
          <span className="flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            Detected {overlappingIds.size} overlapping or inverted subtitle cue interval(s).
          </span>
          <button
            type="button"
            onClick={() => setCues((prev) => normalizeAndFixOverlaps(prev, subSettings.gapMs, subSettings.minDurationMs))}
            className="rounded-lg bg-amber-600 hover:bg-amber-500 px-3 py-1 text-xs font-semibold text-white whitespace-nowrap"
          >
            {t.subtitles.fixOverlaps}
          </button>
        </div>
      )}

      {/* Video Subtitle Preview + Live Overlay */}
      <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0D1424] p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Film className="w-4 h-4 text-indigo-500" />
            <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
              {t.subtitles.videoPreviewTitle}
            </h2>
            {videoName && (
              <span className="font-mono text-xs text-slate-500">· {videoName}</span>
            )}
          </div>

          <div className="flex items-center gap-2">
            <input
              type="text"
              value={projectTitle}
              onChange={(e) => setProjectTitle(e.target.value)}
              className="rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#070B14] px-3 py-1.5 text-xs text-slate-900 dark:text-white"
              placeholder="Subtitle Project Title"
            />
            <label className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 px-3.5 py-2 text-xs font-semibold text-white cursor-pointer whitespace-nowrap">
              <Upload className="w-3.5 h-3.5" />
              <span>{t.subtitles.loadVideo}</span>
              <input
                type="file"
                accept="video/*,.mp4,.mov,.webm"
                onChange={handleLoadVideoFile}
                className="hidden"
              />
            </label>
          </div>
        </div>

        <div className="relative rounded-xl overflow-hidden bg-slate-950 aspect-video max-h-[380px] w-full flex items-center justify-center border border-slate-800">
          {videoUrl ? (
            <video
              ref={videoRef}
              src={videoUrl}
              onTimeUpdate={() => {
                if (videoRef.current) setCurrentTimeMs(Math.round(videoRef.current.currentTime * 1000));
              }}
              onLoadedMetadata={() => {
                if (videoRef.current) {
                  setVideoDurationMs(Math.round((videoRef.current.duration || 0) * 1000));
                }
              }}
              onPlay={() => setIsVideoPlaying(true)}
              onPause={() => setIsVideoPlaying(false)}
              onEnded={() => setIsVideoPlaying(false)}
              className="w-full h-full object-contain"
              controls={false}
            />
          ) : (
            <div className="text-center space-y-2 p-6 text-slate-400">
              <Film className="w-8 h-8 mx-auto opacity-60" />
              <p className="text-xs">
                Load a local MP4, MOV, or WebM video to preview synchronized subtitle overlays privately on your device.
              </p>
            </div>
          )}

          {/* Synchronized Subtitle Overlay */}
          {activeCue && (
            <div className="pointer-events-none absolute inset-x-4 bottom-5 flex justify-center">
              <div
                style={{ fontSize: `${subSettings.fontSizePx}px` }}
                className={`${fontClass} max-w-[90%] rounded-lg bg-black/80 px-4 py-1.5 text-center font-medium text-white shadow-lg whitespace-pre-line leading-snug`}
              >
                {activeCue.text}
              </div>
            </div>
          )}
        </div>

        {/* Custom Video Timeline & Subtitle Offset Bar */}
        <div className="flex flex-wrap items-center gap-3 pt-1">
          <button
            type="button"
            disabled={!videoUrl}
            onClick={handleTogglePlayVideo}
            className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 disabled:opacity-40 px-3.5 py-2 text-xs font-semibold text-white"
          >
            {isVideoPlaying ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
            <span>{isVideoPlaying ? t.common.pause : t.common.play}</span>
          </button>

          <span className="font-mono text-xs tabular-nums text-slate-600 dark:text-slate-300">
            {formatSrtTimestamp(currentTimeMs)} /{' '}
            {formatSrtTimestamp(
              videoDurationMs || effectiveCues.reduce((m, c) => Math.max(m, c.endMs), 10000)
            )}
          </span>

          <input
            type="range"
            min={0}
            max={
              videoDurationMs ||
              Math.max(1000, effectiveCues.reduce((m, c) => Math.max(m, c.endMs), 10000))
            }
            step={50}
            value={currentTimeMs}
            onChange={(e) => handleSeekVideoTo(Number(e.target.value))}
            className="flex-1 min-w-[180px] accent-indigo-600"
          />

          <div className="flex items-center gap-2 text-xs">
            <span className="text-slate-600 dark:text-slate-300">Sync Offset:</span>
            <input
              type="range"
              min={-2000}
              max={2000}
              step={50}
              value={subSettings.offsetMs}
              onChange={(e) =>
                setSubSettings((prev) => ({ ...prev, offsetMs: Number(e.target.value) }))
              }
              className="w-24 accent-indigo-600"
            />
            <span className="font-mono tabular-nums text-indigo-500 w-16 text-right">
              {subSettings.offsetMs >= 0 ? `+${subSettings.offsetMs}` : subSettings.offsetMs}ms
            </span>
          </div>
        </div>
      </section>

      {/* Main Editor + Customization Controls */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left: Cue Editor */}
        <div className="lg:col-span-7 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0D1424] p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-white flex items-center gap-2">
              <Captions className="w-4 h-4 text-indigo-500" />
              <span>Subtitle Cues ({cues.length})</span>
            </h2>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={handleAutoSegmentAndWrap}
                className="inline-flex items-center gap-1 rounded-lg border border-slate-300 dark:border-slate-700 px-2.5 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <Wand2 className="w-3.5 h-3.5 text-indigo-500" />
                <span>{t.subtitles.autoSegment}</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  const lastEnd = cues.length > 0 ? cues[cues.length - 1].endMs + subSettings.gapMs : 0;
                  setCues((prev) => [
                    ...prev,
                    {
                      id: `cue_${Date.now()}`,
                      startMs: lastEnd,
                      endMs: lastEnd + 3000,
                      text: '',
                    },
                  ]);
                }}
                className="inline-flex items-center gap-1 rounded-lg border border-slate-300 dark:border-slate-700 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>{t.subtitles.addCue}</span>
              </button>
            </div>
          </div>

          {/* Search & Replace Cues */}
          <div className="flex flex-wrap items-center gap-2">
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder={t.subtitles.searchPlaceholder}
              className="rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#070B14] px-3 py-1.5 text-xs text-slate-900 dark:text-white"
            />
            <input
              type="text"
              value={replaceTerm}
              onChange={(e) => setReplaceTerm(e.target.value)}
              placeholder={t.subtitles.replacePlaceholder}
              className="rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#070B14] px-3 py-1.5 text-xs text-slate-900 dark:text-white"
            />
            <button
              type="button"
              onClick={handleReplaceAllCues}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-300 dark:border-slate-700 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              <Replace className="w-3.5 h-3.5" />
              <span>{t.subtitles.replaceAll}</span>
            </button>
          </div>

          <div className="space-y-3 max-h-[560px] overflow-y-auto pr-1">
            {filteredCues.map((cue, idx) => {
              const isCurrent = activeCue?.id === cue.id;
              const isOverlap = overlappingIds.has(cue.id);
              return (
                <div
                  key={cue.id}
                  onClick={() => handleSeekVideoTo(cue.startMs + subSettings.offsetMs)}
                  className={`rounded-lg border p-3 space-y-2.5 transition-colors cursor-pointer ${
                    isOverlap
                      ? 'border-amber-500 bg-amber-500/10'
                      : isCurrent
                      ? 'border-indigo-500 bg-indigo-500/10'
                      : 'border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#070B14]'
                  }`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-xs text-indigo-500">Cue #{idx + 1}</span>
                      {typeof cue.confidence === 'number' && (
                        <span className="font-mono text-[11px] text-emerald-600 dark:text-emerald-400">
                          {(cue.confidence * 100).toFixed(0)}%
                        </span>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5" onClick={(e) => e.stopPropagation()}>
                      <input
                        type="text"
                        defaultValue={formatSrtTimestamp(cue.startMs)}
                        onBlur={(e) => {
                          const ms = parseTimestampToMs(e.target.value);
                          if (ms !== null) {
                            setCues((prev) =>
                              prev.map((c) => (c.id === cue.id ? { ...c, startMs: ms } : c))
                            );
                          }
                        }}
                        className="w-28 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0D1424] px-2 py-1 font-mono text-xs text-slate-800 dark:text-slate-200"
                      />
                      <span className="text-xs text-slate-400">→</span>
                      <input
                        type="text"
                        defaultValue={formatSrtTimestamp(cue.endMs)}
                        onBlur={(e) => {
                          const ms = parseTimestampToMs(e.target.value);
                          if (ms !== null) {
                            setCues((prev) =>
                              prev.map((c) => (c.id === cue.id ? { ...c, endMs: ms } : c))
                            );
                          }
                        }}
                        className="w-28 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0D1424] px-2 py-1 font-mono text-xs text-slate-800 dark:text-slate-200"
                      />
                      <button
                        type="button"
                        onClick={() => setCues((prev) => splitCueAtMidpoint(prev, cue.id))}
                        title={t.subtitles.splitCue}
                        className="p-1 text-slate-500 hover:text-indigo-500"
                      >
                        <Scissors className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setCues((prev) => mergeCueWithNext(prev, cue.id))}
                        title={t.subtitles.mergeNext}
                        className="p-1 text-slate-500 hover:text-indigo-500"
                      >
                        <Merge className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setCues((prev) => prev.filter((c) => c.id !== cue.id))}
                        className="p-1 text-slate-400 hover:text-red-500"
                        aria-label="Remove cue"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                  <textarea
                    rows={2}
                    value={cue.text}
                    onClick={(e) => e.stopPropagation()}
                    onChange={(e) =>
                      setCues((prev) =>
                        prev.map((c) => (c.id === cue.id ? { ...c, text: e.target.value } : c))
                      )
                    }
                    className={`${fontClass} w-full rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0D1424] px-3 py-1.5 text-sm text-slate-900 dark:text-slate-100`}
                  />
                </div>
              );
            })}
          </div>
        </div>

        {/* Right: Subtitle Rules, Styling & Live SRT Output */}
        <div className="lg:col-span-5 space-y-5">
          <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0D1424] p-5 space-y-4">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-white flex items-center gap-2">
              <Sliders className="w-4 h-4 text-indigo-500" />
              <span>Subtitle Formatting & Timing Rules</span>
            </h2>

            <div className="grid grid-cols-2 gap-3 text-xs">
              <label className="space-y-1">
                <span className="text-slate-600 dark:text-slate-400">{t.subtitles.maxCharsLabel}</span>
                <input
                  type="number"
                  min={20}
                  max={80}
                  value={subSettings.maxCharsPerLine}
                  onChange={(e) =>
                    setSubSettings((p) => ({ ...p, maxCharsPerLine: Number(e.target.value) || 42 }))
                  }
                  className="w-full rounded border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#070B14] px-2.5 py-1.5 text-slate-900 dark:text-white"
                />
              </label>
              <label className="space-y-1">
                <span className="text-slate-600 dark:text-slate-400">{t.subtitles.maxLinesLabel}</span>
                <input
                  type="number"
                  min={1}
                  max={4}
                  value={subSettings.maxLines}
                  onChange={(e) =>
                    setSubSettings((p) => ({ ...p, maxLines: Number(e.target.value) || 2 }))
                  }
                  className="w-full rounded border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#070B14] px-2.5 py-1.5 text-slate-900 dark:text-white"
                />
              </label>
              <label className="space-y-1">
                <span className="text-slate-600 dark:text-slate-400">{t.subtitles.minDurLabel}</span>
                <input
                  type="number"
                  min={300}
                  step={100}
                  value={subSettings.minDurationMs}
                  onChange={(e) =>
                    setSubSettings((p) => ({ ...p, minDurationMs: Number(e.target.value) || 1000 }))
                  }
                  className="w-full rounded border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#070B14] px-2.5 py-1.5 text-slate-900 dark:text-white"
                />
              </label>
              <label className="space-y-1">
                <span className="text-slate-600 dark:text-slate-400">{t.subtitles.maxDurLabel}</span>
                <input
                  type="number"
                  min={1500}
                  step={250}
                  value={subSettings.maxDurationMs}
                  onChange={(e) =>
                    setSubSettings((p) => ({ ...p, maxDurationMs: Number(e.target.value) || 6500 }))
                  }
                  className="w-full rounded border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#070B14] px-2.5 py-1.5 text-slate-900 dark:text-white"
                />
              </label>
            </div>

            <div className="grid grid-cols-2 gap-3 text-xs border-t border-slate-200 dark:border-slate-800 pt-3">
              <label className="space-y-1">
                <span className="text-slate-600 dark:text-slate-400">{t.subtitles.fontPreviewLabel}</span>
                <select
                  value={subSettings.fontFamily}
                  onChange={(e) =>
                    setSubSettings((p) => ({
                      ...p,
                      fontFamily: e.target.value as SubtitleSettings['fontFamily'],
                    }))
                  }
                  className="w-full rounded border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#070B14] px-2.5 py-1.5 text-slate-900 dark:text-white"
                >
                  <option value="bengali">Bengali / Noto Sans</option>
                  <option value="sans">System Sans (EN/BN)</option>
                  <option value="mono">Monospace</option>
                </select>
              </label>
              <label className="space-y-1">
                <span className="text-slate-600 dark:text-slate-400">
                  Preview Font Size ({subSettings.fontSizePx}px)
                </span>
                <input
                  type="range"
                  min={14}
                  max={32}
                  step={1}
                  value={subSettings.fontSizePx}
                  onChange={(e) =>
                    setSubSettings((p) => ({ ...p, fontSizePx: Number(e.target.value) }))
                  }
                  className="w-full accent-indigo-600 mt-2"
                />
              </label>
            </div>

            {/* Permanent Timing Shift Helper */}
            <div className="flex flex-wrap items-center gap-2 border-t border-slate-200 dark:border-slate-800 pt-3 text-xs">
              <input
                type="number"
                step={50}
                value={shiftInputMs}
                onChange={(e) => setShiftInputMs(Number(e.target.value) || 0)}
                className="w-24 rounded border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#070B14] px-2.5 py-1.5 font-mono text-slate-900 dark:text-white"
              />
              <button
                type="button"
                onClick={() => setCues((prev) => shiftCuesOffset(prev, shiftInputMs))}
                className="rounded-lg border border-slate-300 dark:border-slate-700 px-3 py-1.5 font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                {t.subtitles.applyOffset} ({shiftInputMs >= 0 ? `+${shiftInputMs}` : shiftInputMs}ms)
              </button>
              <label className="inline-flex items-center gap-1.5 ml-auto text-slate-600 dark:text-slate-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={includeTxtTimestamps}
                  onChange={(e) => setIncludeTxtTimestamps(e.target.checked)}
                  className="rounded accent-indigo-600"
                />
                <span>TXT Timestamps</span>
              </label>
            </div>
          </section>

          <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0D1424] p-5 space-y-3">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
              Live SRT Output Preview
            </h2>
            <pre className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#070B14] p-4 font-mono text-xs text-slate-700 dark:text-slate-300 whitespace-pre-wrap max-h-[300px] overflow-y-auto">
              {srtPreview}
            </pre>
          </section>
        </div>
      </div>
    </div>
  );
};
