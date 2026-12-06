package com.aivoicestudio.subtitle

import com.aivoicestudio.asr.AsrSegmentResult
import kotlin.math.max
import kotlin.math.min

data class SubtitleCue(
    val id: String,
    val startMs: Long,
    val endMs: Long,
    val text: String,
    val confidence: Double? = null,
)

object SubtitleGenerator {
    fun formatSrtTimestamp(ms: Long): String {
        val safe = max(0L, ms)
        val hours = safe / 3_600_000
        val minutes = (safe % 3_600_000) / 60_000
        val seconds = (safe % 60_000) / 1_000
        val millis = safe % 1_000
        return "%02d:%02d:%02d,%03d".format(hours, minutes, seconds, millis)
    }

    fun formatVttTimestamp(ms: Long): String = formatSrtTimestamp(ms).replace(',', '.')

    fun wrapLines(text: String, maxCharsPerLine: Int = 42, maxLines: Int = 2): String {
        val words = text.trim().split(Regex("\\s+")).filter { it.isNotEmpty() }
        if (words.isEmpty()) return ""
        val lines = mutableListOf<String>()
        var current = ""
        for (word in words) {
            val candidate = if (current.isEmpty()) word else "$current $word"
            if (candidate.length <= maxCharsPerLine || current.isEmpty()) {
                current = candidate
            } else {
                lines.add(current)
                current = word
            }
        }
        if (current.isNotEmpty()) lines.add(current)
        return lines.take(maxLines).joinToString("\n")
    }

    fun fromAsrSegments(
        segments: List<AsrSegmentResult>,
        maxCharsPerLine: Int = 42,
        maxLines: Int = 2,
    ): List<SubtitleCue> =
        segments.mapIndexed { idx, seg ->
            val start = max(0L, (seg.startSec * 1000.0).toLong())
            val end = max(start + 700L, (seg.endSec * 1000.0).toLong())
            SubtitleCue(
                id = "cue_${idx + 1}",
                startMs = start,
                endMs = end,
                text = wrapLines(seg.text, maxCharsPerLine, maxLines),
                confidence = seg.confidence,
            )
        }

    fun resolveOverlaps(cues: List<SubtitleCue>, minGapMs: Long = 40L): List<SubtitleCue> {
        val sorted = cues.sortedBy { it.startMs }.toMutableList()
        for (i in 0 until sorted.size - 1) {
            val cur = sorted[i]
            val next = sorted[i + 1]
            if (cur.endMs + minGapMs > next.startMs) {
                sorted[i] = cur.copy(endMs = max(cur.startMs + 250L, min(cur.endMs, next.startMs - minGapMs)))
            }
        }
        return sorted
    }

    fun toSrt(cues: List<SubtitleCue>): String =
        cues.mapIndexed { idx, cue ->
            "${idx + 1}\n${formatSrtTimestamp(cue.startMs)} --> ${formatSrtTimestamp(cue.endMs)}\n${cue.text}"
        }.joinToString("\n\n")

    fun toVtt(cues: List<SubtitleCue>): String =
        "WEBVTT\n\n" + cues.joinToString("\n\n") { cue ->
            "${formatVttTimestamp(cue.startMs)} --> ${formatVttTimestamp(cue.endMs)}\n${cue.text}"
        }
}
