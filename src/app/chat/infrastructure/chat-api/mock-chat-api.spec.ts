import { MOCK_REPLIES } from '../../data/mock-replies';
import { NO_SOURCES, ProfileSource } from '../../models/chat.models';
import { ReplyEvent, ReplyRequest } from './chat-api.service';
import { ChatApiError } from './errors';
import { chunkText, MockChatApi, mockReply, pickTopic } from './mock-chat-api';

const janeUrl: ProfileSource = { id: 's-url', kind: 'url', url: 'https://example.com/jane' };
const janeCv: ProfileSource = {
  id: 's-cv',
  kind: 'document',
  attachment: { id: 'a1', name: 'jane-cv.pdf', size: 240_000 },
};
const req = (question: string, sources: readonly ProfileSource[] = [janeUrl], attempt = 1): ReplyRequest => ({
  conversationId: 'c1',
  question,
  sources,
  history: [],
  attempt,
});
const signal = () => new AbortController().signal;

async function collect(iter: AsyncIterable<ReplyEvent>, into: ReplyEvent[] = []): Promise<ReplyEvent[]> {
  for await (const e of iter) into.push(e);
  return into;
}
const textOf = (events: ReplyEvent[]) => events.map((e) => (e.type === 'text-delta' ? e.delta : '')).join('');
const citationsOf = (events: ReplyEvent[]) => events.flatMap((e) => (e.type === 'citation' ? [e.citation] : []));
const typesOf = (events: ReplyEvent[]) => [...new Set(events.map((e) => e.type))];

describe('MockChatApi', () => {
  afterEach(() => vi.useRealTimers());

  it('is a mock with its own backend id', () => {
    const api = new MockChatApi();
    expect(api.mode).toBe('mock');
    expect(api.backendId).toBe('mock');
  });

  it.each([
    ['What are their key skills?', 'skills'],
    ['Walk me through their work experience', 'experience'],
    ['What is their educational background?', 'education'],
    ['How can I contact them?', 'contact'],
    ['Summarize this person', 'summary'],
    ['Favourite colour?', 'generic'],
  ])('picks a topic for %j', (question, topic) => {
    expect(pickTopic(question)).toBe(topic);
  });

  it('reports reading the source, waits, then streams a reply that mentions it and ends with done', async () => {
    vi.useFakeTimers();
    const events: ReplyEvent[] = [];
    const run = collect(new MockChatApi(25, 400).streamReply(req('What are their key skills?'), signal()), events);

    await vi.advanceTimersByTimeAsync(0);
    expect(events).toEqual([
      { type: 'status', status: 'retrieving', label: 'Searching example.com/jane' },
      expect.objectContaining({ type: 'tool-start', name: 'search_profile', label: 'Reading example.com/jane', input: expect.any(Object) }),
    ]);
    await vi.advanceTimersByTimeAsync(399);
    expect(events).toHaveLength(2);
    await vi.advanceTimersByTimeAsync(1);
    expect(events.map((e) => e.type)).toEqual(['status', 'tool-start', 'tool-end', 'retrieval', 'status', 'text-delta']);
    await vi.runAllTimersAsync();
    await run;

    expect(textOf(events)).toContain('example.com/jane');
    expect(textOf(events)).toContain('| Area | Skills | Level |');
    expect(events.at(-2)).toMatchObject({ type: 'diagnostics', traceId: expect.stringMatching(/^mock-tr-/) });
    expect(events.at(-1)).toEqual({ type: 'done', finishReason: 'stop' });
  });

  it('cites each source by its own id after the text', async () => {
    const events = await collect(new MockChatApi(0, 0).streamReply(req('skills', [janeUrl, janeCv]), signal()));
    expect(citationsOf(events)).toEqual([
      { sourceId: 's-url', title: 'example.com/jane', url: 'https://example.com/jane', marker: 1 },
      { sourceId: 's-cv', title: 'jane-cv.pdf' },
    ]);
    expect(events.at(-3)?.type).toBe('citation');
  });

  it('asks for a source, with no activity or citations, when none is set', async () => {
    expect(mockReply('skills', NO_SOURCES)).toBe(MOCK_REPLIES['no-source']);
    const events = await collect(new MockChatApi(0, 0).streamReply(req('skills', NO_SOURCES), signal()));
    expect(typesOf(events)).toEqual(['text-delta', 'diagnostics', 'done']);
  });

  it('fails part-way with a retryable error on the first "simulate error" attempt, then succeeds', async () => {
    const api = new MockChatApi(0, 0);
    const question = 'What are their skills? Simulate Error';
    const partial: ReplyEvent[] = [];
    const failure = await collect(api.streamReply(req(question), signal()), partial).catch((e) => e);
    expect(failure).toBeInstanceOf(ChatApiError);
    expect(failure).toMatchObject({ code: 'internal', retryable: true });
    const full = chunkText(mockReply(question, [janeUrl])).length;
    expect(textOf(partial).length).toBeGreaterThan(0);
    expect(partial.filter((e) => e.type === 'text-delta').length).toBeLessThan(full);
    expect(citationsOf(partial)).toEqual([]);

    const retry = await collect(api.streamReply(req(question, [janeUrl], 2), signal()));
    expect(textOf(retry)).toBe(mockReply(question, [janeUrl]));
    expect(citationsOf(retry)).toHaveLength(1);
  });

  it('stops yielding as soon as it is aborted', async () => {
    vi.useFakeTimers();
    const controller = new AbortController();
    const events: ReplyEvent[] = [];
    const run = collect(new MockChatApi(25, 25).streamReply(req('skills', NO_SOURCES), controller.signal), events);
    await vi.advanceTimersByTimeAsync(25 * 2);
    controller.abort();
    await run;
    expect(events).toHaveLength(2);
  });

  it('simulates reading a URL', async () => {
    vi.useFakeTimers();
    const api = new MockChatApi(0, 0, 600);
    const result = api.ingest('https://example.com/jane', signal());
    let settled = false;
    void result.then(() => (settled = true));
    await vi.advanceTimersByTimeAsync(599);
    expect(settled).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    const status = await result;
    expect(status).toEqual({ sourceId: expect.stringMatching(/^mock-src-/), status: 'ready' });
    expect(await api.ingestionStatus(status.sourceId)).toEqual(status);
  });

  it('fails the first ingestion of a "simulate-ingest-error" URL, then succeeds', async () => {
    const api = new MockChatApi(0, 0, 0);
    const url = `https://example.com/simulate-ingest-error-${Date.now()}`;
    expect((await api.ingest(url, signal())).status).toBe('failed');
    expect((await api.ingest(url, signal())).status).toBe('ready');
  });

  it('rejects an aborted ingestion', async () => {
    const controller = new AbortController();
    const result = new MockChatApi(0, 0, 600).ingest('https://example.com', controller.signal);
    controller.abort();
    await expect(result).rejects.toMatchObject({ name: 'AbortError' });
  });

  it('chunks text without losing characters', () => {
    const text = 'Hello  **world**\n\n- item';
    expect(chunkText(text).join('')).toBe(text);
  });

  it('makes no network calls', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockRejectedValue(new Error('network'));
    const xhrSpy = vi.spyOn(XMLHttpRequest.prototype, 'open');
    const api = new MockChatApi(0, 0, 0);
    await api.ingest('https://example.com/jane', signal());
    await collect(api.streamReply(req('hi'), signal()));
    expect(fetchSpy).not.toHaveBeenCalled();
    expect(xhrSpy).not.toHaveBeenCalled();
    fetchSpy.mockRestore();
    xhrSpy.mockRestore();
  });

  describe('agent events', () => {
    const run = (question: string, extra: Partial<ReplyRequest> = {}) =>
      collect(new MockChatApi(0, 0).streamReply({ ...req(question), ...extra }, signal()));

    it('emits a tool call with input and output, two retrieved passages, a [1] marker and diagnostics', async () => {
      const events = await run('What are their key skills?', { model: 'mock:smart' });
      const start = events.find((e) => e.type === 'tool-start');
      const end = events.find((e) => e.type === 'tool-end');
      expect(start).toMatchObject({ input: { query: 'What are their key skills?' } });
      expect(end).toMatchObject({ status: 'ok', output: { matches: 2 } });
      const retrieval = events.find((e) => e.type === 'retrieval');
      expect(retrieval).toMatchObject({ references: [{ sourceId: 's-url' }, { sourceId: 's-url' }] });
      expect(textOf(events)).toContain('[1]');
      expect(citationsOf(events)[0].marker).toBe(1);
      const diagnostics = events.find((e) => e.type === 'diagnostics');
      expect(diagnostics).toMatchObject({ model: 'mock:smart', usage: { inputTokens: expect.any(Number), outputTokens: expect.any(Number) } });
    });

    it('defaults the diagnostics model to mock:fast', async () => {
      const events = await run('hi');
      expect(events.find((e) => e.type === 'diagnostics')).toMatchObject({ model: 'mock:fast' });
    });

    it('simulate-approval pauses on an approval request, then continues per decision', async () => {
      const paused = await run('Draft an intro email simulate-approval');
      const request = paused.find((e) => e.type === 'approval-request');
      expect(request).toMatchObject({ request: { title: 'Send outreach email', parameters: expect.any(Array) } });
      expect(paused.at(-1)).toEqual({ type: 'done', awaiting: 'approval' });

      const approvalId = request?.type === 'approval-request' ? request.request.approvalId : '';
      const approved = await run('Draft an intro email simulate-approval', { approval: { approvalId, decision: 'approve' }, attempt: 2 });
      expect(approved.find((e) => e.type === 'tool-start')).toMatchObject({ name: 'send_email' });
      expect(textOf(approved)).toContain('email was sent');
      expect(approved.at(-1)).toEqual({ type: 'done', finishReason: 'stop' });

      const rejected = await run('Draft an intro email simulate-approval', { approval: { approvalId, decision: 'reject' }, attempt: 2 });
      expect(rejected.some((e) => e.type === 'tool-start')).toBe(false);
      expect(textOf(rejected)).toContain("won't send it");
    });

    it('simulate-tool-error reports a failed tool, then still answers', async () => {
      const events = await run('What are their skills? SIMULATE-TOOL-ERROR');
      expect(events.find((e) => e.type === 'tool-end')).toMatchObject({ status: 'error', errorText: expect.stringContaining('not reachable') });
      expect(events.some((e) => e.type === 'retrieval')).toBe(false);
      expect(textOf(events).length).toBeGreaterThan(20);
      expect(events.at(-1)).toEqual({ type: 'done', finishReason: 'stop' });
    });

    it('simulate-table adds a table, a key-value list and a JSON block', async () => {
      const events = await run('Compare their roles simulate-table');
      const kinds = events.flatMap((e) => (e.type === 'structured' ? [e.block.kind] : []));
      expect(kinds).toEqual(['table', 'key-value', 'json']);
    });

    it('lists the three mock models, mock:fast by default', async () => {
      expect(await new MockChatApi().listModels()).toEqual({
        default: 'mock:fast',
        models: [
          { id: 'mock:fast', default: true },
          { id: 'mock:smart', default: false },
          { id: 'mock:echo', default: false },
        ],
      });
    });

    it('makes no network calls on any path', async () => {
      const fetchSpy = vi.spyOn(globalThis, 'fetch').mockRejectedValue(new Error('network'));
      for (const q of ['x simulate-approval', 'x simulate-tool-error', 'x simulate-table']) await run(q);
      await run('x', { approval: { approvalId: 'a', decision: 'approve' } });
      await new MockChatApi().listModels();
      expect(fetchSpy).not.toHaveBeenCalled();
      fetchSpy.mockRestore();
    });
  });
});
