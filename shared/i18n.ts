import type { AppLanguage, NavSectionId } from './schemas';

export interface TranslationDictionary {
  brand: string;
  tagline: string;
  nav: Record<NavSectionId, string>;
  common: {
    offlineMode: string;
    onlineMode: string;
    ready: string;
    notDownloaded: string;
    downloading: string;
    paused: string;
    verifying: string;
    downloaded: string;
    error: string;
    loading: string;
    cancel: string;
    retry: string;
    save: string;
    delete: string;
    confirmDelete: string;
    exportWav: string;
    exportMp3: string;
    share: string;
    play: string;
    pause: string;
    resume: string;
    stop: string;
    maleVoices: string;
    femaleVoices: string;
    unlimitedLocalNotice: string;
    hardwareBoundNotice: string;
    installApp: string;
    themeDark: string;
    themeLight: string;
    languageLabel: string;
    noModelAction: string;
    undo: string;
    redo: string;
    copyAll: string;
    selectAll: string;
    clear: string;
    duplicate: string;
    rename: string;
  };
  home: {
    heroTitle: string;
    heroSubtitle: string;
    quickLaunchTitle: string;
    ttsCardDesc: string;
    sttCardDesc: string;
    srtCardDesc: string;
    editorCardDesc: string;
    recentProjects: string;
    noProjectsYet: string;
    createFirstTts: string;
    storageAndRuntime: string;
    availableModels: string;
    modelStatusReady: string;
    modelStatusMissing: string;
  };
  tts: {
    title: string;
    subtitle: string;
    editorPlaceholder: string;
    paste: string;
    clear: string;
    selectAll: string;
    formattingPreview: string;
    scriptHistory: string;
    noHistory: string;
    words: string;
    characters: string;
    sentences: string;
    paragraphs: string;
    languageMode: string;
    bengali: string;
    english: string;
    voiceSection: string;
    selectedVoice: string;
    previewSample: string;
    controlsTitle: string;
    speechSpeed: string;
    pitchShift: string;
    outputVolume: string;
    paragraphPause: string;
    generationScope: string;
    scopeSentence: string;
    scopeParagraph: string;
    scopeFull: string;
    generateButton: string;
    generatingProgress: string;
    segmentQueue: string;
    playbackTitle: string;
    playbackSpeed: string;
    outputFilename: string;
    downloadRequiredTitle: string;
    downloadRequiredBody: string;
    goToModelManager: string;
    benchmarkTitle: string;
    benchmarkDesc: string;
  };
  stt: {
    title: string;
    subtitle: string;
    audioTab: string;
    videoTab: string;
    liveMicTab: string;
    importAudio: string;
    importVideo: string;
    recordStart: string;
    recordPause: string;
    recordResume: string;
    recordStop: string;
    liveStart: string;
    liveStop: string;
    transcribeNow: string;
    languageLabel: string;
    langBn: string;
    langEn: string;
    langMixed: string;
    langAuto: string;
    applyPunctuation: string;
    enableNoiseFilter: string;
    digitStyleLabel: string;
    rawTranscript: string;
    editedTranscript: string;
    sendToSubtitles: string;
    exportTxt: string;
    exportSrt: string;
    exportVtt: string;
    sentenceSplit: string;
    paragraphSplit: string;
    findReplaceTitle: string;
    missingModelWarning: string;
    privacyNote: string;
  };
  subtitles: {
    title: string;
    subtitle: string;
    importSrt: string;
    autoSegment: string;
    fixOverlaps: string;
    addCue: string;
    mergeNext: string;
    splitCue: string;
    offsetLabel: string;
    applyOffset: string;
    maxCharsLabel: string;
    maxLinesLabel: string;
    minDurLabel: string;
    maxDurLabel: string;
    fontPreviewLabel: string;
    videoPreviewTitle: string;
    loadVideo: string;
    searchPlaceholder: string;
    replacePlaceholder: string;
    replaceAll: string;
  };
  editor: {
    title: string;
    subtitle: string;
    trimSection: string;
    advancedTools: string;
    cutSelection: string;
    splitAtCursor: string;
    mergeTrack: string;
    removeSilence: string;
    noiseReduce: string;
    normalizePeak: string;
    fadeInLabel: string;
    fadeOutLabel: string;
    speedLabel: string;
    converterTitle: string;
    converterSubtitle: string;
    targetFormat: string;
    bitrateLabel: string;
    sampleRateLabel: string;
    channelsLabel: string;
    convertButton: string;
  };
  models: {
    title: string;
    subtitle: string;
    downloadModel: string;
    pauseDownload: string;
    resumeDownload: string;
    cancelDownload: string;
    deleteModel: string;
    verifyChecksum: string;
    checksumVerified: string;
    checksumPending: string;
    licenseLabel: string;
    sizeLabel: string;
    storageLabel: string;
    languagesLabel: string;
    devicesLabel: string;
    offlineBlockedTitle: string;
    offlineBlockedBody: string;
  };
  projects: {
    title: string;
    subtitle: string;
    exportBackup: string;
    importBackup: string;
    openInEditor: string;
    emptyTitle: string;
    emptyBody: string;
    searchPlaceholder: string;
    allTypes: string;
    favoritesOnly: string;
    regenerateTts: string;
    includeAudioToggle: string;
    restorePreviewTitle: string;
    conflictStrategyLabel: string;
  };
  settings: {
    title: string;
    subtitle: string;
    generalTitle: string;
    audioDefaultsTitle: string;
    networkTitle: string;
    privacyTitle: string;
    storageTitle: string;
    clearCache: string;
    wipeAllData: string;
    androidCapabilityNote: string;
  };
  errors: {
    modelUnavailable: string;
    offlineDownloadBlocked: string;
    insufficientStorage: string;
    emptyText: string;
    encodingFailed: string;
    interrupted: string;
  };
}

export const TRANSLATIONS: Record<AppLanguage, TranslationDictionary> = {
  en: {
    brand: 'AI Voice Studio',
    tagline: 'Your Voice, Your Creativity, Unlimited Possibilities.',
    nav: {
      home: 'Home',
      tts: 'Text to Speech',
      stt: 'Speech to Text',
      subtitles: 'Subtitle Studio',
      editor: 'Audio Editor',
      projects: 'My Projects',
      voices: 'Voice Library',
      models: 'Model Manager',
      settings: 'Settings',
      about: 'About Developer',
    },
    common: {
      offlineMode: 'Offline Mode',
      onlineMode: 'Online Mode',
      ready: 'Ready',
      notDownloaded: 'Not Downloaded',
      downloading: 'Downloading',
      paused: 'Paused',
      verifying: 'Verifying SHA-256',
      downloaded: 'Downloaded & Verified',
      error: 'Error',
      loading: 'Loading',
      cancel: 'Cancel',
      retry: 'Retry',
      save: 'Save Project',
      delete: 'Delete',
      confirmDelete: 'Confirm Delete',
      exportWav: 'Export WAV (24 kHz)',
      exportMp3: 'Export MP3',
      share: 'Share Audio',
      play: 'Play',
      pause: 'Pause',
      resume: 'Resume',
      stop: 'Stop',
      maleVoices: 'Male Voices',
      femaleVoices: 'Female Voices',
      unlimitedLocalNotice:
        '100% Free & Open-Source On-Device Processing — No credits, coins, subscriptions, or usage quotas.',
      hardwareBoundNotice:
        'Actual processing speed and maximum practical media length depend on device CPU/GPU, available RAM, storage, and battery.',
      installApp: 'Install App',
      themeDark: 'Dark',
      themeLight: 'Light',
      languageLabel: 'Language',
      noModelAction: 'Open Model Manager',
      undo: 'Undo',
      redo: 'Redo',
      copyAll: 'Copy All',
      selectAll: 'Select All',
      clear: 'Clear',
      duplicate: 'Duplicate',
      rename: 'Rename',
    },
    home: {
      heroTitle: 'On-Device Bengali & English Voice Studio',
      heroSubtitle:
        'Synthesize natural Bengali & English voices, transcribe audio/video and live mic locally with Bangla-ASR & Whisper ONNX, time synchronized subtitles, edit & convert audio, and keep every file private on your device.',
      quickLaunchTitle: 'Studio Workspaces',
      ttsCardDesc: '10 Bengali & English voices powered by on-device Mithi ONNX inference.',
      sttCardDesc: 'Offline Bengali Conformer + Whisper ONNX audio, video, and live mic transcription.',
      srtCardDesc: 'SRT/VTT/TXT subtitle editor with local video overlay preview and timing sync.',
      editorCardDesc: 'Cut, split, merge, remove silence, denoise, and convert WAV/MP3/OGG/FLAC/M4A.',
      recentProjects: 'Recent Local Projects',
      noProjectsYet: 'No saved audio projects yet.',
      createFirstTts: 'Open Text to Speech',
      storageAndRuntime: 'Local Storage & Engine Status',
      availableModels: 'Verified Open-Source Models',
      modelStatusReady: 'Cached locally — ready for offline execution',
      modelStatusMissing: 'Download required once in Online Mode',
    },
    tts: {
      title: 'Text to Speech Studio',
      subtitle: 'Real on-device synthesis using Oomni/Mithi v1 Edge (ONNX, Apache-2.0) at 24 kHz.',
      editorPlaceholder:
        'বাংলা বা ইংরেজি স্ক্রিপ্ট লিখুন বা পেস্ট করুন... (Write or paste Bengali, English, or mixed text here)',
      paste: 'Paste',
      clear: 'Clear',
      selectAll: 'Select All',
      formattingPreview: 'Chunk Preview',
      scriptHistory: 'Script History',
      noHistory: 'Autosaved scripts will appear here.',
      words: 'Words',
      characters: 'Characters',
      sentences: 'Sentences',
      paragraphs: 'Paragraphs',
      languageMode: 'Synthesis Language',
      bengali: 'Bengali (বাংলা)',
      english: 'English',
      voiceSection: 'Voice Selection (10 Profiles)',
      selectedVoice: 'Selected',
      previewSample: 'Preview Voice',
      controlsTitle: 'Acoustic & Segmentation Controls',
      speechSpeed: 'Speech Speed',
      pitchShift: 'Pitch Shift (semitones)',
      outputVolume: 'Output Gain',
      paragraphPause: 'Paragraph Pause',
      generationScope: 'Generation Scope',
      scopeSentence: 'First Sentence',
      scopeParagraph: 'First Paragraph',
      scopeFull: 'Full Script',
      generateButton: 'Generate Speech Locally',
      generatingProgress: 'Synthesizing Segments',
      segmentQueue: 'Segment Processing Queue',
      playbackTitle: 'Master Audio Preview & Export',
      playbackSpeed: 'Playback Rate',
      outputFilename: 'Export File Name',
      downloadRequiredTitle: 'On-Device TTS Model Not Downloaded Yet',
      downloadRequiredBody:
        'To synthesize speech offline without cloud APIs, download Oomni/Mithi v1 Edge (~45 MB) once in Model Manager with your consent.',
      goToModelManager: 'Download in Model Manager',
      benchmarkTitle: 'Voice Quality Validation Suite',
      benchmarkDesc:
        'Load real-world Bengali, mixed English, numbers, and long-paragraph test scripts to evaluate all 10 voices directly.',
    },
    stt: {
      title: 'Speech to Text Studio',
      subtitle:
        'On-device speech recognition for Bengali, English, and mixed audio/video using Bangla-ASR Conformer + Silero VAD & Whisper Tiny ONNX.',
      audioTab: 'Audio File & Mic Recorder',
      videoTab: 'Video to Text',
      liveMicTab: 'Live Speech to Text',
      importAudio: 'Import Audio (MP3, WAV, M4A, AAC, OGG, FLAC)',
      importVideo: 'Import Video (MP4, MOV, MKV, WebM)',
      recordStart: 'Start Mic Recording',
      recordPause: 'Pause Recording',
      recordResume: 'Resume Recording',
      recordStop: 'Stop Recording',
      liveStart: 'Start Live Transcription',
      liveStop: 'Stop Live Transcription',
      transcribeNow: 'Transcribe Locally',
      languageLabel: 'Recognition Language',
      langBn: 'Bengali (Bangla-ASR)',
      langEn: 'English (Whisper ONNX)',
      langMixed: 'Mixed BN + EN (Hybrid)',
      langAuto: 'Auto Detect',
      applyPunctuation: 'Bengali Punctuation & Cleanup (।)',
      enableNoiseFilter: '80 Hz High-Pass & Gain Filter',
      digitStyleLabel: 'Number Format',
      rawTranscript: 'Original Raw Transcript',
      editedTranscript: 'Editable Transcript',
      sendToSubtitles: 'Send to Subtitle Studio',
      exportTxt: 'Export .TXT',
      exportSrt: 'Export .SRT',
      exportVtt: 'Export .VTT',
      sentenceSplit: 'Split Sentences',
      paragraphSplit: 'Split Paragraphs',
      findReplaceTitle: 'Find & Replace',
      missingModelWarning:
        'Download Bangla-ASR Conformer (~145 MB) for Bengali and/or Whisper Tiny ONNX (~43 MB) for English/mixed speech in Model Manager.',
      privacyNote:
        '100% Local Processing — Video and microphone audio stay on your device and are never uploaded externally.',
    },
    subtitles: {
      title: 'Subtitle Studio & Video Preview',
      subtitle:
        'Create, import, customize, synchronize, and preview SRT, WebVTT, and TXT subtitles with real video playback.',
      importSrt: 'Import .SRT / .VTT',
      autoSegment: 'Auto-Wrap & Re-Segment',
      fixOverlaps: 'Fix Overlaps',
      addCue: 'Add Cue',
      mergeNext: 'Merge Next',
      splitCue: 'Split Cue',
      offsetLabel: 'Timing Shift (ms)',
      applyOffset: 'Apply Shift',
      maxCharsLabel: 'Max Chars / Line',
      maxLinesLabel: 'Max Lines',
      minDurLabel: 'Min Duration (ms)',
      maxDurLabel: 'Max Duration (ms)',
      fontPreviewLabel: 'Subtitle Typography',
      videoPreviewTitle: 'Synchronized Video Subtitle Preview',
      loadVideo: 'Load Local Video',
      searchPlaceholder: 'Search cue text...',
      replacePlaceholder: 'Replace with...',
      replaceAll: 'Replace All',
    },
    editor: {
      title: 'Advanced Audio Editor & Converter',
      subtitle:
        'Non-destructive & step-history editing: trim, cut, split, merge, silence removal, noise gate, normalize, speed, and local format conversion.',
      trimSection: 'Selection & Timeline Editing',
      advancedTools: 'DSP & Segment Actions',
      cutSelection: 'Cut Selection',
      splitAtCursor: 'Split at Playhead',
      mergeTrack: 'Merge Audio File',
      removeSilence: 'Remove Silence (VAD)',
      noiseReduce: 'Spectral High-Pass Denoise',
      normalizePeak: 'Peak Normalize (-0.5 dBFS)',
      fadeInLabel: 'Fade In (ms)',
      fadeOutLabel: 'Fade Out (ms)',
      speedLabel: 'Playback / Time Speed',
      converterTitle: 'Local Audio Format Converter (FFmpeg WASM + LAME)',
      converterSubtitle:
        'Convert decoded audio locally to WAV, MP3, OGG, FLAC, M4A, or WebM with selectable sample rate, channels, and bitrate.',
      targetFormat: 'Output Format',
      bitrateLabel: 'Target Bitrate',
      sampleRateLabel: 'Sample Rate',
      channelsLabel: 'Channels',
      convertButton: 'Convert & Export Audio',
    },
    models: {
      title: 'Open-Source Model Manager',
      subtitle:
        'Download, pause, resume, verify SHA-256 checksums, and manage local ONNX TTS & ASR models stored in Cache Storage.',
      downloadModel: 'Download Model',
      pauseDownload: 'Pause',
      resumeDownload: 'Resume',
      cancelDownload: 'Cancel',
      deleteModel: 'Delete Local Copy',
      verifyChecksum: 'Verify SHA-256',
      checksumVerified: 'SHA-256 Verified',
      checksumPending: 'Unverified',
      licenseLabel: 'License',
      sizeLabel: 'Download Size',
      storageLabel: 'Storage Needed',
      languagesLabel: 'Languages',
      devicesLabel: 'Supported Platforms',
      offlineBlockedTitle: 'Offline Mode Active',
      offlineBlockedBody:
        'Switch to Online Mode to download or update models. Already-downloaded models continue working offline.',
    },
    projects: {
      title: 'My Projects & Voice History',
      subtitle:
        'Search, filter, favorite, duplicate, rename, regenerate TTS voices, and manage portable backups with restore preview.',
      exportBackup: 'Export Backup JSON',
      importBackup: 'Import / Restore Backup',
      openInEditor: 'Open in Audio Editor',
      emptyTitle: 'Your local project vault is empty',
      emptyBody:
        'Generate speech in Text to Speech, transcribe in Speech to Text, or save edited audio to see projects here.',
      searchPlaceholder: 'Search by title, script, voice, or tag...',
      allTypes: 'All Categories',
      favoritesOnly: 'Favorites Only',
      regenerateTts: 'Regenerate TTS',
      includeAudioToggle: 'Include Audio Buffers in Backup',
      restorePreviewTitle: 'Backup Validation & Restore Preview',
      conflictStrategyLabel: 'When Project ID Already Exists',
    },
    settings: {
      title: 'Studio Settings',
      subtitle: 'Configure language, theme, audio defaults, offline mode, and local privacy.',
      generalTitle: 'Interface & Localization',
      audioDefaultsTitle: 'Default Audio Export',
      networkTitle: 'Hybrid Networking',
      privacyTitle: 'Privacy & Permissions',
      storageTitle: 'Storage & Cache Management',
      clearCache: 'Clear Temporary Cache',
      wipeAllData: 'Delete All Local Data',
      androidCapabilityNote:
        'Native Android Kotlin/Jetpack Compose/Room source project is included in /android. Compilation to an .apk requires Android Studio / Gradle outside this web container.',
    },
    errors: {
      modelUnavailable:
        'Model is not downloaded or failed verification. Open Model Manager to download Oomni/Mithi v1 Edge.',
      offlineDownloadBlocked:
        'Cannot download model files while Offline Mode is enabled. Switch to Online Mode first.',
      insufficientStorage: 'Insufficient local browser storage quota to store model files.',
      emptyText: 'Please enter Bengali or English text before generating speech.',
      encodingFailed: 'Audio encoding failed. Try exporting as 24 kHz WAV.',
      interrupted: 'Processing was cancelled or interrupted. Completed segments were preserved.',
    },
  },
  bn: {
    brand: 'এআই ভয়েস স্টুডিও',
    tagline: 'আপনার কণ্ঠ, আপনার সৃজনশীলতা, অসীম সম্ভাবনা।',
    nav: {
      home: 'হোম',
      tts: 'টেক্সট টু স্পিচ',
      stt: 'স্পিচ টু টেক্সট',
      subtitles: 'সাবটাইটেল স্টুডিও',
      editor: 'অডিও এডিটর',
      projects: 'আমার প্রজেক্ট',
      voices: 'ভয়েস লাইব্রেরি',
      models: 'মডেল ম্যানেজার',
      settings: 'সেটিংস',
      about: 'ডেভেলপার পরিচিতি',
    },
    common: {
      offlineMode: 'অফলাইন মোড',
      onlineMode: 'অনলাইন মোড',
      ready: 'প্রস্তুত',
      notDownloaded: 'ডাউনলোড করা হয়নি',
      downloading: 'ডাউনলোড হচ্ছে',
      paused: 'বিরতি',
      verifying: 'SHA-256 যাচাই হচ্ছে',
      downloaded: 'ডাউনলোড ও যাচাইকৃত',
      error: 'ত্রুটি',
      loading: 'লোড হচ্ছে',
      cancel: 'বাতিল',
      retry: 'পুনরায় চেষ্টা',
      save: 'প্রজেক্ট সংরক্ষণ',
      delete: 'মুছুন',
      confirmDelete: 'মুছে ফেলা নিশ্চিত করুন',
      exportWav: 'WAV এক্সপোর্ট (২৪ kHz)',
      exportMp3: 'MP3 এক্সপোর্ট',
      share: 'অডিও শেয়ার',
      play: 'চালান',
      pause: 'থামান',
      resume: 'পুনরায় চালান',
      stop: 'বন্ধ করুন',
      maleVoices: 'পুরুষ কণ্ঠ',
      femaleVoices: 'নারী কণ্ঠ',
      unlimitedLocalNotice:
        '১০০% ফ্রি ও ওপেন-সোর্স অন-ডিভাইস প্রসেসিং — কোনো ক্রেডিট, কয়েন, সাবস্ক্রিপশন বা দৈনিক সীমা নেই।',
      hardwareBoundNotice:
        'প্রকৃত প্রসেসিং গতি ও সর্বোচ্চ মিডিয়ার দৈর্ঘ্য আপনার ডিভাইসের প্রসেসর, র‍্যাম, স্টোরেজ ও ব্যাটারির ওপর নির্ভর করে।',
      installApp: 'অ্যাপ ইনস্টল',
      themeDark: 'ডার্ক',
      themeLight: 'লাইট',
      languageLabel: 'ভাষা',
      noModelAction: 'মডেল ম্যানেজারে যান',
      undo: 'আনডু',
      redo: 'রিডু',
      copyAll: 'সব কপি',
      selectAll: 'সব নির্বাচন',
      clear: 'পরিষ্কার করুন',
      duplicate: 'ডুপ্লিকেট',
      rename: 'নাম পরিবর্তন',
    },
    home: {
      heroTitle: 'অন-ডিভাইস বাংলা ও ইংরেজি ভয়েস স্টুডিও',
      heroSubtitle:
        '১০টি ওপেন-সোর্স কণ্ঠে অফলাইনে বাংলা ও ইংরেজি ভয়েস তৈরি করুন, Bangla-ASR ও Whisper ONNX দিয়ে অডিও/ভিডিও থেকে লেখা ও সাবটাইটেল বানান এবং সব ফাইল ডিভাইসে সুরক্ষিত রাখুন।',
      quickLaunchTitle: 'স্টুডিও ওয়ার্কস্পেস',
      ttsCardDesc: 'অন-ডিভাইস Mithi ONNX ইঞ্জিনে ১০টি বাংলা ও ইংরেজি কণ্ঠ।',
      sttCardDesc: 'অফলাইন Bangla-ASR Conformer ও Whisper ONNX দিয়ে অডিও, ভিডিও ও লাইভ মাইক ট্রান্সক্রিপশন।',
      srtCardDesc: 'ভিডিও ওভারলে প্রিভিউ ও টাইমিং সিঙ্কসহ SRT/VTT/TXT সাবটাইটেল স্টুডিও।',
      editorCardDesc: 'কাট, স্প্লিট, মার্জ, সাইলেন্স রিমুভ, নয়েজ কমানো ও WAV/MP3/OGG/FLAC/M4A রূপান্তর।',
      recentProjects: 'সাম্প্রতিক স্থানীয় প্রজেক্ট',
      noProjectsYet: 'এখনো কোনো অডিও প্রজেক্ট সংরক্ষণ করা হয়নি।',
      createFirstTts: 'টেক্সট টু স্পিচ খুলুন',
      storageAndRuntime: 'স্টোরেজ ও ইঞ্জিন অবস্থা',
      availableModels: 'যাচাইকৃত ওপেন-সোর্স মডেল',
      modelStatusReady: 'ডিভাইসে সংরক্ষিত — অফলাইন কাজের জন্য প্রস্তুত',
      modelStatusMissing: 'প্রথমবার অনলাইন মোডে ডাউনলোড করা প্রয়োজন',
    },
    tts: {
      title: 'টেক্সট টু স্পিচ স্টুডিও',
      subtitle: 'Oomni/Mithi v1 Edge (ONNX, Apache-2.0) মডেলে ২৪ kHz অন-ডিভাইস ভয়েস জেনারেশন।',
      editorPlaceholder: 'এখানে বাংলা, ইংরেজি বা মিশ্র টেক্সট লিখুন বা পেস্ট করুন...',
      paste: 'পেস্ট',
      clear: 'মুছুন',
      selectAll: 'সব নির্বাচন',
      formattingPreview: 'সেগমেন্ট প্রিভিউ',
      scriptHistory: 'স্ক্রিপ্ট ইতিহাস',
      noHistory: 'স্বয়ংক্রিয়ভাবে সংরক্ষিত স্ক্রিপ্ট এখানে দেখা যাবে।',
      words: 'শব্দ',
      characters: 'অক্ষর',
      sentences: 'বাক্য',
      paragraphs: 'অনুচ্ছেদ',
      languageMode: 'উচ্চারণের ভাষা',
      bengali: 'বাংলা (Bengali)',
      english: 'ইংরেজি (English)',
      voiceSection: 'কণ্ঠ নির্বাচন (১০টি প্রোফাইল)',
      selectedVoice: 'নির্বাচিত',
      previewSample: 'নমুনা শুনুন',
      controlsTitle: 'কণ্ঠ ও সেগমেন্ট নিয়ন্ত্রণ',
      speechSpeed: 'বলার গতি',
      pitchShift: 'পিচ পরিবর্তন (সেমিটোন)',
      outputVolume: 'ভলিউম গেইন',
      paragraphPause: 'অনুচ্ছেদের বিরতি',
      generationScope: 'জেনারেশন পরিসর',
      scopeSentence: 'প্রথম বাক্য',
      scopeParagraph: 'প্রথম অনুচ্ছেদ',
      scopeFull: 'সম্পূর্ণ স্ক্রিপ্ট',
      generateButton: 'ডিভাইসে ভয়েস তৈরি করুন',
      generatingProgress: 'সেগমেন্ট প্রসেস হচ্ছে',
      segmentQueue: 'সেগমেন্ট প্রসেসিং সারি',
      playbackTitle: 'অডিও প্রিভিউ ও এক্সপোর্ট',
      playbackSpeed: 'প্লেব্যাক গতি',
      outputFilename: 'ফাইলের নাম',
      downloadRequiredTitle: 'অন-ডিভাইস টিটিএস মডেল এখনো ডাউনলোড করা হয়নি',
      downloadRequiredBody:
        'ক্লাউড এপিআই ছাড়া অফলাইনে ভয়েস তৈরি করতে আপনার সম্মতিতে মডেল ম্যানেজার থেকে Oomni/Mithi v1 Edge (~৪৫ MB) একবার ডাউনলোড করুন।',
      goToModelManager: 'মডেল ম্যানেজার থেকে ডাউনলোড করুন',
      benchmarkTitle: 'ভয়েস মান যাচাইকরণ',
      benchmarkDesc:
        'প্রমিত বাংলা, কথোপকথন, সংবাদ, সংখ্যা ও দীর্ঘ অনুচ্ছেদ দিয়ে ১০টি কণ্ঠ সরাসরি পরীক্ষা করুন।',
    },
    stt: {
      title: 'স্পিচ টু টেক্সট স্টুডিও',
      subtitle:
        'Bangla-ASR Conformer + Silero VAD এবং Whisper Tiny ONNX ব্যবহার করে বাংলা, ইংরেজি ও মিশ্র অডিও/ভিডিও থেকে অফলাইনে টেক্সট রূপান্তর।',
      audioTab: 'অডিও ফাইল ও মাইক রেকর্ডিং',
      videoTab: 'ভিডিও থেকে টেক্সট',
      liveMicTab: 'লাইভ স্পিচ টু টেক্সট',
      importAudio: 'অডিও ফাইল আনুন (MP3, WAV, M4A, AAC, OGG, FLAC)',
      importVideo: 'ভিডিও ফাইল আনুন (MP4, MOV, MKV, WebM)',
      recordStart: 'মাইক রেকর্ডিং শুরু',
      recordPause: 'রেকর্ডিং বিরতি',
      recordResume: 'পুনরায় রেকর্ড',
      recordStop: 'রেকর্ডিং বন্ধ',
      liveStart: 'লাইভ ট্রান্সক্রিপশন শুরু',
      liveStop: 'লাইভ ট্রান্সক্রিপশন বন্ধ',
      transcribeNow: 'ডিভাইসে ট্রান্সক্রাইব করুন',
      languageLabel: 'শনাক্তকরণের ভাষা',
      langBn: 'বাংলা (Bangla-ASR)',
      langEn: 'ইংরেজি (Whisper ONNX)',
      langMixed: 'মিশ্র বাংলা + ইংরেজি',
      langAuto: 'স্বয়ংক্রিয় শনাক্তকরণ',
      applyPunctuation: 'বাংলা বিরামচিহ্ন ও দাঁড়ি (।) সংশোধন',
      enableNoiseFilter: '৮০ Hz হাই-পাস ও নয়েজ ফিল্টার',
      digitStyleLabel: 'সংখ্যা বিন্যাস',
      rawTranscript: 'মূল অপরিবর্তিত লেখা',
      editedTranscript: 'সম্পাদনাযোগ্য লেখা',
      sendToSubtitles: 'সাবটাইটেল স্টুডিওতে পাঠান',
      exportTxt: '.TXT এক্সপোর্ট',
      exportSrt: '.SRT এক্সপোর্ট',
      exportVtt: '.VTT এক্সপোর্ট',
      sentenceSplit: 'বাক্য বিভাজন',
      paragraphSplit: 'অনুচ্ছেদ বিভাজন',
      findReplaceTitle: 'খুঁজুন ও পরিবর্তন করুন',
      missingModelWarning:
        'বাংলার জন্য Bangla-ASR Conformer (~১৪৫ MB) অথবা ইংরেজির জন্য Whisper Tiny ONNX (~৪৩ MB) মডেল ম্যানেজার থেকে ডাউনলোড করুন।',
      privacyNote:
        '১০০% স্থানীয় প্রসেসিং — আপনার ভিডিও বা মাইক্রোফোন অডিও কখনোই সার্ভারে আপলোড হয় না।',
    },
    subtitles: {
      title: 'সাবটাইটেল স্টুডিও ও ভিডিও প্রিভিউ',
      subtitle:
        'স্থানীয়ভাবে SRT, WebVTT ও TXT সাবটাইটেল তৈরি, সম্পাদনা, টাইমিং সিঙ্ক এবং ভিডিওর ওপর সরাসরি প্রিভিউ দেখুন।',
      importSrt: '.SRT / .VTT আনুন',
      autoSegment: 'অটো-র‍্যাপ ও পুনঃবিভাজন',
      fixOverlaps: 'ওভারল্যাপ ঠিক করুন',
      addCue: 'নতুন কিউ যোগ',
      mergeNext: 'পরেরটির সাথে যুক্ত',
      splitCue: 'ভাগ করুন',
      offsetLabel: 'সময়ের পার্থক্য (ms)',
      applyOffset: 'সময়ে প্রয়োগ করুন',
      maxCharsLabel: 'প্রতি লাইনে সর্বোচ্চ অক্ষর',
      maxLinesLabel: 'সর্বোচ্চ লাইন',
      minDurLabel: 'সর্বনিম্ন স্থায়িত্ব (ms)',
      maxDurLabel: 'সর্বোচ্চ স্থায়িত্ব (ms)',
      fontPreviewLabel: 'সাবটাইটেল ফন্ট ও আকার',
      videoPreviewTitle: 'ভিডিও ও সাবটাইটেল সিঙ্ক প্রিভিউ',
      loadVideo: 'ভিডিও ফাইল লোড করুন',
      searchPlaceholder: 'সাবটাইটেল খুঁজুন...',
      replacePlaceholder: 'নতুন লেখা...',
      replaceAll: 'সব পরিবর্তন করুন',
    },
    editor: {
      title: 'অ্যাডভান্সড অডিও এডিটর ও কনভার্টার',
      subtitle:
        'আনডু/রিডু সমর্থিত অডিও এডিটিং: ট্রিম, কাট, স্প্লিট, মার্জ, সাইলেন্স রিমুভ, নয়েজ ফিল্টার, নরমালাইজ ও ফরম্যাট রূপান্তর।',
      trimSection: 'টাইমলাইন ও অংশ নির্বাচন',
      advancedTools: 'ডিএসপি ও সেগমেন্ট টুলস',
      cutSelection: 'নির্বাচিত অংশ কাটুন',
      splitAtCursor: 'প্লেহেডে ভাগ করুন',
      mergeTrack: 'অন্য অডিও যোগ করুন',
      removeSilence: 'নীরবতা বাদ দিন (VAD)',
      noiseReduce: 'নয়েজ ও হাম ফিল্টার',
      normalizePeak: 'পিক নরমালাইজ (-০.৫ dBFS)',
      fadeInLabel: 'ফেড ইন (ms)',
      fadeOutLabel: 'ফেড আউট (ms)',
      speedLabel: 'গতি পরিবর্তন',
      converterTitle: 'অডিও ফরম্যাট কনভার্টার (FFmpeg WASM + LAME)',
      converterSubtitle:
        'WAV, MP3, OGG, FLAC, M4A বা WebM ফরম্যাটে স্যাম্পল রেট, চ্যানেল ও বিটরেট নির্বাচন করে স্থানীয়ভাবে রূপান্তর করুন।',
      targetFormat: 'আউটপুট ফরম্যাট',
      bitrateLabel: 'বিটরেট',
      sampleRateLabel: 'স্যাম্পল রেট',
      channelsLabel: 'চ্যানেল',
      convertButton: 'রূপান্তর ও এক্সপোর্ট করুন',
    },
    models: {
      title: 'ওপেন-সোর্স মডেল ম্যানেজার',
      subtitle:
        'টিটিএস ও এসটিটি ONNX মডেল ডাউনলোড, পজ, রিজিউম, SHA-256 চেকসাম যাচাই এবং স্থানীয় ক্যাশ স্টোরেজ পরিচালনা করুন।',
      downloadModel: 'মডেল ডাউনলোড',
      pauseDownload: 'বিরতি',
      resumeDownload: 'পুনরায় শুরু',
      cancelDownload: 'বাতিল',
      deleteModel: 'স্থানীয় কপি মুছুন',
      verifyChecksum: 'SHA-256 যাচাই',
      checksumVerified: 'SHA-256 যাচাইকৃত',
      checksumPending: 'অযাচাইকৃত',
      licenseLabel: 'লাইসেন্স',
      sizeLabel: 'ডাউনলোড আকার',
      storageLabel: 'প্রয়োজনীয় স্টোরেজ',
      languagesLabel: 'সমর্থিত ভাষা',
      devicesLabel: 'সমর্থিত প্ল্যাটফর্ম',
      offlineBlockedTitle: 'অফলাইন মোড চালু আছে',
      offlineBlockedBody:
        'নতুন মডেল ডাউনলোড বা আপডেট করতে অনলাইন মোডে যান। ইতোমধ্যে ডাউনলোড করা মডেল অফলাইনেই চলবে।',
    },
    projects: {
      title: 'আমার প্রজেক্ট ও ভয়েস ইতিহাস',
      subtitle:
        'অনুসন্ধান, তারিখ ও বিভাগ ফিল্টার, প্রিয় তালিকা, ডুপ্লিকেট, রিজেনারেট এবং প্রিভিউসহ ব্যাকআপ/রিস্টোর পরিচালনা করুন।',
      exportBackup: 'JSON ব্যাকআপ এক্সপোর্ট',
      importBackup: 'ব্যাকআপ ইমপোর্ট / রিস্টোর',
      openInEditor: 'অডিও এডিটরে খুলুন',
      emptyTitle: 'কোনো সংরক্ষিত প্রজেক্ট নেই',
      emptyBody: 'টেক্সট টু স্পিচ, স্পিচ টু টেক্সট বা অডিও এডিটর থেকে কাজ করে প্রজেক্ট সংরক্ষণ করুন।',
      searchPlaceholder: 'শিরোনাম, স্ক্রিপ্ট, কণ্ঠ বা ট্যাগ খুঁজুন...',
      allTypes: 'সব বিভাগ',
      favoritesOnly: 'শুধু প্রিয়',
      regenerateTts: 'পুনরায় টিটিএস তৈরি',
      includeAudioToggle: 'ব্যাকআপে অডিও ডেটা অন্তর্ভুক্ত করুন',
      restorePreviewTitle: 'ব্যাকআপ যাচাই ও রিস্টোর প্রিভিউ',
      conflictStrategyLabel: 'একই আইডির প্রজেক্ট থাকলে',
    },
    settings: {
      title: 'স্টুডিও সেটিংস',
      subtitle: 'ভাষা, থিম, ডিফল্ট অডিও ফরম্যাট, অফলাইন মোড এবং গোপনীয়তা নির্ধারণ করুন।',
      generalTitle: 'ইন্টারফেস ও ভাষা',
      audioDefaultsTitle: 'ডিফল্ট অডিও এক্সপোর্ট',
      networkTitle: 'হাইব্রিড নেটওয়ার্কিং',
      privacyTitle: 'গোপনীয়তা ও অনুমতি',
      storageTitle: 'স্টোরেজ ও ক্যাশ পরিচালনা',
      clearCache: 'অস্থায়ী ক্যাশ পরিষ্কার করুন',
      wipeAllData: 'সব স্থানীয় ডেটা মুছুন',
      androidCapabilityNote:
        'নেটিভ অ্যান্ড্রয়েড Kotlin/Jetpack Compose/Room সোর্স কোড /android ফোল্ডারে রয়েছে। .apk বিল্ড করতে Android Studio বা Gradle প্রয়োজন।',
    },
    errors: {
      modelUnavailable:
        'মডেল ডাউনলোড করা হয়নি বা যাচাই ব্যর্থ হয়েছে। মডেল ম্যানেজার থেকে প্রয়োজনীয় মডেল ডাউনলোড করুন।',
      offlineDownloadBlocked:
        'অফলাইন মোড চালু থাকায় মডেল ডাউনলোড করা যাচ্ছে না। অনুগ্রহ করে অনলাইন মোডে যান।',
      insufficientStorage: 'মডেল সংরক্ষণের জন্য ব্রাউজারে পর্যাপ্ত স্টোরেজ নেই।',
      emptyText: 'অডিও তৈরি করার আগে অনুগ্রহ করে বাংলা বা ইংরেজি টেক্সট লিখুন।',
      encodingFailed: 'অডিও এনকোডিং ব্যর্থ হয়েছে। ২৪ kHz WAV হিসেবে এক্সপোর্ট করে দেখুন।',
      interrupted: 'প্রসেসিং বাতিল বা বিঘ্নিত হয়েছে। সম্পন্ন হওয়া সেগমেন্টগুলো সংরক্ষিত আছে।',
    },
  },
};
