import assert from 'node:assert/strict';
import { TRANSLATIONS } from '../shared/i18n.ts';
import { MITHI_VOICE_PROFILES, VERIFIED_MODELS, VOICE_QUALITY_BENCHMARKS } from '../shared/models.ts';
import {
  applyBengaliPunctuationAndCleanup,
  cuesToSrt,
  cuesToTxt,
  cuesToVtt,
  detectSubtitleOverlaps,
  formatSrtTimestamp,
  formatVttTimestamp,
  mergeCueWithNext,
  normalizeAndFixOverlaps,
  parseSrtOrVtt,
  parseTimestampToMs,
  segmentsToSubtitleCues,
  shiftCuesOffset,
  splitCueAtMidpoint,
} from '../shared/subtitleUtils.ts';
import { analyzeTextStats, chunkScriptText } from '../shared/textChunker.ts';
import {
  applyFadeInOut,
  applyGainAndNormalize,
  applySpectralNoiseReduction,
  changeAudioSpeedResample,
  cutAudioRange,
  encodeMp3Mono,
  encodeWavMono,
  extractWaveformPeaks,
  joinAudioSegments,
  mergeAudioTracks,
  removeSilenceSegments,
  resampleMonoPcm,
  splitAudioAtRatio,
  trimAudioBuffer,
} from '../src/services/audioCodec.ts';

async function runTests() {
  // 1. Verify all 10 required Bengali voices (5 male, 5 female)
  assert.equal(MITHI_VOICE_PROFILES.length, 10, 'Expected exactly 10 Mithi voices');
  const males = MITHI_VOICE_PROFILES.filter((v) => v.gender === 'male').map((v) => v.id);
  const females = MITHI_VOICE_PROFILES.filter((v) => v.gender === 'female').map((v) => v.id);
  assert.deepEqual(males, ['satvik', 'anirban', 'nakul', 'vasant', 'siddhant']);
  assert.deepEqual(females, ['charvi', 'ahana', 'vaidehi', 'malini', 'jahnavi']);

  // 2. Verify SHA-256 checksums & official URLs on all browser-runnable models
  for (const modelId of ['mithi-v1-edge', 'bangla-asr-conformer', 'whisper-tiny-onnx']) {
    const manifest = VERIFIED_MODELS.find((m) => m.id === modelId);
    assert.ok(manifest, `${modelId} manifest must exist`);
    assert.equal(manifest.browserRunnable, true, `${modelId} must be browserRunnable`);
    assert.ok(manifest.artifacts.length > 0);
    for (const art of manifest.artifacts) {
      assert.match(art.sha256, /^[a-f0-9]{64}$/, `Invalid SHA-256 on ${art.id}`);
      assert.ok(
        art.url.startsWith('https://huggingface.co/') ||
          art.url.startsWith('https://raw.githubusercontent.com/'),
        `Unexpected host on ${art.id}`
      );
    }
  }

  // 3. Verify Bengali + English long text chunking preserves words and paragraph boundaries
  const longBench = VOICE_QUALITY_BENCHMARKS.find((b) => b.categoryKey === 'long_paragraph');
  assert.ok(longBench);
  const chunks = chunkScriptText(longBench.text, 120);
  assert.ok(chunks.length >= 3, 'Long paragraph must split into multiple sentence chunks');
  assert.equal(chunks[0].paragraphIndex, 0);
  assert.ok(chunks.some((c) => c.paragraphIndex === 1), 'Must preserve second paragraph index');

  const hugeScript = Array.from({ length: 12 }, (_, i) => `${longBench.text} (${i + 1})`).join('\n\n');
  assert.ok(hugeScript.length > 2500);
  const hugeChunks = chunkScriptText(hugeScript, 220);
  assert.ok(hugeChunks.length >= 24);
  for (const c of hugeChunks) assert.ok(c.text.length > 0);

  const stats = analyzeTextStats(longBench.text);
  assert.ok(stats.words > 20);
  assert.equal(stats.paragraphs, 2);

  // 4. Verify 24 kHz / 48 kHz WAV & MP3 encoding + full Audio Editor DSP suite
  const sr = 24000;
  const tone = new Float32Array(sr / 2);
  for (let i = 0; i < tone.length; i++) {
    tone[i] = 0.25 * Math.sin((2 * Math.PI * 440 * i) / sr);
  }
  const joined = joinAudioSegments(
    [
      { samples: tone, isParagraphEnd: false },
      { samples: tone, isParagraphEnd: true },
    ],
    sr,
    100,
    300
  );
  assert.ok(joined.length > tone.length * 2);

  const trimmed = trimAudioBuffer(joined, sr, 0.1, 0.6);
  assert.equal(trimmed.length, Math.round(0.5 * sr));
  const cut = cutAudioRange(joined, sr, 0.2, 0.5);
  assert.ok(cut.length < joined.length);

  const [partA, partB] = splitAudioAtRatio(trimmed, 0.5);
  assert.equal(partA.length + partB.length, trimmed.length);

  const merged = mergeAudioTracks([partA, partB], 100, sr);
  assert.equal(merged.length, trimmed.length + Math.round(0.1 * sr));

  // Build speech-silence-speech buffer for genuine RMS silence removal test
  const withSilence = new Float32Array(sr * 3);
  withSilence.set(tone, 0);
  withSilence.set(tone, sr * 2);
  const noSilence = removeSilenceSegments(withSilence, sr, { thresholdDb: -36, minSilenceMs: 300, padMs: 40 });
  assert.ok(noSilence.length < withSilence.length * 0.75, 'Silence removal must drop extended dead air');

  const denoised = applySpectralNoiseReduction(withSilence, sr, 0.7);
  assert.equal(denoised.length, withSilence.length);

  const faster = changeAudioSpeedResample(trimmed, 1.25);
  assert.ok(faster.length < trimmed.length);

  const normalized = applyGainAndNormalize(trimmed, { gain: 1.5, normalizePeak: true });
  const faded = applyFadeInOut(normalized, sr, 20, 20);
  assert.equal(faded[0], 0);
  const peaks = extractWaveformPeaks(faded, 64);
  assert.equal(peaks.length, 64);

  const wavBlob = encodeWavMono(joined, sr, { title: 'Test', artist: 'Satvik' });
  assert.equal(wavBlob.type, 'audio/wav');
  const wavHdr = new Uint8Array(await wavBlob.slice(0, 12).arrayBuffer());
  assert.equal(String.fromCharCode(...wavHdr.slice(0, 4)), 'RIFF');
  assert.equal(String.fromCharCode(...wavHdr.slice(8, 12)), 'WAVE');

  const mp3Blob24 = encodeMp3Mono(joined, sr, 192);
  assert.equal(mp3Blob24.type, 'audio/mpeg');
  assert.ok(mp3Blob24.size > 1000);

  const resampled48 = resampleMonoPcm(joined, 24000, 48000);
  assert.equal(resampled48.length, joined.length * 2);

  // 5. Verify Subtitle Studio SRT/VTT/TXT parsing, overlap repair, split/merge, offset, Bengali cleanup
  assert.equal(formatSrtTimestamp(3723456), '01:02:03,456');
  assert.equal(formatVttTimestamp(3723456), '01:02:03.456');
  assert.equal(parseTimestampToMs('01:02:03,456'), 3723456);

  const segCues = segmentsToSubtitleCues([
    {
      id: 'seg_1',
      startSec: 0,
      endSec: 4.5,
      rawText: 'ডাক্তার পরশু দিন সকালে রাজশাহী রওনা হয়ে গেছেন',
      text: 'ডাক্তার পরশু দিন সকালে রাজশাহী রওনা হয়ে গেছেন',
      engine: 'bangla-asr-conformer',
      language: 'bn',
      confidence: 0.992,
    },
  ]);
  assert.ok(segCues.length >= 1);
  const srtRoundtrip = parseSrtOrVtt(cuesToSrt(segCues));
  assert.equal(srtRoundtrip.length, segCues.length);
  const vttOut = cuesToVtt(segCues);
  assert.ok(vttOut.startsWith('WEBVTT'));
  assert.ok(parseSrtOrVtt(vttOut).length === segCues.length);
  assert.ok(cuesToTxt(segCues, true).includes('-->'));

  const overlapping = [
    { id: 'a', startMs: 0, endMs: 2500, text: 'First cue' },
    { id: 'b', startMs: 2000, endMs: 4000, text: 'Second cue' },
  ];
  assert.deepEqual(detectSubtitleOverlaps(overlapping).sort(), ['a', 'b']);
  const fixed = normalizeAndFixOverlaps(overlapping, 40, 700);
  assert.equal(detectSubtitleOverlaps(fixed).length, 0);

  const splitCues = splitCueAtMidpoint(
    [{ id: 'sp1', startMs: 0, endMs: 4000, text: 'One two three four' }],
    'sp1'
  );
  assert.equal(splitCues.length, 2);
  const reMerged = mergeCueWithNext(splitCues, splitCues[0].id);
  assert.equal(reMerged.length, 1);

  const shifted = shiftCuesOffset(reMerged, 500);
  assert.equal(shifted[0].startMs, 500);

  const bnCleaned = applyBengaliPunctuationAndCleanup('আজ 2026 সাল', {
    ensureDari: true,
    digitStyle: 'bn',
  });
  assert.equal(bnCleaned, 'আজ ২০২৬ সাল।');

  // 6. Verify complete EN & BN dictionary key parity across all sections
  for (const section of Object.keys(TRANSLATIONS.en) as (keyof typeof TRANSLATIONS.en)[]) {
    if (typeof TRANSLATIONS.en[section] === 'object') {
      assert.deepEqual(
        Object.keys(TRANSLATIONS.en[section]).sort(),
        Object.keys(TRANSLATIONS.bn[section]).sort(),
        `i18n mismatch in section "${section}"`
      );
    }
  }

  console.log('ALL AI VOICE STUDIO UNIT TESTS PASSED (6/6 suites).');
}

runTests();
