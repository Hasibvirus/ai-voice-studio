#!/usr/bin/env node
/**
 * AI Voice Studio — Bit-Exact APK Splitter & SHA-256 Manifest Generator
 *
 * Splits a locally compiled Android .apk into deterministic numbered .bin chunks
 * and generates manifest.json so APK_Parts/index.html can reconstruct and
 * cryptographically verify the exact byte-for-byte original APK offline.
 *
 * Usage:
 *   node APK_Parts/split-apk.mjs <path-to-compiled.apk> [chunkSizeMB=20] [outDir=APK_Parts]
 */

import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

function sha256Hex(buffer) {
  return crypto.createHash('sha256').update(buffer).digest('hex');
}

function main() {
  const args = process.argv.slice(2);
  const allowAny = args.includes('--allow-any');
  const positional = args.filter((a) => !a.startsWith('--'));

  if (positional.length === 0) {
    console.error('Usage: node APK_Parts/split-apk.mjs <path-to-compiled.apk> [chunkSizeMB=20] [outDir]');
    process.exit(1);
  }

  const inputPath = path.resolve(positional[0]);
  const chunkSizeMb = Math.max(1, Number(positional[1] || 20));
  const outDir = path.resolve(positional[2] || path.dirname(new URL(import.meta.url).pathname));

  if (!fs.existsSync(inputPath)) {
    console.error(`Error: APK file not found: ${inputPath}`);
    process.exit(1);
  }

  const stat = fs.statSync(inputPath);
  if (!stat.isFile() || stat.size === 0) {
    console.error(`Error: Invalid or empty file: ${inputPath}`);
    process.exit(1);
  }

  const fd = fs.openSync(inputPath, 'r');
  try {
    const magic = Buffer.alloc(4);
    fs.readSync(fd, magic, 0, 4, 0);
    const isZipMagic =
      magic[0] === 0x50 && magic[1] === 0x4b && magic[2] === 0x03 && magic[3] === 0x04;
    if (!isZipMagic && !allowAny) {
      console.error(
        `Error: "${path.basename(inputPath)}" does not start with valid Android APK/ZIP magic bytes (PK\\x03\\x04). Pass --allow-any for synthetic binary tests.`
      );
      process.exit(1);
    }
  } finally {
    fs.closeSync(fd);
  }

  fs.mkdirSync(outDir, { recursive: true });

  // Clean existing .bin parts in outDir so stale chunks cannot corrupt future merges
  for (const entry of fs.readdirSync(outDir)) {
    if (entry.endsWith('.bin')) {
      fs.unlinkSync(path.join(outDir, entry));
    }
  }

  const chunkSizeBytes = Math.round(chunkSizeMb * 1024 * 1024);
  const totalBytes = stat.size;
  const partCount = Math.ceil(totalBytes / chunkSizeBytes);
  const padWidth = Math.max(3, String(partCount).length);
  const outputFileName = path.basename(inputPath);
  const baseSlug = outputFileName.replace(/\.apk$/i, '') || 'ai-voice-studio';

  const fullHasher = crypto.createHash('sha256');
  const readFd = fs.openSync(inputPath, 'r');
  const parts = [];
  let offset = 0;
  let index = 1;

  try {
    while (offset < totalBytes) {
      const len = Math.min(chunkSizeBytes, totalBytes - offset);
      const buf = Buffer.allocUnsafe(len);
      let bytesRead = 0;
      while (bytesRead < len) {
        const n = fs.readSync(readFd, buf, bytesRead, len - bytesRead, offset + bytesRead);
        if (n <= 0) throw new Error('Unexpected EOF while reading APK');
        bytesRead += n;
      }

      fullHasher.update(buf);
      const partName = `${baseSlug}-part-${String(index).padStart(padWidth, '0')}.bin`;
      const partPath = path.join(outDir, partName);
      fs.writeFileSync(partPath, buf);

      parts.push({
        index,
        fileName: partName,
        sizeBytes: len,
        sha256: sha256Hex(buf),
      });

      offset += len;
      index += 1;
    }
  } finally {
    fs.closeSync(readFd);
  }

  const originalSha256 = fullHasher.digest('hex');
  const manifest = {
    schemaVersion: 1,
    appName: 'AI Voice Studio',
    outputFileName,
    totalBytes,
    chunkSizeBytes,
    partCount: parts.length,
    originalSha256,
    createdAt: new Date().toISOString(),
    parts,
  };

  fs.writeFileSync(path.join(outDir, 'manifest.json'), JSON.stringify(manifest, null, 2));

  console.log(`Split "${outputFileName}" (${totalBytes} bytes) into ${parts.length} .bin parts in ${outDir}`);
  console.log(`Original SHA-256: ${originalSha256}`);
}

main();
