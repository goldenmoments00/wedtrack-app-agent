import { ApiError } from './api-client.ts';
import type { ApiClient } from './api-client.ts';
import { isTokenPair } from './session-store.ts';
import type { SessionStore } from './session-store.ts';
import { restoreFailure } from './auth-errors.ts';
import type { AuthIssue } from './auth-errors.ts';
import { mapMeToSession } from './session-mapping.ts';
import type { MappedSession } from './session-mapping.ts';

export interface StudioChoice {
  membershipId: string;
  name: string;
  subdomain: string;
  logoUrl: string | null;
}

export interface StudioSelection {
  needsStudio: true;
  studios: StudioChoice[];
}

export interface LiveRestoreIssue { restoreIssue: AuthIssue }
export type LiveAuthResult = MappedSession | StudioSelection | LiveRestoreIssue;

export interface SignInInput {
  email: string;
  password: string;
  studio?: string;
  device: { platform: 'IOS' | 'ANDROID'; appVersion: string };
}

function readStudioChoices(value: unknown): StudioChoice[] {
  if (!Array.isArray(value) || !value.every(studio => studio && typeof studio === 'object'
    && typeof studio.membershipId === 'string' && typeof studio.name === 'string'
    && typeof studio.subdomain === 'string' && (studio.logoUrl === null || typeof studio.logoUrl === 'string'))) {
    throw new Error('Could not read your studios. Try again.');
  }
  return value.map(({ membershipId, name, subdomain, logoUrl }) => ({ membershipId, name, subdomain, logoUrl }));
}

export class LiveAuthService {
  private client: ApiClient;
  private store: SessionStore;
  private transition = 0;

  constructor(client: ApiClient, store: SessionStore) {
    this.client = client;
    this.store = store;
  }

  async signIn(input: SignInInput, onAuthenticated?: () => void): Promise<LiveAuthResult> {
    const transition = ++this.transition;
    const response = await this.client.post<unknown>('/v1/auth/login', input, { authenticated: false });
    // A session that cannot be read cannot be ended either, and must not stop someone from signing in.
    const previous = await this.store.getForSignOut().catch(() => null);
    if (transition !== this.transition) throw new Error('This session has ended. Sign in again.');
    if (!isTokenPair(response) || !('context' in response)) throw new Error('Invalid sign-in response. Try again.');
    const context = response.context as { membershipId?: unknown } | null;
    const needsStudio = 'needsStudio' in response && response.needsStudio === true;
    if (!needsStudio && (!context || typeof context.membershipId !== 'string')) throw new Error('Invalid studio context. Try again.');
    const studios = needsStudio ? readStudioChoices('studios' in response ? response.studios : undefined) : [];
    onAuthenticated?.();
    try {
      await this.store.save({
        accessToken: response.accessToken, accessTokenExpiresAt: response.accessTokenExpiresAt,
        refreshToken: response.refreshToken, refreshTokenExpiresAt: response.refreshTokenExpiresAt,
        membershipId: needsStudio ? null : context!.membershipId as string,
      });
      if (needsStudio) return { needsStudio: true, studios };
      return await this.loadMe();
    } catch (error) {
      return { restoreIssue: restoreFailure(error) };
    } finally {
      // Only an accepted sign-in replaces the previous one. Nobody waits for the old server session to end.
      if (previous) void this.client.logout(previous).catch(() => {});
    }
  }

  async chooseStudio(membershipId: string): Promise<LiveAuthResult> {
    const transition = ++this.transition;
    this.store.generation += 1;
    const response = await this.client.post<{
      accessToken: string; accessTokenExpiresAt: string; context: { membershipId: string };
    }>('/v1/auth/switch', { membershipId });
    if (transition !== this.transition) throw new Error('This session has ended. Sign in again.');
    if (typeof response?.accessToken !== 'string' || !Number.isFinite(Date.parse(response.accessTokenExpiresAt))
      || response.context?.membershipId !== membershipId) throw new Error('Invalid studio context. Try again.');
    const session = await this.store.get();
    if (transition !== this.transition || !session) throw new Error('This session has ended. Sign in again.');
    try {
      await this.store.save({ ...session, accessToken: response.accessToken,
        accessTokenExpiresAt: response.accessTokenExpiresAt, membershipId });
      return await this.loadMe();
    } catch (error) {
      return { restoreIssue: restoreFailure(error) };
    }
  }

  async restore(): Promise<LiveAuthResult | null> {
    const session = await this.store.get();
    if (!session) return null;
    if (session.membershipId === null) return this.loadStudios();
    try {
      return await this.loadMe();
    } catch (error) {
      if (error instanceof ApiError && error.code === 'STUDIO_REQUIRED') return this.loadStudios();
      throw error;
    }
  }

  private async loadStudios(): Promise<StudioSelection> {
    const response = await this.client.get<{ studios: (StudioChoice & { status: string })[] }>('/v1/me/studios');
    if (!Array.isArray(response.studios)) throw new Error('Could not read your studios. Try again.');
    return { needsStudio: true, studios: readStudioChoices(response.studios.filter(studio => studio.status === 'ACTIVE')) };
  }

  async loadMe(): Promise<MappedSession> {
    return mapMeToSession(await this.client.get<unknown>('/v1/me'));
  }

  async signOut(onCleared?: () => void): Promise<void> {
    ++this.transition;
    const session = await this.store.getForSignOut().catch(() => null);
    try {
      await this.store.clear();
      onCleared?.();
    } finally {
      // A local deletion failure still needs server revocation and must reach the caller.
      if (session) await this.client.logout(session).catch(() => {});
    }
  }
}
