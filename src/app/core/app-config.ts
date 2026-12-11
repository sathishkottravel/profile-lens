import { EnvironmentProviders, inject, InjectionToken, provideAppInitializer } from '@angular/core';

/**
 * Runtime settings, read from `config.json` next to `index.html` so one build can target any
 * backend. Holds no secrets apart from the backend access key, which is public: LLM credentials
 * live on the backend only.
 */
export interface AppConfig {
  /** Backend base URL (absolute http(s) or a root-relative path). `null` means mock mode. */
  apiBaseUrl: string | null;
  /**
   * Backend access key, sent as `X-API-Key`. Public: anyone who loads the app can read it, so it
   * only limits casual use and is never a provider key. `null` means no header is sent.
   */
  apiKey: string | null;
}

export const MOCK_CONFIG: AppConfig = Object.freeze({ apiBaseUrl: null, apiKey: null });

/** The loaded configuration. Mock mode until `provideAppConfig()` has loaded the file. */
export const APP_CONFIG = new InjectionToken<AppConfig>('APP_CONFIG', {
  providedIn: 'root',
  factory: () => ({ ...MOCK_CONFIG }),
});

export const CONFIG_FILE = 'config.json';

/**
 * Accepts an absolute http(s) URL or a root-relative path such as `/api`, without its trailing
 * slash. Anything else is `null`.
 */
export function normalizeApiBaseUrl(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim().replace(/\/+$/, '');
  if (!trimmed) return null;
  if (trimmed.startsWith('/') && !trimmed.startsWith('//')) return trimmed;
  try {
    const url = new URL(trimmed);
    return url.protocol === 'http:' || url.protocol === 'https:' ? trimmed : null;
  } catch {
    return null;
  }
}

/**
 * A non-empty string, kept exactly as given (keys are opaque). Anything else, including an
 * all-whitespace string, is `null`.
 */
export function normalizeApiKey(value: unknown): string | null {
  return typeof value === 'string' && value.trim() !== '' ? value : null;
}

/**
 * Fetches and validates the runtime configuration. Never throws: a missing or broken file means
 * mock mode. Only known fields are kept, so anything else in the file (a provider key or token,
 * say) is dropped. A bad `apiKey` is ignored silently, so its value is never echoed.
 */
export async function loadAppConfig(
  fetchFn: typeof fetch = (...args) => fetch(...args),
  url = CONFIG_FILE,
): Promise<AppConfig> {
  let raw: unknown;
  try {
    const response = await fetchFn(url, { cache: 'no-cache' });
    if (!response.ok) return { ...MOCK_CONFIG };
    raw = await response.json();
  } catch {
    return { ...MOCK_CONFIG };
  }
  const fields = typeof raw === 'object' && raw !== null ? (raw as Record<string, unknown>) : {};
  const value = fields['apiBaseUrl'];
  const apiBaseUrl = normalizeApiBaseUrl(value);
  if (apiBaseUrl === null && typeof value === 'string' && value.trim() !== '') {
    console.warn(`config.json: ignoring invalid apiBaseUrl ${JSON.stringify(value)}; using mock mode.`);
  }
  return { apiBaseUrl, apiKey: normalizeApiKey(fields['apiKey']) };
}

/** Loads `config.json` before the app starts and makes it available as `APP_CONFIG`. */
export function provideAppConfig(): EnvironmentProviders {
  return provideAppInitializer(async () => {
    const config = inject(APP_CONFIG);
    Object.assign(config, await loadAppConfig());
  });
}
