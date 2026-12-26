import { SafeStorage } from './engine/storage.js';

export const STORAGE_KEY = 'zhuyin_play_state_v1';
export const SCHEMA_VERSION = 1;

export function createDefaultState() {
  return {
    schemaVersion: SCHEMA_VERSION,
    updatedAt: new Date().toISOString(),
    activeLevel: 1,
    settings: {
      speechRate: 0.85,
      soundFx: true,
      cooldownMs: 700,
      useTtsFallback: true,
      ttsVoiceName: '',
    },
    progress: {},
  };
}

export class ProgressStore {
  constructor(backend) {
    this.storage = new SafeStorage(STORAGE_KEY, SCHEMA_VERSION, createDefaultState(), backend);
    this.state = this.storage.load();
  }

  getState() {
    return this.state;
  }

  save() {
    this.state.updatedAt = new Date().toISOString();
    return this.storage.save(this.state);
  }

  setActiveLevel(level) {
    const normalized = Math.min(3, Math.max(1, Number(level) || 1));
    this.state.activeLevel = normalized;
    this.save();
    return normalized;
  }

  updateSettings(partial) {
    const next = { ...this.state.settings, ...partial };
    next.speechRate = Math.min(1.2, Math.max(0.6, Number(next.speechRate) || 0.85));
    next.cooldownMs = Math.min(1500, Math.max(200, Number(next.cooldownMs) || 700));
    next.soundFx = Boolean(next.soundFx);
    next.useTtsFallback = Boolean(next.useTtsFallback);
    next.ttsVoiceName = typeof next.ttsVoiceName === 'string' ? next.ttsVoiceName : '';
    this.state.settings = next;
    this.save();
    return next;
  }

  getSymbolProgress(symbolId) {
    return this.state.progress[symbolId] || {
      stars: 0,
      correctCount: 0,
      wrongCount: 0,
      lastPracticedAt: null,
    };
  }

  recordAttempt(symbolId, isCorrect) {
    const prev = this.getSymbolProgress(symbolId);
    const correctCount = prev.correctCount + (isCorrect ? 1 : 0);
    const wrongCount = prev.wrongCount + (isCorrect ? 0 : 1);
    const stars = Math.min(3, Math.floor(correctCount / 2));

    const entry = {
      stars,
      correctCount,
      wrongCount,
      lastPracticedAt: new Date().toISOString(),
    };
    this.state.progress[symbolId] = entry;
    this.save();
    return {
      entry,
      earnedNewStar: stars > prev.stars,
    };
  }

  getTotalStars() {
    return Object.values(this.state.progress).reduce((sum, item) => sum + (Number(item.stars) || 0), 0);
  }

  resetAll() {
    this.state = this.storage.reset();
    this.state.updatedAt = new Date().toISOString();
    this.storage.save(this.state);
    return this.state;
  }

  exportBackupJson() {
    return JSON.stringify(this.state, null, 2);
  }

  /**
   * Validates an imported JSON string without immediately overwriting current state,
   * allowing the Parental Gate UI to show an updatedAt comparison first.
   */
  parseBackupJson(jsonText) {
    let parsed;
    try {
      parsed = JSON.parse(jsonText);
    } catch {
      throw new Error('備份檔案不是有效的 JSON 格式');
    }

    if (!parsed || typeof parsed !== 'object' || parsed.schemaVersion !== SCHEMA_VERSION) {
      throw new Error('備份檔案版本不相容（需要 schemaVersion: 1）');
    }

    const activeLevel = Math.min(3, Math.max(1, Number(parsed.activeLevel) || 1));
    const defaults = createDefaultState();
    const settings = {
      ...defaults.settings,
      ...(parsed.settings && typeof parsed.settings === 'object' ? parsed.settings : {}),
    };

    const progress = {};
    if (parsed.progress && typeof parsed.progress === 'object') {
      for (const [id, item] of Object.entries(parsed.progress)) {
        if (!item || typeof item !== 'object') continue;
        const correctCount = Math.max(0, Number(item.correctCount) || 0);
        const wrongCount = Math.max(0, Number(item.wrongCount) || 0);
        const stars = Math.min(3, Math.max(0, Number(item.stars) ?? Math.floor(correctCount / 2)));
        progress[id] = {
          stars,
          correctCount,
          wrongCount,
          lastPracticedAt: typeof item.lastPracticedAt === 'string' ? item.lastPracticedAt : null,
        };
      }
    }

    const normalized = {
      schemaVersion: SCHEMA_VERSION,
      updatedAt: typeof parsed.updatedAt === 'string' ? parsed.updatedAt : new Date().toISOString(),
      activeLevel,
      settings: {
        speechRate: Math.min(1.2, Math.max(0.6, Number(settings.speechRate) || 0.85)),
        soundFx: Boolean(settings.soundFx),
        cooldownMs: Math.min(1500, Math.max(200, Number(settings.cooldownMs) || 700)),
        useTtsFallback: Boolean(settings.useTtsFallback),
      },
      progress,
    };

    const totalStars = Object.values(progress).reduce((sum, item) => sum + item.stars, 0);
    return {
      state: normalized,
      summary: {
        updatedAt: normalized.updatedAt,
        activeLevel: normalized.activeLevel,
        symbolCount: Object.keys(progress).length,
        totalStars,
      },
    };
  }

  applyImportedState(normalizedState) {
    this.state = normalizedState;
    this.storage.save(this.state);
    return this.state;
  }
}
