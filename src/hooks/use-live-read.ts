import { useCallback, useRef, useState } from 'react';
import { AppState } from 'react-native';
import { useFocusEffect } from 'expo-router';
import { ApiError } from '@/services/api-client';

interface ReadResult<T> {
  subject: string;
  data?: T;
  error: Error | null;
}

export interface LiveRead<T> {
  data?: T;
  error: Error | null;
  readAgain: () => Promise<void>;
}

/** The studio took this away from the person, so what was read before must not stay on the screen. */
function endsAccess(error: unknown): boolean {
  return error instanceof ApiError && [401, 403, 404].includes(error.status);
}

/**
 * Reads from the studio whenever the screen comes into view, also when the app returns from the background. A failed
 * repeat keeps the last answer beside its error. `subject` names what is read (a month, a shoot): another subject never
 * shows the answer of the one before. `read` must be memoised, because a new function starts a new read.
 */
export function useLiveRead<T>(read: () => Promise<T>, subject: string): LiveRead<T> {
  const [result, setResult] = useState<ReadResult<T> | null>(null);
  const latestRead = useRef(0);

  const readAgain = useCallback(async () => {
    const thisRead = ++latestRead.current;
    try {
      const data = await read();
      if (thisRead === latestRead.current) setResult({ subject, data, error: null });
    } catch (error) {
      if (thisRead !== latestRead.current) return;
      const failure = error instanceof Error ? error : new Error('Could not read from your studio. Try again.');
      setResult(known => ({
        subject,
        data: known?.subject === subject && !endsAccess(error) ? known.data : undefined,
        error: failure,
      }));
    }
  }, [read, subject]);

  useFocusEffect(useCallback(() => {
    void readAgain();
    const appState = AppState.addEventListener('change', state => {
      if (state === 'active') void readAgain();
    });
    return () => {
      ++latestRead.current;
      appState.remove();
    };
  }, [readAgain]));

  const isCurrent = result?.subject === subject;
  return { data: isCurrent ? result.data : undefined, error: isCurrent ? result.error : null, readAgain };
}
