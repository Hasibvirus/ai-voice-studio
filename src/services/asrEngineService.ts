import type { AsrLanguageMode, TranscriptSegment } from '@/shared/schemas';

export type AsrInitStatus = 'unloaded' | 'loading' | 'ready' | 'error';

export interface AsrWorkerEvents {
  onStage?: (stage: string) => void;
  onProgress?: (phase: 'vad' | 'asr', progress: number) => void;
  onSegment?: (segment: TranscriptSegment) => void;
  onMicPartial?: (text: string) => void;
  onMicFinal?: (segment: TranscriptSegment) => void;
  onVadState?: (speaking: boolean, prob: number) => void;
}

class AsrEngineService {
  private worker: Worker | null = null;
  private status: AsrInitStatus = 'unloaded';
  private loadedModels = new Set<string>();
  private reqId = 0;
  private pending = new Map<number, { resolve: (val: any) => void; reject: (err: Error) => void }>();
  private activeEvents: AsrWorkerEvents = {};

  private ensureWorker(): Worker {
    if (this.worker) return this.worker;
    const base = import.meta.env.BASE_URL || '/';
    const root = new URL(base.endsWith('/') ? base : `${base}/`, window.location.origin).href;
    const workerUrl = new URL('asr/asr-worker.mjs', root).href;
    this.worker = new Worker(workerUrl, { type: 'module' });
    this.worker.onmessage = (e) => {
      const d = e.data;
      if (!d) return;
      if (d.type === 'stage') {
        this.activeEvents.onStage?.(d.stage);
      } else if (d.type === 'fileProgress') {
        this.activeEvents.onProgress?.(d.phase, d.progress);
      } else if (d.type === 'segment') {
        this.activeEvents.onSegment?.(d.segment);
      } else if (d.type === 'micPartial') {
        this.activeEvents.onMicPartial?.(d.text);
      } else if (d.type === 'micFinal') {
        this.activeEvents.onMicFinal?.(d.segment);
      } else if (d.type === 'vadState') {
        this.activeEvents.onVadState?.(d.speaking, d.prob);
      } else if (d.id && this.pending.has(d.id)) {
        const entry = this.pending.get(d.id)!;
        this.pending.delete(d.id);
        if (d.type === 'error') {
          entry.reject(new Error(d.message));
        } else {
          entry.resolve(d);
        }
      }
    };
    this.worker.onerror = (err) => {
      this.status = 'error';
      for (const [, p] of this.pending) {
        p.reject(new Error(err.message || 'ASR Web Worker error'));
      }
      this.pending.clear();
    };
    return this.worker;
  }

  private callWorker<T>(payload: Record<string, any>, transfer: Transferable[] = []): Promise<T> {
    const worker = this.ensureWorker();
    const id = ++this.reqId;
    return new Promise<T>((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      worker.postMessage({ ...payload, id }, transfer);
    });
  }

  async ensureInitialized(options: {
    loadBangla: boolean;
    loadWhisper: boolean;
    onStage?: (stage: string) => void;
  }): Promise<string[]> {
    const needBangla = options.loadBangla && !this.loadedModels.has('bangla-asr-conformer');
    const needWhisper = options.loadWhisper && !this.loadedModels.has('whisper-tiny-onnx');

    if (!needBangla && !needWhisper && this.status === 'ready') {
      return Array.from(this.loadedModels);
    }

    this.status = 'loading';
    this.activeEvents.onStage = options.onStage;
    const threads = typeof crossOriginIsolated !== 'undefined' && crossOriginIsolated
      ? Math.min(4, navigator.hardwareConcurrency || 2)
      : 1;

    try {
      const res = await this.callWorker<{ loadedModels: string[] }>({
        type: 'init',
        threads,
        loadBangla: options.loadBangla,
        loadWhisper: options.loadWhisper,
      });
      res.loadedModels.forEach((m) => this.loadedModels.add(m));
      this.status = this.loadedModels.size > 0 ? 'ready' : 'error';
      return Array.from(this.loadedModels);
    } catch (err) {
      this.status = 'error';
      throw err;
    }
  }

  async transcribeFilePcm(options: {
    samples16k: Float32Array;
    languageMode: AsrLanguageMode;
    applyNoiseFilter: boolean;
    events?: AsrWorkerEvents;
  }): Promise<{ segments: TranscriptSegment[]; durationSeconds: number }> {
    this.activeEvents = options.events || {};
    const copy = new Float32Array(options.samples16k);
    const res = await this.callWorker<{
      type: string;
      segments?: TranscriptSegment[];
      durationSeconds?: number;
    }>(
      {
        type: 'transcribeFile',
        samples16k: copy,
        languageMode: options.languageMode,
        applyNoiseFilter: options.applyNoiseFilter,
      },
      [copy.buffer]
    );
    if (res.type === 'fileCancelled') {
      throw new Error('TRANSCRIPTION_CANCELLED');
    }
    return {
      segments: res.segments || [],
      durationSeconds: res.durationSeconds || copy.length / 16000,
    };
  }

  cancelTranscription() {
    this.worker?.postMessage({ type: 'cancel' });
  }

  async startLiveMic(options: {
    languageMode: AsrLanguageMode;
    applyNoiseFilter: boolean;
    events: AsrWorkerEvents;
  }): Promise<void> {
    this.activeEvents = options.events;
    await this.callWorker({
      type: 'micStart',
      languageMode: options.languageMode,
      applyNoiseFilter: options.applyNoiseFilter,
    });
  }

  sendLiveMicPcmChunk(samples16k: Float32Array) {
    if (!this.worker || samples16k.length === 0) return;
    const copy = new Float32Array(samples16k);
    this.worker.postMessage({ type: 'micAudio', samples16k: copy }, [copy.buffer]);
  }

  async stopLiveMic(): Promise<void> {
    if (!this.worker) return;
    await this.callWorker({ type: 'micStop' });
  }

  terminate() {
    this.worker?.terminate();
    this.worker = null;
    this.status = 'unloaded';
    this.loadedModels.clear();
    this.pending.clear();
  }
}

export const asrEngine = new AsrEngineService();
