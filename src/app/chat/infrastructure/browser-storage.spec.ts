import { TestBed } from '@angular/core/testing';
import { MemoryStorage } from '../testing/memory-storage';
import { BROWSER_STORAGE, readItem, readJson, writeItem, writeJson } from './browser-storage';

class ThrowingStorage extends MemoryStorage {
  override getItem(): string | null {
    throw new DOMException('Blocked', 'SecurityError');
  }
}

describe('browser-storage', () => {
  it('resolves to localStorage by default', () => {
    expect(TestBed.inject(BROWSER_STORAGE)).toBe(window.localStorage);
  });

  it('round-trips strings and JSON', () => {
    const storage = new MemoryStorage();
    expect(writeItem(storage, 'k', 'v')).toBe(true);
    expect(readItem(storage, 'k')).toBe('v');
    expect(writeJson(storage, 'j', { a: 1 })).toBe(true);
    expect(readJson(storage, 'j')).toEqual({ kind: 'ok', value: { a: 1 } });
  });

  it('tells a missing key from unparsable data', () => {
    const storage = new MemoryStorage();
    expect(readJson(storage, 'nope')).toEqual({ kind: 'missing' });
    storage.setItem('bad', '{not json');
    expect(readJson(storage, 'bad')).toEqual({ kind: 'invalid' });
  });

  it('returns false instead of throwing when writes fail', () => {
    const storage = new MemoryStorage();
    storage.failWrites = true;
    expect(writeItem(storage, 'k', 'v')).toBe(false);
    expect(writeJson(storage, 'k', { a: 1 })).toBe(false);
    expect(writeItem(null, 'k', 'v')).toBe(false);
  });

  it('returns null instead of throwing when reads fail', () => {
    expect(readItem(new ThrowingStorage(), 'k')).toBeNull();
    expect(readItem(null, 'k')).toBeNull();
    expect(readJson(null, 'k')).toEqual({ kind: 'missing' });
  });
});
