import { SynthAudio } from './engine/synth.js';

/**
 * Dual-mode audio engine:
 * 1. Pre-recorded short MP3 in ./assets/audio/{id}.mp3 (preferred)
 * 2. Seamless Web Speech API fallback (lang = 'zh-TW', using tts_hint)
 * 3. Warm Web Audio SFX via SynthAudio (ported from neon-drift)
 * Always cancels any active utterance/audio before playing to prevent overlap.
 */
export class ZhuyinAudioEngine {
  constructor(getSettings) {
    this.getSettings = getSettings;
    this.synth = new SynthAudio(false);
    this.currentAudio = null;
    this.missingAudioFiles = new Set();
    this.preferredVoice = null;

    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      const pickVoice = () => {
        const voices = window.speechSynthesis.getVoices() || [];
        this.preferredVoice =
          voices.find((v) => v.lang === 'zh-TW') ||
          voices.find((v) => v.lang && v.lang.toLowerCase().startsWith('zh-tw')) ||
          voices.find((v) => v.lang && v.lang.toLowerCase().startsWith('zh')) ||
          null;
      };
      pickVoice();
      if (typeof window.speechSynthesis.addEventListener === 'function') {
        window.speechSynthesis.addEventListener('voiceschanged', pickVoice);
      }
    }
  }

  syncSettings() {
    const s = this.getSettings();
    this.synth.setMuted(!s.soundFx);
    return s;
  }

  stopSpeech() {
    if (this.currentAudio) {
      try {
        this.currentAudio.pause();
        this.currentAudio.currentTime = 0;
      } catch {
        // ignore
      }
      this.currentAudio = null;
    }
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      try {
        window.speechSynthesis.cancel();
      } catch {
        // ignore
      }
    }
  }

  unlock() {
    this.synth.unlock();
  }

  playTap() {
    this.syncSettings();
    this.synth.playTap();
  }

  playCorrect() {
    this.syncSettings();
    this.synth.playCorrect();
  }

  playGentleRetry() {
    this.syncSettings();
    this.synth.playGentleRetry();
  }

  playRoundComplete() {
    this.syncSettings();
    this.synth.playRoundComplete();
  }

  playToneSlide(shape) {
    this.syncSettings();
    this.synth.playToneSlide(shape);
  }

  speakTts(text) {
    const settings = this.syncSettings();
    if (!settings.useTtsFallback) return Promise.resolve(false);
    if (typeof window === 'undefined' || !('speechSynthesis' in window) || typeof SpeechSynthesisUtterance === 'undefined') {
      return Promise.resolve(false);
    }

    this.stopSpeech();

    return new Promise((resolve) => {
      try {
        const utter = new SpeechSynthesisUtterance(text);
        utter.lang = 'zh-TW';
        utter.rate = settings.speechRate || 0.85;
        utter.pitch = 1.05;
        if (this.preferredVoice) {
          utter.voice = this.preferredVoice;
        }
        utter.onend = () => resolve(true);
        utter.onerror = () => resolve(false);
        window.speechSynthesis.speak(utter);
      } catch {
        resolve(false);
      }
    });
  }

  async playAudioFileOrTts(audioPath, fallbackText) {
    this.syncSettings();
    this.stopSpeech();

    if (audioPath && !this.missingAudioFiles.has(audioPath) && typeof Audio !== 'undefined') {
      const played = await new Promise((resolve) => {
        const audio = new Audio(audioPath);
        this.currentAudio = audio;

        const cleanup = () => {
          audio.onended = null;
          audio.onerror = null;
        };

        audio.onended = () => {
          cleanup();
          if (this.currentAudio === audio) this.currentAudio = null;
          resolve(true);
        };
        audio.onerror = () => {
          cleanup();
          this.missingAudioFiles.add(audioPath);
          if (this.currentAudio === audio) this.currentAudio = null;
          resolve(false);
        };

        const p = audio.play();
        if (p && typeof p.catch === 'function') {
          p.catch(() => {
            cleanup();
            this.missingAudioFiles.add(audioPath);
            if (this.currentAudio === audio) this.currentAudio = null;
            resolve(false);
          });
        }
      });

      if (played) return true;
    }

    return this.speakTts(fallbackText);
  }

  playSymbol(symbolObj) {
    if (!symbolObj) return Promise.resolve(false);
    return this.playAudioFileOrTts(`./assets/audio/${symbolObj.id}.mp3`, symbolObj.tts_hint);
  }

  playExploreWord(symbolObj, wordObj) {
    if (!symbolObj || !wordObj) return Promise.resolve(false);
    const hint = symbolObj.tts_hint;
    const text = `${hint}，${wordObj.word}的${hint}`;
    return this.speakTts(text);
  }

  playToneItem(toneItem) {
    if (!toneItem) return Promise.resolve(false);
    const text = `${toneItem.char}，${toneItem.phrase}`;
    return this.playAudioFileOrTts(`./assets/audio/${toneItem.toneId}_${toneItem.char}.mp3`, text);
  }

  playEncourageRetry() {
    return this.speakTts('再聽一次喔');
  }
}
