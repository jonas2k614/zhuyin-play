/**
 * Schema-versioned local storage helper ported from neon-drift's src/engine/storage.ts
 * with safe fallback for private browsing, quota errors, or non-DOM test environments.
 */
function deepClone(value) {
  if (typeof structuredClone === 'function') {
    return structuredClone(value);
  }
  return JSON.parse(JSON.stringify(value));
}

export class SafeStorage {
  /**
   * @param {string} key
   * @param {number} schemaVersion
   * @param {Record<string, any>} defaults
   * @param {Storage | null} [backend]
   */
  constructor(key, schemaVersion, defaults, backend) {
    this.key = key;
    this.schemaVersion = schemaVersion;
    this.defaults = defaults;
    if (backend !== undefined) {
      this.backend = backend;
    } else if (typeof window !== 'undefined' && typeof window.localStorage !== 'undefined') {
      this.backend = window.localStorage;
    } else {
      this.backend = null;
    }
  }

  load() {
    if (!this.backend) {
      return deepClone(this.defaults);
    }
    try {
      const raw = this.backend.getItem(this.key);
      if (!raw) return deepClone(this.defaults);
      const parsed = JSON.parse(raw);
      if (!parsed || typeof parsed !== 'object' || parsed.schemaVersion !== this.schemaVersion) {
        return deepClone(this.defaults);
      }
      return {
        ...deepClone(this.defaults),
        ...parsed,
        settings: {
          ...(this.defaults.settings ? deepClone(this.defaults.settings) : {}),
          ...(parsed.settings && typeof parsed.settings === 'object' ? parsed.settings : {}),
        },
        progress: {
          ...(parsed.progress && typeof parsed.progress === 'object' ? parsed.progress : {}),
        },
      };
    } catch {
      return deepClone(this.defaults);
    }
  }

  save(data) {
    if (!this.backend) return false;
    try {
      const payload = {
        ...data,
        schemaVersion: this.schemaVersion,
      };
      this.backend.setItem(this.key, JSON.stringify(payload));
      return true;
    } catch {
      return false;
    }
  }

  reset() {
    if (this.backend) {
      try {
        this.backend.removeItem(this.key);
      } catch {
        // ignore storage errors
      }
    }
    return deepClone(this.defaults);
  }
}
