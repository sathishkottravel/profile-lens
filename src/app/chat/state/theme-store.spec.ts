import { TestBed } from '@angular/core/testing';
import { BROWSER_STORAGE } from '../infrastructure/browser-storage';
import { MemoryStorage } from '../testing/memory-storage';
import { THEME_STORAGE_KEY, ThemeStore } from './theme-store';

function mockSystemDark(dark: boolean) {
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches: dark && query.includes('dark'),
    media: query,
    addEventListener: () => {},
    removeEventListener: () => {},
  }));
}

describe('ThemeStore', () => {
  let storage: MemoryStorage;

  beforeEach(() => {
    storage = new MemoryStorage();
    TestBed.configureTestingModule({ providers: [{ provide: BROWSER_STORAGE, useValue: storage }] });
    document.documentElement.classList.remove('dark');
  });

  afterEach(() => vi.unstubAllGlobals());

  it('follows the system preference on first visit', () => {
    mockSystemDark(true);
    const theme = TestBed.inject(ThemeStore);
    TestBed.tick();
    expect(theme.theme()).toBe('dark');
    expect(document.documentElement.classList.contains('dark')).toBe(true);
  });

  it('defaults to light when the system has no dark preference', () => {
    mockSystemDark(false);
    const theme = TestBed.inject(ThemeStore);
    TestBed.tick();
    expect(theme.theme()).toBe('light');
    expect(document.documentElement.classList.contains('dark')).toBe(false);
  });

  it('a manual choice persists and wins over the system setting', () => {
    mockSystemDark(true);
    const theme = TestBed.inject(ThemeStore);
    theme.toggle();
    TestBed.tick();
    expect(theme.theme()).toBe('light');
    expect(storage.getItem(THEME_STORAGE_KEY)).toBe('light');
    expect(document.documentElement.classList.contains('dark')).toBe(false);

    TestBed.resetTestingModule();
    TestBed.configureTestingModule({ providers: [{ provide: BROWSER_STORAGE, useValue: storage }] });
    const reloaded = TestBed.inject(ThemeStore);
    expect(reloaded.theme()).toBe('light');
  });

  it('stores the raw value the pre-boot script reads', () => {
    TestBed.inject(ThemeStore).set('dark');
    expect(storage.getItem(THEME_STORAGE_KEY)).toBe('dark');
  });

  it('still switches themes when storage is unavailable', () => {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({ providers: [{ provide: BROWSER_STORAGE, useValue: null }] });
    mockSystemDark(false);
    const theme = TestBed.inject(ThemeStore);
    expect(() => theme.toggle()).not.toThrow();
    TestBed.tick();
    expect(theme.theme()).toBe('dark');
    expect(document.documentElement.classList.contains('dark')).toBe(true);
  });

  it('still switches themes when writes fail', () => {
    storage.failWrites = true;
    mockSystemDark(false);
    const theme = TestBed.inject(ThemeStore);
    theme.toggle();
    expect(theme.theme()).toBe('dark');
  });
});
