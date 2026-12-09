import { DOCUMENT } from '@angular/common';
import { effect, inject, Injectable, signal } from '@angular/core';
import { BROWSER_STORAGE, readItem, writeItem } from '../infrastructure/browser-storage';

export type Theme = 'light' | 'dark';

/** Must match the inline pre-boot script in src/index.html, which reads the raw value. */
export const THEME_STORAGE_KEY = 'pl-theme';

/**
 * Light/dark theme: the saved choice, else the system preference. Applies the `dark` class on
 * <html>, which Spartan's tokens and the `dark:` variant key off.
 */
@Injectable({ providedIn: 'root' })
export class ThemeStore {
  private readonly document = inject(DOCUMENT);
  private readonly storage = inject(BROWSER_STORAGE);
  private readonly _theme = signal<Theme>(this.initialTheme());
  readonly theme = this._theme.asReadonly();

  constructor() {
    effect(() => {
      const theme = this._theme();
      this.document.documentElement.classList.toggle('dark', theme === 'dark');
      this.document.documentElement.style.colorScheme = theme;
    });
  }

  toggle(): void {
    this.set(this._theme() === 'dark' ? 'light' : 'dark');
  }

  /** Applies a theme and remembers it. If storage is unavailable it lasts for this visit only. */
  set(theme: Theme): void {
    this._theme.set(theme);
    writeItem(this.storage, THEME_STORAGE_KEY, theme);
  }

  private initialTheme(): Theme {
    const saved = readItem(this.storage, THEME_STORAGE_KEY);
    if (saved === 'light' || saved === 'dark') return saved;
    const prefersDark = this.document.defaultView?.matchMedia?.('(prefers-color-scheme: dark)').matches;
    return prefersDark ? 'dark' : 'light';
  }
}
