import { normalizeProfileUrl, validateProfileUrl } from './profile-url';

describe('profile-url', () => {
  it('adds https to a bare domain', () => {
    expect(normalizeProfileUrl('linkedin.com/in/jane-doe')).toBe('https://linkedin.com/in/jane-doe');
  });

  it('keeps explicit http and https URLs', () => {
    expect(normalizeProfileUrl('http://jane.dev')).toBe('http://jane.dev/');
    expect(normalizeProfileUrl('  https://jane.dev/about  ')).toBe('https://jane.dev/about');
  });

  it.each(['not a url', 'javascript:alert(1)', 'ftp://jane.dev', 'mailto:jane@x.com', 'hello', ''])(
    'rejects %j',
    (input) => {
      expect(normalizeProfileUrl(input)).toBeNull();
      expect(validateProfileUrl(input).ok).toBe(false);
    },
  );

  it('returns an error message for invalid input', () => {
    const result = validateProfileUrl('javascript:alert(1)');
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error).toMatch(/valid http or https URL/);
  });
});
