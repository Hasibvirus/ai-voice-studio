import { VERIFIED_MODELS } from '@/shared/models';
import type { ModelArtifact, ModelDownloadProgress, ModelManifest } from '@/shared/schemas';
import {
  deleteModelProgressRecord,
  getModelProgressRecord,
  MODEL_CACHE_NAME,
  saveModelProgressRecord,
} from './storageService';

export const CACHE_URL_PREFIX = 'https://local.aivoicestudio.cache/models/';

// Pyodide core files cached alongside Mithi v1 Edge so offline text normalization works with zero internet
const PYODIDE_OFFLINE_ASSETS = [
  'https://cdn.jsdelivr.net/pyodide/v0.26.4/full/pyodide.mjs',
  'https://cdn.jsdelivr.net/pyodide/v0.26.4/full/pyodide.asm.js',
  'https://cdn.jsdelivr.net/pyodide/v0.26.4/full/pyodide.asm.wasm',
  'https://cdn.jsdelivr.net/pyodide/v0.26.4/full/python_stdlib.zip',
  'https://cdn.jsdelivr.net/pyodide/v0.26.4/full/pyodide-lock.json',
  'https://cdn.jsdelivr.net/pyodide/v0.26.4/full/regex-2024.4.16-cp312-cp312-pyodide_2024_0_wasm32.whl',
];

const activeAbortControllers = new Map<string, AbortController>();

export function cacheUrlForArtifact(cacheKey: string): string {
  return `${CACHE_URL_PREFIX}${cacheKey}`;
}

async function computeSha256Hex(buffer: ArrayBuffer): Promise<string> {
  const hashBuffer = await crypto.subtle.digest('SHA-256', buffer);
  const hashArray = Array.from(new Uint8Array(hashBuffer));
  return hashArray.map((b) => b.toString(16).padStart(2, '0')).join('');
}

async function decompressGzip(buffer: ArrayBuffer): Promise<Uint8Array> {
  const stream = new Blob([buffer]).stream().pipeThrough(new DecompressionStream('gzip'));
  const decompressed = await new Response(stream).arrayBuffer();
  return new Uint8Array(decompressed);
}

async function warmOrtRuntimeCaches(signal?: AbortSignal): Promise<void> {
  if (typeof caches === 'undefined') return;
  try {
    const ortCache = await caches.open('ort-wasm-runtime-v1');
    const base = import.meta.env.BASE_URL || '/';
    const root = new URL(base.endsWith('/') ? base : `${base}/`, window.location.origin).href;
    for (const wasmRel of [
      'ort/ort-wasm-simd-threaded.wasm',
      'ort/ort-wasm-simd-threaded.jsep.wasm',
    ]) {
      if (signal?.aborted) break;
      const ortUrl = new URL(wasmRel, root).href;
      if (!(await ortCache.match(ortUrl))) {
        const res = await fetch(ortUrl, { signal });
        if (res.ok) await ortCache.put(ortUrl, res);
      }
    }
  } catch {
    // Non-fatal
  }
}

async function assembleMultipartArtifact(
  cache: Cache,
  manifest: ModelManifest
): Promise<void> {
  if (!manifest.assembledCacheKey || !manifest.assembleArtifactIds?.length) return;
  const partBuffers: Uint8Array[] = [];
  let totalLen = 0;

  for (const partId of manifest.assembleArtifactIds) {
    const art = manifest.artifacts.find((a) => a.id === partId);
    if (!art) throw new Error(`Missing manifest part ${partId}`);
    const res = await cache.match(cacheUrlForArtifact(art.cacheKey));
    if (!res) throw new Error(`Missing cached part ${partId}`);
    const bytes = new Uint8Array(await res.arrayBuffer());
    partBuffers.push(bytes);
    totalLen += bytes.byteLength;
  }

  const merged = new Uint8Array(totalLen);
  let offset = 0;
  for (const buf of partBuffers) {
    merged.set(buf, offset);
    offset += buf.byteLength;
  }

  await cache.put(
    cacheUrlForArtifact(manifest.assembledCacheKey),
    new Response(merged.buffer, {
      headers: {
        'content-length': String(merged.byteLength),
        'content-type': 'application/octet-stream',
      },
    })
  );
}

export async function loadInitialModelStatuses(): Promise<Record<string, ModelDownloadProgress>> {
  const result: Record<string, ModelDownloadProgress> = {};
  for (const model of VERIFIED_MODELS) {
    const saved = await getModelProgressRecord(model.id);
    if (saved) {
      if (saved.state === 'downloading' || saved.state === 'verifying') {
        saved.state = 'paused';
      }
      result[model.id] = saved;
    } else {
      result[model.id] = {
        modelId: model.id,
        state: 'not_downloaded',
        downloadedBytes: 0,
        totalBytes: model.totalSizeBytes,
        currentArtifact: null,
        completedArtifactIds: [],
        verifiedChecksums: false,
        updatedAt: Date.now(),
      };
    }
  }
  return result;
}

export async function verifyModelCachedFiles(model: ModelManifest): Promise<{
  complete: boolean;
  missingIds: string[];
  runtimeAssetsMissing: number;
}> {
  if (typeof caches === 'undefined') {
    return {
      complete: false,
      missingIds: model.artifacts.map((a) => a.id),
      runtimeAssetsMissing: model.id === 'mithi-v1-edge' ? PYODIDE_OFFLINE_ASSETS.length + 2 : 2,
    };
  }
  const cache = await caches.open(MODEL_CACHE_NAME);
  const missingIds: string[] = [];
  for (const artifact of model.artifacts) {
    const match = await cache.match(cacheUrlForArtifact(artifact.cacheKey));
    if (!match) {
      missingIds.push(artifact.id);
      continue;
    }
    const buf = await match.clone().arrayBuffer();
    if (buf.byteLength === 0) {
      missingIds.push(artifact.id);
      continue;
    }
    if (!artifact.gzipCompressed && artifact.sha256) {
      const digest = await computeSha256Hex(buf);
      if (digest.toLowerCase() !== artifact.sha256.toLowerCase()) {
        missingIds.push(artifact.id);
      }
    }
  }

  if (missingIds.length === 0 && model.assembledCacheKey) {
    const assembledMatch = await cache.match(cacheUrlForArtifact(model.assembledCacheKey));
    if (!assembledMatch) {
      await assembleMultipartArtifact(cache, model);
    }
  }

  let runtimeAssetsMissing = 0;
  if (model.id === 'mithi-v1-edge') {
    const pyCache = await caches.open('pyodide-runtime-v1');
    for (const pyUrl of PYODIDE_OFFLINE_ASSETS) {
      if (!(await pyCache.match(pyUrl))) runtimeAssetsMissing++;
    }
  }
  if (model.browserRunnable) {
    const ortCache = await caches.open('ort-wasm-runtime-v1');
    const base = import.meta.env.BASE_URL || '/';
    const root = new URL(base.endsWith('/') ? base : `${base}/`, window.location.origin).href;
    for (const wasmRel of [
      'ort/ort-wasm-simd-threaded.wasm',
      'ort/ort-wasm-simd-threaded.jsep.wasm',
    ]) {
      const ortUrl = new URL(wasmRel, root).href;
      if (!(await ortCache.match(ortUrl))) runtimeAssetsMissing++;
    }
  }

  return {
    complete: missingIds.length === 0,
    missingIds,
    runtimeAssetsMissing,
  };
}

export async function startOrResumeModelDownload(
  model: ModelManifest,
  options: {
    isOfflineMode: boolean;
    onProgress: (progress: ModelDownloadProgress) => void;
  }
): Promise<ModelDownloadProgress> {
  if (options.isOfflineMode) {
    throw new Error('OFFLINE_MODE_ACTIVE');
  }
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    throw new Error('NETWORK_UNAVAILABLE');
  }

  if (typeof navigator !== 'undefined' && navigator.storage?.estimate) {
    const est = await navigator.storage.estimate();
    const available = (est.quota ?? Infinity) - (est.usage ?? 0);
    if (available < model.storageRequiredBytes) {
      throw new Error('INSUFFICIENT_STORAGE');
    }
  }

  const existing = await getModelProgressRecord(model.id);
  const completedSet = new Set<string>(existing?.completedArtifactIds ?? []);
  const cache = await caches.open(MODEL_CACHE_NAME);

  for (const id of Array.from(completedSet)) {
    const art = model.artifacts.find((a) => a.id === id);
    if (!art || !(await cache.match(cacheUrlForArtifact(art.cacheKey)))) {
      completedSet.delete(id);
    }
  }

  let completedBytesBase = model.artifacts
    .filter((a) => completedSet.has(a.id))
    .reduce((sum, a) => sum + a.sizeBytes, 0);

  const controller = new AbortController();
  activeAbortControllers.set(model.id, controller);

  let progress: ModelDownloadProgress = {
    modelId: model.id,
    state: 'downloading',
    downloadedBytes: completedBytesBase,
    totalBytes: model.totalSizeBytes,
    currentArtifact: null,
    completedArtifactIds: Array.from(completedSet),
    verifiedChecksums: false,
    updatedAt: Date.now(),
  };
  await saveModelProgressRecord(progress);
  options.onProgress(progress);

  try {
    for (const artifact of model.artifacts) {
      if (completedSet.has(artifact.id)) {
        continue;
      }

      progress = {
        ...progress,
        state: 'downloading',
        currentArtifact: artifact.id,
        updatedAt: Date.now(),
      };
      options.onProgress(progress);

      const response = await fetch(artifact.url, { signal: controller.signal });
      if (!response.ok) {
        throw new Error(`HTTP ${response.status} downloading ${artifact.path}`);
      }

      const contentLength = Number(response.headers.get('content-length')) || artifact.sizeBytes;
      let rawBuffer: ArrayBuffer;

      if (response.body) {
        const reader = response.body.getReader();
        const chunks: Uint8Array[] = [];
        let received = 0;

        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          if (value) {
            chunks.push(value);
            received += value.byteLength;
            progress = {
              ...progress,
              downloadedBytes: Math.min(model.totalSizeBytes, completedBytesBase + received),
              updatedAt: Date.now(),
            };
            options.onProgress(progress);
          }
        }

        const merged = new Uint8Array(received);
        let offset = 0;
        for (const chunk of chunks) {
          merged.set(chunk, offset);
          offset += chunk.byteLength;
        }
        rawBuffer = merged.buffer;
      } else {
        rawBuffer = await response.arrayBuffer();
      }

      progress = {
        ...progress,
        state: 'verifying',
        currentArtifact: artifact.id,
        updatedAt: Date.now(),
      };
      options.onProgress(progress);

      if (artifact.sha256) {
        const digestHex = await computeSha256Hex(rawBuffer);
        if (digestHex.toLowerCase() !== artifact.sha256.toLowerCase()) {
          throw new Error(
            `Checksum mismatch for ${artifact.id}: expected ${artifact.sha256.slice(0, 12)}, got ${digestHex.slice(0, 12)}`
          );
        }
      }

      const payloadToCache = artifact.gzipCompressed
        ? await decompressGzip(rawBuffer)
        : new Uint8Array(rawBuffer);

      await cache.put(
        cacheUrlForArtifact(artifact.cacheKey),
        new Response(payloadToCache.buffer as ArrayBuffer, {
          headers: {
            'content-length': String(payloadToCache.byteLength),
            'content-type': artifact.path.endsWith('.json')
              ? 'application/json'
              : artifact.path.endsWith('.js')
              ? 'application/javascript'
              : artifact.path.endsWith('.txt')
              ? 'text/plain; charset=utf-8'
              : 'application/octet-stream',
          },
        })
      );

      completedSet.add(artifact.id);
      completedBytesBase += Math.max(artifact.sizeBytes, contentLength);
      progress = {
        ...progress,
        state: 'downloading',
        downloadedBytes: Math.min(model.totalSizeBytes, completedBytesBase),
        completedArtifactIds: Array.from(completedSet),
        updatedAt: Date.now(),
      };
      await saveModelProgressRecord(progress);
      options.onProgress(progress);
    }

    // Assemble multi-part ONNX files (e.g. Bangla-ASR model.int8.onnx.part00..part07)
    if (model.assembledCacheKey && model.assembleArtifactIds?.length) {
      progress = {
        ...progress,
        state: 'verifying',
        currentArtifact: model.assembledCacheKey,
        updatedAt: Date.now(),
      };
      options.onProgress(progress);
      await assembleMultipartArtifact(cache, model);
    }

    if (model.id === 'mithi-v1-edge') {
      const pyCache = await caches.open('pyodide-runtime-v1');
      for (const pyUrl of PYODIDE_OFFLINE_ASSETS) {
        if (controller.signal.aborted) break;
        const hit = await pyCache.match(pyUrl);
        if (!hit) {
          try {
            const res = await fetch(pyUrl, { signal: controller.signal });
            if (res.ok) {
              await pyCache.put(pyUrl, res);
            }
          } catch {
            // Non-fatal
          }
        }
      }
    }

    if (model.browserRunnable) {
      await warmOrtRuntimeCaches(controller.signal);
    }

    const doneProgress: ModelDownloadProgress = {
      modelId: model.id,
      state: 'downloaded',
      downloadedBytes: model.totalSizeBytes,
      totalBytes: model.totalSizeBytes,
      currentArtifact: null,
      completedArtifactIds: model.artifacts.map((a) => a.id),
      verifiedChecksums: true,
      updatedAt: Date.now(),
    };
    await saveModelProgressRecord(doneProgress);
    options.onProgress(doneProgress);
    return doneProgress;
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      const current = (await getModelProgressRecord(model.id)) ?? progress;
      const pausedState: ModelDownloadProgress = {
        ...current,
        state: current.state === 'not_downloaded' ? 'not_downloaded' : 'paused',
        currentArtifact: null,
        updatedAt: Date.now(),
      };
      await saveModelProgressRecord(pausedState);
      options.onProgress(pausedState);
      return pausedState;
    }

    const errorMessage = err instanceof Error ? err.message : String(err);
    const errorProgress: ModelDownloadProgress = {
      ...progress,
      state: 'error',
      currentArtifact: null,
      errorMessage,
      updatedAt: Date.now(),
    };
    await saveModelProgressRecord(errorProgress);
    options.onProgress(errorProgress);
    throw err;
  } finally {
    activeAbortControllers.delete(model.id);
  }
}

export async function pauseModelDownload(modelId: string): Promise<void> {
  const controller = activeAbortControllers.get(modelId);
  if (controller) {
    controller.abort();
  }
}

export async function cancelAndDeleteModel(model: ModelManifest): Promise<ModelDownloadProgress> {
  const controller = activeAbortControllers.get(model.id);
  if (controller) {
    controller.abort();
    activeAbortControllers.delete(model.id);
  }
  if (typeof caches !== 'undefined') {
    const cache = await caches.open(MODEL_CACHE_NAME);
    for (const artifact of model.artifacts) {
      await cache.delete(cacheUrlForArtifact(artifact.cacheKey));
    }
    if (model.assembledCacheKey) {
      await cache.delete(cacheUrlForArtifact(model.assembledCacheKey));
    }
  }
  await deleteModelProgressRecord(model.id);
  return {
    modelId: model.id,
    state: 'not_downloaded',
    downloadedBytes: 0,
    totalBytes: model.totalSizeBytes,
    currentArtifact: null,
    completedArtifactIds: [],
    verifiedChecksums: false,
    updatedAt: Date.now(),
  };
}

export async function getCachedArtifactBytes(artifact: ModelArtifact): Promise<Uint8Array | null> {
  if (typeof caches === 'undefined') return null;
  const cache = await caches.open(MODEL_CACHE_NAME);
  const res = await cache.match(cacheUrlForArtifact(artifact.cacheKey));
  if (!res) return null;
  return new Uint8Array(await res.arrayBuffer());
}

export async function getCachedBytesByKey(cacheKey: string): Promise<Uint8Array | null> {
  if (typeof caches === 'undefined') return null;
  const cache = await caches.open(MODEL_CACHE_NAME);
  const res = await cache.match(cacheUrlForArtifact(cacheKey));
  if (!res) return null;
  return new Uint8Array(await res.arrayBuffer());
}
