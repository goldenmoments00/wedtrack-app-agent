import { ApiError } from './api-client.ts';

type Fields = Record<string, unknown>;
export type Check = (value: unknown) => boolean;

export const isText: Check = value => typeof value === 'string';
export const isTextOrNull: Check = value => value === null || typeof value === 'string';
export const isWholeNumber: Check = value => Number.isSafeInteger(value);
export const isWholeNumberOrNull: Check = value => value === null || Number.isSafeInteger(value);
export const isFlag: Check = value => typeof value === 'boolean';
export const isMoment: Check = value => typeof value === 'string' && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(value);
export const isListOf = (check: Check): Check => value => Array.isArray(value) && value.every(check);

export function hasShape(shape: Record<string, Check>): Check {
  return value => typeof value === 'object' && value !== null
    && Object.entries(shape).every(([field, check]) => check((value as Fields)[field]));
}

/** The answer as T, or an error that a screen can show when it is not what this version of the app knows. */
export function read<T>(value: unknown, check: Check): T {
  if (check(value)) return value as T;
  throw new ApiError({ code: 'INVALID_RESPONSE', status: 200, message: 'Could not read the answer from your studio. Try again.' });
}
