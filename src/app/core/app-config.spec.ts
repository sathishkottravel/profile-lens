import committedConfig from '../../../public/config.json';
import { loadAppConfig, normalizeApiBaseUrl, normalizeApiKey } from './app-config';

const respond = (body: unknown, status = 200) =>
  vi.fn<typeof fetch>().mockResolvedValue(
    new Response(typeof body === 'string' ? body : JSON.stringify(body), { status }),
  );

describe('loadAppConfig', () => {
  afterEach(() => vi.restoreAllMocks());

  it('reads the backend URL without its trailing slash, with no-cache', async () => {
    const fetchFn = respond({ apiBaseUrl: 'https://api.example.com/v1/' });
    expect(await loadAppConfig(fetchFn)).toEqual({ apiBaseUrl: 'https://api.example.com/v1', apiKey: null });
    expect(fetchFn).toHaveBeenCalledWith('config.json', { cache: 'no-cache' });
  });

  it('accepts a root-relative path', async () => {
    expect(await loadAppConfig(respond({ apiBaseUrl: '/api' }))).toEqual({ apiBaseUrl: '/api', apiKey: null });
  });

  it.each([
    ['a 404', respond('not found', 404)],
    ['bad JSON', respond('{oops')],
    ['an empty URL', respond({ apiBaseUrl: '' })],
    ['no URL field', respond({})],
    ['a network failure', vi.fn<typeof fetch>().mockRejectedValue(new TypeError('offline'))],
  ])('falls back to mock mode on %s without warning', async (_, fetchFn) => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    expect(await loadAppConfig(fetchFn)).toEqual({ apiBaseUrl: null, apiKey: null });
    expect(warn).not.toHaveBeenCalled();
  });

  it.each(['ftp://example.com', 'not a url', '//evil.example.com', 'javascript:alert(1)'])(
    'falls back to mock mode with a warning for %j',
    async (apiBaseUrl) => {
      const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
      expect(await loadAppConfig(respond({ apiBaseUrl }))).toEqual({ apiBaseUrl: null, apiKey: null });
      expect(warn).toHaveBeenCalledOnce();
    },
  );

  it('keeps the access key and drops every other unknown field', async () => {
    const config = await loadAppConfig(
      respond({ apiBaseUrl: '/api', apiKey: 'site-key-1', token: 'tok-9', openaiApiKey: 'sk-123', authorization: 'Bearer x' }),
    );
    expect(config).toEqual({ apiBaseUrl: '/api', apiKey: 'site-key-1' });
    for (const secret of ['tok-9', 'sk-123', 'Bearer x']) expect(JSON.stringify(config)).not.toContain(secret);
  });

  it('keeps a key exactly as given, without trimming', async () => {
    expect((await loadAppConfig(respond({ apiBaseUrl: '/api', apiKey: ' k 1 ' }))).apiKey).toBe(' k 1 ');
  });

  it.each([
    ['empty', ''],
    ['whitespace-only', '   '],
    ['a number', 123],
    ['an object', {}],
    ['null', null],
  ])('ignores an %s apiKey without warning', async (_, apiKey) => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    expect(await loadAppConfig(respond({ apiBaseUrl: '/api', apiKey }))).toEqual({ apiBaseUrl: '/api', apiKey: null });
    expect(warn).not.toHaveBeenCalled();
  });
});

describe('normalizeApiKey', () => {
  it.each([
    ['site-key-1', 'site-key-1'],
    [' k ', ' k '],
    ['', null],
    ['\t ', null],
    [42, null],
    [undefined, null],
  ])('%j → %j', (input, expected) => {
    expect(normalizeApiKey(input)).toBe(expected);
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

describe('committed public/config.json', () => {
  // The deployed key comes from a repository secret. A key here would ship in the repository.
  it('holds no access key', () => {
    expect(normalizeApiKey((committedConfig as Record<string, unknown>)['apiKey'])).toBeNull();
  });
});
