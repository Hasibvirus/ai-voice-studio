import type { SubtitleCue, SubtitleSettings, TranscriptSegment } from './schemas';

export const DEFAULT_SUBTITLE_SETTINGS: SubtitleSettings = {
  maxCharsPerLine: 42,
  maxLines: 2,
  minDurationMs: 1000,
  maxDurationMs: 6500,
  gapMs: 80,
  fontFamily: 'bengali',
  fontSizePx: 20,
  offsetMs: 0,
};

function pad2(n: number): string {
  return String(Math.floor(Math.max(0, n))).padStart(2, '0');
}

function pad3(n: number): string {
  return String(Math.floor(Math.max(0, n))).padStart(3, '0');
}

/** Formats milliseconds into standard SRT timestamp HH:MM:SS,mmm */
export function formatSrtTimestamp(ms: number): string {
  const clamped = Math.max(0, Math.round(ms));
  const hours = Math.floor(clamped / 3_600_000);
  const mins = Math.floor((clamped % 3_600_000) / 60_000);
  const secs = Math.floor((clamped % 60_000) / 1000);
  const rem = clamped % 1000;
  return `${pad2(hours)}:${pad2(mins)}:${pad2(secs)},${pad3(rem)}`;
}

/** Formats milliseconds into standard WebVTT timestamp HH:MM:SS.mmm */
export function formatVttTimestamp(ms: number): string {
  return formatSrtTimestamp(ms).replace(',', '.');
}

/** Parses HH:MM:SS,mmm | HH:MM:SS.mmm | MM:SS.mmm strings to milliseconds. */
export function parseTimestampToMs(raw: string): number | null {
  const clean = raw.trim();
  const full = clean.match(/^(\d{1,3}):(\d{2}):(\d{2})[,.](\d{1,3})$/);
  if (full) {
    const h = Number(full[1]);
    const m = Number(full[2]);
    const s = Number(full[3]);
    const ms = Number(full[4].padEnd(3, '0'));
    if (m >= 60 || s >= 60) return null;
    return h * 3_600_000 + m * 60_000 + s * 1000 + ms;
  }
  const short = clean.match(/^(\d{1,2}):(\d{2})[,.](\d{1,3})$/);
  if (short) {
    const m = Number(short[1]);
    const s = Number(short[2]);
    const ms = Number(short[3].padEnd(3, '0'));
    if (m >= 60 || s >= 60) return null;
    return m * 60_000 + s * 1000 + ms;
  }
  return null;
}

export function wrapSubtitleLines(
  text: string,
  maxCharsPerLine = 42,
  maxLines = 2
): string {
  const words = text.replace(/\r?\n/g, ' ').replace(/\s+/g, ' ').trim().split(' ').filter(Boolean);
  if (words.length === 0) return '';

  const lines: string[] = [];
  let current = '';

  for (const word of words) {
    if (!current) {
      current = word;
    } else if ((current + ' ' + word).length <= maxCharsPerLine) {
      current += ' ' + word;
    } else {
      lines.push(current);
      current = word;
    }
  }
  if (current) lines.push(current);

  if (lines.length <= maxLines) {
    return lines.join('\n');
  }

  // Fit excess text cleanly onto the final allowed line without dropping words
  const kept = lines.slice(0, maxLines - 1);
  kept.push(lines.slice(maxLines - 1).join(' '));
  return kept.join('\n');
}

export function normalizeAndFixOverlaps(
  cues: SubtitleCue[],
  minGapMs = 40,
  minDurationMs = 700
): SubtitleCue[] {
  const sorted = [...cues]
    .map((c) => ({
      ...c,
      startMs: Math.max(0, Math.round(c.startMs)),
      endMs: Math.max(Math.round(c.startMs) + 200, Math.round(c.endMs)),
    }))
    .sort((a, b) => a.startMs - b.startMs);

  const out: SubtitleCue[] = [];
  for (let i = 0; i < sorted.length; i++) {
    const cur = { ...sorted[i] };
    if (i > 0) {
      const prev = out[i - 1];
      if (cur.startMs < prev.endMs + minGapMs) {
        // Trim previous end slightly if room exists, otherwise shift current start forward
        const midpoint = prev.endMs;
        if (prev.endMs - prev.startMs > minDurationMs + minGapMs && cur.startMs >= prev.startMs + minDurationMs) {
          prev.endMs = Math.max(prev.startMs + minDurationMs, cur.startMs - minGapMs);
        } else {
          cur.startMs = midpoint + minGapMs;
        }
      }
    }
    if (cur.endMs - cur.startMs < minDurationMs) {
      cur.endMs = cur.startMs + minDurationMs;
    }
    out.push(cur);
  }
  return out;
}

export function detectSubtitleOverlaps(cues: SubtitleCue[]): string[] {
  const sorted = [...cues].sort((a, b) => a.startMs - b.startMs);
  const overlappingIds = new Set<string>();
  for (let i = 0; i < sorted.length; i++) {
    if (sorted[i].endMs <= sorted[i].startMs) {
      overlappingIds.add(sorted[i].id);
    }
    if (i > 0 && sorted[i].startMs < sorted[i - 1].endMs) {
      overlappingIds.add(sorted[i - 1].id);
      overlappingIds.add(sorted[i].id);
    }
  }
  return Array.from(overlappingIds);
}

export function cuesToSrt(cues: SubtitleCue[]): string {
  const ordered = [...cues].sort((a, b) => a.startMs - b.startMs);
  return ordered
    .map(
      (c, i) =>
        `${i + 1}\n${formatSrtTimestamp(c.startMs)} --> ${formatSrtTimestamp(c.endMs)}\n${c.text.trim()}`
    )
    .join('\n\n');
}

export function cuesToVtt(cues: SubtitleCue[]): string {
  const ordered = [...cues].sort((a, b) => a.startMs - b.startMs);
  const body = ordered
    .map(
      (c, i) =>
        `${i + 1}\n${formatVttTimestamp(c.startMs)} --> ${formatVttTimestamp(c.endMs)}\n${c.text.trim()}`
    )
    .join('\n\n');
  return `WEBVTT\n\n${body}`;
}

export function cuesToTxt(cues: SubtitleCue[], includeTimestamps = false): string {
  const ordered = [...cues].sort((a, b) => a.startMs - b.startMs);
  if (!includeTimestamps) {
    return ordered.map((c) => c.text.replace(/\n+/g, ' ').trim()).filter(Boolean).join('\n');
  }
  return ordered
    .map(
      (c) =>
        `[${formatSrtTimestamp(c.startMs)} --> ${formatSrtTimestamp(c.endMs)}] ${c.text.replace(/\n+/g, ' ').trim()}`
    )
    .join('\n');
}

export function parseSrtOrVtt(raw: string): SubtitleCue[] {
  const cleaned = raw.replace(/^\uFEFF/, '').replace(/\r\n/g, '\n').replace(/^WEBVTT[^\n]*\n+/i, '').trim();
  if (!cleaned) return [];

  const blocks = cleaned.split(/\n{2,}/);
  const cues: SubtitleCue[] = [];

  blocks.forEach((block, index) => {
    const lines = block.split('\n').map((l) => l.trimEnd());
    const timingLineIdx = lines.findIndex((l) => l.includes('-->'));
    if (timingLineIdx === -1) return;

    const timingParts = lines[timingLineIdx].split('-->');
    if (timingParts.length < 2) return;

    const startMs = parseTimestampToMs(timingParts[0]);
    const endRaw = timingParts[1].trim().split(/\s+/)[0]; // strip optional VTT cue settings
    const endMs = parseTimestampToMs(endRaw);
    if (startMs === null || endMs === null) return;

    const text = lines
      .slice(timingLineIdx + 1)
      .join('\n')
      .trim();

    cues.push({
      id: `cue_${Date.now()}_${index}_${Math.random().toString(36).slice(2, 6)}`,
      startMs,
      endMs: Math.max(startMs + 200, endMs),
      text,
    });
  });

  return cues;
}

export function shiftCuesOffset(cues: SubtitleCue[], offsetMs: number): SubtitleCue[] {
  return cues.map((c) => {
    const startMs = Math.max(0, c.startMs + offsetMs);
    const dur = Math.max(200, c.endMs - c.startMs);
    return {
      ...c,
      startMs,
      endMs: startMs + dur,
    };
  });
}

export function mergeCueWithNext(cues: SubtitleCue[], cueId: string): SubtitleCue[] {
  const idx = cues.findIndex((c) => c.id === cueId);
  if (idx === -1 || idx >= cues.length - 1) return cues;
  const cur = cues[idx];
  const next = cues[idx + 1];
  const merged: SubtitleCue = {
    ...cur,
    endMs: Math.max(cur.endMs, next.endMs),
    text: `${cur.text.trim()} ${next.text.trim()}`.trim(),
    confidence:
      typeof cur.confidence === 'number' && typeof next.confidence === 'number'
        ? (cur.confidence + next.confidence) / 2
        : cur.confidence ?? next.confidence,
  };
  return [...cues.slice(0, idx), merged, ...cues.slice(idx + 2)];
}

export function splitCueAtMidpoint(cues: SubtitleCue[], cueId: string): SubtitleCue[] {
  const idx = cues.findIndex((c) => c.id === cueId);
  if (idx === -1) return cues;
  const cur = cues[idx];
  const words = cur.text.replace(/\s+/g, ' ').trim().split(' ').filter(Boolean);
  if (words.length < 2) return cues;

  const midWord = Math.ceil(words.length / 2);
  const firstText = words.slice(0, midWord).join(' ');
  const secondText = words.slice(midWord).join(' ');
  const totalDur = Math.max(400, cur.endMs - cur.startMs);
  const ratio = firstText.length / Math.max(1, firstText.length + secondText.length);
  const splitMs = Math.round(cur.startMs + totalDur * ratio);

  const firstCue: SubtitleCue = {
    ...cur,
    endMs: Math.max(cur.startMs + 200, splitMs - 20),
    text: firstText,
  };
  const secondCue: SubtitleCue = {
    id: `${cur.id}_split_${Date.now().toString(36)}`,
    startMs: Math.min(cur.endMs - 200, splitMs + 20),
    endMs: Math.max(splitMs + 220, cur.endMs),
    text: secondText,
    confidence: cur.confidence,
  };
  return [...cues.slice(0, idx), firstCue, secondCue, ...cues.slice(idx + 1)];
}

/**
 * Splits long ASR segments into clean, wrapped subtitle cues adhering to maxCharsPerLine,
 * maxLines, minDurationMs, and maxDurationMs with proportional time allocation.
 */
export function segmentsToSubtitleCues(
  segments: TranscriptSegment[],
  opts?: Partial<SubtitleSettings>
): SubtitleCue[] {
  const cfg = { ...DEFAULT_SUBTITLE_SETTINGS, ...opts };
  const maxCueChars = cfg.maxCharsPerLine * cfg.maxLines;
  const cues: SubtitleCue[] = [];

  for (const seg of segments) {
    const text = seg.text.replace(/\s+/g, ' ').trim();
    if (!text) continue;

    const segStartMs = Math.max(0, Math.round(seg.startSec * 1000));
    const segEndMs = Math.max(segStartMs + cfg.minDurationMs, Math.round(seg.endSec * 1000));
    const totalDur = segEndMs - segStartMs;

    const words = text.split(' ').filter(Boolean);
    const chunks: string[] = [];
    let current = '';

    for (const w of words) {
      if (!current) {
        current = w;
      } else if ((current + ' ' + w).length <= maxCueChars) {
        current += ' ' + w;
      } else {
        chunks.push(current);
        current = w;
      }
    }
    if (current) chunks.push(current);

    // Also subdivide chunks if individual cue exceeds maxDurationMs
    const totalChars = chunks.reduce((s, c) => s + c.length, 0) || 1;
    let cursorMs = segStartMs;

    chunks.forEach((chunkText, cIdx) => {
      const share = chunkText.length / totalChars;
      const allocMs =
        cIdx === chunks.length - 1
          ? Math.max(cfg.minDurationMs, segEndMs - cursorMs)
          : Math.max(cfg.minDurationMs, Math.min(cfg.maxDurationMs, Math.round(totalDur * share)));

      const endMs = Math.min(segEndMs + 250, cursorMs + allocMs);
      cues.push({
        id: `cue_${seg.id}_${cIdx}`,
        startMs: cursorMs,
        endMs: Math.max(cursorMs + cfg.minDurationMs, endMs),
        text: wrapSubtitleLines(chunkText, cfg.maxCharsPerLine, cfg.maxLines),
        confidence: seg.confidence,
      });
      cursorMs = endMs + cfg.gapMs;
    });
  }

  return normalizeAndFixOverlaps(cues, cfg.gapMs, cfg.minDurationMs);
}

const BN_DIGITS = ['০', '১', '২', '৩', '৪', '৫', '৬', '৭', '৮', '৯'];

export function applyBengaliPunctuationAndCleanup(
  input: string,
  options?: { ensureDari?: boolean; digitStyle?: 'keep' | 'bn' | 'en'; trimSpaces?: boolean }
): string {
  let out = input;
  if (options?.trimSpaces !== false) {
    out = out
      .replace(/[ \t]+/g, ' ')
      .replace(/ *([,।?!;:]) */g, '$1 ')
      .replace(/\s+\n/g, '\n')
      .replace(/\n{3,}/g, '\n\n')
      .trim();
  }

  if (options?.digitStyle === 'bn') {
    out = out.replace(/[0-9]/g, (d) => BN_DIGITS[Number(d)]);
  } else if (options?.digitStyle === 'en') {
    out = out.replace(/[০-৯]/g, (d) => String(BN_DIGITS.indexOf(d)));
  }

  if (options?.ensureDari) {
    // Convert ASCII period after Bengali characters into Bengali Dari (।)
    out = out.replace(/([\u0980-\u09FF])\.(?=\s|$)/g, '$1।');
    // Append Bengali Dari if line contains Bengali text and lacks ending punctuation
    out = out
      .split('\n')
      .map((line) => {
        const t = line.trim();
        if (!t) return '';
        if (/[\u0980-\u09FF]/.test(t) && !/[।॥.?!]$/.test(t)) {
          return `${t}।`;
        }
        return t;
      })
      .join('\n');
  }

  return out.trim();
}
