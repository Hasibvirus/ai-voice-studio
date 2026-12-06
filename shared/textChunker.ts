import type { TextChunk } from './schemas';

/**
 * Splits arbitrarily long Bengali, English, or mixed text into manageable
 * paragraph and sentence chunks without cutting words.
 */
export function chunkScriptText(input: string, maxCharsPerChunk = 220): TextChunk[] {
  const normalized = input.replace(/\r\n/g, '\n').trim();
  if (!normalized) return [];

  const paragraphs = normalized
    .split(/\n{2,}|\n/)
    .map((p) => p.trim())
    .filter(Boolean);

  const chunks: TextChunk[] = [];
  let globalIndex = 0;

  paragraphs.forEach((paragraph, paragraphIndex) => {
    // Split on Bengali dari (।), double dari (॥), and Latin sentence terminators
    const rawSentences = paragraph
      .split(/(?<=[।॥.!?])\s+/)
      .map((s) => s.trim())
      .filter(Boolean);

    const paragraphChunks: string[] = [];

    for (const sentence of rawSentences) {
      if (sentence.length <= maxCharsPerChunk) {
        paragraphChunks.push(sentence);
        continue;
      }

      // Further split oversized sentences on clause punctuation without breaking words
      const clauses = sentence
        .split(/(?<=[,;:—–-])\s+/)
        .map((c) => c.trim())
        .filter(Boolean);

      let buffer = '';
      for (const clause of clauses) {
        if (!buffer) {
          if (clause.length <= maxCharsPerChunk) {
            buffer = clause;
          } else {
            // Word-boundary split as final safety net
            const words = clause.split(/\s+/);
            for (const word of words) {
              if (!buffer) {
                buffer = word;
              } else if ((buffer + ' ' + word).length <= maxCharsPerChunk) {
                buffer += ' ' + word;
              } else {
                paragraphChunks.push(buffer);
                buffer = word;
              }
            }
          }
        } else if ((buffer + ' ' + clause).length <= maxCharsPerChunk) {
          buffer += ' ' + clause;
        } else {
          paragraphChunks.push(buffer);
          if (clause.length <= maxCharsPerChunk) {
            buffer = clause;
          } else {
            buffer = '';
            const words = clause.split(/\s+/);
            for (const word of words) {
              if (!buffer) {
                buffer = word;
              } else if ((buffer + ' ' + word).length <= maxCharsPerChunk) {
                buffer += ' ' + word;
              } else {
                paragraphChunks.push(buffer);
                buffer = word;
              }
            }
          }
        }
      }
      if (buffer) {
        paragraphChunks.push(buffer);
      }
    }

    paragraphChunks.forEach((chunkText, idx) => {
      chunks.push({
        index: globalIndex++,
        paragraphIndex,
        text: chunkText,
        isParagraphEnd: idx === paragraphChunks.length - 1,
      });
    });
  });

  return chunks;
}

export function analyzeTextStats(text: string): {
  words: number;
  characters: number;
  charactersNoSpaces: number;
  sentences: number;
  paragraphs: number;
} {
  const trimmed = text.trim();
  if (!trimmed) {
    return { words: 0, characters: 0, charactersNoSpaces: 0, sentences: 0, paragraphs: 0 };
  }

  const words = trimmed.split(/\s+/).filter(Boolean).length;
  const characters = text.length;
  const charactersNoSpaces = text.replace(/\s+/g, '').length;
  const sentences = trimmed
    .split(/[।॥.!?]+/)
    .map((s) => s.trim())
    .filter(Boolean).length;
  const paragraphs = trimmed
    .split(/\n+/)
    .map((p) => p.trim())
    .filter(Boolean).length;

  return { words, characters, charactersNoSpaces, sentences, paragraphs };
}
