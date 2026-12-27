export interface TokenPair {
  accessToken: string;
  accessTokenExpiresAt: string;
  refreshToken: string;
  refreshTokenExpiresAt: string;
}

export interface StoredSession extends TokenPair {
  membershipId: string | null;
}

export interface SessionStorage {
  getItem(key: string): Promise<string | null>;
  setItem(key: string, value: string): Promise<void>;
  removeItem(key: string): Promise<void>;
}

export function isTokenPair(value: unknown): value is TokenPair {
  if (!value || typeof value !== 'object') return false;
  const pair = value as Partial<TokenPair>;
  return typeof pair.accessToken === 'string' && pair.accessToken.length > 0
    && typeof pair.refreshToken === 'string' && pair.refreshToken.length > 0
    && typeof pair.accessTokenExpiresAt === 'string' && Number.isFinite(Date.parse(pair.accessTokenExpiresAt))
    && typeof pair.refreshTokenExpiresAt === 'string' && Number.isFinite(Date.parse(pair.refreshTokenExpiresAt));
}

const SESSION_KEY = 'live_session';

export class SessionStore {
  private storage: SessionStorage;
  private session: StoredSession | null | undefined;
  private restorePromise?: Promise<void>;
  private writePromise?: Promise<void>;
  private dirty = false;
  public revision = 0;
  /** Changes at sign-in, studio choice and sign-out, not when tokens rotate: a request may only be retried within one. */
  public generation = 0;

  constructor(storage: SessionStorage) {
    this.storage = storage;
  }

  async get(): Promise<StoredSession | null> {
    if (this.session === undefined) {
      this.restorePromise ??= this.restore();
      try {
        await this.restorePromise;
      } finally {
        this.restorePromise = undefined;
      }
    }
    if (this.dirty) await this.persist();
    return this.session ?? null;
  }

  async getForSignOut(): Promise<StoredSession | null> {
    // Revocation must still use the latest pair if its secure write failed.
    if (this.session !== undefined) return this.session;
    return this.get();
  }

  private async restore(): Promise<void> {
    const revision = this.revision;
    const encoded = await this.storage.getItem(SESSION_KEY);
    if (revision !== this.revision) return;
    if (!encoded) {
      this.session = null;
      return;
    }
    let parsed: unknown;
    try {
      parsed = JSON.parse(encoded);
    } catch {
      throw new Error('Could not read stored session. Please sign in again.');
    }
    if (!isTokenPair(parsed) || !('membershipId' in parsed)
      || (parsed.membershipId !== null && typeof parsed.membershipId !== 'string')) {
      throw new Error('Invalid stored session. Please sign in again.');
    }
    this.session = parsed as StoredSession;
  }

  /** Stores a new sign-in or studio choice. */
  async save(session: StoredSession): Promise<void> {
    this.generation += 1;
    await this.replace(session);
  }

  /** Stores the next token pair of the same sign-in. */
  async saveRotated(session: StoredSession): Promise<void> {
    await this.replace(session);
  }

  private async replace(session: StoredSession): Promise<void> {
    if (!isTokenPair(session)) throw new Error('Invalid session response. Please try again.');
    this.revision += 1;
    this.session = { ...session };
    this.dirty = true;
    await this.persist();
  }

  private async persist(): Promise<void> {
    if (this.writePromise) {
      await this.writePromise;
      if (this.dirty) await this.persist();
      return;
    }
    const session = this.session;
    if (!this.dirty || !session) return;
    // A rotated refresh token is already spent on the server. Keep the new pair in
    // memory on write failure, and require persistence before another request.
    this.writePromise = this.storage.setItem(SESSION_KEY, JSON.stringify(session)).then(() => {
      if (this.session === session) this.dirty = false;
    });
    try {
      await this.writePromise;
    } finally {
      this.writePromise = undefined;
    }
  }

  async clear(): Promise<void> {
    this.revision += 1;
    this.generation += 1;
    this.session = null;
    this.dirty = false;
    await this.writePromise?.catch(() => {});
    await this.storage.removeItem(SESSION_KEY);
  }
}
