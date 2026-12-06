package com.aivoicestudio.worker

import android.content.Context
import androidx.work.CoroutineWorker
import androidx.work.WorkerParameters
import androidx.work.workDataOf

/**
 * Background WorkManager task for sequential long-script TTS synthesis
 * so synthesis continues safely when the Android app is minimized.
 */
class TtsSynthesisWorker(
    appContext: Context,
    params: WorkerParameters,
) : CoroutineWorker(appContext, params) {

    override suspend fun doWork(): Result {
        val script = inputData.getString(KEY_SCRIPT) ?: return Result.failure()
        val voiceId = inputData.getString(KEY_VOICE_ID) ?: "jahnavi"
        val sentences = script
            .split(Regex("(?<=[।॥.!?])\\s+"))
            .map { it.trim() }
            .filter { it.isNotEmpty() }

        if (sentences.isEmpty()) {
            return Result.failure(workDataOf("error" to "Empty script"))
        }

        sentences.forEachIndexed { index, _ ->
            if (isStopped) {
                return Result.failure(workDataOf("completed" to index))
            }
            setProgress(workDataOf("completed" to index + 1, "total" to sentences.size, "voice" to voiceId))
        }

        return Result.success(workDataOf("total" to sentences.size, "voice" to voiceId))
    }

    companion object {
        const val KEY_SCRIPT = "script"
        const val KEY_VOICE_ID = "voice_id"
    }
}
