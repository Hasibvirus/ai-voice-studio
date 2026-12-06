import React, { useState } from 'react';
import {
  AudioWaveform,
  Captions,
  Cpu,
  FolderOpen,
  Home,
  Info,
  Menu,
  Mic,
  Moon,
  Settings,
  Sliders,
  Sun,
  Users,
  Volume2,
  Wifi,
  WifiOff,
  X,
} from 'lucide-react';
import type { NavSectionId } from '@/shared/schemas';
import { PWAInstallButton } from '@/src/components/PWAInstallButton';
import { StudioProvider, useStudio } from '@/src/context/StudioContext';
import { AboutView } from '@/src/views/AboutView';
import { AudioEditorView } from '@/src/views/AudioEditorView';
import { HomeView } from '@/src/views/HomeView';
import { ModelManagerView } from '@/src/views/ModelManagerView';
import { ProjectsView } from '@/src/views/ProjectsView';
import { SettingsView } from '@/src/views/SettingsView';
import { SpeechToTextView } from '@/src/views/SpeechToTextView';
import { SubtitleStudioView } from '@/src/views/SubtitleStudioView';
import { TextToSpeechView } from '@/src/views/TextToSpeechView';
import { VoiceLibraryView } from '@/src/views/VoiceLibraryView';

const NAV_ITEMS: { id: NavSectionId; icon: React.ComponentType<{ className?: string }> }[] = [
  { id: 'home', icon: Home },
  { id: 'tts', icon: Volume2 },
  { id: 'stt', icon: Mic },
  { id: 'subtitles', icon: Captions },
  { id: 'editor', icon: Sliders },
  { id: 'projects', icon: FolderOpen },
  { id: 'voices', icon: Users },
  { id: 'models', icon: Cpu },
  { id: 'settings', icon: Settings },
  { id: 'about', icon: Info },
];

const StudioShell: React.FC = () => {
  const {
    activeNav,
    setActiveNav,
    settings,
    updateSettings,
    t,
    networkMode,
    browserOnline,
    bannerError,
    setBannerError,
  } = useStudio();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const navigateTo = (id: NavSectionId) => {
    setActiveNav(id);
    setMobileMenuOpen(false);
  };

  const renderView = () => {
    switch (activeNav) {
      case 'home':
        return <HomeView />;
      case 'tts':
        return <TextToSpeechView />;
      case 'stt':
        return <SpeechToTextView />;
      case 'subtitles':
        return <SubtitleStudioView />;
      case 'editor':
        return <AudioEditorView />;
      case 'projects':
        return <ProjectsView />;
      case 'voices':
        return <VoiceLibraryView />;
      case 'models':
        return <ModelManagerView />;
      case 'settings':
        return <SettingsView />;
      case 'about':
        return <AboutView />;
    }
  };

  const toggleLanguage = () => {
    updateSettings({ appLanguage: settings.appLanguage === 'en' ? 'bn' : 'en' });
  };

  const toggleTheme = () => {
    updateSettings({ theme: settings.theme === 'dark' ? 'light' : 'dark' });
  };

  const toggleNetworkPreference = () => {
    updateSettings({ preferOfflineMode: !settings.preferOfflineMode });
  };

  return (
    <div className="min-h-screen flex flex-col lg:flex-row bg-slate-50 text-slate-900 dark:bg-[#070B14] dark:text-slate-100">
      {/* Desktop Left Sidebar */}
      <aside className="hidden lg:flex lg:flex-col lg:w-64 lg:shrink-0 lg:sticky lg:top-0 lg:h-screen border-r border-slate-200 dark:border-slate-800/90 bg-white dark:bg-[#0B1120]">
        <div className="px-5 py-5 border-b border-slate-200 dark:border-slate-800/90 flex items-center gap-3">
          <div className="w-8 h-8 rounded-lg bg-gradient-to-br from-violet-600 to-blue-600 flex items-center justify-center text-white shrink-0">
            <AudioWaveform className="w-4 h-4" />
          </div>
          <span className="font-display text-base font-bold tracking-tight text-slate-900 dark:text-white whitespace-nowrap truncate">
            {t.brand}
          </span>
        </div>

        <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-1" aria-label="Main navigation">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = activeNav === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => navigateTo(item.id)}
                className={`w-full flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition-colors whitespace-nowrap ${
                  active
                    ? 'bg-indigo-600 text-white'
                    : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800/70 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span className="truncate">{t.nav[item.id]}</span>
              </button>
            );
          })}
        </nav>

        {/* Sidebar Utilities */}
        <div className="p-4 border-t border-slate-200 dark:border-slate-800/90 space-y-2.5">
          <PWAInstallButton label={t.common.installApp} />

          <button
            type="button"
            onClick={toggleNetworkPreference}
            disabled={!browserOnline}
            className="w-full flex items-center justify-between rounded-lg border border-slate-200 dark:border-slate-800 px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800/70 disabled:opacity-60"
          >
            <span className="inline-flex items-center gap-2">
              {networkMode === 'offline' ? (
                <WifiOff className="w-3.5 h-3.5 text-amber-500" />
              ) : (
                <Wifi className="w-3.5 h-3.5 text-emerald-500" />
              )}
              <span>{networkMode === 'offline' ? t.common.offlineMode : t.common.onlineMode}</span>
            </span>
          </button>

          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={toggleLanguage}
              className="flex items-center justify-center rounded-lg border border-slate-200 dark:border-slate-800 px-2.5 py-2 text-xs font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800/70"
            >
              {settings.appLanguage === 'en' ? 'বাংলা' : 'English'}
            </button>
            <button
              type="button"
              onClick={toggleTheme}
              className="flex items-center justify-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-800 px-2.5 py-2 text-xs font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800/70"
              aria-label="Toggle theme"
            >
              {settings.theme === 'dark' ? (
                <>
                  <Sun className="w-3.5 h-3.5" />
                  <span>{t.common.themeLight}</span>
                </>
              ) : (
                <>
                  <Moon className="w-3.5 h-3.5" />
                  <span>{t.common.themeDark}</span>
                </>
              )}
            </button>
          </div>
        </div>
      </aside>

      {/* Mobile Compact Header (<= 56px) */}
      <header className="lg:hidden sticky top-0 z-30 h-14 px-4 border-b border-slate-200 dark:border-slate-800 bg-white/95 dark:bg-[#0B1120]/95 backdrop-blur-md flex items-center justify-between gap-4">
        <button
          type="button"
          onClick={() => navigateTo('home')}
          className="flex items-center gap-2.5 min-w-0"
        >
          <div className="w-7 h-7 rounded-md bg-gradient-to-br from-violet-600 to-blue-600 flex items-center justify-center text-white shrink-0">
            <AudioWaveform className="w-4 h-4" />
          </div>
          <span className="font-display text-sm font-bold text-slate-900 dark:text-white truncate">
            {t.brand}
          </span>
        </button>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={toggleLanguage}
            className="rounded-lg border border-slate-300 dark:border-slate-700 px-2.5 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200"
          >
            {settings.appLanguage === 'en' ? 'বাং' : 'EN'}
          </button>
          <button
            type="button"
            onClick={() => setMobileMenuOpen(true)}
            className="p-2 rounded-lg text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
            aria-label="Open navigation menu"
          >
            <Menu className="w-5 h-5" />
          </button>
        </div>
      </header>

      {/* Mobile Slide-Over Navigation Drawer */}
      {mobileMenuOpen && (
        <div className="lg:hidden fixed inset-0 z-50 flex">
          <div
            className="fixed inset-0 bg-black/60 backdrop-blur-sm"
            onClick={() => setMobileMenuOpen(false)}
          />
          <div className="relative z-10 w-72 max-w-[85vw] h-full bg-white dark:bg-[#0B1120] border-r border-slate-200 dark:border-slate-800 flex flex-col">
            <div className="px-4 h-14 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
              <span className="font-display text-sm font-bold text-slate-900 dark:text-white">
                {t.brand}
              </span>
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                className="p-2 rounded-lg text-slate-500 hover:text-slate-900 dark:hover:text-white"
                aria-label="Close navigation menu"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <nav className="flex-1 overflow-y-auto p-3 space-y-1">
              {NAV_ITEMS.map((item) => {
                const Icon = item.icon;
                const active = activeNav === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => navigateTo(item.id)}
                    className={`w-full flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium ${
                      active
                        ? 'bg-indigo-600 text-white'
                        : 'text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                    }`}
                  >
                    <Icon className="w-4 h-4 shrink-0" />
                    <span>{t.nav[item.id]}</span>
                  </button>
                );
              })}
            </nav>
            <div className="p-4 border-t border-slate-200 dark:border-slate-800 space-y-2.5">
              <PWAInstallButton label={t.common.installApp} />
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={toggleNetworkPreference}
                  disabled={!browserOnline}
                  className="rounded-lg border border-slate-300 dark:border-slate-700 px-2.5 py-2 text-xs font-medium text-slate-700 dark:text-slate-200"
                >
                  {networkMode === 'offline' ? 'Offline' : 'Online'}
                </button>
                <button
                  type="button"
                  onClick={toggleTheme}
                  className="rounded-lg border border-slate-300 dark:border-slate-700 px-2.5 py-2 text-xs font-medium text-slate-700 dark:text-slate-200"
                >
                  {settings.theme === 'dark' ? t.common.themeLight : t.common.themeDark}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Main Content Area */}
      <main className="flex-1 min-w-0 px-4 py-6 sm:px-6 lg:px-10 lg:py-8 pb-24 lg:pb-10">
        <div className="max-w-6xl mx-auto space-y-6">
          {bannerError && (
            <div className="rounded-xl border border-red-500/40 bg-red-500/10 px-4 py-3 flex items-center justify-between gap-3 text-xs text-red-700 dark:text-red-300">
              <span>{bannerError}</span>
              <button
                type="button"
                onClick={() => setBannerError(null)}
                className="underline shrink-0"
              >
                Dismiss
              </button>
            </div>
          )}

          {renderView()}
        </div>
      </main>

      {/* Mobile Compact Bottom Tab Bar (56px, total sticky height < 15% viewport) */}
      <nav
        className="lg:hidden fixed bottom-0 left-0 right-0 z-30 h-14 border-t border-slate-200 dark:border-slate-800 bg-white/95 dark:bg-[#0B1120]/95 backdrop-blur-md grid grid-cols-4 items-center"
        aria-label="Mobile quick navigation"
      >
        {(
          [
            { id: 'home', icon: Home, label: t.nav.home },
            { id: 'tts', icon: Volume2, label: 'TTS' },
            { id: 'models', icon: Cpu, label: 'Models' },
            { id: 'projects', icon: FolderOpen, label: 'Projects' },
          ] as const
        ).map((tab) => {
          const Icon = tab.icon;
          const active = activeNav === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => navigateTo(tab.id)}
              className={`flex flex-col items-center justify-center gap-0.5 h-full text-[11px] font-medium ${
                active
                  ? 'text-indigo-600 dark:text-indigo-400'
                  : 'text-slate-500 dark:text-slate-400'
              }`}
            >
              <Icon className="w-4 h-4" />
              <span className="truncate max-w-[72px]">{tab.label}</span>
            </button>
          );
        })}
      </nav>
    </div>
  );
};

export default function App() {
  return (
    <StudioProvider>
      <StudioShell />
    </StudioProvider>
  );
}
