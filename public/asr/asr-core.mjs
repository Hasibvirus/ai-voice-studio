// Pure ES module ASR core: NeMo Conformer CTC (Bangla-ASR), Silero VAD v4,
// Whisper Tiny ONNX mel + byte-level BPE decoder, and 80 Hz high-pass DSP prefilter.

export const SR = 16000;
const N_FFT = 512;
const HOP = 160;
const WIN = 400;
const N_MELS = 80;
const N_BINS = N_FFT / 2 + 1;
const PREEMPH = 0.97;
const LOG_GUARD = 2 ** -24;
const STD_EPS = 1e-5;

// ---------- Precomputed radix-2 FFT tables ----------
const fftCos = new Float64Array(N_FFT / 2);
const fftSin = new Float64Array(N_FFT / 2);
const fftRev = new Uint16Array(N_FFT);
for (let i = 0; i < N_FFT / 2; i++) {
  fftCos[i] = Math.cos((-2 * Math.PI * i) / N_FFT);
  fftSin[i] = Math.sin((-2 * Math.PI * i) / N_FFT);
}
for (let i = 0, bits = Math.log2(N_FFT); i < N_FFT; i++) {
  let r = 0;
  for (let b = 0; b < bits; b++) r |= ((i >> b) & 1) << (bits - 1 - b);
  fftRev[i] = r;
}

function fft(re, im) {
  for (let i = 0; i < N_FFT; i++) {
    const j = fftRev[i];
    if (j > i) {
      [re[i], re[j]] = [re[j], re[i]];
      [im[i], im[j]] = [im[j], im[i]];
    }
  }
  for (let size = 2; size <= N_FFT; size <<= 1) {
    const half = size >> 1;
    const step = N_FFT / size;
    for (let start = 0; start < N_FFT; start += size) {
      for (let k = 0; k < half; k++) {
        const c = fftCos[k * step];
        const s = fftSin[k * step];
        const a = start + k;
        const b = a + half;
        const tr = re[b] * c - im[b] * s;
        const ti = re[b] * s + im[b] * c;
        re[b] = re[a] - tr;
        im[b] = im[a] - ti;
        re[a] += tr;
        im[a] += ti;
      }
    }
  }
}

/**
 * 2nd-order Butterworth 80 Hz high-pass filter + subtle DC/rumble removal.
 * Genuine local DSP to attenuate AC hum and microphone wind rumble before ASR.
 */
export function applyHighPassPreFilter(samples, sampleRate = SR, cutoffHz = 80) {
  if (!samples || samples.length === 0) return samples;
  const out = new Float32Array(samples.length);
  const w0 = (2 * Math.PI * cutoffHz) / sampleRate;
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
    x2 = x1; x1 = x0;
    y2 = y1; y1 = y0;
    out[i] = y0;
  }
  return out;
}

// ---------- NeMo AudioToMelSpectrogramPreprocessor ----------
export function nemoFeatures(audio, melFb, window) {
  const L = audio.length;
  const validFrames = Math.floor(L / HOP);
  const nFrames = validFrames + 1;

  const x = new Float32Array(L);
  if (L) x[0] = audio[0];
  for (let i = 1; i < L; i++) x[i] = audio[i] - PREEMPH * audio[i - 1];

  const winPad = new Float64Array(N_FFT);
  const off = (N_FFT - WIN) >> 1;
  for (let i = 0; i < WIN; i++) winPad[off + i] = window[i];

  const feats = new Float32Array(N_MELS * nFrames);
  const re = new Float64Array(N_FFT);
  const im = new Float64Array(N_FFT);
  const pow = new Float64Array(N_BINS);

  for (let t = 0; t < validFrames; t++) {
    const start = t * HOP - N_FFT / 2;
    for (let n = 0; n < N_FFT; n++) {
      const idx = start + n;
      re[n] = idx >= 0 && idx < L ? x[idx] * winPad[n] : 0;
      im[n] = 0;
    }
    fft(re, im);
    for (let k = 0; k < N_BINS; k++) pow[k] = re[k] * re[k] + im[k] * im[k];
    for (let m = 0; m < N_MELS; m++) {
      let s = 0;
      const row = m * N_BINS;
      for (let k = 0; k < N_BINS; k++) s += melFb[row + k] * pow[k];
      feats[m * nFrames + t] = Math.log(s + LOG_GUARD);
    }
  }

  for (let m = 0; m < N_MELS; m++) {
    const row = m * nFrames;
    let mean = 0;
    for (let t = 0; t < validFrames; t++) mean += feats[row + t];
    mean /= Math.max(1, validFrames);
    let v = 0;
    for (let t = 0; t < validFrames; t++) {
      const d = feats[row + t] - mean;
      v += d * d;
    }
    let std = validFrames > 1 ? Math.sqrt(v / (validFrames - 1)) : 0;
    std += STD_EPS;
    for (let t = 0; t < validFrames; t++) feats[row + t] = (feats[row + t] - mean) / std;
    feats[row + validFrames] = 0;
  }
  return { feats, nFrames, validFrames };
}

export function parseTokens(text) {
  const vocab = [];
  for (const line of text.split(/\r?\n/)) {
    if (!line.trim()) continue;
    const sp = line.lastIndexOf(' ');
    vocab[parseInt(line.slice(sp + 1), 10)] = line.slice(0, sp);
  }
  return vocab;
}

function softmaxProbAt(arr, offset, length, targetIdx) {
  const maxVal = arr[offset + targetIdx];
  let actualMax = maxVal;
  for (let i = 0; i < length; i++) {
    if (arr[offset + i] > actualMax) actualMax = arr[offset + i];
  }
  let sum = 0;
  for (let i = 0; i < length; i++) {
    sum += Math.exp(arr[offset + i] - actualMax);
  }
  return sum > 0 ? Math.exp(maxVal - actualMax) / sum : 0;
}

export function ctcGreedy(logprobs, T, V, vocab) {
  const blank = V - 1;
  const ids = [];
  const probs = [];
  let prev = -1;
  for (let t = 0; t < T; t++) {
    let best = 0;
    let bv = -Infinity;
    const o = t * V;
    for (let v = 0; v < V; v++) {
      if (logprobs[o + v] > bv) {
        bv = logprobs[o + v];
        best = v;
      }
    }
    if (best !== prev && best !== blank) {
      ids.push(best);
      probs.push(softmaxProbAt(logprobs, o, V, best));
    }
    prev = best;
  }
  const text = ids
    .map((i) => vocab[i] ?? '')
    .join('')
    .replace(/▁/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  const confidence =
    probs.length > 0 ? probs.reduce((a, b) => a + b, 0) / probs.length : undefined;
  return { ids, text, confidence };
}

export class BanglaConformerRecognizer {
  static async create(ort, { modelBytes, tokensText, melFb, window, sessionOptions = {} }) {
    const r = new BanglaConformerRecognizer();
    r.ort = ort;
    r.vocab = parseTokens(tokensText);
    r.melFb = melFb;
    r.window = window;
    r.session = await ort.InferenceSession.create(modelBytes, {
      executionProviders: ['wasm'],
      graphOptimizationLevel: 'all',
      ...sessionOptions,
    });
    return r;
  }

  async transcribe(audio) {
    if (audio.length < HOP * 2) return { text: '', ids: [], confidence: undefined };
    const { feats, nFrames, validFrames } = nemoFeatures(audio, this.melFb, this.window);
    const out = await this.session.run({
      audio_signal: new this.ort.Tensor('float32', feats, [1, N_MELS, nFrames]),
      length: new this.ort.Tensor('int64', BigInt64Array.from([BigInt(validFrames)]), [1]),
    });
    const lp = out[this.session.outputNames[0]];
    const [, T, V] = lp.dims;
    const res = ctcGreedy(lp.data, T, V, this.vocab);
    for (const k in out) out[k].dispose?.();
    return res;
  }

  dispose() {
    this.session?.release?.();
  }
}

// ---------- Silero VAD v4 with Exact Sample Offsets ----------
export class SileroVad {
  static async create(ort, modelBytes, opts = {}) {
    const v = new SileroVad();
    v.ort = ort;
    v.session = await ort.InferenceSession.create(modelBytes, {
      executionProviders: ['wasm'],
    });
    v.threshold = opts.threshold ?? 0.48;
    v.minSilenceSamples = Math.round(((opts.minSilenceMs ?? 550) * SR) / 1000);
    v.minSpeechSamples = Math.round(((opts.minSpeechMs ?? 250) * SR) / 1000);
    v.padSamples = Math.round(((opts.speechPadMs ?? 200) * SR) / 1000);
    v.maxSpeechSamples = Math.round((opts.maxSpeechSec ?? 18) * SR);
    v.reset();
    return v;
  }

  reset() {
    this.h = new Float32Array(128);
    this.c = new Float32Array(128);
    this.pending = new Float32Array(0);
    this.history = [];
    this.speech = null;
    this.silence = 0;
    this.lastProb = 0;
    this.totalSamplesProcessed = 0;
    this.speechStartSample = 0;
  }

  async prob(win) {
    const T = this.ort.Tensor;
    const out = await this.session.run({
      x: new T('float32', win, [1, 512]),
      h: new T('float32', this.h, [2, 1, 64]),
      c: new T('float32', this.c, [2, 1, 64]),
    });
    this.h = out.new_h.data.slice();
    this.c = out.new_c.data.slice();
    const p = out.prob.data[0];
    for (const k in out) out[k].dispose?.();
    return p;
  }

  async accept(samples) {
    const segs = [];
    const buf = new Float32Array(this.pending.length + samples.length);
    buf.set(this.pending);
    buf.set(samples, this.pending.length);
    const keep = Math.ceil(this.padSamples / 512) + 1;

    let i = 0;
    for (; i + 512 <= buf.length; i += 512) {
      const win = buf.slice(i, i + 512);
      const winEndSample = this.totalSamplesProcessed + 512;
      const p = await this.prob(win);
      this.lastProb = p;

      if (!this.speech) {
        this.history.push(win);
        if (this.history.length > keep) this.history.shift();
        if (p >= this.threshold) {
          this.speech = this.history.slice();
          this.speechStartSample = Math.max(0, winEndSample - this.speech.length * 512);
          this.history = [];
          this.silence = 0;
        }
      } else {
        this.speech.push(win);
        if (p < this.threshold - 0.15) this.silence += 512;
        else this.silence = 0;

        const len = this.speech.length * 512;
        if (this.silence >= this.minSilenceSamples || len >= this.maxSpeechSamples) {
          const trim = Math.max(0, Math.floor((this.silence - this.padSamples) / 512));
          const wins = this.speech.slice(0, this.speech.length - trim);
          const speechSamples = wins.length * 512 - this.silence + trim * 512;
          if (speechSamples >= this.minSpeechSamples) {
            const joined = concatFloat32(wins);
            segs.push({
              samples: joined,
              startSec: this.speechStartSample / SR,
              endSec: (this.speechStartSample + joined.length) / SR,
            });
          }
          this.speech = null;
          this.silence = 0;
        }
      }
      this.totalSamplesProcessed = winEndSample;
    }

    this.pending = buf.slice(i);
    return segs;
  }

  flush() {
    let seg = null;
    if (this.speech && this.speech.length * 512 >= this.minSpeechSamples) {
      const joined = concatFloat32(this.speech);
      seg = {
        samples: joined,
        startSec: this.speechStartSample / SR,
        endSec: (this.speechStartSample + joined.length) / SR,
      };
    }
    this.speech = null;
    this.silence = 0;
    this.pending = new Float32Array(0);
    return seg;
  }

  currentBufferedSpeech() {
    if (!this.speech || this.speech.length * 512 < 8000) return null;
    return concatFloat32(this.speech);
  }

  get inSpeech() {
    return !!this.speech;
  }

  dispose() {
    this.session?.release?.();
  }
}

export function concatFloat32(arrs) {
  let n = 0;
  for (const a of arrs) n += a.length;
  const out = new Float32Array(n);
  let o = 0;
  for (const a of arrs) {
    out.set(a, o);
    o += a.length;
  }
  return out;
}

// ---------- Whisper Tiny ONNX Feature & Decoder ----------
function hertzToMelSlaney(freq) {
  const minLogHertz = 1000.0;
  const minLogMel = 15.0;
  const logStep = Math.log(6.4) / 27.0;
  if (freq >= minLogHertz) return minLogMel + Math.log(freq / minLogHertz) / logStep;
  return (3.0 * freq) / 200.0;
}

function melToHertzSlaney(mel) {
  const minLogHertz = 1000.0;
  const minLogMel = 15.0;
  const logStep = Math.log(6.4) / 27.0;
  if (mel >= minLogMel) return minLogHertz * Math.exp(logStep * (mel - minLogMel));
  return (200.0 * mel) / 3.0;
}

function buildWhisperTables() {
  const nFft = 400;
  const nBins = 201;
  const nMels = 80;
  const sr = 16000;
  const mMin = hertzToMelSlaney(0);
  const mMax = hertzToMelSlaney(8000);
  const melPts = new Float64Array(nMels + 2);
  for (let i = 0; i < nMels + 2; i++) {
    melPts[i] = melToHertzSlaney(mMin + (i / (nMels + 1)) * (mMax - mMin));
  }
  const fftFreqs = new Float64Array(nBins);
  for (let k = 0; k < nBins; k++) fftFreqs[k] = (k * sr) / nFft;
  const fb = new Float32Array(nMels * nBins);
  for (let m = 0; m < nMels; m++) {
    const f0 = melPts[m];
    const f1 = melPts[m + 1];
    const f2 = melPts[m + 2];
    const enorm = 2.0 / (f2 - f0);
    for (let k = 0; k < nBins; k++) {
      const f = fftFreqs[k];
      const up = (f - f0) / (f1 - f0);
      const down = (f2 - f) / (f2 - f1);
      fb[m * nBins + k] = Math.max(0, Math.min(up, down)) * enorm;
    }
  }
  const hann = new Float64Array(nFft);
  for (let i = 0; i < nFft; i++) hann[i] = 0.5 * (1 - Math.cos((2 * Math.PI * i) / nFft));
  const cosT = new Float64Array(nBins * nFft);
  const sinT = new Float64Array(nBins * nFft);
  for (let k = 0; k < nBins; k++) {
    for (let n = 0; n < nFft; n++) {
      const ang = (2 * Math.PI * k * n) / nFft;
      cosT[k * nFft + n] = Math.cos(ang);
      sinT[k * nFft + n] = Math.sin(ang);
    }
  }
  return { fb, hann, cosT, sinT };
}

function buildByteDecoder() {
  const bs = [];
  for (let i = 33; i <= 126; i++) bs.push(i);
  for (let i = 161; i <= 172; i++) bs.push(i);
  for (let i = 174; i <= 255; i++) bs.push(i);
  const cs = [...bs];
  let n = 0;
  for (let b = 0; b < 256; b++) {
    if (!bs.includes(b)) {
      bs.push(b);
      cs.push(256 + n);
      n++;
    }
  }
  const map = new Map();
  for (let i = 0; i < bs.length; i++) map.set(String.fromCharCode(cs[i]), bs[i]);
  return map;
}

export class WhisperTinyRecognizer {
  static async create(ort, { encoderBytes, decoderBytes, tokenizerJson }) {
    const r = new WhisperTinyRecognizer();
    r.ort = ort;
    r.tables = buildWhisperTables();
    r.byteMap = buildByteDecoder();
    const parsedTok = JSON.parse(tokenizerJson);
    r.idToToken = new Map();
    for (const [tokStr, tokId] of Object.entries(parsedTok.model.vocab)) {
      r.idToToken.set(tokId, tokStr);
    }
    r.encoder = await ort.InferenceSession.create(encoderBytes, {
      executionProviders: ['wasm'],
    });
    r.decoder = await ort.InferenceSession.create(decoderBytes, {
      executionProviders: ['wasm'],
    });
    return r;
  }

  computeLogMel(samples) {
    const { fb, hann, cosT, sinT } = this.tables;
    const nFft = 400;
    const hop = 160;
    const nBins = 201;
    const nMels = 80;
    const nbMaxFrames = 3000;
    const padded = new Float32Array(480000);
    padded.set(samples.subarray(0, Math.min(samples.length, 480000)));
    const pad = 200;
    const sig = new Float32Array(padded.length + 2 * pad);
    sig.set(padded, pad);
    for (let i = 0; i < pad; i++) {
      sig[pad - 1 - i] = padded[Math.min(i + 1, padded.length - 1)];
      sig[pad + padded.length + i] = padded[Math.max(0, padded.length - 2 - i)];
    }

    const logSpec = new Float32Array(nMels * nbMaxFrames);
    const frameWin = new Float64Array(nFft);
    const power = new Float64Array(nBins);
    let maxVal = -Infinity;
    const activeFrames = Math.min(nbMaxFrames, Math.ceil(samples.length / hop) + 2);
    let silenceLog = null;

    for (let t = 0; t < nbMaxFrames; t++) {
      if (t >= activeFrames && silenceLog) {
        for (let m = 0; m < nMels; m++) logSpec[m * nbMaxFrames + t] = silenceLog[m];
        continue;
      }
      const start = t * hop;
      for (let n = 0; n < nFft; n++) frameWin[n] = sig[start + n] * hann[n];
      for (let k = 0; k < nBins; k++) {
        let re = 0;
        let im = 0;
        const o = k * nFft;
        for (let n = 0; n < nFft; n++) {
          const v = frameWin[n];
          re += v * cosT[o + n];
          im -= v * sinT[o + n];
        }
        power[k] = re * re + im * im;
      }
      const col = new Float32Array(nMels);
      for (let m = 0; m < nMels; m++) {
        let sum = 0;
        const row = m * nBins;
        for (let k = 0; k < nBins; k++) sum += fb[row + k] * power[k];
        const lv = Math.log10(Math.max(sum, 1e-10));
        logSpec[m * nbMaxFrames + t] = lv;
        col[m] = lv;
        if (lv > maxVal) maxVal = lv;
      }
      if (t === activeFrames) silenceLog = col;
    }

    const clampMin = maxVal - 8.0;
    for (let i = 0; i < logSpec.length; i++) {
      let v = logSpec[i];
      if (v < clampMin) v = clampMin;
      logSpec[i] = (v + 4.0) / 4.0;
    }
    return logSpec;
  }

  decodeText(tokenIds) {
    const bytes = [];
    for (const id of tokenIds) {
      if (id >= 50257) continue;
      const s = this.idToToken.get(id);
      if (!s) continue;
      for (const ch of s) {
        const b = this.byteMap.get(ch);
        if (b !== undefined) bytes.push(b);
      }
    }
    return new TextDecoder().decode(new Uint8Array(bytes)).trim();
  }

  async detectLanguage(encHidden) {
    const past = {};
    for (let l = 0; l < 4; l++) {
      past[`past_key_values.${l}.decoder.key`] = new this.ort.Tensor('float32', new Float32Array(0), [1, 6, 0, 64]);
      past[`past_key_values.${l}.decoder.value`] = new this.ort.Tensor('float32', new Float32Array(0), [1, 6, 0, 64]);
      past[`past_key_values.${l}.encoder.key`] = new this.ort.Tensor('float32', new Float32Array(0), [1, 6, 0, 64]);
      past[`past_key_values.${l}.encoder.value`] = new this.ort.Tensor('float32', new Float32Array(0), [1, 6, 0, 64]);
    }
    const out = await this.decoder.run({
      input_ids: new this.ort.Tensor('int64', BigInt64Array.from([50258n]), [1, 1]),
      encoder_hidden_states: encHidden,
      ...past,
      use_cache_branch: new this.ort.Tensor('bool', [false], [1]),
    });
    const logits = out.logits.data;
    const vocabSize = out.logits.dims[2];
    const rowOffset = (out.logits.dims[1] - 1) * vocabSize;
    // Compare <|en|> (50259) vs <|bn|> (50302) directly when auto-routing studio languages
    const enLogit = logits[rowOffset + 50259];
    const bnLogit = logits[rowOffset + 50302];
    for (const k in out) out[k].dispose?.();
    return bnLogit > enLogit ? 'bn' : 'en';
  }

  async transcribe(audio, lang = 'en') {
    if (audio.length < 3200) return { text: '', confidence: undefined, detectedLang: lang };
    const mel = this.computeLogMel(audio);
    const encOut = await this.encoder.run({
      input_features: new this.ort.Tensor('float32', mel, [1, 80, 3000]),
    });
    const encHidden = encOut.last_hidden_state;

    let resolvedLang = lang;
    if (lang === 'auto') {
      resolvedLang = await this.detectLanguage(encHidden);
    }

    const langTok = resolvedLang === 'bn' ? 50302 : 50259;
    const promptTokens = [50258, langTok, 50359, 50363]; // sot, lang, transcribe, notimestamps

    let past = {};
    for (let l = 0; l < 4; l++) {
      past[`past_key_values.${l}.decoder.key`] = new this.ort.Tensor('float32', new Float32Array(0), [1, 6, 0, 64]);
      past[`past_key_values.${l}.decoder.value`] = new this.ort.Tensor('float32', new Float32Array(0), [1, 6, 0, 64]);
      past[`past_key_values.${l}.encoder.key`] = new this.ort.Tensor('float32', new Float32Array(0), [1, 6, 0, 64]);
      past[`past_key_values.${l}.encoder.value`] = new this.ort.Tensor('float32', new Float32Array(0), [1, 6, 0, 64]);
    }

    const emitted = [];
    const tokenProbs = [];
    const maxTokens = 96;

    for (let step = 0; step < maxTokens; step++) {
      const inp = step === 0 ? promptTokens : [emitted[emitted.length - 1]];
      const out = await this.decoder.run({
        input_ids: new this.ort.Tensor('int64', BigInt64Array.from(inp.map(BigInt)), [1, inp.length]),
        encoder_hidden_states: encHidden,
        ...past,
        use_cache_branch: new this.ort.Tensor('bool', [step > 0], [1]),
      });

      const logits = out.logits.data;
      const vocabSize = out.logits.dims[2];
      const rowOffset = (out.logits.dims[1] - 1) * vocabSize;
      let best = 0;
      let bv = -Infinity;
      for (let v = 0; v < vocabSize; v++) {
        // Suppress blank/space-only first token (220) per Whisper generation_config
        if (step === 0 && v === 220) continue;
        if (logits[rowOffset + v] > bv) {
          bv = logits[rowOffset + v];
          best = v;
        }
      }

      if (best === 50257) {
        for (const k in out) out[k].dispose?.();
        break;
      }

      if (best < 50257) {
        tokenProbs.push(softmaxProbAt(logits, rowOffset, vocabSize, best));
      }

      emitted.push(best);

      for (let l = 0; l < 4; l++) {
        past[`past_key_values.${l}.decoder.key`] = out[`present.${l}.decoder.key`];
        past[`past_key_values.${l}.decoder.value`] = out[`present.${l}.decoder.value`];
        if (step === 0) {
          past[`past_key_values.${l}.encoder.key`] = out[`present.${l}.encoder.key`];
          past[`past_key_values.${l}.encoder.value`] = out[`present.${l}.encoder.value`];
        }
      }

      // Guard against decoder repetition loops
      if (
        emitted.length >= 6 &&
        emitted[emitted.length - 1] === emitted[emitted.length - 2] &&
        emitted[emitted.length - 2] === emitted[emitted.length - 3] &&
        emitted[emitted.length - 3] === emitted[emitted.length - 4]
      ) {
        break;
      }
    }

    encOut.last_hidden_state?.dispose?.();

    const text = this.decodeText(emitted);
    const confidence =
      tokenProbs.length > 0
        ? tokenProbs.reduce((a, b) => a + b, 0) / tokenProbs.length
        : undefined;

    return { text, confidence, detectedLang: resolvedLang };
  }

  dispose() {
    this.encoder?.release?.();
    this.decoder?.release?.();
  }
}
