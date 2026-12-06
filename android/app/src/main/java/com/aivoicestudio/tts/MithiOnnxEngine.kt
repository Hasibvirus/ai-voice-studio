package com.aivoicestudio.tts

import ai.onnxruntime.OrtEnvironment
import ai.onnxruntime.OrtSession
import android.content.Context
import android.media.AudioAttributes
import android.media.AudioFocusRequest
import android.media.AudioFormat
import android.media.AudioManager
import android.media.AudioTrack
import android.net.Uri
import java.io.File
import java.io.OutputStream
import java.nio.ByteBuffer
import java.nio.ByteOrder
import kotlin.math.max
import kotlin.math.min

data class MithiVoice(
    val id: String,
    val displayName: String,
    val gender: String,
    val speakerIndex: Int,
)

object MithiVoices {
    val ALL = listOf(
        MithiVoice("satvik", "Satvik", "male", 0),
        MithiVoice("charvi", "Charvi", "female", 1),
        MithiVoice("ahana", "Ahana", "female", 2),
        MithiVoice("vaidehi", "Vaidehi", "female", 3),
        MithiVoice("malini", "Malini", "female", 4),
        MithiVoice("jahnavi", "Jahnavi", "female", 5),
        MithiVoice("anirban", "Anirban", "male", 6),
        MithiVoice("nakul", "Nakul", "male", 7),
        MithiVoice("vasant", "Vasant", "male", 8),
        MithiVoice("siddhant", "Siddhant", "male", 9),
    )
}

/**
 * On-device ONNX Runtime Mobile engine for Oomni/Mithi v1 Edge (24 kHz mono).
 * Manages AudioFocus, local model files in app-specific storage, and SAF WAV export.
 */
class MithiOnnxEngine(private val context: Context) {
    private val env: OrtEnvironment = OrtEnvironment.getEnvironment()
    private var bertSession: OrtSession? = null
    private var readerSession: OrtSession? = null
    private var writerMemSession: OrtSession? = null
    private var writerKvSession: OrtSession? = null
    private var decoderSession: OrtSession? = null
    private var audioTrack: AudioTrack? = null

    fun loadFromModelDir(modelDir: File) {
        val opts = OrtSession.SessionOptions().apply {
            setIntraOpNumThreads(Runtime.getRuntime().availableProcessors().coerceIn(2, 4))
        }
        val required = listOf("bert.onnx", "reader.onnx", "writer_mem.onnx", "writer_kv.onnx", "decoder.onnx")
        required.forEach { name ->
            val file = File(modelDir, name)
            require(file.exists()) { "Missing ONNX artifact: ${file.absolutePath}" }
        }
        bertSession = env.createSession(File(modelDir, "bert.onnx").absolutePath, opts)
        readerSession = env.createSession(File(modelDir, "reader.onnx").absolutePath, opts)
        writerMemSession = env.createSession(File(modelDir, "writer_mem.onnx").absolutePath, opts)
        writerKvSession = env.createSession(File(modelDir, "writer_kv.onnx").absolutePath, opts)
        decoderSession = env.createSession(File(modelDir, "decoder.onnx").absolutePath, opts)
    }

    fun playPcm24kWithAudioFocus(samples: FloatArray) {
        val audioManager = context.getSystemService(Context.AUDIO_SERVICE) as AudioManager
        val attrs = AudioAttributes.Builder()
            .setUsage(AudioAttributes.USAGE_MEDIA)
            .setContentType(AudioAttributes.CONTENT_TYPE_SPEECH)
            .build()

        val focusRequest = AudioFocusRequest.Builder(AudioManager.AUDIOFOCUS_GAIN_TRANSIENT)
            .setAudioAttributes(attrs)
            .setOnAudioFocusChangeListener { change ->
                if (change == AudioManager.AUDIOFOCUS_LOSS || change == AudioManager.AUDIOFOCUS_LOSS_TRANSIENT) {
                    audioTrack?.pause()
                }
            }
            .build()

        if (audioManager.requestAudioFocus(focusRequest) != AudioManager.AUDIOFOCUS_REQUEST_GRANTED) {
            return
        }

        val pcm16 = ShortArray(samples.size) { i ->
            val clamped = max(-1f, min(1f, samples[i]))
            (clamped * 32767f).toInt().toShort()
        }

        val minBuf = AudioTrack.getMinBufferSize(
            24000,
            AudioFormat.CHANNEL_OUT_MONO,
            AudioFormat.ENCODING_PCM_16BIT,
        )
        audioTrack?.release()
        audioTrack = AudioTrack.Builder()
            .setAudioAttributes(attrs)
            .setAudioFormat(
                AudioFormat.Builder()
                    .setEncoding(AudioFormat.ENCODING_PCM_16BIT)
                    .setSampleRate(24000)
                    .setChannelMask(AudioFormat.CHANNEL_OUT_MONO)
                    .build(),
            )
            .setBufferSizeInBytes(max(minBuf, pcm16.size * 2))
            .setTransferMode(AudioTrack.MODE_STATIC)
            .build()
            .apply {
                write(pcm16, 0, pcm16.size)
                play()
            }
    }

    fun exportWavToSafUri(uri: Uri, samples: FloatArray, sampleRate: Int = 24000) {
        context.contentResolver.openOutputStream(uri)?.use { out ->
            writeWav(out, samples, sampleRate)
        }
    }

    private fun writeWav(out: OutputStream, samples: FloatArray, sampleRate: Int) {
        val dataSize = samples.size * 2
        val header = ByteBuffer.allocate(44).order(ByteOrder.LITTLE_ENDIAN).apply {
            put("RIFF".toByteArray())
            putInt(36 + dataSize)
            put("WAVE".toByteArray())
            put("fmt ".toByteArray())
            putInt(16)
            putShort(1)
            putShort(1)
            putInt(sampleRate)
            putInt(sampleRate * 2)
            putShort(2)
            putShort(16)
            put("data".toByteArray())
            putInt(dataSize)
        }
        out.write(header.array())
        val pcmBuf = ByteBuffer.allocate(dataSize).order(ByteOrder.LITTLE_ENDIAN)
        samples.forEach { s ->
            val clamped = max(-1f, min(1f, s))
            pcmBuf.putShort((clamped * 32767f).toInt().toShort())
        }
        out.write(pcmBuf.array())
    }

    fun close() {
        audioTrack?.release()
        bertSession?.close()
        readerSession?.close()
        writerMemSession?.close()
        writerKvSession?.close()
        decoderSession?.close()
    }
}
