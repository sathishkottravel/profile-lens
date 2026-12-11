import { TestBed } from '@angular/core/testing';
import { APP_CONFIG } from '../../../core/app-config';
import { ChatApiService, waitForIngestion } from './chat-api.service';
import { ChatApiError } from './errors';
import { FETCH, HttpChatApi } from './http-chat-api';
import { MockChatApi } from './mock-chat-api';
import { IngestionStatus } from './protocol';

describe('ChatApiService factory', () => {
  it('uses the mock when no backend URL is configured', () => {
    TestBed.configureTestingModule({ providers: [{ provide: APP_CONFIG, useValue: { apiBaseUrl: null, apiKey: null } }] });
    const api = TestBed.inject(ChatApiService);
    expect(api).toBeInstanceOf(MockChatApi);
    expect(api.mode).toBe('mock');
    expect(api.backendId).toBe('mock');
  });

  it('uses HTTP when a backend URL is configured', () => {
    const fetchFn = vi.fn<typeof fetch>();
    TestBed.configureTestingModule({
      providers: [
        { provide: APP_CONFIG, useValue: { apiBaseUrl: 'https://api.example.com', apiKey: null } },
        { provide: FETCH, useValue: fetchFn },
      ],
    });
    const api = TestBed.inject(ChatApiService);
    expect(api).toBeInstanceOf(HttpChatApi);
    expect(api.mode).toBe('backend');
    expect(api.backendId).toBe('https://api.example.com');
  });

  it('sends the configured access key to the backend', async () => {
    const fetchFn = vi.fn<typeof fetch>().mockResolvedValue(Response.json({ sourceId: 's', status: 'ready' }));
    TestBed.configureTestingModule({
      providers: [
        { provide: APP_CONFIG, useValue: { apiBaseUrl: 'https://api.example.com', apiKey: 'site-key-1' } },
        { provide: FETCH, useValue: fetchFn },
      ],
    });
    const api = TestBed.inject(ChatApiService);
    expect(api.backendId).toBe('https://api.example.com');
    await api.ingestionStatus('s', new AbortController().signal);
    expect((fetchFn.mock.calls[0][1]?.headers as Record<string, string>)['X-API-Key']).toBe('site-key-1');
  });

  it('uses the mock, and makes no request, when a key is configured without a URL', async () => {
    const fetchFn = vi.fn<typeof fetch>();
    TestBed.configureTestingModule({
      providers: [
        { provide: APP_CONFIG, useValue: { apiBaseUrl: null, apiKey: 'site-key-1' } },
        { provide: FETCH, useValue: fetchFn },
      ],
    });
    const api = TestBed.inject(ChatApiService);
    expect(api).toBeInstanceOf(MockChatApi);
    await api.listModels(new AbortController().signal);
    expect(fetchFn).not.toHaveBeenCalled();
  });
});

describe('waitForIngestion', () => {
  afterEach(() => vi.useRealTimers());

  function apiReturning(...statuses: IngestionStatus['status'][]) {
    const ingestionStatus = vi.fn(async (sourceId: string) => ({ sourceId, status: statuses.shift() ?? 'ingesting' }));
    return { api: { ingestionStatus } as unknown as ChatApiService, ingestionStatus };
  }

  it('returns at once when ingestion has already settled', async () => {
    const { api, ingestionStatus } = apiReturning();
    const ready: IngestionStatus = { sourceId: 's', status: 'ready' };
    expect(await waitForIngestion(api, ready, new AbortController().signal)).toBe(ready);
    expect(ingestionStatus).not.toHaveBeenCalled();
  });

  it('polls every interval until ready or failed', async () => {
    vi.useFakeTimers();
    const { api, ingestionStatus } = apiReturning('ingesting', 'failed');
    const result = waitForIngestion(api, { sourceId: 's', status: 'ingesting' }, new AbortController().signal, 1000);
    await vi.advanceTimersByTimeAsync(999);
    expect(ingestionStatus).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    expect(ingestionStatus).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(1000);
    await expect(result).resolves.toEqual({ sourceId: 's', status: 'failed' });
  });

  it('times out with a retryable timeout error', async () => {
    vi.useFakeTimers();
    const { api } = apiReturning();
    const result = waitForIngestion(api, { sourceId: 's', status: 'ingesting' }, new AbortController().signal, 1000, 3000);
    const settled = expect(result).rejects.toEqual(expect.objectContaining({ code: 'timeout', retryable: true }));
    await vi.advanceTimersByTimeAsync(5000);
    await settled;
    await expect(result).rejects.toBeInstanceOf(ChatApiError);
  });

  it('stops polling when aborted', async () => {
    vi.useFakeTimers();
    const { api, ingestionStatus } = apiReturning();
    const controller = new AbortController();
    const result = waitForIngestion(api, { sourceId: 's', status: 'ingesting' }, controller.signal, 1000);
    const settled = expect(result).rejects.toMatchObject({ name: 'AbortError' });
    controller.abort();
    await settled;
    await vi.advanceTimersByTimeAsync(5000);
    expect(ingestionStatus).not.toHaveBeenCalled();
  });
});
