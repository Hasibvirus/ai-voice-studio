package com.aivoicestudio.asr

import ai.onnxruntime.OnnxTensor
import ai.onnxruntime.OrtEnvironment
import ai.onnxruntime.OrtSession
import java.io.File
import java.nio.FloatBuffer
import kotlin.math.exp
import kotlin.math.max
import kotlin.math.min

data class AsrSegmentResult(
    val startSec: Double,
    val endSec: Double,
    val text: String,
    val confidence: Double,
)

/**
 * On-device ONNX Runtime Mobile engine for isratarna/Bangla-ASR (Conformer CTC int8 + Silero VAD).
 * Operates strictly offline against local model artifacts in app-specific storage.
 */
class BanglaConformerAsrEngine {
    private val env: OrtEnvironment = OrtEnvironment.getEnvironment()
    private var conformsSession: OrtSession? = null
    private var vadSession: OrtSession? = null
    private var tokens: List<String> = emptyList()

    fun loadFromModelDir(modelDir: File) {
        val opts = OrtSession.SessionOptions().apply {
            setIntraOpNumThreads(Runtime.getRuntime().availableProcessors().coerceIn(2, 4))
        }
        val modelFile = File(modelDir, "model.int8.onnx")
        val vadFile = File(modelDir, "silero_vad.onnx")
        val tokenFile = File(modelDir, "tokens.txt")

        require(modelFile.exists()) { "Missing Conformer ASR model: ${modelFile.absolutePath}" }
        require(vadFile.exists()) { "Missing Silero VAD model: ${vadFile.absolutePath}" }
        require(tokenFile.exists()) { "Missing tokens.txt: ${tokenFile.absolutePath}" }

        conformsSession = env.createSession(modelFile.absolutePath, opts)
        vadSession = env.createSession(vadFile.absolutePath, opts)
        tokens = tokenFile.readLines().map { line ->
            val parts = line.split(" ")
            parts.dropLast(1).joinToString(" ")
        }
    }

    /**
     * Decodes [1, T, V] CTC logits into Bengali text and computes genuine mean token softmax probability.
     */
    fun decodeCtcLogits(logits: Array<FloatArray>, blankId: Int = 1024): Pair<String, Double> {
        val pieces = StringBuilder()
        var prevId = -1
        var confSum = 0.0
        var confCount = 0

        for (frame in logits) {
            var bestId = 0
            var bestVal = Float.NEGATIVE_INFINITY
            for (v in frame.indices) {
                if (frame[v] > bestVal) {
                    bestVal = frame[v]
                    bestId = v
                }
            }
            if (bestId != blankId && bestId != prevId && bestId < tokens.size) {
                pieces.append(tokens[bestId])
                var sumExp = 0.0
                for (v in frame.indices) {
                    sumExp += exp((frame[v] - bestVal).toDouble())
                }
                val prob = 1.0 / max(1.0, sumExp)
                confSum += prob
                confCount++
            }
            prevId = bestId
        }

        val text = pieces.toString().replace("\u2581", " ").trim()
        val avgConf = if (confCount > 0) min(1.0, max(0.0, confSum / confCount)) else 0.0
        return text to avgConf
    }

    /**
     * Runs Silero VAD probability pass over 16 kHz mono frames (512 samples = 32 ms).
     */
    fun detectSpeechIntervals16k(pcm16k: FloatArray, threshold: Float = 0.45f): List<Pair<Int, Int>> {
        val session = vadSession ?: return listOf(0 to pcm16k.size)
        val winSize = 512
        var h = FloatArray(2 * 1 * 64)
        var c = FloatArray(2 * 1 * 64)
        val intervals = mutableListOf<Pair<Int, Int>>()
        var triggered = false
        var segStart = 0

        val srTensor = OnnxTensor.createTensor(env, longArrayOf(16000L))
        try {
            var idx = 0
            while (idx + winSize <= pcm16k.size) {
                val frame = FloatArray(winSize + 64)
                if (idx >= 64) {
                    System.arraycopy(pcm16k, idx - 64, frame, 0, 64)
                }
                System.arraycopy(pcm16k, idx, frame, 64, winSize)

                val xT = OnnxTensor.createTensor(env, FloatBuffer.wrap(frame), longArrayOf(1, frame.size.toLong()))
                val hT = OnnxTensor.createTensor(env, FloatBuffer.wrap(h), longArrayOf(2, 1, 64))
                val cT = OnnxTensor.createTensor(env, FloatBuffer.wrap(c), longArrayOf(2, 1, 64))

                session.run(mapOf("input" to xT, "sr" to srTensor, "h" to hT, "c" to cT)).use { out ->
                    val prob = (out[0].value as Array<FloatArray>)[0][0]
                    h = flattenState(out[1].value)
                    c = flattenState(out[2].value)
                    if (prob >= threshold && !triggered) {
                        triggered = true
                        segStart = max(0, idx - 1600)
                    } else if (prob < threshold - 0.12f && triggered) {
                        triggered = false
                        intervals.add(segStart to min(pcm16k.size, idx + 1600))
                    }
                }
                xT.close()
                hT.close()
                cT.close()
                idx += winSize
            }
            if (triggered) {
                intervals.add(segStart to pcm16k.size)
            }
        } finally {
            srTensor.close()
        }
        return intervals
    }

    @Suppress("UNCHECKED_CAST")
    private fun flattenState(raw: Any): FloatArray {
        val outer = raw as Array<Array<FloatArray>>
        val flat = FloatArray(2 * 64)
        System.arraycopy(outer[0][0], 0, flat, 0, 64)
        System.arraycopy(outer[1][0], 0, flat, 64, 64)
        return flat
    }

    fun close() {
        conformsSession?.close()
        vadSession?.close()
    }
}
