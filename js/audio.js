import { SynthAudio } from './engine/synth.js';

/**
 * Hybrid audio engine:
 * 1. Official Taiwan MOE human recordings (./assets/audio/zy_01.mp3..zy_37.mp3, CC BY 4.0)
 * 2. Pre-generated Taiwan Neural TTS MP3s for words, tone families, and encouragement
 * 3. Seamless Web Speech API fallback (lang = 'zh-TW') with parent-selectable voice
 * 4. Warm Web Audio SFX via SynthAudio (ported from neon-drift)
 * Uses a monotonic playToken to guarantee zero overlapping playback on rapid taps.
 */
export class ZhuyinAudioEngine {
  constructor(getSettings, onSpeakingChange = null) {
    this.getSettings = getSettings;
    this.onSpeakingChange = onSpeakingChange;
    this.synth = new SynthAudio(false);
    this.currentAudio = null;
    this.missingAudioFiles = new Set();
    this.voices = [];
    this.playToken = 0;

    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      const refreshVoices = () => {
        this.voices = window.speechSynthesis.getVoices() || [];
      };
      refreshVoices();
      if (typeof window.speechSynthesis.addEventListener === 'function') {
        window.speechSynthesis.addEventListener('voiceschanged', refreshVoices);
      }
    }
  }

  notifySpeaking(active) {
    if (typeof this.onSpeakingChange === 'function') {
      this.onSpeakingChange(Boolean(active));
    }
  }

  getAvailableChineseVoices() {
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      const latest = window.speechSynthesis.getVoices() || [];
      if (latest.length > 0) this.voices = latest;
    }
    return this.voices.filter((v) => v.lang && v.lang.toLowerCase().startsWith('zh'));
  }

  resolveFallbackVoice(preferredName) {
    const zhVoices = this.getAvailableChineseVoices();
    if (preferredName) {
      const exact = zhVoices.find((v) => v.name === preferredName);
      if (exact) return exact;
    }
    return (
      zhVoices.find((v) => v.lang === 'zh-TW') ||
      zhVoices.find((v) => v.lang.toLowerCase().startsWith('zh-tw')) ||
      zhVoices[0] ||
      null
    );
  }

  syncSettings() {
    const s = this.getSettings();
    this.synth.setMuted(!s.soundFx);
    return s;
  }

  stopSpeech() {
    this.playToken += 1;
    this.notifySpeaking(false);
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

  speakTts(text, token = null) {
    const settings = this.syncSettings();
    if (!settings.useTtsFallback) return Promise.resolve(false);
    if (typeof window === 'undefined' || !('speechSynthesis' in window) || typeof SpeechSynthesisUtterance === 'undefined') {
      return Promise.resolve(false);
    }

    if (token === null) {
      this.stopSpeech();
      token = this.playToken;
    }

    return new Promise((resolve) => {
      if (token !== this.playToken) {
        resolve(false);
        return;
      }
      try {
        const utter = new SpeechSynthesisUtterance(text);
        utter.lang = 'zh-TW';
        utter.rate = settings.speechRate || 0.85;
        utter.pitch = 1.04;
        const voice = this.resolveFallbackVoice(settings.ttsVoiceName);
        if (voice) utter.voice = voice;
        utter.onend = () => resolve(true);
        utter.onerror = () => resolve(false);
        window.speechSynthesis.speak(utter);
      } catch {
        resolve(false);
      }
    });
  }

  playAudioFile(audioPath, token) {
    const settings = this.syncSettings();
    if (!audioPath || this.missingAudioFiles.has(audioPath) || typeof Audio === 'undefined') {
      return Promise.resolve(false);
    }

    return new Promise((resolve) => {
      if (token !== this.playToken) {
        resolve(false);
        return;
      }
      const audio = new Audio(audioPath);
      // Gentle playbackRate adjustment for recorded clips (keep natural human pitch)
      const rate = Number(settings.speechRate) || 0.85;
      audio.playbackRate = Math.min(1.15, Math.max(0.85, rate / 0.85));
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
          if (this.currentAudio === audio) this.currentAudio = null;
          resolve(false);
        });
      }
    });
  }

  async playAudioFileOrTts(audioPath, fallbackText) {
    this.stopSpeech();
    const token = this.playToken;
    this.notifySpeaking(true);
    try {
      const played = await this.playAudioFile(audioPath, token);
      if (played || token !== this.playToken) return played;
      return await this.speakTts(fallbackText, token);
    } finally {
      if (token === this.playToken) this.notifySpeaking(false);
    }
  }

  playSymbol(symbolObj) {
    if (!symbolObj) return Promise.resolve(false);
    return this.playAudioFileOrTts(`./assets/audio/${symbolObj.id}.mp3`, symbolObj.tts_hint);
  }

  async playExploreWord(symbolObj, wordObj, wordIndex = 0) {
    if (!symbolObj || !wordObj) return false;
    this.stopSpeech();
    const token = this.playToken;
    this.notifySpeaking(true);

    try {
      // Play official MOE symbol sound first, then clear Neural TTS word clip
      const symPlayed = await this.playAudioFile(`./assets/audio/${symbolObj.id}.mp3`, token);
      if (token !== this.playToken) return false;

      const wordPath = `./assets/audio/${symbolObj.id}_w${wordIndex + 1}.mp3`;
      if (symPlayed) {
        await new Promise((r) => setTimeout(r, 140));
        if (token !== this.playToken) return false;
        const wordPlayed = await this.playAudioFile(wordPath, token);
        if (wordPlayed || token !== this.playToken) return wordPlayed;
        return await this.speakTts(wordObj.word, token);
      }

      const hint = symbolObj.tts_hint;
      return await this.speakTts(`${hint}，${wordObj.word}的${hint}`, token);
    } finally {
      if (token === this.playToken) this.notifySpeaking(false);
    }
  }

  playToneItem(family, toneItem) {
    if (!toneItem) return Promise.resolve(false);
    const text = `${toneItem.char}，${toneItem.phrase}`;
    const audioPath = family
      ? `./assets/audio/${family.id}_${toneItem.toneId}.mp3`
      : null;
    return this.playAudioFileOrTts(audioPath, text);
  }

  playEncourageRetry() {
    return this.playAudioFileOrTts('./assets/audio/encourage_retry.mp3', '再聽一次喔');
  }
}
