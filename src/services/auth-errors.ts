import type { AppEnvironmentMode } from '../types/auth.ts';
import { ApiError } from './api-client.ts';

export function signInErrorMessage(error: unknown, options?: { studio?: string }): string {
  if (error instanceof ApiError) {
    if (error.code === 'INVALID_CREDENTIALS') return options?.studio
      ? 'Studio, email or password is incorrect.' : 'Email or password is incorrect.';
    if (error.status === 429) {
      const seconds = Number(error.retryAfter);
      if (Number.isFinite(seconds) && seconds > 0) return `Too many attempts. Try again in ${Math.ceil(seconds)} seconds.`;
      return 'Too many attempts. Wait a little and try again.';
    }
    return error.message;
  }
  return error instanceof Error ? error.message : 'Could not sign in. Please try again.';
}

export interface AuthIssue {
  source: 'restore' | 'other';
  message: string;
}

export function restoreFailure(error: unknown): AuthIssue {
  return {
    source: error instanceof ApiError && (error.status === 401 || error.code === 'SESSION_ENDED') ? 'other' : 'restore',
    message: error instanceof ApiError ? error.message : 'Could not restore your session. Check your connection or unlock your device, then retry.',
  };
}

export function signInFeedback({ mode, isLiveConfigured, formError, authError, restoreIssue }: {
  mode: AppEnvironmentMode;
  isLiveConfigured: boolean;
  formError: string | null;
  authError: AuthIssue | null;
  restoreIssue?: AuthIssue | null;
}) {
  const visibleError = formError ?? authError?.message ?? restoreIssue?.message ?? (mode === 'live' && !isLiveConfigured ? 'Live mode is not configured' : null);
  const retry = mode === 'live' && isLiveConfigured && restoreIssue?.source === 'restore';
  return { visibleError, retry };
}
