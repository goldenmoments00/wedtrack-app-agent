const STORAGE_PREFIX = 'wedtrack_staff_';
const tokens = new Map<string, string>();
const TOKEN_KEYS = new Set(['live_session', 'auth_token']);

export const SecureStorage = {
  async setItem(key: string, value: string): Promise<void> {
    if (TOKEN_KEYS.has(key)) {
      tokens.set(key, value);
      return;
    }
    try {
      if (typeof window !== 'undefined') window.localStorage.setItem(`${STORAGE_PREFIX}${key}`, value);
    } catch {
      throw new Error('Could not save app preferences.');
    }
  },

  async getItem(key: string): Promise<string | null> {
    if (TOKEN_KEYS.has(key)) return tokens.get(key) ?? null;
    try {
      return typeof window === 'undefined' ? null : window.localStorage.getItem(`${STORAGE_PREFIX}${key}`);
    } catch {
      throw new Error('Could not read app preferences.');
    }
  },

  async removeItem(key: string): Promise<void> {
    if (TOKEN_KEYS.has(key)) {
      tokens.delete(key);
      return;
    }
    try {
      if (typeof window !== 'undefined') window.localStorage.removeItem(`${STORAGE_PREFIX}${key}`);
    } catch {
      throw new Error('Could not clear app preferences.');
    }
  },
};
