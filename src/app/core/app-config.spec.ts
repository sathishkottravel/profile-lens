import { loadAppConfig, normalizeApiBaseUrl } from './app-config';

const respond = (body: unknown, status = 200) =>
  vi.fn<typeof fetch>().mockResolvedValue(
    new Response(typeof body === 'string' ? body : JSON.stringify(body), { status }),
  );

describe('loadAppConfig', () => {
  afterEach(() => vi.restoreAllMocks());

  it('reads the backend URL without its trailing slash, with no-cache', async () => {
    const fetchFn = respond({ apiBaseUrl: 'https://api.example.com/v1/' });
    expect(await loadAppConfig(fetchFn)).toEqual({ apiBaseUrl: 'https://api.example.com/v1' });
    expect(fetchFn).toHaveBeenCalledWith('config.json', { cache: 'no-cache' });
  });

  it('accepts a root-relative path', async () => {
    expect(await loadAppConfig(respond({ apiBaseUrl: '/api' }))).toEqual({ apiBaseUrl: '/api' });
  });

  it.each([
    ['a 404', respond('not found', 404)],
    ['bad JSON', respond('{oops')],
    ['an empty URL', respond({ apiBaseUrl: '' })],
    ['no URL field', respond({})],
    ['a network failure', vi.fn<typeof fetch>().mockRejectedValue(new TypeError('offline'))],
  ])('falls back to mock mode on %s without warning', async (_, fetchFn) => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    expect(await loadAppConfig(fetchFn)).toEqual({ apiBaseUrl: null });
    expect(warn).not.toHaveBeenCalled();
  });

  it.each(['ftp://example.com', 'not a url', '//evil.example.com', 'javascript:alert(1)'])(
    'falls back to mock mode with a warning for %j',
    async (apiBaseUrl) => {
      const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
      expect(await loadAppConfig(respond({ apiBaseUrl }))).toEqual({ apiBaseUrl: null });
      expect(warn).toHaveBeenCalledOnce();
    },
  );

  it('keeps only known fields, dropping secrets', async () => {
    const config = await loadAppConfig(respond({ apiBaseUrl: '/api', apiKey: 'sk-123', token: 't' }));
    expect(config).toEqual({ apiBaseUrl: '/api' });
    expect(JSON.stringify(config)).not.toContain('sk-123');
  });
});

describe('normalizeApiBaseUrl', () => {
  it.each([
    ['http://localhost:8000', 'http://localhost:8000'],
    ['  https://x.dev/api//  ', 'https://x.dev/api'],
    ['/api/', '/api'],
    [42, null],
    ['/', null],
  ])('%j → %j', (input, expected) => {
    expect(normalizeApiBaseUrl(input)).toBe(expected);
  });
});
