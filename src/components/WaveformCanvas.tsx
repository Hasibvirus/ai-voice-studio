import React, { useEffect, useMemo, useRef } from 'react';
import { extractWaveformPeaks } from '@/src/services/audioCodec';

interface WaveformCanvasProps {
  samples: Float32Array | null;
  progressRatio?: number;
  trimStartRatio?: number;
  trimEndRatio?: number;
  height?: number;
  onSeek?: (ratio: number) => void;
  isPlaying?: boolean;
}

export const WaveformCanvas: React.FC<WaveformCanvasProps> = ({
  samples,
  progressRatio = 0,
  trimStartRatio = 0,
  trimEndRatio = 1,
  height = 96,
  onSeek,
  isPlaying = false,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  const peaks = useMemo(() => {
    if (!samples || samples.length === 0) return null;
    return extractWaveformPeaks(samples, 128);
  }, [samples]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const dpr = window.devicePixelRatio || 1;
    const width = canvas.clientWidth || 600;
    canvas.width = width * dpr;
    canvas.height = height * dpr;

    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.scale(dpr, dpr);
    ctx.clearRect(0, 0, width, height);

    const midY = height / 2;

    // Baseline hairline
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.22)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(0, midY);
    ctx.lineTo(width, midY);
    ctx.stroke();

    if (!peaks) {
      // Subtle idle flat bar guides
      const barCount = 64;
      const gap = width / barCount;
      for (let i = 0; i < barCount; i++) {
        const x = i * gap + gap * 0.25;
        const w = Math.max(2, gap * 0.45);
        ctx.fillStyle = 'rgba(100, 116, 139, 0.22)';
        ctx.fillRect(x, midY - 3, w, 6);
      }
      return;
    }

    // Highlight trim window if narrowed
    if (trimStartRatio > 0 || trimEndRatio < 1) {
      const startX = trimStartRatio * width;
      const endX = trimEndRatio * width;
      ctx.fillStyle = 'rgba(99, 102, 241, 0.10)';
      ctx.fillRect(startX, 0, Math.max(0, endX - startX), height);
    }

    const barCount = peaks.length;
    const slotW = width / barCount;
    const barW = Math.max(2, slotW * 0.58);

    for (let i = 0; i < barCount; i++) {
      const ratio = i / barCount;
      const x = i * slotW + (slotW - barW) / 2;
      const amp = Math.max(0.06, Math.min(1, peaks[i]));
      const barH = amp * (height - 14);
      const y = midY - barH / 2;

      const inTrim = ratio >= trimStartRatio && ratio <= trimEndRatio;
      const played = ratio <= progressRatio;

      if (!inTrim) {
        ctx.fillStyle = 'rgba(100, 116, 139, 0.25)';
      } else if (played) {
        const grad = ctx.createLinearGradient(0, y, 0, y + barH);
        grad.addColorStop(0, '#7C3AED');
        grad.addColorStop(1, '#3B82F6');
        ctx.fillStyle = grad;
      } else {
        ctx.fillStyle = isPlaying ? 'rgba(99, 102, 241, 0.45)' : 'rgba(99, 102, 241, 0.55)';
      }

      const r = Math.min(barW / 2, 3);
      ctx.beginPath();
      ctx.roundRect(x, y, barW, barH, r);
      ctx.fill();
    }

    // Playhead line
    if (progressRatio > 0 && progressRatio <= 1) {
      const px = progressRatio * width;
      ctx.strokeStyle = '#60A5FA';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(px, 2);
      ctx.lineTo(px, height - 2);
      ctx.stroke();
    }
  }, [peaks, progressRatio, trimStartRatio, trimEndRatio, height, isPlaying]);

  const handleClick = (e: React.MouseEvent<HTMLCanvasElement>) => {
    if (!onSeek || !samples || samples.length === 0) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    onSeek(ratio);
  };

  return (
    <canvas
      ref={canvasRef}
      onClick={handleClick}
      style={{ height: `${height}px` }}
      className={`w-full block rounded-lg ${
        samples && onSeek ? 'cursor-pointer' : 'cursor-default'
      }`}
      aria-label="Audio waveform visualization"
    />
  );
};
