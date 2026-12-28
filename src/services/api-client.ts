import { isTokenPair } from './session-store.ts';
import type { SessionStore, StoredSession, TokenPair } from './session-store.ts';

export interface ApiErrorPayload {
  code: string;
  message: string;
  status: number;
  requestId?: string;
  fieldErrors?: Record<string, string>;
  retryAfter?: string;
}

export class ApiError extends Error {
  public code: string;
  public status: number;
  public requestId?: string;
  public fieldErrors?: Record<string, string>;
  public retryAfter?: string;

  constructor(payload: ApiErrorPayload) {
    super(payload.message);
    this.name = 'ApiError';
    this.code = payload.code;
    this.status = payload.status;
    this.requestId = payload.requestId;
    this.fieldErrors = payload.fieldErrors;
    this.retryAfter = payload.retryAfter;
  }
}

export interface RequestOptions extends Omit<RequestInit, 'signal'> {
  idempotencyKey?: string;
  authenticated?: boolean;
}

interface ApiClientOptions {
  baseUrl?: string;
  sessionStore: SessionStore;
  fetch?: typeof fetch;
  now?: () => number;
  onSessionEnded?: () => void;
  requestTimeoutMs?: number;
}

interface ApiResponse {
  ok: boolean;
  status: number;
  headers: Headers;
  text: string;
}

const REQUEST_TIMEOUT_MS = 20_000;
const REFRESH_MARGIN_MS = 60_000;

export class ApiClient {
  private baseUrl: string;
  private sessionStore: SessionStore;
  private fetch: typeof fetch;
  private now: () => number;
  private onSessionEnded?: () => void;
  private requestTimeoutMs: number;
  private clockAhead = false;
  private refreshing?: { session: StoredSession; promise: Promise<void> };

  constructor(options: ApiClientOptions) {
    this.baseUrl = options.baseUrl?.trim().replace(/\/$/, '') ?? '';
    this.sessionStore = options.sessionStore;
    const send = options.fetch ?? globalThis.fetch;
    // A browser refuses fetch called as a method of another object ("Illegal invocation").
    this.fetch = (input, init) => send(input, init);
    this.now = options.now ?? Date.now;
    this.onSessionEnded = options.onSessionEnded;
    this.requestTimeoutMs = options.requestTimeoutMs ?? REQUEST_TIMEOUT_MS;
  }

  getBaseUrl(): string {
    return this.baseUrl;
  }

  setOnSessionEnded(callback: () => void): void {
    this.onSessionEnded = callback;
  }

  private assertConfigured(): void {
    if (!this.baseUrl) {
      throw new ApiError({ code: 'LIVE_NOT_CONFIGURED', status: 0, message: 'Live mode is not configured' });
    }
  }

  async request<T>(endpoint: string, options: RequestOptions = {}): Promise<T> {
    this.assertConfigured();
    if (!endpoint.startsWith('/') || endpoint.startsWith('//')) {
      throw new ApiError({ code: 'INVALID_ENDPOINT', status: 0, message: 'Invalid API endpoint.' });
    }
    const { authenticated = true, idempotencyKey, ...requestOptions } = options;
    const generation = this.sessionStore.generation;
    let session = authenticated ? await this.sessionStore.get() : null;
    if (authenticated && (!session || generation !== this.sessionStore.generation)) throw this.sessionEndedError();
    if (session && !this.clockAhead && this.isDueForRefresh(session)) {
      try {
        await this.refresh(session, generation);
      } catch (error) {
        // Only an HTTP refusal other than 401 leaves the current bearer worth trying.
        if (!(error instanceof ApiError) || error.status < 300 || error.status === 401) throw error;
      }
      session = await this.sessionStore.get();
      if (!session || generation !== this.sessionStore.generation) throw this.sessionEndedError();
    }
    const headers = new Headers(requestOptions.headers);
    headers.set('Accept', 'application/json');
    if (!headers.has('Content-Type') && requestOptions.body) headers.set('Content-Type', 'application/json');
    headers.delete('x-tenant-subdomain');
    headers.delete('Authorization');
    if (idempotencyKey) headers.set('Idempotency-Key', idempotencyKey);
    if (session) headers.set('Authorization', `Bearer ${session.accessToken}`);

    let response = await this.send(endpoint, { ...requestOptions, headers });
    if (response.status === 401 && authenticated && session) {
      if (generation !== this.sessionStore.generation) throw this.sessionEndedError();
      await this.refresh(session, generation);
      const renewed = await this.sessionStore.get();
      // Someone else may have signed in while this request waited: it must not go out again as them.
      if (!renewed || generation !== this.sessionStore.generation) throw this.sessionEndedError();
      headers.set('Authorization', `Bearer ${renewed.accessToken}`);
      response = await this.send(endpoint, { ...requestOptions, headers });
      if (response.status === 401) {
        const error = this.readError(response);
        if (generation !== this.sessionStore.generation) throw this.sessionEndedError();
        await this.endSession(error);
      }
    }
    if (!response.ok) throw this.readError(response);
    if (response.status === 204) return undefined as T;
    return this.parseBody(response) as T;
  }

  private isDueForRefresh(pair: TokenPair): boolean {
    return Date.parse(pair.accessTokenExpiresAt) <= this.now() + REFRESH_MARGIN_MS;
  }

  private parseBody(response: ApiResponse): unknown {
    try {
      return JSON.parse(response.text);
    } catch {
      throw new ApiError({ code: 'INVALID_RESPONSE', status: response.status, message: 'Could not read the server response. Try again.' });
    }
  }

  private async send(endpoint: string, options: RequestInit, timeoutMs = this.requestTimeoutMs): Promise<ApiResponse> {
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout> | undefined;
    const timeout = new Promise<never>((_, reject) => {
      timer = setTimeout(() => {
        reject(new Error('Request timed out'));
        controller.abort();
      }, timeoutMs);
    });
    try {
      const response = await Promise.race([
        this.fetch(`${this.baseUrl}${endpoint}`, { ...options, signal: controller.signal }),
        timeout,
      ]);
      const text = await Promise.race([response.text(), timeout]);
      return { ok: response.ok, status: response.status, headers: response.headers, text };
    } catch {
      throw new ApiError({ code: 'NETWORK_FAILURE', status: 0, message: 'No network connection. Check your connection and try again.' });
    } finally {
      clearTimeout(timer);
    }
  }

  private readError(response: ApiResponse): ApiError {
    let envelope: Partial<ApiErrorPayload> = {};
    try {
      const body: unknown = JSON.parse(response.text);
      if (body && typeof body === 'object') envelope = body;
    } catch {}
    return new ApiError({
      code: typeof envelope.code === 'string' ? envelope.code : `HTTP_${response.status}`,
      message: typeof envelope.message === 'string' ? envelope.message : 'The request failed. Try again.',
      status: response.status,
      requestId: typeof envelope.requestId === 'string' ? envelope.requestId : undefined,
      fieldErrors: envelope.fieldErrors,
      retryAfter: response.headers.get('Retry-After') ?? undefined,
    });
  }

  private async refresh(presentedSession: StoredSession, generation: number): Promise<void> {
    const current = await this.sessionStore.get();
    if (!current || generation !== this.sessionStore.generation) throw this.sessionEndedError();
    if (current.accessToken !== presentedSession.accessToken || current.refreshToken !== presentedSession.refreshToken) return;

    // The store replaces the session object on each save. Only share a rotation of that exact pair.
    if (this.refreshing?.session === current) return this.refreshing.promise;
    const rotation = this.rotate(current);
    this.refreshing = { session: current, promise: rotation };
    try {
      await rotation;
    } finally {
      if (this.refreshing?.promise === rotation) this.refreshing = undefined;
    }
  }

  private sendRefresh(refreshToken: string, timeoutMs?: number): Promise<ApiResponse> {
    return this.send('/v1/auth/refresh', {
      method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({ refreshToken }),
    }, timeoutMs);
  }

  private readPair(response: ApiResponse): TokenPair {
    const pair = this.parseBody(response);
    if (!isTokenPair(pair)) {
      throw new ApiError({ code: 'INVALID_RESPONSE', status: response.status, message: 'Invalid session response. Try signing in again.' });
    }
    return pair;
  }

  private async rotate(session: StoredSession): Promise<void> {
    const revision = this.sessionStore.revision;
    const response = await this.sendRefresh(session.refreshToken);
    if (revision !== this.sessionStore.revision) throw this.sessionEndedError();
    if (!response.ok) {
      const error = this.readError(response);
      if (response.status === 401) await this.endSession(error);
      throw error;
    }
    const pair = this.readPair(response);
    // A token issued just now is not due for a refresh, so a clock that says it is runs ahead.
    if (this.isDueForRefresh(pair)) this.clockAhead = true;
    await this.sessionStore.saveRotated({ ...pair, membershipId: session.membershipId });
  }

  async logout({ accessToken, accessTokenExpiresAt, refreshToken }: TokenPair): Promise<void> {
    this.assertConfigured();
    const deadline = Date.now() + 5_000;
    const postLogout = (bearer: string) => this.send('/v1/auth/logout', {
      method: 'POST', headers: { Authorization: `Bearer ${bearer}` },
    }, deadline - Date.now());

    if (Date.parse(accessTokenExpiresAt) > this.now()) {
      const response = await postLogout(accessToken);
      if (response.status !== 401) return;
    }
    // The phone is already signed out. This pair belongs only to the old server session.
    if (Date.now() >= deadline) return;
    const rotation = await this.sendRefresh(refreshToken, deadline - Date.now());
    if (rotation.ok && Date.now() < deadline) await postLogout(this.readPair(rotation).accessToken);
  }

  private sessionEndedError(): ApiError {
    return new ApiError({ code: 'SESSION_ENDED', status: 401, message: 'This session has ended. Sign in again.' });
  }

  private async endSession(error: ApiError): Promise<never> {
    let message = 'This session has ended. Sign in again.';
    try {
      await this.sessionStore.clear();
    } catch {
      message = 'This session has ended. Unlock your device and sign in again.';
    } finally {
      this.onSessionEnded?.();
    }
    throw new ApiError({ ...error, message });
  }

  get<T>(endpoint: string, options?: RequestOptions): Promise<T> {
    return this.request(endpoint, { ...options, method: 'GET' });
  }

  post<T>(endpoint: string, body?: unknown, options?: RequestOptions): Promise<T> {
    return this.request(endpoint, { ...options, method: 'POST', body: body === undefined ? undefined : JSON.stringify(body) });
  }

  put<T>(endpoint: string, body?: unknown, options?: RequestOptions): Promise<T> {
    return this.request(endpoint, { ...options, method: 'PUT', body: body === undefined ? undefined : JSON.stringify(body) });
  }

  patch<T>(endpoint: string, body?: unknown, options?: RequestOptions): Promise<T> {
    return this.request(endpoint, { ...options, method: 'PATCH', body: body === undefined ? undefined : JSON.stringify(body) });
  }

  delete<T>(endpoint: string, options?: RequestOptions): Promise<T> {
    return this.request(endpoint, { ...options, method: 'DELETE' });
  }
}
