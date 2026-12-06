import React, { useState } from 'react';
import { AlertCircle, Check, Loader2, Play, Volume2 } from 'lucide-react';
import { MITHI_VOICE_PROFILES, VOICE_QUALITY_BENCHMARKS } from '@/shared/models';
import type { VoiceId } from '@/shared/schemas';
import { AudioPlayerBar } from '@/src/components/AudioPlayerBar';
import { useStudio } from '@/src/context/StudioContext';
import { ttsEngine } from '@/src/services/ttsEngineService';

export const VoiceLibraryView: React.FC = () => {
  const { t, settings, updateSettings, isMithiDownloaded, setActiveNav, useVoiceInTts } = useStudio();

  const [selectedBenchId, setSelectedBenchId] = useState(VOICE_QUALITY_BENCHMARKS[0].id);
  const [compareVoiceA, setCompareVoiceA] = useState<VoiceId>('satvik');
  const [compareVoiceB, setCompareVoiceB] = useState<VoiceId>('jahnavi');
  const [audioA, setAudioA] = useState<Float32Array | null>(null);
  const [audioB, setAudioB] = useState<Float32Array | null>(null);
  const [runningSlot, setRunningSlot] = useState<'A' | 'B' | VoiceId | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const selectedBench =
    VOICE_QUALITY_BENCHMARKS.find((b) => b.id === selectedBenchId) || VOICE_QUALITY_BENCHMARKS[0];

  const runVoiceSample = async (voiceId: VoiceId, textToSpeak: string, lang: 'bn' | 'en') => {
    if (!isMithiDownloaded) {
      setErrorMsg(t.errors.modelUnavailable);
      return null;
    }
    if (ttsEngine.getLoadState() !== 'ready') {
      await ttsEngine.initialize({ preferWebGpu: settings.preferWebGpu });
    }
    const handle = await ttsEngine.synthesizeSegment({
      text: textToSpeak,
      lang,
      voice: voiceId,
      speed: 1.0,
      pitchShiftSemitones: 0.6,
    });
    const res = await handle.promise;
    return res.audio;
  };

  const handlePreviewCard = async (voiceId: VoiceId) => {
    const profile = MITHI_VOICE_PROFILES.find((v) => v.id === voiceId);
    if (!profile) return;
    setErrorMsg(null);
    setRunningSlot(voiceId);
    try {
      const pcm = await runVoiceSample(
        voiceId,
        settings.appLanguage === 'en' ? profile.sampleTextEn : profile.sampleTextBn,
        settings.appLanguage === 'en' ? 'en' : 'bn'
      );
      if (pcm) {
        setCompareVoiceA(voiceId);
        setAudioA(pcm);
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : String(err));
    } finally {
      setRunningSlot(null);
    }
  };

  const handleRunCompare = async (slot: 'A' | 'B') => {
    const voiceId = slot === 'A' ? compareVoiceA : compareVoiceB;
    setErrorMsg(null);
    setRunningSlot(slot);
    try {
      const pcm = await runVoiceSample(voiceId, selectedBench.text, selectedBench.language);
      if (pcm) {
        if (slot === 'A') setAudioA(pcm);
        else setAudioB(pcm);
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : String(err));
    } finally {
      setRunningSlot(null);
    }
  };

  const maleVoices = MITHI_VOICE_PROFILES.filter((v) => v.gender === 'male');
  const femaleVoices = MITHI_VOICE_PROFILES.filter((v) => v.gender === 'female');

  return (
    <div className="space-y-8">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-xl lg:text-2xl font-bold text-slate-900 dark:text-white">
            {t.nav.voices}
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-400">
            10 open-source Mithi voices (5 Male, 5 Female) · Bengali & English · 24 kHz Mono · Apache-2.0
          </p>
        </div>
        {!isMithiDownloaded && (
          <button
            type="button"
            onClick={() => setActiveNav('models')}
            className="rounded-lg bg-indigo-600 hover:bg-indigo-500 px-4 py-2 text-xs font-semibold text-white transition-colors whitespace-nowrap shrink-0"
          >
            {t.tts.goToModelManager}
          </button>
        )}
      </div>

      {errorMsg && (
        <div className="rounded-xl border border-red-500/40 bg-red-500/10 p-4 flex items-center justify-between gap-3 text-sm text-red-600 dark:text-red-300">
          <div className="flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{errorMsg}</span>
          </div>
          <button type="button" onClick={() => setErrorMsg(null)} className="text-xs underline">
            Dismiss
          </button>
        </div>
      )}

      {/* Voice Comparison & Quality Evaluation Screen */}
      <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0D1424] p-6 space-y-5">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div>
            <h2 className="text-base font-semibold text-slate-900 dark:text-white">
              {t.tts.benchmarkTitle}
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">{t.tts.benchmarkDesc}</p>
          </div>
          <select
            value={selectedBenchId}
            onChange={(e) => setSelectedBenchId(e.target.value)}
            className="rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#070B14] px-3 py-2 text-xs font-medium text-slate-900 dark:text-slate-100"
          >
            {VOICE_QUALITY_BENCHMARKS.map((b) => (
              <option key={b.id} value={b.id}>
                {settings.appLanguage === 'bn' ? b.titleBn : b.titleEn}
              </option>
            ))}
          </select>
        </div>

        <p className="rounded-lg bg-slate-50 dark:bg-[#070B14] border border-slate-200 dark:border-slate-800 p-3.5 text-sm text-slate-800 dark:text-slate-200 leading-relaxed">
          {selectedBench.text}
        </p>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {/* Voice A */}
          <div className="space-y-3">
            <div className="flex items-center justify-between gap-3">
              <select
                value={compareVoiceA}
                onChange={(e) => setCompareVoiceA(e.target.value as VoiceId)}
                className="rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#070B14] px-3 py-2 text-sm font-medium text-slate-900 dark:text-slate-100"
              >
                {MITHI_VOICE_PROFILES.map((v) => (
                  <option key={v.id} value={v.id}>
                    {v.name} ({v.gender})
                  </option>
                ))}
              </select>
              <button
                type="button"
                disabled={runningSlot !== null}
                onClick={() => handleRunCompare('A')}
                className="inline-flex items-center gap-2 rounded-lg bg-indigo-600 hover:bg-indigo-500 disabled:opacity-40 px-4 py-2 text-xs font-semibold text-white whitespace-nowrap"
              >
                {runningSlot === 'A' ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Volume2 className="w-3.5 h-3.5" />
                )}
                <span>Synthesize Voice A</span>
              </button>
            </div>
            <AudioPlayerBar
              samples={audioA}
              sampleRate={24000}
              fileNameBase={`compare-${compareVoiceA}`}
              labels={{
                play: t.common.play,
                pause: t.common.pause,
                stop: t.common.stop,
                exportWav: 'WAV',
                exportMp3: 'MP3',
                share: t.common.share,
                playbackSpeed: t.tts.playbackSpeed,
              }}
            />
          </div>

          {/* Voice B */}
          <div className="space-y-3">
            <div className="flex items-center justify-between gap-3">
              <select
                value={compareVoiceB}
                onChange={(e) => setCompareVoiceB(e.target.value as VoiceId)}
                className="rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#070B14] px-3 py-2 text-sm font-medium text-slate-900 dark:text-slate-100"
              >
                {MITHI_VOICE_PROFILES.map((v) => (
                  <option key={v.id} value={v.id}>
                    {v.name} ({v.gender})
                  </option>
                ))}
              </select>
              <button
                type="button"
                disabled={runningSlot !== null}
                onClick={() => handleRunCompare('B')}
                className="inline-flex items-center gap-2 rounded-lg bg-violet-600 hover:bg-violet-500 disabled:opacity-40 px-4 py-2 text-xs font-semibold text-white whitespace-nowrap"
              >
                {runningSlot === 'B' ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Volume2 className="w-3.5 h-3.5" />
                )}
                <span>Synthesize Voice B</span>
              </button>
            </div>
            <AudioPlayerBar
              samples={audioB}
              sampleRate={24000}
              fileNameBase={`compare-${compareVoiceB}`}
              labels={{
                play: t.common.play,
                pause: t.common.pause,
                stop: t.common.stop,
                exportWav: 'WAV',
                exportMp3: 'MP3',
                share: t.common.share,
                playbackSpeed: t.tts.playbackSpeed,
              }}
            />
          </div>
        </div>
      </section>

      {/* Catalog: Male Voices & Female Voices */}
      {[
        { title: `${t.common.maleVoices} (5)`, list: maleVoices },
        { title: `${t.common.femaleVoices} (5)`, list: femaleVoices },
      ].map((group) => (
        <section key={group.title} className="space-y-4">
          <h2 className="text-base font-semibold text-slate-900 dark:text-white">{group.title}</h2>
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
            {group.list.map((voice) => {
              const isDefault = settings.defaultVoiceId === voice.id;
              return (
                <div
                  key={voice.id}
                  className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0D1424] p-5 flex flex-col justify-between gap-4"
                >
                  <div className="space-y-2.5">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <h3 className="text-base font-semibold text-slate-900 dark:text-white">
                          {voice.name} · {voice.nameBn}
                        </h3>
                        <p className="text-xs text-slate-500 dark:text-slate-400">
                          {voice.gender === 'male' ? 'Male' : 'Female'} · Mithi {voice.sinceVersion} ·{' '}
                          {isMithiDownloaded ? t.common.ready : t.common.notDownloaded}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => updateSettings({ defaultVoiceId: voice.id })}
                        className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                          isDefault
                            ? 'bg-indigo-600 text-white'
                            : 'border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                        }`}
                      >
                        {isDefault && <Check className="w-3 h-3" />}
                        <span>{isDefault ? 'Default' : 'Set Default'}</span>
                      </button>
                    </div>

                    <p className="text-xs text-slate-600 dark:text-slate-400">
                      {settings.appLanguage === 'bn' ? voice.timbreNoteBn : voice.timbreNoteEn}
                    </p>
                    <p className="text-xs text-slate-800 dark:text-slate-200 bg-slate-50 dark:bg-[#070B14] rounded-lg p-3 border border-slate-200/80 dark:border-slate-800/80 leading-relaxed">
                      {voice.sampleTextBn}
                    </p>
                  </div>

                  <div className="flex items-center justify-between gap-2 pt-1">
                    <button
                      type="button"
                      disabled={runningSlot !== null}
                      onClick={() => handlePreviewCard(voice.id)}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 px-3 py-2 text-xs font-medium text-slate-800 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-40 whitespace-nowrap"
                    >
                      {runningSlot === voice.id ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <Play className="w-3.5 h-3.5" />
                      )}
                      <span>{t.tts.previewSample}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        updateSettings({ defaultVoiceId: voice.id });
                        useVoiceInTts(voice.id);
                      }}
                      className="text-xs font-medium text-indigo-600 dark:text-indigo-400 hover:underline whitespace-nowrap"
                    >
                      Use in TTS
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      ))}
    </div>
  );
};
