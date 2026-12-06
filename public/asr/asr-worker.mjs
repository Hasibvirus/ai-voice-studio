// Dedicated Web Worker for offline ASR inference (Bangla-ASR Conformer CTC + Silero VAD + Whisper Tiny ONNX)
import * as ort from '../ort/ort.wasm.min.mjs';
import {
  applyHighPassPreFilter,
  BanglaConformerRecognizer,
  concatFloat32,
  SileroVad,
  SR,
  WhisperTinyRecognizer,
} from './asr-core.mjs';

const MODEL_CACHE_NAME = 'ai-voice-studio-models-v1';
const CACHE_URL_PREFIX = 'https://local.aivoicestudio.cache/models/';

let banglaRec = null;
let whisperRec = null;
let vadBytes = null;
let fileVad = null;
let micVad = null;

let micModeState = {
  active: false,
  languageMode: 'bn',
  applyNoiseFilter: true,
  fallbackBuf: [],
  elapsedSamples: 0,
  lastPartialTime: 0,
};

let cancelRequested = false;

async function readCacheBytes(cache, key) {
  const res = await cache.match(`${CACHE_URL_PREFIX}${key}`);
  if (!res) return null;
  return await res.arrayBuffer();
}

async function readCacheText(cache, key) {
  const res = await cache.match(`${CACHE_URL_PREFIX}${key}`);
  if (!res) return null;
  return await res.text();
}

function fixedChunkSegments(samples, chunkSec = 15) {
  const step = chunkSec * SR;
  const segments = [];
  for (let i = 0; i < samples.length; i += step) {
    const slice = samples.subarray(i, Math.min(samples.length, i + step));
    if (slice.length < SR * 0.25) continue;
    // Simple RMS activity skip for dead silence
    let energy = 0;
    for (let j = 0; j < slice.length; j += 8) energy += slice[j] * slice[j];
    const rms = Math.sqrt(energy / Math.max(1, slice.length / 8));
    if (rms < 0.0025) continue;
    segments.push({
      samples: slice,
      startSec: i / SR,
      endSec: (i + slice.length) / SR,
    });
  }
  return segments;
}

async function transcribeSegment(seg, languageMode) {
  let text = '';
  let engine = 'bangla-asr-conformer';
  let detectedLanguage = 'bn';
  let confidence = undefined;

  const canBangla = Boolean(banglaRec);
  const canWhisper = Boolean(whisperRec);

  if (languageMode === 'bn') {
    if (!canBangla) {
      throw new Error('Bangla-ASR Conformer model is not initialized or downloaded.');
    }
    const res = await banglaRec.transcribe(seg.samples);
    text = res.text;
    confidence = res.confidence;
    engine = 'bangla-asr-conformer';
    detectedLanguage = 'bn';
  } else if (languageMode === 'en') {
    if (!canWhisper) {
      throw new Error('Whisper Tiny ONNX model is not initialized or downloaded.');
    }
    const res = await whisperRec.transcribe(seg.samples, 'en');
    text = res.text;
    confidence = res.confidence;
    engine = 'whisper-tiny-onnx';
    detectedLanguage = 'en';
  } else if (languageMode === 'auto') {
    if (canWhisper && canBangla) {
      // Ask Whisper encoder to identify BN vs EN, then dispatch to optimal model
      const wProbe = await whisperRec.transcribe(seg.samples, 'auto');
      if (wProbe.detectedLang === 'en' && /[a-zA-Z]{2,}/.test(wProbe.text)) {
        text = wProbe.text;
        confidence = wProbe.confidence;
        engine = 'whisper-tiny-onnx';
        detectedLanguage = 'en';
      } else {
        const bRes = await banglaRec.transcribe(seg.samples);
        text = bRes.text;
        confidence = bRes.confidence;
        engine = 'bangla-asr-conformer';
        detectedLanguage = 'bn';
      }
    } else if (canBangla) {
      const bRes = await banglaRec.transcribe(seg.samples);
      text = bRes.text;
      confidence = bRes.confidence;
      engine = 'bangla-asr-conformer';
      detectedLanguage = 'bn';
    } else if (canWhisper) {
      const wRes = await whisperRec.transcribe(seg.samples, 'auto');
      text = wRes.text;
      confidence = wRes.confidence;
      engine = 'whisper-tiny-onnx';
      detectedLanguage = wRes.detectedLang === 'bn' ? 'bn' : 'en';
    } else {
      throw new Error('No ASR model loaded.');
    }
  } else {
    // Mixed BN + EN mode
    if (canBangla && canWhisper) {
      const [bRes, wRes] = await Promise.all([
        banglaRec.transcribe(seg.samples),
        whisperRec.transcribe(seg.samples, 'en'),
      ]);
      const bConf = bRes.confidence ?? 0;
      const wConf = wRes.confidence ?? 0;
      const wHasEnglishWords = /[a-zA-Z]{3,}/.test(wRes.text);
      if (wHasEnglishWords && wConf >= bConf + 0.04) {
        text = wRes.text;
        confidence = wRes.confidence;
        engine = 'whisper-tiny-onnx';
        detectedLanguage = 'mixed';
      } else {
        text = bRes.text || wRes.text;
        confidence = bRes.text ? bRes.confidence : wRes.confidence;
        engine = bRes.text ? 'bangla-asr-conformer' : 'whisper-tiny-onnx';
        detectedLanguage = 'mixed';
      }
    } else if (canBangla) {
      const bRes = await banglaRec.transcribe(seg.samples);
      text = bRes.text;
      confidence = bRes.confidence;
      engine = 'bangla-asr-conformer';
      detectedLanguage = 'mixed';
    } else if (canWhisper) {
      const wRes = await whisperRec.transcribe(seg.samples, 'en');
      text = wRes.text;
      confidence = wRes.confidence;
      engine = 'whisper-tiny-onnx';
      detectedLanguage = 'mixed';
    } else {
      throw new Error('No ASR model loaded.');
    }
  }

  return {
    text: (text || '').trim(),
    engine,
    language: detectedLanguage,
    confidence,
  };
}

async function handleMessage(msg) {
  const { id, type } = msg;
  try {
    if (type === 'init') {
      ort.env.wasm.wasmPaths = new URL('../ort/', self.location.href).href;
      ort.env.wasm.numThreads = msg.threads || 1;
      ort.env.wasm.simd = true;

      const cache = await caches.open(MODEL_CACHE_NAME);
      const loadedModels = [];

      if (msg.loadBangla && !banglaRec) {
        self.postMessage({ type: 'stage', id, stage: 'Loading Bangla-ASR Conformer & Silero VAD...' });
        const [melAb, winAb, tokensText, vadAb] = await Promise.all([
          readCacheBytes(cache, 'bangla-asr-conformer/mel_fb.bin'),
          readCacheBytes(cache, 'bangla-asr-conformer/window.bin'),
          readCacheText(cache, 'bangla-asr-conformer/tokens.txt'),
          readCacheBytes(cache, 'bangla-asr-conformer/silero_vad.onnx'),
        ]);

        let modelAb = await readCacheBytes(cache, 'bangla-asr-conformer/model.int8.onnx');
        if (!modelAb) {
          // Assemble on the fly from cached parts if assembled key not present yet
          const partBuffers = [];
          let total = 0;
          for (let i = 0; i < 8; i++) {
            const p = await readCacheBytes(cache, `bangla-asr-conformer/model.int8.onnx.part0${i}`);
            if (p) {
              const u8 = new Uint8Array(p);
              partBuffers.push(u8);
              total += u8.byteLength;
            }
          }
          if (partBuffers.length === 8) {
            const merged = new Uint8Array(total);
            let off = 0;
            for (const b of partBuffers) {
              merged.set(b, off);
              off += b.byteLength;
            }
            modelAb = merged.buffer;
          }
        }

        if (melAb && winAb && tokensText && modelAb) {
          banglaRec = await BanglaConformerRecognizer.create(ort, {
            modelBytes: new Uint8Array(modelAb),
            tokensText,
            melFb: new Float32Array(melAb),
            window: new Float32Array(winAb),
          });
          loadedModels.push('bangla-asr-conformer');
          if (vadAb) {
            vadBytes = new Uint8Array(vadAb);
            micVad = await SileroVad.create(ort, vadBytes, { minSilenceMs: 550, maxSpeechSec: 18 });
            fileVad = await SileroVad.create(ort, vadBytes, { minSilenceMs: 500, maxSpeechSec: 18 });
          }
        }
      } else if (banglaRec) {
        loadedModels.push('bangla-asr-conformer');
      }

      if (msg.loadWhisper && !whisperRec) {
        self.postMessage({ type: 'stage', id, stage: 'Loading Whisper Tiny ONNX encoder & decoder...' });
        const [encAb, decAb, tokText] = await Promise.all([
          readCacheBytes(cache, 'whisper-tiny/onnx/encoder_model_quantized.onnx'),
          readCacheBytes(cache, 'whisper-tiny/onnx/decoder_model_merged_quantized.onnx'),
          readCacheText(cache, 'whisper-tiny/tokenizer.json'),
        ]);
        if (encAb && decAb && tokText) {
          whisperRec = await WhisperTinyRecognizer.create(ort, {
            encoderBytes: new Uint8Array(encAb),
            decoderBytes: new Uint8Array(decAb),
            tokenizerJson: tokText,
          });
          loadedModels.push('whisper-tiny-onnx');
        }
      } else if (whisperRec) {
        loadedModels.push('whisper-tiny-onnx');
      }

      self.postMessage({ type: 'initDone', id, loadedModels });
      return;
    }

    if (type === 'cancel') {
      cancelRequested = true;
      return;
    }

    if (type === 'transcribeFile') {
      cancelRequested = false;
      let audio = new Float32Array(msg.samples16k);
      if (msg.applyNoiseFilter) {
        audio = applyHighPassPreFilter(audio, SR, 80);
      }

      const segmentsOut = [];
      let rawSegments = [];

      if (fileVad) {
        fileVad.reset();
        const step = SR;
        for (let i = 0; i < audio.length; i += step) {
          if (cancelRequested) {
            self.postMessage({ type: 'fileCancelled', id });
            return;
          }
          const segs = await fileVad.accept(audio.subarray(i, Math.min(audio.length, i + step)));
          for (const s of segs) rawSegments.push(s);
          self.postMessage({
            type: 'fileProgress',
            id,
            phase: 'vad',
            progress: Math.min(0.25, ((i + step) / Math.max(1, audio.length)) * 0.25),
          });
        }
        const tail = fileVad.flush();
        if (tail) rawSegments.push(tail);
      }

      if (rawSegments.length === 0) {
        rawSegments = fixedChunkSegments(audio, 16);
      }

      const totalSegs = Math.max(1, rawSegments.length);
      for (let idx = 0; idx < rawSegments.length; idx++) {
        if (cancelRequested) {
          self.postMessage({ type: 'fileCancelled', id });
          return;
        }
        const rawSeg = rawSegments[idx];
        const decoded = await transcribeSegment(rawSeg, msg.languageMode || 'bn');
        if (decoded.text) {
          const item = {
            id: `seg_${Date.now()}_${idx}`,
            startSec: rawSeg.startSec,
            endSec: rawSeg.endSec,
            text: decoded.text,
            rawText: decoded.text,
            engine: decoded.engine,
            language: decoded.language,
            confidence: decoded.confidence,
          };
          segmentsOut.push(item);
          self.postMessage({ type: 'segment', id, segment: item });
        }
        self.postMessage({
          type: 'fileProgress',
          id,
          phase: 'asr',
          progress: 0.25 + ((idx + 1) / totalSegs) * 0.75,
        });
      }

      self.postMessage({
        type: 'fileDone',
        id,
        segments: segmentsOut,
        durationSeconds: audio.length / SR,
      });
      return;
    }

    if (type === 'micStart') {
      micVad?.reset();
      micModeState = {
        active: true,
        languageMode: msg.languageMode || 'bn',
        applyNoiseFilter: Boolean(msg.applyNoiseFilter),
        fallbackBuf: [],
        elapsedSamples: 0,
        lastPartialTime: performance.now(),
      };
      self.postMessage({ type: 'micStarted', id });
      return;
    }

    if (type === 'micAudio') {
      if (!micModeState.active) return;
      let chunk = new Float32Array(msg.samples16k);
      if (micModeState.applyNoiseFilter) {
        chunk = applyHighPassPreFilter(chunk, SR, 80);
      }
      const chunkStartSec = micModeState.elapsedSamples / SR;
      micModeState.elapsedSamples += chunk.length;

      if (micVad) {
        const finalized = await micVad.accept(chunk);
        self.postMessage({
          type: 'vadState',
          speaking: micVad.inSpeech,
          prob: micVad.lastProb,
        });

        for (const s of finalized) {
          const decoded = await transcribeSegment(s, micModeState.languageMode);
          if (decoded.text) {
            self.postMessage({
              type: 'micFinal',
              segment: {
                id: `mic_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
                startSec: s.startSec,
                endSec: s.endSec,
                text: decoded.text,
                rawText: decoded.text,
                engine: decoded.engine,
                language: decoded.language,
                confidence: decoded.confidence,
              },
            });
          }
        }

        // Emit periodic live partial transcript every ~1.2s while actively speaking
        const now = performance.now();
        if (micVad.inSpeech && now - micModeState.lastPartialTime > 1200) {
          const partialAudio = micVad.currentBufferedSpeech();
          if (partialAudio && partialAudio.length >= SR * 0.6) {
            micModeState.lastPartialTime = now;
            const decoded = await transcribeSegment(
              { samples: partialAudio, startSec: 0, endSec: partialAudio.length / SR },
              micModeState.languageMode
            );
            if (decoded.text) {
              self.postMessage({ type: 'micPartial', text: decoded.text });
            }
          }
        }
      } else {
        // Fallback rolling 3.5s chunk if Whisper is used standalone without Silero VAD
        micModeState.fallbackBuf.push(chunk);
        const totalLen = micModeState.fallbackBuf.reduce((a, b) => a + b.length, 0);
        if (totalLen >= SR * 3.5) {
          const joined = concatFloat32(micModeState.fallbackBuf);
          micModeState.fallbackBuf = [];
          const decoded = await transcribeSegment(
            { samples: joined, startSec: chunkStartSec, endSec: micModeState.elapsedSamples / SR },
            micModeState.languageMode
          );
          if (decoded.text) {
            self.postMessage({
              type: 'micFinal',
              segment: {
                id: `mic_${Date.now()}`,
                startSec: Math.max(0, micModeState.elapsedSamples / SR - joined.length / SR),
                endSec: micModeState.elapsedSamples / SR,
                text: decoded.text,
                rawText: decoded.text,
                engine: decoded.engine,
                language: decoded.language,
                confidence: decoded.confidence,
              },
            });
          }
        }
      }
      return;
    }

    if (type === 'micStop') {
      micModeState.active = false;
      if (micVad) {
        const tail = micVad.flush();
        if (tail) {
          const decoded = await transcribeSegment(tail, micModeState.languageMode);
          if (decoded.text) {
            self.postMessage({
              type: 'micFinal',
              segment: {
                id: `mic_${Date.now()}_tail`,
                startSec: tail.startSec,
                endSec: tail.endSec,
                text: decoded.text,
                rawText: decoded.text,
                engine: decoded.engine,
                language: decoded.language,
                confidence: decoded.confidence,
              },
            });
          }
        }
      } else if (micModeState.fallbackBuf.length > 0) {
        const joined = concatFloat32(micModeState.fallbackBuf);
        micModeState.fallbackBuf = [];
        if (joined.length >= SR * 0.3) {
          const decoded = await transcribeSegment(
            { samples: joined, startSec: 0, endSec: joined.length / SR },
            micModeState.languageMode
          );
          if (decoded.text) {
            self.postMessage({
              type: 'micFinal',
              segment: {
                id: `mic_${Date.now()}_tail`,
                startSec: Math.max(0, micModeState.elapsedSamples / SR - joined.length / SR),
                endSec: micModeState.elapsedSamples / SR,
                text: decoded.text,
                rawText: decoded.text,
                engine: decoded.engine,
                language: decoded.language,
                confidence: decoded.confidence,
              },
            });
          }
        }
      }
      self.postMessage({ type: 'micPartial', text: '' });
      self.postMessage({ type: 'micStopped', id });
      return;
    }
  } catch (err) {
    self.postMessage({
      type: 'error',
      id,
      message: err instanceof Error ? err.message : String(err),
    });
  }
}

let queue = Promise.resolve();
self.onmessage = (e) => {
  if (e.data?.type === 'cancel') {
    cancelRequested = true;
    return;
  }
  queue = queue.then(() => handleMessage(e.data));
};
