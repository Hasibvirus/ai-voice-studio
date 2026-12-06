import * as ort from '../ort/ort.wasm.min.mjs';
import { MithiEngine } from './mithi-engine.mjs';
import { EspeakG2P } from './espeak-g2p.mjs';

const MODEL_CACHE_NAME = 'ai-voice-studio-models-v1';
const CACHE_URL_PREFIX = 'https://local.aivoicestudio.cache/models/';
const PYODIDE_BASE = 'https://cdn.jsdelivr.net/pyodide/v0.26.4/full/';

let engine = null;
let py = null;
let proc = null;
let enLoaded = false;
let decWorker = null;
let activeAbortId = 0;
let chain = Promise.resolve();

const post = (msg, transfer = []) => self.postMessage(msg, transfer);

async function readCachedBytes(cacheKey) {
  const cache = await caches.open(MODEL_CACHE_NAME);
  const hit = await cache.match(CACHE_URL_PREFIX + cacheKey);
  if (!hit) {
    throw new Error(`MODEL_ARTIFACT_MISSING:${cacheKey}`);
  }
  return new Uint8Array(await hit.arrayBuffer());
}

async function readCachedJson(cacheKey) {
  const bytes = await readCachedBytes(cacheKey);
  return JSON.parse(new TextDecoder().decode(bytes));
}

async function loadEnglishGoldDict() {
  if (enLoaded) return;
  const zipBytes = await readCachedBytes('mithi-v1-edge/vendor/mithi_en.zip');
  py.unpackArchive(zipBytes, 'zip', { extractDir: '/py' });
  enLoaded = true;
}

async function processFrontend(text, lang, limit) {
  for (let attempt = 0; ; attempt++) {
    try {
      return JSON.parse(proc(text, lang, limit));
    } catch (err) {
      if (!enLoaded && attempt === 0 && String(err).includes('_gold.json')) {
        await loadEnglishGoldDict();
        continue;
      }
      throw err;
    }
  }
}

async function initEngine({ threads, preferWebGpu }) {
  const t0 = performance.now();
  post({ type: 'initProgress', stage: 'reading_cache', progress: 0.1 });

  const decThreads = self.crossOriginIsolated
    ? Math.max(1, Math.min(threads || 4, 8) - 1)
    : 1;

  ort.env.wasm.numThreads = 1;
  ort.env.wasm.wasmPaths = new URL('../ort/', self.location.href).href;

  // Load verified cached model artifacts from CacheStorage (zero network needed)
  const [
    mithiJson,
    depthJson,
    voicesJson,
    depthBin,
    spieceModel,
    old2newNpy,
    bertBytes,
    readerBytes,
    writerMemBytes,
    writerKvBytes,
    decoderBytes,
    espeakJsBytes,
    espeakDataBytes,
    mithiPyZip,
  ] = await Promise.all([
    readCachedJson('mithi-v1-edge/onnx/mithi.json'),
    readCachedJson('mithi-v1-edge/onnx/depth.json'),
    readCachedJson('mithi-v1-edge/onnx/voices.json'),
    readCachedBytes('mithi-v1-edge/onnx/depth.bin'),
    readCachedBytes('mithi-v1-edge/onnx/spiece.model'),
    readCachedBytes('mithi-v1-edge/onnx/old2new.npy'),
    readCachedBytes('mithi-v1-edge/onnx/bert.onnx'),
    readCachedBytes('mithi-v1-edge/onnx/reader.onnx'),
    readCachedBytes('mithi-v1-edge/onnx/writer_mem.onnx'),
    readCachedBytes('mithi-v1-edge/onnx/writer_kv.onnx'),
    readCachedBytes('mithi-v1-edge/onnx/decoder.onnx'),
    readCachedBytes('mithi-v1-edge/vendor/espeak-ng.js'),
    readCachedBytes('mithi-v1-edge/vendor/espeak-ng.data'),
    readCachedBytes('mithi-v1-edge/vendor/mithi_py.zip'),
  ]);

  post({ type: 'initProgress', stage: 'loading_onnx', progress: 0.45 });

  // Initialize decoder worker (attempts WebGPU if requested, falls back cleanly to WASM)
  const decoderRunner = await (async () => {
    const w = new Worker('./mithi-decoder-worker.mjs', { type: 'module' });
    const waiting = new Map();
    let seq = 0;
    let readyResolve;
    let readyReject;
    const up = new Promise((res, rej) => {
      readyResolve = res;
      readyReject = rej;
    });

    w.onmessage = (ev) => {
      const m = ev.data;
      if (m.type === 'ready') {
        readyResolve(m.provider || 'wasm');
        return;
      }
      const pending = waiting.get(m.id);
      if (!pending) {
        if (m.type === 'error' && m.id === undefined) {
          readyReject(new Error(m.message));
        }
        return;
      }
      waiting.delete(m.id);
      if (m.type === 'audio') {
        pending.resolve(m.audio);
      } else {
        pending.reject(new Error(m.message));
      }
    };

    const bufCopy = decoderBytes.buffer.slice(0);
    w.postMessage(
      { type: 'init', model: bufCopy, threads: decThreads, preferWebGpu },
      [bufCopy]
    );

    const provider = await up;
    return {
      provider,
      run: (f) =>
        new Promise((resolve, reject) => {
          const id = ++seq;
          waiting.set(id, { resolve, reject });
          w.postMessage({ type: 'run', id, f }, [
            f.aln.buffer,
            f.f0.buffer,
            f.en.buffer,
          ]);
        }),
    };
  })();

  decWorker = decoderRunner;

  const sessionOptions = {
    executionProviders: ['wasm'],
    graphOptimizationLevel: 'disabled',
  };

  const sessions = {};
  const [bertSess, readerSess, writerMemSess, writerKvSess] = await Promise.all([
    ort.InferenceSession.create(bertBytes, sessionOptions),
    ort.InferenceSession.create(readerBytes, sessionOptions),
    ort.InferenceSession.create(writerMemBytes, sessionOptions),
    ort.InferenceSession.create(writerKvBytes, sessionOptions),
  ]);
  sessions.bert = bertSess;
  sessions.reader = readerSess;
  sessions.writer_mem = writerMemSess;
  sessions.writer_kv = writerKvSess;

  const files = {
    sessions,
    'mithi.json': mithiJson,
    'depth.json': depthJson,
    'voices.json': voicesJson,
    'depth.bin': depthBin,
    'spiece.model': spieceModel,
    'old2new.npy': old2newNpy,
  };

  post({ type: 'initProgress', stage: 'loading_frontend', progress: 0.75 });

  // Load espeak-ng via Blob URL with preloaded in-memory data (works 100% offline)
  const espeakBlobUrl = URL.createObjectURL(
    new Blob([espeakJsBytes], { type: 'application/javascript' })
  );
  let createEspeak;
  try {
    const mod = await import(espeakBlobUrl);
    createEspeak = mod.default;
  } finally {
    URL.revokeObjectURL(espeakBlobUrl);
  }

  const pyodideMod = await import(PYODIDE_BASE + 'pyodide.mjs');
  const [espeakModule, pyInstance] = await Promise.all([
    createEspeak({
      getPreloadedPackage: () => espeakDataBytes.buffer.slice(0),
    }),
    pyodideMod.loadPyodide({
      indexURL: PYODIDE_BASE,
      packages: ['regex'],
    }),
  ]);

  py = pyInstance;
  const g2p = new EspeakG2P(espeakModule);
  py.registerJsModule('mithi_js', {
    phonemize: (t, v) => g2p.phonemize(t, v),
  });
  py.unpackArchive(mithiPyZip, 'zip', { extractDir: '/py' });
  py.FS.mkdirTree('/model/indic_encoder');
  py.FS.writeFile('/model/indic_encoder/spiece.model', spieceModel);
  py.FS.writeFile('/model/indic_encoder/old2new.npy', old2newNpy);
  py.runPython(
    'import sys; sys.path.insert(0, "/py")\nimport logging; logging.disable(logging.CRITICAL)\nimport mithi_tts.web as W; W.init("/model/indic_encoder")'
  );
  proc = py.globals.get('W').process;

  engine = new MithiEngine(ort, files, { decoder: decoderRunner.run });
  await engine.init();

  post({
    type: 'ready',
    executionProvider: decoderRunner.provider,
    sampleRate: mithiJson.sample_rate || 24000,
    loadSeconds: (performance.now() - t0) / 1000,
    voices: mithiJson.voices,
  });
}

async function synthesizeSegment({ id, text, lang, voice, speed, pitchShift }) {
  if (!engine || !proc) {
    throw new Error('ENGINE_NOT_INITIALIZED');
  }
  const hasBengaliScript = /[\u0980-\u09FF]/.test(text);
  const normalizedLang = hasBengaliScript ? 'bn' : lang === 'en' ? 'en' : 'bn';
  if (normalizedLang === 'en' || /[A-Za-z]/.test(text)) {
    await loadEnglishGoldDict();
  }

  const maxPhonemes = engine.meta?.inference?.max_phonemes_per_piece || 400;
  const rawPieces = await processFrontend(text, normalizedLang, maxPhonemes);
  const pieces = Array.isArray(rawPieces)
    ? rawPieces.filter(
        (p) => Boolean(p && p.ps && p.ps.trim() && Array.isArray(p.ids) && p.ids.length > 2)
      )
    : [];
  if (pieces.length === 0) {
    throw new Error('EMPTY_PHONEME_PIECES');
  }

  const audioParts = [];
  let totalSamples = 0;

  for (let i = 0; i < pieces.length; i++) {
    if (activeAbortId === id) {
      post({ type: 'cancelled', id });
      return;
    }
    const pieceResult = await engine.synthPiece(pieces[i], normalizedLang, voice, {
      speed: speed ?? 1.0,
      pitch_shift: pitchShift ?? 0.6,
    });
    const pcm =
      pieceResult.audio instanceof Float32Array
        ? pieceResult.audio
        : Float32Array.from(pieceResult.audio);
    audioParts.push(pcm);
    totalSamples += pcm.length;
  }

  const merged = new Float32Array(totalSamples);
  let offset = 0;
  for (const part of audioParts) {
    merged.set(part, offset);
    offset += part.length;
  }

  post(
    {
      type: 'segmentResult',
      id,
      audio: merged,
      sampleRate: 24000,
      durationSeconds: merged.length / 24000,
    },
    [merged.buffer]
  );
}

self.onmessage = (e) => {
  const m = e.data;
  if (m.type === 'abort') {
    activeAbortId = m.id || -1;
    return;
  }
  chain = chain.then(async () => {
    try {
      if (m.type === 'init') {
        await initEngine({
          threads: m.threads,
          preferWebGpu: m.preferWebGpu,
        });
      } else if (m.type === 'synthSegment') {
        if (activeAbortId === m.id) {
          post({ type: 'cancelled', id: m.id });
          return;
        }
        await synthesizeSegment(m);
      }
    } catch (err) {
      post({
        type: 'error',
        id: m.id,
        message: String((err && err.message) || err),
      });
    }
  });
};
