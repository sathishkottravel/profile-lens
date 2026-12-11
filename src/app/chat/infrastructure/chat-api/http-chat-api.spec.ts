import { Message, ProfileSource, SourceIngestion } from '../../models/chat.models';
import { ReplyEvent, ReplyRequest } from './chat-api.service';
import { ChatApiError } from './errors';
import { HttpChatApi, IDLE_TIMEOUT_MS } from './http-chat-api';
import { REPLY_ERROR_MESSAGES } from '../../state/chat-store';

const BASE = 'https://api.example.com/v1';

const sse = (...events: unknown[]) => events.map((e) => `data: ${JSON.stringify(e)}\n\n`).join('');

/** What a real fetch does to a response body when its request is aborted. */
const onAbort = new WeakMap<Response, () => void>();

/** A streamed response whose body the test writes to as it goes. */
function liveResponse() {
  const encoder = new TextEncoder();
  let controller!: ReadableStreamDefaultController<Uint8Array>;
  const body = new ReadableStream<Uint8Array>({ start: (c) => (controller = c) });
  const response = new Response(body, { status: 200, headers: { 'Content-Type': 'text/event-stream' } });
  onAbort.set(response, () => {
    try {
      controller.error(new DOMException('The operation was aborted.', 'AbortError'));
    } catch {
      // already closed
    }
  });
  return {
    response,
    write: (text: string) => controller.enqueue(encoder.encode(text)),
    close: () => controller.close(),
    error: (e: unknown) => controller.error(e),
  };
}

/** A fetch stub that rejects with an AbortError when its signal aborts, like the real one. */
function fetchReturning(...responses: (Response | Error)[]) {
  return vi.fn<typeof fetch>((_input, init) => {
    const next = responses.shift();
    if (!next) return Promise.reject(new Error('unexpected request'));
    if (next instanceof Error) return Promise.reject(next);
    init?.signal?.addEventListener('abort', () => onAbort.get(next)?.());
    return Promise.resolve(next);
  });
}

const urlSource = (id: string, url: string, ingestion?: SourceIngestion): ProfileSource => ({
  id,
  kind: 'url',
  url,
  ingestion,
});
const cv: ProfileSource = { id: 'local-cv', kind: 'document', attachment: { id: 'a1', name: 'jane-cv.pdf', size: 1000 } };
const msg = (role: Message['role'], content: string, status: Message['status'] = 'done'): Message => ({
  id: `${role}-${content}`,
  role,
  content,
  status,
  createdAt: new Date(),
});

function request(overrides: Partial<ReplyRequest> = {}): ReplyRequest {
  return {
    conversationId: 'conv-1',
    question: 'What are their key skills?',
    sources: [urlSource('local-url', 'https://linkedin.com/in/jane', { backend: BASE, status: 'ready', sourceId: 'src_9' }), cv],
    history: [],
    attempt: 1,
    ...overrides,
  };
}

async function collect(iter: AsyncIterable<ReplyEvent>, into: ReplyEvent[] = []) {
  for await (const e of iter) into.push(e);
  return into;
}
async function failure(promise: Promise<unknown>): Promise<ChatApiError> {
  const error = await promise.then(
    () => null,
    (e) => e,
  );
  expect(error).toBeInstanceOf(ChatApiError);
  return error as ChatApiError;
}

describe('HttpChatApi', () => {
  afterEach(() => vi.useRealTimers());

  it('is a backend identified by its base URL', () => {
    const api = new HttpChatApi(BASE, vi.fn());
    expect(api.mode).toBe('backend');
    expect(api.backendId).toBe(BASE);
  });

  describe('ingestion', () => {
    it('posts a URL to /sources with the protocol version and parses the status', async () => {
      const fetchFn = fetchReturning(Response.json({ sourceId: 'src_1', status: 'ingesting' }, { status: 202 }));
      const status = await new HttpChatApi(BASE, fetchFn).ingest('https://linkedin.com/in/jane', new AbortController().signal);

      expect(status).toEqual({ sourceId: 'src_1', status: 'ingesting' });
      const [url, init] = fetchFn.mock.calls[0];
      expect(url).toBe(`${BASE}/sources`);
      expect(init?.method).toBe('POST');
      expect(JSON.parse(init?.body as string)).toEqual({ protocolVersion: 1, kind: 'url', url: 'https://linkedin.com/in/jane' });
      expect(init?.headers).toEqual({ Accept: 'application/json', 'Content-Type': 'application/json' });
    });

    it('gets the status of a source by its encoded id', async () => {
      const fetchFn = fetchReturning(Response.json({ sourceId: 'a/b', status: 'ready' }));
      expect(await new HttpChatApi(BASE, fetchFn).ingestionStatus('a/b', new AbortController().signal)).toEqual({
        sourceId: 'a/b',
        status: 'ready',
      });
      expect(fetchFn.mock.calls[0][0]).toBe(`${BASE}/sources/a%2Fb`);
      expect(fetchFn.mock.calls[0][1]?.method).toBe('GET');
    });

    it('classifies a malformed status body as a protocol error', async () => {
      const api = new HttpChatApi(BASE, fetchReturning(new Response('<html>', { status: 200 })));
      expect((await failure(api.ingest('https://x.dev', new AbortController().signal))).code).toBe('protocol');
      const api2 = new HttpChatApi(BASE, fetchReturning(Response.json({ id: 1 })));
      expect((await failure(api2.ingest('https://x.dev', new AbortController().signal))).code).toBe('protocol');
    });

    it('classifies HTTP failures', async () => {
      const api = new HttpChatApi(BASE, fetchReturning(new Response('nope', { status: 422 })));
      const error = await failure(api.ingest('https://x.dev', new AbortController().signal));
      expect(error).toMatchObject({ code: 'invalid_request', retryable: false, detail: 'nope' });
    });
  });

  describe('replies', () => {
    it('posts the question with only ready URL sources and finished history, and streams events', async () => {
      const fetchFn = fetchReturning(
        new Response(
          sse(
            { type: 'tool-start', toolCallId: 't1', name: 'fetch_page', label: 'Reading linkedin.com' },
            { type: 'tool-end', toolCallId: 't1', status: 'ok' },
            { type: 'text-delta', delta: 'Jane ' },
            { type: 'text-delta', delta: 'codes.' },
            { type: 'citation', citation: { sourceId: 'src_9', title: 'Jane – LinkedIn' } },
            { type: 'done', finishReason: 'stop' },
          ),
        ),
      );
      const history = [
        msg('user', 'Hi'),
        msg('assistant', 'Hello', 'done'),
        msg('assistant', 'partial', 'stopped'),
        msg('assistant', 'broken', 'error'),
        msg('assistant', '', 'stopped'),
      ];
      const sources = [
        ...request().sources,
        urlSource('other-backend', 'https://x.dev', { backend: 'https://elsewhere', status: 'ready', sourceId: 'src_x' }),
        urlSource('still-reading', 'https://y.dev', { backend: BASE, status: 'ingesting', sourceId: 'src_y' }),
      ];
      const events = await collect(new HttpChatApi(BASE, fetchFn).streamReply(request({ history, sources, attempt: 2 }), new AbortController().signal));

      const [url, init] = fetchFn.mock.calls[0];
      expect(url).toBe(`${BASE}/chat`);
      expect(init?.method).toBe('POST');
      expect(init?.headers).toEqual({ Accept: 'text/event-stream', 'Content-Type': 'application/json' });
      const body = JSON.parse(init?.body as string);
      expect(body).toEqual({
        protocolVersion: 1,
        conversationId: 'conv-1',
        question: 'What are their key skills?',
        sourceIds: ['src_9'],
        history: [
          { role: 'user', content: 'Hi' },
          { role: 'assistant', content: 'Hello' },
          { role: 'assistant', content: 'partial' },
        ],
        attempt: 2,
      });
      expect(init?.body).not.toContain('jane-cv.pdf');

      expect(events).toEqual([
        { type: 'tool-start', toolCallId: 't1', name: 'fetch_page', label: 'Reading linkedin.com' },
        { type: 'tool-end', toolCallId: 't1', status: 'ok' },
        { type: 'text-delta', delta: 'Jane ' },
        { type: 'text-delta', delta: 'codes.' },
        { type: 'citation', citation: { sourceId: 'local-url', title: 'Jane – LinkedIn' } },
        { type: 'done', finishReason: 'stop' },
      ]);
    });

    it('sends no credentials of its own', async () => {
      const fetchFn = fetchReturning(new Response(sse({ type: 'done' })));
      await collect(new HttpChatApi(BASE, fetchFn).streamReply(request(), new AbortController().signal));
      const headers = fetchFn.mock.calls[0][1]?.headers as Record<string, string>;
      expect(Object.keys(headers).map((h) => h.toLowerCase())).not.toContain('authorization');
      expect(fetchFn.mock.calls[0][1]?.credentials).toBeUndefined();
    });

    it('ignores unknown events and citations of sources it did not send', async () => {
      const fetchFn = fetchReturning(
        new Response(
          sse(
            { type: 'text-delta', delta: 'a' },
            { type: 'reasoning', text: 'hmm' },
            { type: 'citation', citation: { sourceId: 'src_unknown' } },
            { type: 'text-delta', delta: 'b' },
            { type: 'done' },
          ),
        ),
      );
      const events = await collect(new HttpChatApi(BASE, fetchFn).streamReply(request(), new AbortController().signal));
      expect(events.map((e) => e.type)).toEqual(['text-delta', 'text-delta', 'done']);
    });

    it('stops at done and closes the connection', async () => {
      const live = liveResponse();
      const fetchFn = fetchReturning(live.response);
      const run = collect(new HttpChatApi(BASE, fetchFn).streamReply(request(), new AbortController().signal));
      live.write(sse({ type: 'text-delta', delta: 'x' }, { type: 'done' }, { type: 'text-delta', delta: 'ignored' }));
      const events = await run;
      expect(events.map((e) => e.type)).toEqual(['text-delta', 'done']);
      expect(fetchFn.mock.calls[0][1]?.signal?.aborted).toBe(true);
    });

    it('fails retryably when the stream ends without done', async () => {
      const fetchFn = fetchReturning(new Response(sse({ type: 'text-delta', delta: 'half' })));
      const events: ReplyEvent[] = [];
      const error = await failure(collect(new HttpChatApi(BASE, fetchFn).streamReply(request(), new AbortController().signal), events));
      expect(events).toHaveLength(1);
      expect(error).toMatchObject({ code: 'unavailable', retryable: true });
    });

    it('throws an error event as a ChatApiError, keeping the backend message as detail only', async () => {
      const fetchFn = fetchReturning(
        new Response(
          sse(
            { type: 'text-delta', delta: 'a' },
            { type: 'error', code: 'rate_limited', message: 'Traceback (most recent call last)…', retryable: true },
          ),
        ),
      );
      const error = await failure(collect(new HttpChatApi(BASE, fetchFn).streamReply(request(), new AbortController().signal)));
      expect(error).toMatchObject({ code: 'rate_limited', retryable: true, detail: 'Traceback (most recent call last)…' });
    });

    it('treats a malformed event as a protocol error', async () => {
      const fetchFn = fetchReturning(new Response('data: {oops\n\n'));
      const error = await failure(collect(new HttpChatApi(BASE, fetchFn).streamReply(request(), new AbortController().signal)));
      expect(error.code).toBe('protocol');
    });

    it.each([
      [400, 'invalid_request', false],
      [404, 'invalid_request', false],
      [429, 'rate_limited', true],
      [500, 'unavailable', true],
      [503, 'unavailable', true],
    ] as const)('classifies HTTP %i as %s', async (status, code, retryable) => {
      const fetchFn = fetchReturning(new Response('{"detail":"x"}', { status }));
      const error = await failure(collect(new HttpChatApi(BASE, fetchFn).streamReply(request(), new AbortController().signal)));
      expect(error).toMatchObject({ code, retryable });
    });

    it('classifies a network failure as retryable unavailable', async () => {
      const fetchFn = fetchReturning(new TypeError('Failed to fetch'));
      const error = await failure(collect(new HttpChatApi(BASE, fetchFn).streamReply(request(), new AbortController().signal)));
      expect(error).toMatchObject({ code: 'unavailable', retryable: true });
    });

    it('aborts the request when the caller aborts, without classifying it', async () => {
      const live = liveResponse();
      const fetchFn = fetchReturning(live.response);
      const controller = new AbortController();
      const events: ReplyEvent[] = [];
      const run = collect(new HttpChatApi(BASE, fetchFn).streamReply(request(), controller.signal), events);
      live.write(sse({ type: 'text-delta', delta: 'a' }));
      await vi.waitFor(() => expect(events).toHaveLength(1));
      controller.abort();
      const error = await run.then(
        () => null,
        (e) => e,
      );
      expect(error).not.toBeInstanceOf(ChatApiError);
      expect(fetchFn.mock.calls[0][1]?.signal?.aborted).toBe(true);
    });

    it('times out after the idle limit, with pings keeping it alive', async () => {
      vi.useFakeTimers();
      const live = liveResponse();
      const fetchFn = fetchReturning(live.response);
      const events: ReplyEvent[] = [];
      const run = collect(new HttpChatApi(BASE, fetchFn, 1000).streamReply(request(), new AbortController().signal), events);
      const settled = run.then(
        () => null,
        (e) => e,
      );

      await vi.advanceTimersByTimeAsync(900);
      live.write(': ping\n\n');
      await vi.advanceTimersByTimeAsync(900);
      live.write(sse({ type: 'text-delta', delta: 'a' }));
      await vi.advanceTimersByTimeAsync(900);
      expect(events).toHaveLength(1);
      await vi.advanceTimersByTimeAsync(200);

      const error = await settled;
      expect(error).toBeInstanceOf(ChatApiError);
      expect(error).toMatchObject({ code: 'timeout', retryable: true });
      expect(fetchFn.mock.calls[0][1]?.signal?.aborted).toBe(true);
    });
  });

  describe('agent extension', () => {
    it('sends model and approval only when they are set', async () => {
      const fetchFn = fetchReturning(new Response(sse({ type: 'done' })), new Response(sse({ type: 'done' })));
      const api = new HttpChatApi(BASE, fetchFn);
      await collect(api.streamReply(request(), new AbortController().signal));
      await collect(
        api.streamReply(
          request({ model: 'anthropic:claude-sonnet-5-5', approval: { approvalId: 'apr_1', decision: 'approve' } }),
          new AbortController().signal,
        ),
      );
      const first = JSON.parse(fetchFn.mock.calls[0][1]?.body as string);
      const second = JSON.parse(fetchFn.mock.calls[1][1]?.body as string);
      expect(first).not.toHaveProperty('model');
      expect(first).not.toHaveProperty('approval');
      expect(second.model).toBe('anthropic:claude-sonnet-5-5');
      expect(second.approval).toEqual({ approvalId: 'apr_1', decision: 'approve' });
      expect(second.question).toBe('What are their key skills?');
    });

    it('maps retrieval references to app source ids and drops unknown sources', async () => {
      const fetchFn = fetchReturning(
        new Response(
          sse(
            {
              type: 'retrieval',
              references: [
                { sourceId: 'src_9', snippet: 'Led the team' },
                { sourceId: 'src_unknown', snippet: 'Not ours' },
              ],
            },
            { type: 'retrieval', references: [{ sourceId: 'src_unknown', snippet: 'x' }] },
            { type: 'done', awaiting: 'approval' },
          ),
        ),
      );
      const events = await collect(new HttpChatApi(BASE, fetchFn).streamReply(request(), new AbortController().signal));
      expect(events).toEqual([
        { type: 'retrieval', references: [{ sourceId: 'local-url', snippet: 'Led the team' }] },
        { type: 'done', awaiting: 'approval' },
      ]);
    });

    it('lists models from GET /models', async () => {
      const fetchFn = fetchReturning(
        new Response(
          JSON.stringify({
            default: 'google_genai:gemini-3.5-flash',
            models: [
              { id: 'google_genai:gemini-3.5-flash', default: true },
              { id: 'openai:gpt-5-mini', default: false },
            ],
          }),
        ),
      );
      const list = await new HttpChatApi(BASE, fetchFn).listModels(new AbortController().signal);
      expect(fetchFn.mock.calls[0][0]).toBe(`${BASE}/models`);
      expect(fetchFn.mock.calls[0][1]?.method).toBe('GET');
      expect(list?.default).toBe('google_genai:gemini-3.5-flash');
      expect(list?.models.map((m) => m.id)).toEqual(['google_genai:gemini-3.5-flash', 'openai:gpt-5-mini']);
    });

    it.each([
      ['a network failure', () => new TypeError('Failed to fetch')],
      ['an HTTP error', () => new Response('nope', { status: 500 })],
      ['a malformed body', () => new Response(JSON.stringify({ models: 'x' }))],
      ['invalid JSON', () => new Response('{oops')],
    ])('returns null for %s', async (_name, make) => {
      const fetchFn = fetchReturning(make());
      expect(await new HttpChatApi(BASE, fetchFn).listModels(new AbortController().signal)).toBeNull();
    });
  });

  describe('access key', () => {
    const KEY = 'site-key-1';
    const modelList = () => Response.json({ default: 'm', models: [{ id: 'm', default: true }] });
    const status = () => Response.json({ sourceId: 'src_9', status: 'ready' });

    /** Makes all four kinds of request and returns what each sent. */
    async function everyRequest(apiKey?: string | null) {
      const fetchFn = fetchReturning(status(), status(), new Response(sse({ type: 'done' })), modelList());
      const api = new HttpChatApi(BASE, fetchFn, IDLE_TIMEOUT_MS, apiKey);
      const signal = new AbortController().signal;
      await api.ingest('https://linkedin.com/in/jane', signal);
      await api.ingestionStatus('src_9', signal);
      await collect(api.streamReply(request(), signal));
      expect(await api.listModels(signal)).not.toBeNull();
      expect(fetchFn).toHaveBeenCalledTimes(4);
      return fetchFn.mock.calls.map(([url, init]) => ({
        url: String(url),
        body: String(init?.body ?? ''),
        headers: init?.headers as Record<string, string>,
      }));
    }

    it('sends X-API-Key on ingest, ingestion status, chat and model list', async () => {
      for (const { headers } of await everyRequest(KEY)) expect(headers['X-API-Key']).toBe(KEY);
    });

    it.each([undefined, null])('sends no X-API-Key without a key (%j)', async (apiKey) => {
      for (const { headers } of await everyRequest(apiKey)) {
        expect(Object.keys(headers).map((h) => h.toLowerCase())).not.toContain('x-api-key');
      }
    });

    it('sends the key only in its header: never in Authorization, a URL or a body', async () => {
      for (const { url, body, headers } of await everyRequest(KEY)) {
        expect(Object.keys(headers).map((h) => h.toLowerCase())).not.toContain('authorization');
        expect(url).not.toContain(KEY);
        expect(body).not.toContain(KEY);
        const others = Object.entries(headers).filter(([name]) => name !== 'X-API-Key');
        expect(others.map(([, value]) => value).join(' ')).not.toContain(KEY);
      }
    });

    it('keeps the backend id as the URL', () => {
      expect(new HttpChatApi(BASE, vi.fn(), IDLE_TIMEOUT_MS, KEY).backendId).toBe(BASE);
    });

    it('treats a rejected key (401) as non-retryable invalid_request, without showing the key', async () => {
      const fetchFn = fetchReturning(new Response('invalid API key', { status: 401 }));
      const api = new HttpChatApi(BASE, fetchFn, IDLE_TIMEOUT_MS, KEY);
      const error = await failure(collect(api.streamReply(request(), new AbortController().signal)));
      expect(error).toMatchObject({ code: 'invalid_request', retryable: false });
      expect(error.message).not.toContain(KEY);
      expect(error.detail ?? '').not.toContain(KEY);
      expect(REPLY_ERROR_MESSAGES[error.code]).not.toContain(KEY);
    });
  });
});
