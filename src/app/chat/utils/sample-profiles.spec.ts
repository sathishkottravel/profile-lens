import { validateProfileUrl } from './profile-url';
import { SAMPLE_PROFILES } from './sample-profiles';

describe('sample-profiles', () => {
  it('has a few samples with unique names', () => {
    expect(SAMPLE_PROFILES.length).toBeGreaterThanOrEqual(3);
    expect(new Set(SAMPLE_PROFILES.map((s) => s.name)).size).toBe(SAMPLE_PROFILES.length);
  });

  it.each(SAMPLE_PROFILES.map((s) => [s.name, s.url]))('%s has a valid, already-normalized URL', (_name, url) => {
    expect(validateProfileUrl(url)).toEqual({ ok: true, url });
  });

  it('leaves out LinkedIn, which blocks automated reading', () => {
    expect(SAMPLE_PROFILES.some((s) => new URL(s.url).hostname.endsWith('linkedin.com'))).toBe(false);
  });
});
