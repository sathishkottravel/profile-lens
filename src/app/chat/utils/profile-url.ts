export type ProfileUrlResult = { ok: true; url: string } | { ok: false; error: string };

const SCHEME = /^[a-z][a-z0-9+.-]*:/i;

/**
 * Turns user input into an absolute http(s) URL. A bare domain such as
 * `linkedin.com/in/jane` gets `https://`. Returns null when the input can't be one.
 */
export function normalizeProfileUrl(input: string): string | null {
  const trimmed = input.trim();
  if (!trimmed || /\s/.test(trimmed)) return null;

  const candidate = SCHEME.test(trimmed) ? trimmed : `https://${trimmed}`;
  let url: URL;
  try {
    url = new URL(candidate);
  } catch {
    return null;
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') return null;
  // Require a dotted host (example.com) or localhost, so "hello" is not accepted as a site.
  if (!url.hostname.includes('.') && url.hostname !== 'localhost') return null;
  return url.href;
}

export function validateProfileUrl(input: string): ProfileUrlResult {
  if (!input.trim()) return { ok: false, error: 'Enter a website or profile URL.' };
  const url = normalizeProfileUrl(input);
  return url
    ? { ok: true, url }
    : { ok: false, error: 'Enter a valid http or https URL, e.g. linkedin.com/in/jane-doe.' };
}
