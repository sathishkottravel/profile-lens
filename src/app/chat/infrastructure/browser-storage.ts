import { DOCUMENT } from '@angular/common';
import { inject, InjectionToken } from '@angular/core';

/**
 * The browser's localStorage, or null when it is unavailable (blocked by privacy settings, or
 * access throws). Provide a fake in tests.
 */
export const BROWSER_STORAGE = new InjectionToken<Storage | null>('BROWSER_STORAGE', {
  providedIn: 'root',
  factory: () => {
    try {
      return inject(DOCUMENT).defaultView?.localStorage ?? null;
    } catch {
      return null;
    }
  },
});

/** Reads a raw string; null when missing or when storage fails. Never throws. */
export function readItem(storage: Storage | null, key: string): string | null {
  try {
    return storage?.getItem(key) ?? null;
  } catch {
    return null;
  }
}

/** Writes a raw string. Returns false when storage is missing, full or blocked. Never throws. */
export function writeItem(storage: Storage | null, key: string, value: string): boolean {
  if (!storage) return false;
  try {
    storage.setItem(key, value);
    return true;
  } catch {
    return false;
  }
}

/** Outcome of reading JSON: `missing` (no key), `invalid` (unparsable) or the parsed value. */
export type JsonRead = { kind: 'missing' } | { kind: 'invalid' } | { kind: 'ok'; value: unknown };

export function readJson(storage: Storage | null, key: string): JsonRead {
  const raw = readItem(storage, key);
  if (raw === null) return { kind: 'missing' };
  try {
    return { kind: 'ok', value: JSON.parse(raw) };
  } catch {
    return { kind: 'invalid' };
  }
}

export function writeJson(storage: Storage | null, key: string, value: unknown): boolean {
  let json: string;
  try {
    json = JSON.stringify(value);
  } catch {
    return false;
  }
  return writeItem(storage, key, json);
}
