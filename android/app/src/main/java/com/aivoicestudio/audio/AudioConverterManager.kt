package com.aivoicestudio.audio

import android.content.Context
import android.media.MediaCodec
import android.media.MediaCodecList
import android.media.MediaExtractor
import android.media.MediaFormat
import android.media.MediaMuxer
import android.net.Uri
import java.io.ByteArrayOutputStream
import java.io.File
import java.nio.ByteBuffer
import java.nio.ByteOrder
import kotlin.math.PI
import kotlin.math.cos
import kotlin.math.max
import kotlin.math.min
import kotlin.math.pow
import kotlin.math.sin
import kotlin.math.sqrt

/**
 * Local Android media extractor & DSP processor powered by Android MediaExtractor/MediaCodec/MediaMuxer
 * with Storage Access Framework URI support (zero cloud upload).
 */
class AudioConverterManager(private val context: Context) {

    /**
     * Extracts and decodes the first audio track from MP4, MOV, MKV, MP3, WAV, M4A, AAC, OGG, or FLAC
     * to mono FloatArray PCM at [targetSampleRate] using hardware/platform MediaCodec.
     */
    fun extractMonoPcmFromUri(uri: Uri, targetSampleRate: Int = 16000): Pair<FloatArray, Int> {
        val extractor = MediaExtractor()
        extractor.setDataSource(context, uri, null)

        var trackIndex = -1
        var trackFormat: MediaFormat? = null
        for (i in 0 until extractor.trackCount) {
            val fmt = extractor.getTrackFormat(i)
            val mime = fmt.getString(MediaFormat.KEY_MIME) ?: ""
            if (mime.startsWith("audio/")) {
                trackIndex = i
                trackFormat = fmt
                break
            }
        }
        require(trackIndex >= 0 && trackFormat != null) { "No audio track found in media file." }
        extractor.selectTrack(trackIndex)

        val mime = trackFormat.getString(MediaFormat.KEY_MIME)!!
        val srcRate = trackFormat.getInteger(MediaFormat.KEY_SAMPLE_RATE)
        val channels = trackFormat.getInteger(MediaFormat.KEY_CHANNEL_COUNT)

        val codec = MediaCodec.createDecoderByType(mime)
        codec.configure(trackFormat, null, null, 0)
        codec.start()

        val pcmOut = ByteArrayOutputStream()
        val info = MediaCodec.BufferInfo()
        var inputDone = false
        var outputDone = false

        try {
            while (!outputDone) {
                if (!inputDone) {
                    val inIdx = codec.dequeueInputBuffer(10_000)
                    if (inIdx >= 0) {
                        val buf = codec.getInputBuffer(inIdx)!!
                        val sampleSize = extractor.readSampleData(buf, 0)
                        if (sampleSize < 0) {
                            codec.queueInputBuffer(inIdx, 0, 0, 0, MediaCodec.BUFFER_FLAG_END_OF_STREAM)
                            inputDone = true
                        } else {
                            codec.queueInputBuffer(inIdx, 0, sampleSize, extractor.sampleTime, 0)
                            extractor.advance()
                        }
                    }
                }

                val outIdx = codec.dequeueOutputBuffer(info, 10_000)
                if (outIdx >= 0) {
                    val outBuf = codec.getOutputBuffer(outIdx)!!
                    val chunk = ByteArray(info.size)
                    outBuf.position(info.offset)
                    outBuf.get(chunk)
                    pcmOut.write(chunk)
                    codec.releaseOutputBuffer(outIdx, false)
                    if ((info.flags and MediaCodec.BUFFER_FLAG_END_OF_STREAM) != 0) {
                        outputDone = true
                    }
                }
            }
        } finally {
            codec.stop()
            codec.release()
            extractor.release()
        }

        val rawBytes = pcmOut.toByteArray()
        val shortCount = rawBytes.size / 2
        val shorts = ShortArray(shortCount)
        ByteBuffer.wrap(rawBytes).order(ByteOrder.LITTLE_ENDIAN).asShortBuffer().get(shorts)

        val frameCount = shortCount / max(1, channels)
        val mono = FloatArray(frameCount)
        for (i in 0 until frameCount) {
            var acc = 0f
            for (c in 0 until channels) {
                acc += shorts[i * channels + c] / 32768f
            }
            mono[i] = acc / channels
        }

        val resampled = resampleLinear(mono, srcRate, targetSampleRate)
        return resampled to targetSampleRate
    }

    fun resampleLinear(samples: FloatArray, fromRate: Int, toRate: Int): FloatArray {
        if (fromRate == toRate || samples.isEmpty()) return samples
        val ratio = fromRate.toDouble() / toRate.toDouble()
        val outLen = max(1, (samples.size / ratio).toInt())
        return FloatArray(outLen) { i ->
            val pos = i * ratio
            val idx = pos.toInt()
            val frac = (pos - idx).toFloat()
            val s0 = samples[min(idx, samples.size - 1)]
            val s1 = samples[min(idx + 1, samples.size - 1)]
            s0 + (s1 - s0) * frac
        }
    }

    fun removeSilence(samples: FloatArray, sampleRate: Int, thresholdDb: Double = -38.0): FloatArray {
        if (samples.isEmpty()) return samples
        val threshAmp = 10.0.pow(thresholdDb / 20.0)
        val winSize = max(64, (sampleRate * 0.02).toInt())
        val kept = mutableListOf<FloatArray>()
        var idx = 0
        while (idx < samples.size) {
            val end = min(samples.size, idx + winSize)
            var sq = 0.0
            for (i in idx until end) sq += samples[i] * samples[i]
            val rms = sqrt(sq / max(1, end - idx))
            if (rms >= threshAmp) {
                kept.add(samples.copyOfRange(idx, end))
            }
            idx = end
        }
        if (kept.isEmpty()) return samples
        val out = FloatArray(kept.sumOf { it.size })
        var pos = 0
        for (chunk in kept) {
            System.arraycopy(chunk, 0, out, pos, chunk.size)
            pos += chunk.size
        }
        return out
    }

    fun highPass80Hz(samples: FloatArray, sampleRate: Int): FloatArray {
        val out = FloatArray(samples.size)
        val w0 = 2.0 * PI * 80.0 / sampleRate
        val cosW0 = cos(w0)
        val alpha = sin(w0) / (2.0 * sqrt(0.5))
        val a0 = 1.0 + alpha
        val b0 = ((1.0 + cosW0) / 2.0) / a0
        val b1 = (-(1.0 + cosW0)) / a0
        val b2 = ((1.0 + cosW0) / 2.0) / a0
        val a1 = (-2.0 * cosW0) / a0
        val a2 = (1.0 - alpha) / a0

        var x1 = 0.0; var x2 = 0.0; var y1 = 0.0; var y2 = 0.0
        for (i in samples.indices) {
            val x0 = samples[i].toDouble()
            val y0 = b0 * x0 + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2
            x2 = x1; x1 = x0; y2 = y1; y1 = y0
            out[i] = y0.toFloat()
        }
        return out
    }

    /**
     * Encodes mono PCM to hardware AAC inside an .m4a container using Android MediaCodec + MediaMuxer.
     */
    fun encodeM4aAacToFile(
        outputFile: File,
        samples: FloatArray,
        sampleRate: Int = 44100,
        bitrateBps: Int = 128_000,
    ) {
        val format = MediaFormat.createAudioFormat(MediaFormat.MIMETYPE_AUDIO_AAC, sampleRate, 1).apply {
            setInteger(MediaFormat.KEY_AAC_PROFILE, 2) // AAC-LC
            setInteger(MediaFormat.KEY_BIT_RATE, bitrateBps)
            setInteger(MediaFormat.KEY_MAX_INPUT_SIZE, 16384)
        }
        val codecName = MediaCodecList(MediaCodecList.REGULAR_CODECS).findEncoderForFormat(format)
            ?: throw IllegalStateException("AAC hardware encoder unavailable on device.")
        val codec = MediaCodec.createByCodecName(codecName)
        val muxer = MediaMuxer(outputFile.absolutePath, MediaMuxer.OutputFormat.MUXER_OUTPUT_MPEG_4)

        codec.configure(format, null, null, MediaCodec.CONFIGURE_FLAG_ENCODE)
        codec.start()

        val info = MediaCodec.BufferInfo()
        var trackIndex = -1
        var muxerStarted = false
        var sampleCursor = 0
        var inputDone = false
        var outputDone = false

        try {
            while (!outputDone) {
                if (!inputDone) {
                    val inIdx = codec.dequeueInputBuffer(10_000)
                    if (inIdx >= 0) {
                        val inBuf = codec.getInputBuffer(inIdx)!!
                        inBuf.clear()
                        if (sampleCursor >= samples.size) {
                            codec.queueInputBuffer(inIdx, 0, 0, 0, MediaCodec.BUFFER_FLAG_END_OF_STREAM)
                            inputDone = true
                        } else {
                            val maxSamples = inBuf.remaining() / 2
                            val count = min(maxSamples, samples.size - sampleCursor)
                            inBuf.order(ByteOrder.LITTLE_ENDIAN)
                            for (i in 0 until count) {
                                val s = max(-1f, min(1f, samples[sampleCursor + i]))
                                inBuf.putShort((s * 32767f).toInt().toShort())
                            }
                            val ptsUs = (sampleCursor * 1_000_000L) / sampleRate
                            codec.queueInputBuffer(inIdx, 0, count * 2, ptsUs, 0)
                            sampleCursor += count
                        }
                    }
                }

                val outIdx = codec.dequeueOutputBuffer(info, 10_000)
                when {
                    outIdx == MediaCodec.INFO_OUTPUT_FORMAT_CHANGED -> {
                        trackIndex = muxer.addTrack(codec.outputFormat)
                        muxer.start()
                        muxerStarted = true
                    }
                    outIdx >= 0 -> {
                        val outBuf = codec.getOutputBuffer(outIdx)!!
                        if ((info.flags and MediaCodec.BUFFER_FLAG_CODEC_CONFIG) == 0 && info.size > 0 && muxerStarted) {
                            outBuf.position(info.offset)
                            outBuf.limit(info.offset + info.size)
                            muxer.writeSampleData(trackIndex, outBuf, info)
                        }
                        codec.releaseOutputBuffer(outIdx, false)
                        if ((info.flags and MediaCodec.BUFFER_FLAG_END_OF_STREAM) != 0) {
                            outputDone = true
                        }
                    }
                }
            }
        } finally {
            codec.stop()
            codec.release()
            if (muxerStarted) muxer.stop()
            muxer.release()
        }
    }
}
