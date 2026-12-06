package com.aivoicestudio.ui

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.material3.Button
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.NavigationBar
import androidx.compose.material3.NavigationBarItem
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Text
import androidx.compose.material3.darkColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.unit.dp
import com.aivoicestudio.tts.MithiVoices

private val StudioDarkColors = darkColorScheme(
    primary = Color(0xFF6366F1),
    secondary = Color(0xFF7C3AED),
    background = Color(0xFF070B14),
    surface = Color(0xFF0D1424),
    onBackground = Color(0xFFF1F5F9),
    onSurface = Color(0xFFF1F5F9),
)

@Composable
fun AiVoiceStudioApp() {
    var activeTab by remember { mutableStateOf("tts") }
    var selectedVoice by remember { mutableStateOf("jahnavi") }
    var scriptText by remember {
        mutableStateOf("স্বাগতম এআই ভয়েস স্টুডিওতে। আপনার কণ্ঠ, আপনার সৃজনশীলতা, অসীম সম্ভাবনা।")
    }
    var sttTranscript by remember { mutableStateOf("") }

    MaterialTheme(colorScheme = StudioDarkColors) {
        Scaffold(
            bottomBar = {
                NavigationBar(containerColor = Color(0xFF0B1120)) {
                    listOf(
                        "tts" to "TTS",
                        "stt" to "STT",
                        "subtitles" to "Subtitles",
                        "editor" to "Editor",
                        "projects" to "Projects",
                    ).forEach { (id, label) ->
                        NavigationBarItem(
                            selected = activeTab == id,
                            onClick = { activeTab = id },
                            icon = {},
                            label = { Text(label) },
                        )
                    }
                }
            },
        ) { innerPadding ->
            Column(
                modifier = Modifier
                    .fillMaxSize()
                    .padding(innerPadding)
                    .padding(16.dp),
                verticalArrangement = Arrangement.spacedBy(12.dp),
            ) {
                Text(
                    text = "AI Voice Studio",
                    style = MaterialTheme.typography.headlineSmall,
                )

                when (activeTab) {
                    "stt" -> {
                        Text(
                            text = "Offline Bangla-ASR Conformer + Silero VAD",
                            style = MaterialTheme.typography.titleMedium,
                            color = Color(0xFF818CF8),
                        )
                        OutlinedTextField(
                            value = sttTranscript,
                            onValueChange = { sttTranscript = it },
                            modifier = Modifier
                                .fillMaxWidth()
                                .weight(1f),
                            label = { Text("Recognized Transcript (Bangla / English)") },
                        )
                        Button(
                            onClick = { /* Invoke BanglaConformerAsrEngine via SAF audio/video URI */ },
                            modifier = Modifier.fillMaxWidth(),
                        ) {
                            Text("Import Audio / Video or Record Mic")
                        }
                    }

                    "subtitles" -> {
                        Text(
                            text = "Subtitle Studio (SRT / VTT / TXT)",
                            style = MaterialTheme.typography.titleMedium,
                            color = Color(0xFF818CF8),
                        )
                        Text(
                            text = "Uses SubtitleGenerator.fromAsrSegments() with overlap repair & SAF export.",
                            style = MaterialTheme.typography.bodyMedium,
                        )
                    }

                    "editor" -> {
                        Text(
                            text = "Audio Editor & MediaCodec Converter",
                            style = MaterialTheme.typography.titleMedium,
                            color = Color(0xFF818CF8),
                        )
                        Text(
                            text = "Powered by AudioConverterManager (16-48 kHz WAV & hardware AAC M4A muxing).",
                            style = MaterialTheme.typography.bodyMedium,
                        )
                    }

                    "projects" -> {
                        Text(
                            text = "Local Room Vault & Backups",
                            style = MaterialTheme.typography.titleMedium,
                            color = Color(0xFF818CF8),
                        )
                        Text(
                            text = "Version 2 Room schema with favorites, subtitlesJson, transcriptJson & SAF backups.",
                            style = MaterialTheme.typography.bodyMedium,
                        )
                    }

                    else -> {
                        OutlinedTextField(
                            value = scriptText,
                            onValueChange = { scriptText = it },
                            modifier = Modifier.fillMaxWidth(),
                            label = { Text("Bengali / English Script") },
                            minLines = 4,
                        )
                        LazyColumn(
                            modifier = Modifier.weight(1f),
                            verticalArrangement = Arrangement.spacedBy(8.dp),
                        ) {
                            items(MithiVoices.ALL) { voice ->
                                Card(
                                    onClick = { selectedVoice = voice.id },
                                    colors = CardDefaults.cardColors(
                                        containerColor = if (selectedVoice == voice.id) Color(0xFF1E293B) else Color(0xFF0D1424),
                                    ),
                                    modifier = Modifier.fillMaxWidth(),
                                ) {
                                    Row(
                                        modifier = Modifier.padding(12.dp),
                                        horizontalArrangement = Arrangement.SpaceBetween,
                                    ) {
                                        Text("${voice.displayName} (${voice.gender})")
                                        if (selectedVoice == voice.id) {
                                            Text("Selected", color = Color(0xFF818CF8))
                                        }
                                    }
                                }
                            }
                        }
                        Button(
                            onClick = { /* Trigger TtsSynthesisWorker with selectedVoice */ },
                            modifier = Modifier.fillMaxWidth(),
                        ) {
                            Text("Generate Offline Speech ($selectedVoice)")
                        }
                    }
                }
            }
        }
    }
}
