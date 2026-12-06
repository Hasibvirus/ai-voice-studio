import type { ModelLoadState, VoiceId } from '@/shared/schemas';

export interface EngineInitResult {
  executionProvider: 'webgpu' | 'wasm';
  sampleRate: number;
  loadSeconds: number;
  voices: string[];
}

export interface SegmentSynthesisResult {
  audio: Float32Array;
  sampleRate: number;
  durationSeconds: number;
}

type InitProgressHandler = (stage: string, progress: number) => void;

class MithiTtsEngineService {
  private worker: Worker | null = null;
  private loadState: ModelLoadState = 'unloaded';
  private initPromise: Promise<EngineInitResult> | null = null;
  private engineInfo: EngineInitResult | null = null;
  private seq = 0;
  private pendingSegments = new Map<
    number,
    {
      resolve: (res: SegmentSynthesisResult) => void;
      reject: (err: Error) => void;
    }
  >();
  private initListeners = new Set<InitProgressHandler>();

  public getLoadState(): ModelLoadState {
    return this.loadState;
  }

  public getEngineInfo(): EngineInitResult | null {
    return this.engineInfo;
  }

  public onInitProgress(cb: InitProgressHandler): () => void {
    this.initListeners.add(cb);
    return () => this.initListeners.delete(cb);
  }

  public async initialize(options: { preferWebGpu: boolean }): Promise<EngineInitResult> {
    if (this.loadState === 'ready' && this.engineInfo) {
      return this.engineInfo;
    }
    if (this.initPromise) {
      return this.initPromise;
    }

    this.loadState = 'loading';
    this.initPromise = new Promise<EngineInitResult>((resolve, reject) => {
      if (this.worker) {
        this.worker.terminate();
        this.worker = null;
      }

      const base = import.meta.env.BASE_URL || '/';
      const root = new URL(base.endsWith('/') ? base : `${base}/`, window.location.origin).href;
      const worker = new Worker(new URL('mithi/mithi-worker.mjs', root).href, { type: 'module' });
      this.worker = worker;

      worker.onmessage = (ev) => {
        const msg = ev.data;
        if (msg.type === 'initProgress') {
          this.initListeners.forEach((cb) => cb(msg.stage, msg.progress));
          return;
        }
        if (msg.type === 'ready') {
          this.loadState = 'ready';
          this.engineInfo = {
            executionProvider: msg.executionProvider === 'webgpu' ? 'webgpu' : 'wasm',
            sampleRate: msg.sampleRate || 24000,
            loadSeconds: msg.loadSeconds || 0,
            voices: msg.voices || [],
          };
          resolve(this.engineInfo);
          return;
        }
        if (msg.type === 'segmentResult') {
          const pending = this.pendingSegments.get(msg.id);
          if (pending) {
            this.pendingSegments.delete(msg.id);
            pending.resolve({
              audio: msg.audio instanceof Float32Array ? msg.audio : Float32Array.from(msg.audio),
              sampleRate: msg.sampleRate || 24000,
              durationSeconds: msg.durationSeconds || 0,
            });
          }
          return;
        }
        if (msg.type === 'cancelled') {
          const pending = this.pendingSegments.get(msg.id);
          if (pending) {
            this.pendingSegments.delete(msg.id);
            pending.reject(new Error('SYNTHESIS_CANCELLED'));
          }
          return;
        }
        if (msg.type === 'error') {
          const err = new Error(msg.message || 'TTS Worker Error');
          if (msg.id !== undefined) {
            const pending = this.pendingSegments.get(msg.id);
            if (pending) {
              this.pendingSegments.delete(msg.id);
              pending.reject(err);
            }
          } else {
            this.loadState = 'error';
            this.initPromise = null;
            reject(err);
          }
        }
      };

      worker.onerror = (err) => {
        this.loadState = 'error';
        this.initPromise = null;
        reject(new Error(err.message || 'Worker failed to load'));
      };

      const cores = typeof navigator !== 'undefined' ? navigator.hardwareConcurrency || 4 : 4;
      worker.postMessage({
        type: 'init',
        threads: Math.min(8, cores),
        preferWebGpu: options.preferWebGpu,
      });
    });

    return this.initPromise;
  }

  public async synthesizeSegment(params: {
    text: string;
    lang: 'bn' | 'en';
    voice: VoiceId;
    speed: number;
    pitchShiftSemitones: number;
  }): Promise<{ id: number; promise: Promise<SegmentSynthesisResult> }> {
    if (!this.worker || this.loadState !== 'ready') {
      throw new Error('ENGINE_NOT_READY');
    }
    const id = ++this.seq;
    const promise = new Promise<SegmentSynthesisResult>((resolve, reject) => {
      this.pendingSegments.set(id, { resolve, reject });
      this.worker!.postMessage({
        type: 'synthSegment',
        id,
        text: params.text,
        lang: params.lang,
        voice: params.voice,
        speed: params.speed,
        pitchShift: params.pitchShiftSemitones,
      });
    });
    return { id, promise };
  }

  public cancelSegment(id: number): void {
    this.worker?.postMessage({ type: 'abort', id });
  }

  public terminate(): void {
    if (this.worker) {
      this.worker.terminate();
      this.worker = null;
    }
    this.pendingSegments.forEach((p) => p.reject(new Error('SYNTHESIS_CANCELLED')));
    this.pendingSegments.clear();
    this.loadState = 'unloaded';
    this.initPromise = null;
    this.engineInfo = null;
  }
}

export const ttsEngine = new MithiTtsEngineService();
