import { FFmpeg } from '@ffmpeg/ffmpeg';
import type { ExtendedAudioFormat, SampleRate } from '@/shared/schemas';
import {
  decodeAudioBufferToMono,
  encodeMp3Mono,
  encodeWavPcm,
  resampleMonoPcm,
} from './audioCodec';

class LocalFfmpegService {
  private ffmpeg: FFmpeg | null = null;
  private loadingPromise: Promise<FFmpeg> | null = null;

  private getBaseUrl(): string {
    const base = import.meta.env.BASE_URL || '/';
    return new URL(base.endsWith('/') ? base : `${base}/`, window.location.origin).href;
  }

  async ensureLoaded(onLog?: (msg: string) => void): Promise<FFmpeg> {
    if (this.ffmpeg && this.ffmpeg.loaded) return this.ffmpeg;
    if (this.loadingPromise) return this.loadingPromise;

    this.loadingPromise = (async () => {
      const ff = new FFmpeg();
      if (onLog) {
        ff.on('log', ({ message }) => onLog(message));
      }
      const root = this.getBaseUrl();
      await ff.load({
        classWorkerURL: new URL('ffmpeg/worker.js', root).href,
        coreURL: new URL('ffmpeg/ffmpeg-core.js', root).href,
        wasmURL: new URL('ffmpeg/ffmpeg-core.wasm', root).href,
      });
      this.ffmpeg = ff;
      return ff;
    })();

    try {
      return await this.loadingPromise;
    } catch (err) {
      this.loadingPromise = null;
      throw err;
    }
  }

  /**
   * Decodes any supported audio or video file (MP3, WAV, M4A, AAC, OGG, FLAC, MP4, MOV, MKV, WebM)
   * strictly locally. Uses native Web Audio first for speed on standard audio/mp4/webm,
   * then automatically falls back to local FFmpeg WASM for MKV, MOV, AAC, M4A, FLAC, etc.
   */
  async decodeMediaToMonoPcm(
    file: File,
    targetSampleRate = 16000,
    options?: {
      preferFfmpeg?: boolean;
      onProgress?: (ratio: number, statusText: string) => void;
    }
  ): Promise<{ samples: Float32Array; sampleRate: number; durationSeconds: number; usedFfmpeg: boolean }> {
    const ext = file.name.split('.').pop()?.toLowerCase() || '';
    const videoOrComplex = ['mkv', 'mov', 'avi', 'flv', 'wmv', 'aac', 'm4a', 'flac', 'wma'].includes(ext) ||
      file.type.startsWith('video/');

    if (!options?.preferFfmpeg && !videoOrComplex) {
      try {
        options?.onProgress?.(0.25, 'Decoding audio locally via Web Audio API...');
        const buf = await file.arrayBuffer();
        const decoded = await decodeAudioBufferToMono(buf);
        const resampled = resampleMonoPcm(decoded.samples, decoded.sampleRate, targetSampleRate);
        options?.onProgress?.(1, 'Audio decoded locally.');
        return {
          samples: resampled,
          sampleRate: targetSampleRate,
          durationSeconds: resampled.length / targetSampleRate,
          usedFfmpeg: false,
        };
      } catch {
        // Fallback smoothly to FFmpeg WASM below
      }
    }

    options?.onProgress?.(0.15, 'Initializing local FFmpeg WASM audio extractor...');
    const ff = await this.ensureLoaded();

    const progressHandler = ({ progress }: { progress: number }) => {
      options?.onProgress?.(0.25 + Math.min(0.7, Math.max(0, progress) * 0.7), 'Extracting & normalizing PCM audio locally...');
    };
    ff.on('progress', progressHandler);

    const inputName = `in_${Date.now()}.${ext || 'bin'}`;
    const outputName = `out_${Date.now()}.pcm`;

    try {
      const bytes = new Uint8Array(await file.arrayBuffer());
      await ff.writeFile(inputName, bytes);
      const exitCode = await ff.exec([
        '-i',
        inputName,
        '-vn',
        '-ac',
        '1',
        '-ar',
        String(targetSampleRate),
        '-f',
        'f32le',
        outputName,
      ]);

      if (exitCode !== 0) {
        throw new Error(`FFmpeg could not extract an audio track from "${file.name}" (exit ${exitCode}).`);
      }

      const rawOut = await ff.readFile(outputName);
      if (!(rawOut instanceof Uint8Array) || rawOut.byteLength < 8) {
        throw new Error('No audio samples found in media file.');
      }
      const aligned = rawOut.buffer.slice(rawOut.byteOffset, rawOut.byteOffset + rawOut.byteLength);
      const samples = new Float32Array(aligned);
      options?.onProgress?.(1, 'Audio track extracted locally.');
      return {
        samples,
        sampleRate: targetSampleRate,
        durationSeconds: samples.length / targetSampleRate,
        usedFfmpeg: true,
      };
    } finally {
      ff.off('progress', progressHandler);
      await ff.deleteFile(inputName).catch(() => {});
      await ff.deleteFile(outputName).catch(() => {});
    }
  }

  /**
   * Converts in-memory mono PCM into WAV, MP3, OGG, FLAC, AAC/M4A, or WebM locally.
   */
  async convertAudioFormat(
    samples: Float32Array,
    sourceSampleRate: number,
    options: {
      format: ExtendedAudioFormat;
      targetSampleRate: SampleRate;
      channels: 1 | 2;
      bitrateKbps: 64 | 128 | 192 | 256 | 320;
      title?: string;
      onProgress?: (ratio: number) => void;
    }
  ): Promise<{ blob: Blob; mimeType: string; extension: string }> {
    const resampled = resampleMonoPcm(samples, sourceSampleRate, options.targetSampleRate);

    if (options.format === 'wav') {
      options.onProgress?.(1);
      return {
        blob: encodeWavPcm(resampled, options.targetSampleRate, options.channels, {
          title: options.title,
          artist: 'AI Voice Studio',
        }),
        mimeType: 'audio/wav',
        extension: 'wav',
      };
    }

    if (options.format === 'mp3' && options.channels === 1 && options.bitrateKbps <= 192) {
      try {
        options.onProgress?.(0.7);
        const mp3Blob = encodeMp3Mono(resampled, options.targetSampleRate, options.bitrateKbps);
        options.onProgress?.(1);
        return { blob: mp3Blob, mimeType: 'audio/mpeg', extension: 'mp3' };
      } catch {
        // Fallback to FFmpeg libmp3lame below
      }
    }

    options.onProgress?.(0.15);
    const ff = await this.ensureLoaded();
    const progressHandler = ({ progress }: { progress: number }) => {
      options.onProgress?.(0.2 + Math.min(0.78, Math.max(0, progress) * 0.78));
    };
    ff.on('progress', progressHandler);

    const wavBlob = encodeWavPcm(resampled, options.targetSampleRate, options.channels);
    const inFile = `conv_in_${Date.now()}.wav`;
    const outFile = `conv_out_${Date.now()}.${options.format}`;

    const codecArgsMap: Record<ExtendedAudioFormat, { args: string[]; mime: string }> = {
      wav: { args: ['-c:a', 'pcm_s16le'], mime: 'audio/wav' },
      mp3: {
        args: ['-c:a', 'libmp3lame', '-b:a', `${options.bitrateKbps}k`],
        mime: 'audio/mpeg',
      },
      ogg: {
        args: ['-c:a', 'libvorbis', '-b:a', `${options.bitrateKbps}k`],
        mime: 'audio/ogg',
      },
      flac: {
        args: ['-c:a', 'flac'],
        mime: 'audio/flac',
      },
      m4a: {
        args: ['-c:a', 'aac', '-b:a', `${options.bitrateKbps}k`, '-movflags', '+faststart'],
        mime: 'audio/mp4',
      },
      aac: {
        args: ['-c:a', 'aac', '-b:a', `${options.bitrateKbps}k`],
        mime: 'audio/aac',
      },
      webm: {
        args: ['-c:a', 'libopus', '-b:a', `${options.bitrateKbps}k`],
        mime: 'audio/webm',
      },
    };

    const spec = codecArgsMap[options.format];

    try {
      await ff.writeFile(inFile, new Uint8Array(await wavBlob.arrayBuffer()));
      const exitCode = await ff.exec([
        '-i',
        inFile,
        '-ar',
        String(options.targetSampleRate),
        '-ac',
        String(options.channels),
        ...spec.args,
        outFile,
      ]);
      if (exitCode !== 0) {
        throw new Error(
          `FFmpeg WASM encoder exited with code ${exitCode} for .${options.format}. Try WAV or MP3/OGG/FLAC.`
        );
      }
      const outData = await ff.readFile(outFile);
      if (!(outData instanceof Uint8Array) || outData.byteLength === 0) {
        throw new Error(`Empty converted output for .${options.format}.`);
      }
      options.onProgress?.(1);
      return {
        blob: new Blob([outData.buffer as ArrayBuffer], { type: spec.mime }),
        mimeType: spec.mime,
        extension: options.format,
      };
    } finally {
      ff.off('progress', progressHandler);
      await ff.deleteFile(inFile).catch(() => {});
      await ff.deleteFile(outFile).catch(() => {});
    }
  }

  terminate() {
    this.ffmpeg?.terminate();
    this.ffmpeg = null;
    this.loadingPromise = null;
  }
}

export const ffmpegService = new LocalFfmpegService();
