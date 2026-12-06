import { Mp3Encoder } from '@breezystack/lamejs';
import type { SampleRate } from '@/shared/schemas';

export function resampleMonoPcm(
  samples: Float32Array,
  fromRate: number,
  toRate: number
): Float32Array {
  if (fromRate === toRate || samples.length === 0) return samples;
  const ratio = fromRate / toRate;
  const outLength = Math.max(1, Math.round(samples.length / ratio));
  const out = new Float32Array(outLength);
  for (let i = 0; i < outLength; i++) {
    const pos = i * ratio;
    const idx = Math.floor(pos);
    const frac = pos - idx;
    const s0 = samples[Math.min(idx, samples.length - 1)];
    const s1 = samples[Math.min(idx + 1, samples.length - 1)];
    out[i] = s0 + (s1 - s0) * frac;
  }
  return out;
}

export function applyGainAndNormalize(
  samples: Float32Array,
  options: { gain?: number; normalizePeak?: boolean }
): Float32Array {
  const out = new Float32Array(samples.length);
  const gain = options.gain ?? 1;
  let peak = 0;
  for (let i = 0; i < samples.length; i++) {
    const v = samples[i] * gain;
    out[i] = v;
    const abs = Math.abs(v);
    if (abs > peak) peak = abs;
  }
  if (options.normalizePeak && peak > 0.001) {
    const target = 0.94 / peak;
    for (let i = 0; i < out.length; i++) {
      out[i] = Math.max(-1, Math.min(1, out[i] * target));
    }
  } else {
    for (let i = 0; i < out.length; i++) {
      out[i] = Math.max(-1, Math.min(1, out[i]));
    }
  }
  return out;
}

export function trimAudioBuffer(
  samples: Float32Array,
  sampleRate: number,
  startSec: number,
  endSec: number
): Float32Array {
  const startIdx = Math.max(0, Math.floor(startSec * sampleRate));
  const endIdx = Math.min(samples.length, Math.ceil(endSec * sampleRate));
  if (endIdx <= startIdx) return new Float32Array(0);
  return samples.slice(startIdx, endIdx);
}

/** Deletes the selected region [startSec, endSec] and applies a 5ms splice crossfade. */
export function cutAudioRange(
  samples: Float32Array,
  sampleRate: number,
  startSec: number,
  endSec: number
): Float32Array {
  const startIdx = Math.max(0, Math.floor(startSec * sampleRate));
  const endIdx = Math.min(samples.length, Math.ceil(endSec * sampleRate));
  if (endIdx <= startIdx) return new Float32Array(samples);
  const head = samples.subarray(0, startIdx);
  const tail = samples.subarray(endIdx);
  const out = new Float32Array(head.length + tail.length);
  out.set(head, 0);
  out.set(tail, head.length);

  // Smooth splice edge across +/- 5ms to avoid click artifacts
  const fadeN = Math.min(Math.round(sampleRate * 0.005), head.length, tail.length);
  for (let i = 0; i < fadeN; i++) {
    const w = i / fadeN;
    const idx = head.length - fadeN + i;
    if (idx >= 0 && idx < out.length) out[idx] *= 1 - w * 0.5;
    const tIdx = head.length + i;
    if (tIdx >= 0 && tIdx < out.length) out[tIdx] *= 0.5 + w * 0.5;
  }
  return out;
}

export function splitAudioAtRatio(
  samples: Float32Array,
  ratio: number
): [Float32Array, Float32Array] {
  const idx = Math.max(1, Math.min(samples.length - 1, Math.round(samples.length * ratio)));
  return [samples.slice(0, idx), samples.slice(idx)];
}

export function mergeAudioTracks(
  tracks: Float32Array[],
  gapMs = 80,
  sampleRate = 24000
): Float32Array {
  const nonEmpty = tracks.filter((t) => t.length > 0);
  if (nonEmpty.length === 0) return new Float32Array(0);
  const gapSamples = Math.max(0, Math.round((gapMs / 1000) * sampleRate));
  const totalLen =
    nonEmpty.reduce((acc, t) => acc + t.length, 0) +
    Math.max(0, nonEmpty.length - 1) * gapSamples;
  const out = new Float32Array(totalLen);
  let pos = 0;
  nonEmpty.forEach((track, i) => {
    out.set(track, pos);
    pos += track.length;
    if (i < nonEmpty.length - 1) pos += gapSamples;
  });
  return out;
}

/**
 * Genuine RMS-envelope silence removal. Preserves padding around speech edges
 * so consonants and word endings are not clipped.
 */
export function removeSilenceSegments(
  samples: Float32Array,
  sampleRate: number,
  options?: { thresholdDb?: number; minSilenceMs?: number; padMs?: number }
): Float32Array {
  if (samples.length === 0) return samples;
  const thresholdAmp = Math.pow(10, (options?.thresholdDb ?? -38) / 20);
  const winSize = Math.max(64, Math.round(sampleRate * 0.02)); // 20ms frame
  const minSilenceFrames = Math.max(2, Math.round((options?.minSilenceMs ?? 350) / 20));
  const padFrames = Math.max(1, Math.round((options?.padMs ?? 80) / 20));

  const nFrames = Math.ceil(samples.length / winSize);
  const active = new Uint8Array(nFrames);

  for (let f = 0; f < nFrames; f++) {
    const start = f * winSize;
    const end = Math.min(samples.length, start + winSize);
    let sq = 0;
    for (let i = start; i < end; i++) sq += samples[i] * samples[i];
    const rms = Math.sqrt(sq / Math.max(1, end - start));
    active[f] = rms >= thresholdAmp ? 1 : 0;
  }

  // Dilate active mask by padFrames and fill short silences shorter than minSilenceFrames
  const keep = new Uint8Array(nFrames);
  let silentRun = 0;
  let lastActive = -1;
  for (let f = 0; f < nFrames; f++) {
    if (active[f]) {
      for (let k = Math.max(0, f - padFrames); k <= Math.min(nFrames - 1, f + padFrames); k++) {
        keep[k] = 1;
      }
      if (lastActive >= 0 && silentRun > 0 && silentRun < minSilenceFrames) {
        for (let k = lastActive; k <= f; k++) keep[k] = 1;
      }
      lastActive = f;
      silentRun = 0;
    } else {
      silentRun++;
    }
  }

  let keptSamples = 0;
  for (let f = 0; f < nFrames; f++) {
    if (keep[f]) keptSamples += Math.min(winSize, samples.length - f * winSize);
  }
  if (keptSamples === 0) return samples;

  const out = new Float32Array(keptSamples);
  let pos = 0;
  for (let f = 0; f < nFrames; f++) {
    if (!keep[f]) continue;
    const start = f * winSize;
    const end = Math.min(samples.length, start + winSize);
    out.set(samples.subarray(start, end), pos);
    pos += end - start;
  }
  return out;
}

/**
 * Local 2nd-order 80 Hz high-pass + adaptive noise-floor downward expander.
 */
export function applySpectralNoiseReduction(
  samples: Float32Array,
  sampleRate: number,
  strength = 0.6
): Float32Array {
  if (samples.length === 0) return samples;
  // Stage 1: 80 Hz high-pass filter for rumble/hum removal
  const hp = new Float32Array(samples.length);
  const w0 = (2 * Math.PI * 80) / sampleRate;
  const cosW0 = Math.cos(w0);
  const alpha = Math.sin(w0) / (2 * Math.SQRT1_2);
  const a0 = 1 + alpha;
  const b0 = ((1 + cosW0) / 2) / a0;
  const b1 = (-(1 + cosW0)) / a0;
  const b2 = ((1 + cosW0) / 2) / a0;
  const a1 = (-2 * cosW0) / a0;
  const a2 = (1 - alpha) / a0;
  let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
  for (let i = 0; i < samples.length; i++) {
    const x0 = samples[i];
    const y0 = b0 * x0 + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2;
    x2 = x1; x1 = x0; y2 = y1; y1 = y0;
    hp[i] = y0;
  }

  // Stage 2: Estimate quietest 10th-percentile 20ms frame RMS as noise floor
  const win = Math.max(64, Math.round(sampleRate * 0.02));
  const frameRms: number[] = [];
  for (let i = 0; i < hp.length; i += win) {
    const end = Math.min(hp.length, i + win);
    let sq = 0;
    for (let j = i; j < end; j++) sq += hp[j] * hp[j];
    frameRms.push(Math.sqrt(sq / Math.max(1, end - i)));
  }
  const sorted = [...frameRms].sort((a, b) => a - b);
  const noiseFloor = sorted[Math.floor(sorted.length * 0.12)] ?? 0.003;
  const gateThresh = Math.max(0.002, noiseFloor * (1.5 + strength * 2.5));
  const floorAtten = Math.max(0.08, 1 - strength * 0.85);

  // Smooth per-frame gain
  const out = new Float32Array(hp.length);
  let prevGain = 1;
  for (let f = 0; f < frameRms.length; f++) {
    const targetGain =
      frameRms[f] < gateThresh
        ? floorAtten + (1 - floorAtten) * (frameRms[f] / gateThresh)
        : 1.0;
    const start = f * win;
    const end = Math.min(hp.length, start + win);
    const len = end - start;
    for (let i = 0; i < len; i++) {
      const g = prevGain + (targetGain - prevGain) * (i / Math.max(1, len));
      out[start + i] = hp[start + i] * g;
    }
    prevGain = targetGain;
  }
  return out;
}

export function changeAudioSpeedResample(samples: Float32Array, speed: number): Float32Array {
  if (Math.abs(speed - 1) < 0.01 || samples.length === 0) return samples;
  const outLen = Math.max(1, Math.round(samples.length / speed));
  const out = new Float32Array(outLen);
  for (let i = 0; i < outLen; i++) {
    const pos = i * speed;
    const idx = Math.floor(pos);
    const frac = pos - idx;
    const s0 = samples[Math.min(idx, samples.length - 1)];
    const s1 = samples[Math.min(idx + 1, samples.length - 1)];
    out[i] = s0 + (s1 - s0) * frac;
  }
  return out;
}

export function applyFadeInOut(
  samples: Float32Array,
  sampleRate: number,
  fadeInMs = 20,
  fadeOutMs = 20
): Float32Array {
  const out = new Float32Array(samples);
  const fadeInSamples = Math.min(Math.floor((fadeInMs / 1000) * sampleRate), out.length);
  const fadeOutSamples = Math.min(Math.floor((fadeOutMs / 1000) * sampleRate), out.length);

  for (let i = 0; i < fadeInSamples; i++) {
    out[i] *= i / fadeInSamples;
  }
  for (let i = 0; i < fadeOutSamples; i++) {
    const idx = out.length - 1 - i;
    out[idx] *= i / fadeOutSamples;
  }
  return out;
}

export function joinAudioSegments(
  segments: { samples: Float32Array; isParagraphEnd: boolean }[],
  sampleRate: number,
  sentenceGapMs = 150,
  paragraphPauseMs = 450
): Float32Array {
  if (segments.length === 0) return new Float32Array(0);
  const sentenceGapSamples = Math.max(0, Math.round((sentenceGapMs / 1000) * sampleRate));
  const paragraphGapSamples = Math.max(0, Math.round((paragraphPauseMs / 1000) * sampleRate));

  let totalLength = 0;
  segments.forEach((seg, i) => {
    totalLength += seg.samples.length;
    if (i < segments.length - 1) {
      totalLength += seg.isParagraphEnd ? paragraphGapSamples : sentenceGapSamples;
    }
  });

  const output = new Float32Array(totalLength);
  let offset = 0;
  segments.forEach((seg, i) => {
    output.set(seg.samples, offset);
    offset += seg.samples.length;
    if (i < segments.length - 1) {
      offset += seg.isParagraphEnd ? paragraphGapSamples : sentenceGapSamples;
    }
  });
  return output;
}

export function encodeWavPcm(
  samples: Float32Array,
  sampleRate: SampleRate | number = 24000,
  channels: 1 | 2 = 1,
  metadata?: { title?: string; artist?: string; comment?: string }
): Blob {
  const numFrames = samples.length;
  const totalPcmSamples = numFrames * channels;
  const dataSize = totalPcmSamples * 2;

  const infoChunks: Uint8Array[] = [];
  const pushInfoTag = (tag: string, value?: string) => {
    if (!value) return;
    const textBytes = new TextEncoder().encode(value + '\0');
    const paddedLen = textBytes.length + (textBytes.length % 2);
    const chunk = new Uint8Array(8 + paddedLen);
    chunk.set(new TextEncoder().encode(tag.slice(0, 4)), 0);
    new DataView(chunk.buffer).setUint32(4, textBytes.length, true);
    chunk.set(textBytes, 8);
    infoChunks.push(chunk);
  };

  if (metadata) {
    pushInfoTag('INAM', metadata.title);
    pushInfoTag('IART', metadata.artist);
    pushInfoTag('ICMT', metadata.comment);
    pushInfoTag('ISFT', 'AI Voice Studio (Open-Source)');
  }

  let listSize = 0;
  if (infoChunks.length > 0) {
    const innerSize = 4 + infoChunks.reduce((s, c) => s + c.byteLength, 0);
    listSize = 8 + innerSize;
  }

  const totalBytes = 44 + dataSize + listSize;
  const buffer = new ArrayBuffer(totalBytes);
  const view = new DataView(buffer);

  const writeStr = (offset: number, str: string) => {
    for (let i = 0; i < str.length; i++) {
      view.setUint8(offset + i, str.charCodeAt(i));
    }
  };

  writeStr(0, 'RIFF');
  view.setUint32(4, totalBytes - 8, true);
  writeStr(8, 'WAVE');
  writeStr(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, channels, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * channels * 2, true);
  view.setUint16(32, channels * 2, true);
  view.setUint16(34, 16, true);
  writeStr(36, 'data');
  view.setUint32(40, dataSize, true);

  let offset = 44;
  for (let i = 0; i < numFrames; i++) {
    const clamped = Math.max(-1, Math.min(1, samples[i]));
    const intSample = clamped < 0 ? clamped * 0x8000 : clamped * 0x7fff;
    for (let ch = 0; ch < channels; ch++) {
      view.setInt16(offset, intSample, true);
      offset += 2;
    }
  }

  if (infoChunks.length > 0) {
    const bytes = new Uint8Array(buffer);
    writeStr(offset, 'LIST');
    view.setUint32(offset + 4, listSize - 8, true);
    writeStr(offset + 8, 'INFO');
    let p = offset + 12;
    for (const c of infoChunks) {
      bytes.set(c, p);
      p += c.byteLength;
    }
  }

  return new Blob([buffer], { type: 'audio/wav' });
}

export function encodeWavMono(
  samples: Float32Array,
  sampleRate: SampleRate | number = 24000,
  metadata?: { title?: string; artist?: string; comment?: string }
): Blob {
  return encodeWavPcm(samples, sampleRate, 1, metadata);
}

export function encodeMp3Mono(
  samples: Float32Array,
  sampleRate: SampleRate | number = 24000,
  kbps: 64 | 128 | 192 | 256 | 320 = 192
): Blob {
  const int16 = new Int16Array(samples.length);
  for (let i = 0; i < samples.length; i++) {
    const clamped = Math.max(-1, Math.min(1, samples[i]));
    int16[i] = clamped < 0 ? clamped * 0x8000 : clamped * 0x7fff;
  }

  const encoder = new Mp3Encoder(1, sampleRate, kbps);
  const blockSize = 1152;
  const mp3Chunks: Uint8Array[] = [];

  for (let i = 0; i < int16.length; i += blockSize) {
    const slice = int16.subarray(i, i + blockSize);
    const encoded = encoder.encodeBuffer(slice);
    if (encoded.length > 0) {
      mp3Chunks.push(new Uint8Array(encoded));
    }
  }

  const flushed = encoder.flush();
  if (flushed.length > 0) {
    mp3Chunks.push(new Uint8Array(flushed));
  }

  return new Blob(mp3Chunks as BlobPart[], { type: 'audio/mpeg' });
}

export function extractWaveformPeaks(samples: Float32Array, barCount = 120): number[] {
  if (samples.length === 0) return new Array(barCount).fill(0);
  const peaks: number[] = new Array(barCount).fill(0);
  const step = Math.max(1, Math.floor(samples.length / barCount));
  for (let i = 0; i < barCount; i++) {
    const start = i * step;
    const end = Math.min(samples.length, start + step);
    let max = 0;
    for (let j = start; j < end; j++) {
      const abs = Math.abs(samples[j]);
      if (abs > max) max = abs;
    }
    peaks[i] = max;
  }
  return peaks;
}

export async function decodeAudioBufferToMono(
  arrayBuffer: ArrayBuffer
): Promise<{ samples: Float32Array; sampleRate: number; durationSeconds: number }> {
  const ctx = new AudioContext();
  try {
    const decoded = await ctx.decodeAudioData(arrayBuffer.slice(0));
    const channels = decoded.numberOfChannels;
    const length = decoded.length;
    const mono = new Float32Array(length);
    for (let c = 0; c < channels; c++) {
      const chData = decoded.getChannelData(c);
      for (let i = 0; i < length; i++) {
        mono[i] += chData[i] / channels;
      }
    }
    return {
      samples: mono,
      sampleRate: decoded.sampleRate,
      durationSeconds: decoded.duration,
    };
  } finally {
    await ctx.close();
  }
}
