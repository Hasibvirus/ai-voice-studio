import * as ort from '../ort/ort.all.min.mjs';

let session = null;
let activeProvider = 'wasm';
let chain = Promise.resolve();

self.onmessage = (e) => {
  const m = e.data;
  chain = chain.then(async () => {
    try {
      if (m.type === 'init') {
        ort.env.wasm.numThreads = m.threads || 1;
        ort.env.wasm.wasmPaths = new URL('../ort/', self.location.href).href;

        const preferWebGpu = Boolean(m.preferWebGpu);
        const modelBytes = new Uint8Array(m.model);

        if (preferWebGpu && typeof navigator !== 'undefined' && 'gpu' in navigator) {
          try {
            const adapter = await navigator.gpu.requestAdapter();
            if (adapter) {
              session = await ort.InferenceSession.create(modelBytes, {
                executionProviders: ['webgpu', 'wasm'],
                graphOptimizationLevel: 'disabled',
              });
              activeProvider = 'webgpu';
              self.postMessage({ type: 'ready', provider: activeProvider });
              return;
            }
          } catch {
            // Fall back cleanly to WASM CPU execution provider
          }
        }

        session = await ort.InferenceSession.create(modelBytes, {
          executionProviders: ['wasm'],
          graphOptimizationLevel: 'disabled',
        });
        activeProvider = 'wasm';
        self.postMessage({ type: 'ready', provider: activeProvider });
      } else if (m.type === 'run') {
        const f = m.f;
        const T = (data, type, dims) => new ort.Tensor(type, data, dims);
        const out = await session.run({
          ids: T(f.ids, 'int64', [1, f.Nd]),
          aln: T(f.aln, 'float32', [1, f.Nd, f.T]),
          f0: T(f.f0, 'float32', [1, 2 * f.T]),
          en: T(f.en, 'float32', [1, 2 * f.T]),
          style: T(f.style, 'float32', [1, 128]),
        });
        const audio = Float32Array.from(out.audio.data);
        self.postMessage({ type: 'audio', id: m.id, audio }, [audio.buffer]);
      }
    } catch (err) {
      self.postMessage({
        type: 'error',
        id: m.id,
        message: String((err && err.message) || err),
      });
    }
  });
};
