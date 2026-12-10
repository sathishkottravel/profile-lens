import { TestBed } from '@angular/core/testing';
import { ChatApiService } from '../infrastructure/chat-api/chat-api.service';
import { ChatErrorCode } from '../infrastructure/chat-api/errors';
import { BROWSER_STORAGE } from '../infrastructure/browser-storage';
import { CHAT_HISTORY_KEY, CHAT_HISTORY_VERSION } from '../infrastructure/chat-history-storage';
import { UrlSource } from '../models/chat.models';
import { flush, ManualChatApi } from '../testing/manual-chat-api';
import { MemoryStorage } from '../testing/memory-storage';
import { ChatStore, REPLY_ERROR_MESSAGES, REPLY_FAILED_MESSAGE } from './chat-store';

const JANE = 'https://www.example.com/jane';

describe('ChatStore with an assistant backend', () => {
  let api: ManualChatApi;
  let storage: MemoryStorage;
  let store: ChatStore;
  let warn: ReturnType<typeof vi.spyOn>;

  function createStore(withApi = api): ChatStore {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [
        { provide: ChatApiService, useValue: withApi },
        { provide: BROWSER_STORAGE, useValue: storage },
      ],
    });
    return TestBed.inject(ChatStore);
  }

  const urlSource = () => store.sources().find((s): s is UrlSource => s.kind === 'url')!;
  const lastReply = () => store.messages().at(-1)!;

  beforeEach(() => {
    warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    storage = new MemoryStorage();
    api = new ManualChatApi(null, 'backend', 'https://api.test');
    api.autoIngest = null;
    store = createStore();
  });

  afterEach(() => warn.mockRestore());

  describe('URL ingestion', () => {
    it('reads a new URL and shows its progress', async () => {
      store.setProfileUrl(JANE);
      expect(store.profileIngestion()).toBe('ingesting');
      expect(api.ingested).toEqual([JANE]);

      api.settleIngestion('ready');
      await flush();
      expect(store.profileIngestion()).toBe('ready');
      expect(urlSource().ingestion).toEqual({ backend: 'https://api.test', status: 'ready', sourceId: expect.any(String) });
    });

    it('shows a URL that could not be read, and reads it again on retry', async () => {
      store.setProfileUrl(JANE);
      api.settleIngestion('failed');
      await flush();
      expect(store.profileIngestion()).toBe('failed');

      store.retryIngestion();
      expect(store.profileIngestion()).toBe('ingesting');
      expect(api.ingested).toEqual([JANE, JANE]);
      api.settleIngestion('ready');
      await flush();
      expect(store.profileIngestion()).toBe('ready');
    });

    it('treats a thrown ingestion error as a URL that could not be read', async () => {
      store.setProfileUrl(JANE);
      api.pendingIngestions[0].reject(new Error('offline'));
      await flush();
      expect(store.profileIngestion()).toBe('failed');
    });

    it('stops reading a URL that is replaced, cleared or deleted', async () => {
      store.setProfileUrl('https://a.dev');
      const first = api.pendingIngestions[0];
      store.setProfileUrl('https://b.dev');
      expect(first.signal.aborted).toBe(true);
      expect(api.ingested).toEqual(['https://a.dev', 'https://b.dev']);

      const second = api.pendingIngestions[1];
      store.clearProfileUrl();
      expect(second.signal.aborted).toBe(true);
      expect(store.profileIngestion()).toBeNull();

      store.setProfileUrl('https://c.dev');
      api.autoIngest = 'ready';
      store.send('hi');
      await flush();
      const third = api.pendingIngestions.at(-1)!;
      store.cancel();
      const id = store.activeId()!;
      store.delete(id);
      expect(third.signal.aborted).toBe(true);
    });

    it('keeps reading in the background when switching conversations', async () => {
      store.setProfileUrl(JANE);
      api.autoIngest = 'ready';
      store.send('hi');
      await flush();
      store.cancel();
      const id = store.activeId()!;
      const pending = api.pendingIngestions[0];

      store.select(store.conversations().find((c) => c.id !== id)!.id);
      expect(pending.signal.aborted).toBe(false);
      pending.resolve({ sourceId: 'remote-x', status: 'ready' });
      await flush();
      const saved = store.conversations().find((c) => c.id === id)!.sources[0] as UrlSource;
      expect(saved.ingestion).toEqual({ backend: 'https://api.test', status: 'ready', sourceId: 'remote-x' });
    });

    it('reads a URL again when its conversation is opened with a different backend', async () => {
      // The sample conversations were read by the mock.
      const seeded = store.conversations().find((c) => c.sources.some((s) => s.kind === 'url'))!;
      store.select(seeded.id);
      expect(store.profileIngestion()).toBe('ingesting');
      expect(api.ingested).toHaveLength(1);
    });

    it('reuses a URL already read by the same backend, and leaves a failed one for the user to retry', () => {
      const mock = new ManualChatApi();
      store = createStore(mock);
      const seeded = store.conversations().find((c) => c.sources.some((s) => s.kind === 'url'))!;
      store.select(seeded.id);
      expect(store.profileIngestion()).toBe('ready');
      expect(mock.ingested).toEqual([]);

      saveOne({ backend: 'https://api.test', status: 'failed' });
      store = createStore();
      store.select('c1');
      expect(store.profileIngestion()).toBe('failed');
      expect(api.ingested).toEqual([]);
    });

    it('resumes a read that was in progress when the page closed', async () => {
      saveOne({ backend: 'https://api.test', status: 'ingesting', sourceId: 'remote-7' });
      store = createStore();
      const statusSpy = vi.spyOn(api, 'ingestionStatus');
      store.select('c1');
      expect(store.profileIngestion()).toBe('ingesting');
      await flush();
      expect(statusSpy).toHaveBeenCalledWith('remote-7', expect.any(AbortSignal));
      expect(api.ingested).toEqual([]);
      expect(store.profileIngestion()).toBe('ready');
    });
  });

  describe('replies', () => {
    it('waits for the URL to be read, showing what it is doing, then asks with the read source', async () => {
      store.setProfileUrl(JANE);
      store.send('What are their key skills?');
      await flush();
      expect(lastReply().status).toBe('pending');
      expect(store.activity()).toEqual({ replyId: lastReply().id, text: 'Reading example.com…' });
      expect(api.requests).toHaveLength(0);

      api.settleIngestion('ready');
      await flush();
      expect(api.requests).toHaveLength(1);
      expect(store.activity()).toBeNull();
      const sent = api.requests[0].sources.find((s): s is UrlSource => s.kind === 'url')!;
      expect(sent.ingestion?.status).toBe('ready');
      expect(api.requests[0]).toMatchObject({ question: 'What are their key skills?', attempt: 1, conversationId: store.activeId() });
    });

    it('fails with a retryable message when the URL cannot be read, and Retry reads it again', async () => {
      store.setProfileUrl(JANE);
      store.send('skills?');
      api.settleIngestion('failed');
      await flush();
      expect(lastReply()).toMatchObject({ status: 'error', error: REPLY_ERROR_MESSAGES.source_unavailable, retryable: true });
      expect(store.retryableId()).toBe(lastReply().id);
      expect(api.requests).toHaveLength(0);

      store.retry();
      await flush();
      expect(api.ingested).toEqual([JANE, JANE]);
      expect(store.activity()?.text).toBe('Reading example.com…');
      api.settleIngestion('ready');
      await flush();
      api.push('Answer');
      api.end();
      await flush();
      expect(lastReply()).toMatchObject({ status: 'done', content: 'Answer' });
    });

    it('stopping while waiting for the URL stops the reply but keeps reading the URL', async () => {
      store.setProfileUrl(JANE);
      store.send('skills?');
      await flush();
      store.stop();
      expect(lastReply()).toMatchObject({ status: 'stopped', content: '' });
      expect(store.activity()).toBeNull();
      expect(api.pendingIngestions[0].signal.aborted).toBe(false);
      api.settleIngestion('ready');
      await flush();
      expect(api.requests).toHaveLength(0);
      expect(store.profileIngestion()).toBe('ready');
    });

    it('sends earlier messages as history and leaves the question out of it', async () => {
      api.autoIngest = 'ready';
      store.send('first');
      await flush();
      api.push('one');
      api.end();
      await flush();
      store.send('second');
      await flush();
      expect(api.requests[1].question).toBe('second');
      expect(api.requests[1].history.map((m) => m.content)).toEqual(['first', 'one']);
    });

    it('keeps only citations of known sources, once each', async () => {
      api.autoIngest = 'ready';
      store.setProfileUrl(JANE);
      store.send('skills?');
      await flush();
      const sourceId = urlSource().id;
      api.push('Answer');
      api.cite({ sourceId: 'not-a-source' }, { sourceId, title: 'Jane Doe – Example' }, { sourceId });
      api.end();
      await flush();
      expect(lastReply().citations).toEqual([
        expect.objectContaining({ sourceId, kind: 'url', href: JANE, label: 'example.com', title: 'Jane Doe – Example' }),
      ]);
    });

    it('shows the latest running tool as activity, and clears it when tools end or the reply ends', async () => {
      api.autoIngest = 'ready';
      store.send('hi');
      await flush();
      const replyId = lastReply().id;

      api.toolStart('t1', 'Reading linkedin.com');
      await flush();
      expect(store.activity()).toEqual({ replyId, text: 'Reading linkedin.com…' });
      api.toolStart('t2', undefined, 'search_web');
      await flush();
      expect(store.activity()?.text).toBe('Using search_web…');
      api.toolEnd('t2');
      await flush();
      expect(store.activity()?.text).toBe('Reading linkedin.com…');
      api.toolEnd('t1');
      await flush();
      expect(store.activity()).toBeNull();

      api.toolStart('t3', 'Thinking...');
      await flush();
      expect(store.activity()?.text).toBe('Thinking…');
      api.push('done');
      api.end();
      await flush();
      expect(store.activity()).toBeNull();
      // The live status is never saved; the tool calls are, as the reply's steps.
      const saved = storage.getItem(CHAT_HISTORY_KEY)!;
      expect(saved).not.toContain('"phase"');
      expect(saved).not.toContain('Thinking…');
      expect(lastReply().steps?.map((s) => s.id)).toEqual(['t1', 't2', 't3']);
    });

    it('clears activity when a reply fails or is stopped', async () => {
      api.autoIngest = 'ready';
      store.send('hi');
      await flush();
      api.toolStart('t1', 'Working');
      await flush();
      api.fail();
      await flush();
      expect(store.activity()).toBeNull();

      store.send('again');
      await flush();
      api.toolStart('t1', 'Working');
      await flush();
      store.stop();
      expect(store.activity()).toBeNull();
    });
  });

  describe('errors', () => {
    async function failWith(code: ChatErrorCode, retryable: boolean, detail = 'Traceback: secret') {
      api.autoIngest = 'ready';
      store.send('question');
      await flush();
      api.push('partial ');
      await flush();
      api.fail(code, retryable, detail);
      await flush();
    }

    it.each([
      ['rate_limited', true],
      ['unavailable', true],
      ['timeout', true],
      ['internal', true],
      ['protocol', true],
      ['invalid_request', false],
    ] as const)('shows the message for %s and offers Retry only when retryable', async (code, retryable) => {
      await failWith(code, retryable);
      expect(lastReply()).toMatchObject({ status: 'error', content: 'partial ', error: REPLY_ERROR_MESSAGES[code], retryable });
      expect(store.retryableId()).toBe(retryable ? lastReply().id : null);
      expect(store.lastError()).toBe(REPLY_ERROR_MESSAGES[code]);
      expect(store.isGenerating()).toBe(false);
      expect(store.send('next')).toBe(true);
    });

    it('never shows backend error text, but logs it', async () => {
      await failWith('internal', true, 'Traceback: secret');
      expect(lastReply().error).toBe(REPLY_FAILED_MESSAGE);
      expect(JSON.stringify(store.messages())).not.toContain('Traceback');
      expect(warn).toHaveBeenCalledWith(expect.stringContaining('Traceback: secret'));
    });

    it('treats an unexpected error as a retryable failure', async () => {
      api.autoIngest = 'ready';
      vi.spyOn(api, 'streamReply').mockImplementation(async function* () {
        throw new TypeError('kaboom');
      });
      store.send('question');
      await flush();
      expect(lastReply()).toMatchObject({ status: 'error', error: REPLY_FAILED_MESSAGE, retryable: true });
      expect(store.retryableId()).toBe(lastReply().id);
    });

    it('marks the URL as unread when the backend no longer knows the source', async () => {
      api.autoIngest = 'ready';
      store.setProfileUrl(JANE);
      await flush();
      expect(store.profileIngestion()).toBe('ready');
      await failWith('source_unavailable', true);
      expect(store.profileIngestion()).toBe('failed');
      expect(lastReply().error).toBe(REPLY_ERROR_MESSAGES.source_unavailable);
    });
  });

  /** Saves one conversation whose URL has the given ingestion state. */
  function saveOne(ingestion: object) {
    storage.setItem(
      CHAT_HISTORY_KEY,
      JSON.stringify({
        version: CHAT_HISTORY_VERSION,
        conversations: [
          {
            id: 'c1',
            title: 'Jane',
            preview: '',
            updatedAt: new Date().toISOString(),
            sources: [{ id: 's1', kind: 'url', url: JANE, ingestion }],
            messages: [],
          },
        ],
      }),
    );
  }
});
