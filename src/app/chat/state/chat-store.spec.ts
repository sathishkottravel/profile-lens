import { TestBed } from '@angular/core/testing';
import { BROWSER_STORAGE } from '../infrastructure/browser-storage';
import { CHAT_HISTORY_KEY } from '../infrastructure/chat-history-storage';
import { ChatApiService, ReplyEvent, ReplyRequest } from '../infrastructure/chat-api/chat-api.service';
import { ChatApiError } from '../infrastructure/chat-api/errors';
import { IngestionStatus, ModelList } from '../infrastructure/chat-api/protocol';
import { MOCK_BACKEND } from '../models/chat.models';
import { CitedSource } from '../utils/citations';
import { MemoryStorage } from '../testing/memory-storage';
import {
  ChatStore,
  HISTORY_NOT_SAVED_NOTICE,
  REPLY_FAILED_MESSAGE,
  SAVE_THROTTLE_MS,
  titleFrom,
} from './chat-store';

/**
 * Waits 100 ms (the "thinking" delay), then yields text chunks every 10 ms, then citations and
 * done. Fails after `failAfter` chunks when set. URLs are read at once.
 */
class StubClient implements ChatApiService {
  readonly mode = 'mock' as const;
  readonly backendId = MOCK_BACKEND;
  requests: ReplyRequest[] = [];
  chunks = ['Hello ', 'there ', 'friend'];
  citations: CitedSource[] = [];
  failAfter: number | null = null;

  async ingest(url: string): Promise<IngestionStatus> {
    return { sourceId: `remote-${url}`, status: 'ready' };
  }

  async ingestionStatus(sourceId: string): Promise<IngestionStatus> {
    return { sourceId, status: 'ready' };
  }

  async listModels(): Promise<ModelList | null> {
    return null;
  }

  async *streamReply(request: ReplyRequest, signal: AbortSignal): AsyncIterable<ReplyEvent> {
    this.requests.push(request);
    await new Promise((r) => setTimeout(r, 90));
    for (const [i, delta] of this.chunks.entries()) {
      if (i === this.failAfter) throw new ChatApiError('internal', true, 'boom');
      await new Promise((r) => setTimeout(r, 10));
      if (signal.aborted) return;
      yield { type: 'text-delta', delta };
    }
    for (const citation of this.citations) yield { type: 'citation', citation };
    yield { type: 'done' };
  }
}

function file(name: string, size = 100): File {
  const f = new File(['x'], name);
  Object.defineProperty(f, 'size', { value: size });
  return f;
}

describe('ChatStore', () => {
  let store: ChatStore;
  let client: StubClient;
  let storage: MemoryStorage;

  function createStore(): ChatStore {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [
        { provide: ChatApiService, useValue: client },
        { provide: BROWSER_STORAGE, useValue: storage },
      ],
    });
    return TestBed.inject(ChatStore);
  }

  beforeEach(() => {
    vi.useFakeTimers();
    client = new StubClient();
    storage = new MemoryStorage();
    store = createStore();
  });

  afterEach(() => vi.useRealTimers());

  describe('conversations', () => {
    it('starts on an empty draft with seeded history, newest first', () => {
      expect(store.activeId()).toBeNull();
      expect(store.status()).toBe('empty');
      expect(store.hasHistory()).toBe(true);
      const dates = store.conversations().map((c) => c.updatedAt.getTime());
      expect(dates).toHaveLength(5);
      expect([...dates].sort((a, b) => b - a)).toEqual(dates);
    });

    it('adds a draft to history on first send, titled from the message', async () => {
      store.setProfileUrl('https://example.com/jane');
      expect(store.send('  What are their key skills?  ')).toBe(true);

      expect(store.conversations()).toHaveLength(6);
      expect(store.conversations()[0].title).toBe('What are their key skills?');
      expect(store.activeId()).toBe(store.conversations()[0].id);
      expect(store.messages()[0]).toMatchObject({ role: 'user', content: 'What are their key skills?' });
      expect(store.messages()[0].sources).toEqual([
        expect.objectContaining({ kind: 'url', url: 'https://example.com/jane' }),
      ]);

      await vi.runAllTimersAsync();
      expect(store.messages()[1]).toMatchObject({ role: 'assistant', content: 'Hello there friend', status: 'done' });
      expect(store.isGenerating()).toBe(false);
      expect(client.requests[0]).toMatchObject({ question: 'What are their key skills?', attempt: 1 });
    });

    it('switching conversations shows their own messages and sources', () => {
      const [a, b] = store.conversations();
      store.select(a.id);
      expect(store.messages()).toEqual(a.messages);
      expect(store.sources()).toEqual(a.sources);
      store.select(b.id);
      expect(store.sources()).toEqual(b.sources);
    });

    it('new chat returns to an empty draft with no source', () => {
      store.select(store.conversations()[0].id);
      store.newChat();
      expect(store.activeId()).toBeNull();
      expect(store.isEmpty()).toBe(true);
      expect(store.sources()).toEqual([]);
      expect(store.profileUrl()).toBeNull();
    });

    it('renames and deletes; deleting the active one returns to a new chat', () => {
      const target = store.conversations()[1];
      store.rename(target.id, '  Renamed  ');
      expect(store.conversations().find((c) => c.id === target.id)!.title).toBe('Renamed');
      store.rename(target.id, '   ');
      expect(store.conversations().find((c) => c.id === target.id)!.title).toBe('Renamed');

      store.select(target.id);
      store.delete(target.id);
      expect(store.conversations().some((c) => c.id === target.id)).toBe(false);
      expect(store.activeId()).toBeNull();
    });

    it('reports empty history once every conversation is deleted', () => {
      for (const c of store.conversations()) store.delete(c.id);
      expect(store.hasHistory()).toBe(false);
    });
  });

  describe('reply lifecycle', () => {
    it('goes pending, then streaming, then done', async () => {
      store.send('question');
      expect(store.status()).toBe('pending');
      expect(store.messages().at(-1)).toMatchObject({ role: 'assistant', status: 'pending', content: '' });
      expect(store.isGenerating()).toBe(true);

      await vi.advanceTimersByTimeAsync(100);
      expect(store.status()).toBe('streaming');
      expect(store.messages().at(-1)!.content).toBe('Hello ');

      await vi.runAllTimersAsync();
      expect(store.status()).toBe('idle');
      expect(store.messages().at(-1)!.status).toBe('done');
    });

    it('ignores empty messages and messages sent while generating', async () => {
      expect(store.send('   ')).toBe(false);
      store.send('first');
      expect(store.send('second')).toBe(false);
      await vi.runAllTimersAsync();
      expect(store.messages().filter((m) => m.role === 'user')).toHaveLength(1);
    });

    it('cancel while pending stops the reply with no text', async () => {
      store.send('question');
      store.cancel();
      expect(store.messages().at(-1)).toMatchObject({ status: 'stopped', content: '' });
      expect(store.isGenerating()).toBe(false);
      await vi.runAllTimersAsync();
      expect(store.messages().at(-1)).toMatchObject({ status: 'stopped', content: '' });
    });

    it('cancel while streaming keeps the partial reply and allows sending again', async () => {
      store.send('question');
      await vi.advanceTimersByTimeAsync(100);
      store.stop();

      expect(store.messages().at(-1)).toMatchObject({ status: 'stopped', content: 'Hello ' });
      await vi.runAllTimersAsync();
      expect(store.messages().at(-1)!.content).toBe('Hello ');
      expect(store.send('next')).toBe(true);
    });

    it('attaches citations when the reply finishes', async () => {
      store.setProfileUrl('https://example.com/jane');
      const sourceId = store.sources()[0].id;
      client.citations = [{ sourceId, title: 'Jane' }];
      store.send('skills');
      await vi.advanceTimersByTimeAsync(100);
      expect(store.messages().at(-1)!.citations).toBeUndefined();
      await vi.runAllTimersAsync();
      expect(store.messages().at(-1)!.citations).toEqual([
        expect.objectContaining({ sourceId, kind: 'url', label: 'example.com', href: 'https://example.com/jane', title: 'Jane' }),
      ]);
    });

    it('a failed reply keeps its partial text and can be retried', async () => {
      client.failAfter = 2;
      store.send('question');
      await vi.runAllTimersAsync();

      const failed = store.messages().at(-1)!;
      expect(failed).toMatchObject({ status: 'error', content: 'Hello there ', error: REPLY_FAILED_MESSAGE });
      expect(store.isGenerating()).toBe(false);
      expect(store.retryableId()).toBe(failed.id);
      expect(store.regenerableId()).toBeNull();
      expect(store.lastError()).toBe(REPLY_FAILED_MESSAGE);

      client.failAfter = null;
      store.retry();
      expect(store.messages()).toHaveLength(2);
      expect(store.messages()[0].content).toBe('question');
      expect(store.messages()[1]).toMatchObject({ status: 'pending' });
      await vi.runAllTimersAsync();
      expect(store.messages()[1]).toMatchObject({ status: 'done', content: 'Hello there friend' });
      expect(client.requests.map((r) => r.attempt)).toEqual([1, 2]);
      expect(store.lastError()).toBeNull();
    });

    it('only the latest reply can be retried, and sending after a failure works', async () => {
      client.failAfter = 0;
      store.send('first');
      await vi.runAllTimersAsync();
      const failedId = store.retryableId();
      expect(failedId).not.toBeNull();

      client.failAfter = null;
      expect(store.send('second')).toBe(true);
      await vi.runAllTimersAsync();
      expect(store.retryableId()).toBeNull();
      expect(store.messages().find((m) => m.id === failedId)!.status).toBe('error');
    });

    it('regenerate replaces only the latest reply and counts attempts', async () => {
      store.send('question');
      await vi.runAllTimersAsync();
      const firstReplyId = store.regenerableId();
      expect(firstReplyId).not.toBeNull();
      expect(store.retryableId()).toBeNull();

      client.chunks = ['New ', 'answer'];
      store.regenerate();
      await vi.runAllTimersAsync();

      expect(store.messages()).toHaveLength(2);
      expect(store.messages()[1]).toMatchObject({ content: 'New answer', status: 'done' });
      expect(store.messages()[1].id).not.toBe(firstReplyId);
      expect(client.requests.map((r) => [r.question, r.attempt])).toEqual([
        ['question', 1],
        ['question', 2],
      ]);
      expect(client.requests[1].history).toEqual([]);
    });
  });

  describe('sources', () => {
    it('keeps a single profile URL, replacing the old one', () => {
      store.setProfileUrl('https://a.example.com/');
      store.setProfileUrl('https://b.example.com/');
      expect(store.sources().filter((s) => s.kind === 'url')).toHaveLength(1);
      expect(store.profileUrl()).toBe('https://b.example.com/');
      store.clearProfileUrl();
      expect(store.profileUrl()).toBeNull();
    });

    it('adds, rejects and removes documents for the open conversation', () => {
      const result = store.addDocuments([file('jane-cv.pdf'), file('virus.exe')]);
      expect(result.accepted).toHaveLength(1);
      expect(store.documents().map((d) => d.name)).toEqual(['jane-cv.pdf']);
      expect(store.notices()[0]).toMatch(/virus\.exe/);

      store.removeDocument(store.documents()[0].id);
      expect(store.documents()).toEqual([]);
    });

    it('source changes apply to later replies only', async () => {
      store.setProfileUrl('https://a.example.com/');
      store.send('one');
      await vi.runAllTimersAsync();
      store.setProfileUrl('https://b.example.com/');
      store.send('two');
      await vi.runAllTimersAsync();

      const urls = (list: readonly { kind: string; url?: string }[] | undefined) =>
        list?.flatMap((s) => (s.kind === 'url' ? [s.url] : []));
      const users = store.messages().filter((m) => m.role === 'user');
      expect(urls(users[0].sources as never)).toEqual(['https://a.example.com/']);
      expect(urls(users[1].sources as never)).toEqual(['https://b.example.com/']);
      expect(client.requests.map((r) => urls(r.sources as never))).toEqual([
        ['https://a.example.com/'],
        ['https://b.example.com/'],
      ]);
    });
  });

  describe('persistence', () => {
    it('restores saved history instead of the seeds', async () => {
      store.setProfileUrl('https://example.com/jane');
      store.send('Who is this?');
      await vi.runAllTimersAsync();

      const reloaded = createStore();
      expect(reloaded.conversations()).toHaveLength(6);
      const restored = reloaded.conversations()[0];
      expect(restored.title).toBe('Who is this?');
      expect(restored.messages.map((m) => [m.role, m.content, m.status])).toEqual([
        ['user', 'Who is this?', 'done'],
        ['assistant', 'Hello there friend', 'done'],
      ]);
    });

    it('remembers renames and deletes, and keeps an emptied history empty', () => {
      const [a, b] = store.conversations();
      store.rename(a.id, 'Renamed');
      store.delete(b.id);
      let reloaded = createStore();
      expect(reloaded.conversations().map((c) => c.title)).toContain('Renamed');
      expect(reloaded.conversations().some((c) => c.id === b.id)).toBe(false);

      for (const c of reloaded.conversations()) reloaded.delete(c.id);
      reloaded = createStore();
      expect(reloaded.hasHistory()).toBe(false);
    });

    it('throttles saves while streaming and saves as soon as the reply ends', async () => {
      store.send('question');
      const writesAtSend = storage.writes;
      await vi.advanceTimersByTimeAsync(105);
      expect(store.status()).toBe('streaming');
      expect(storage.writes).toBe(writesAtSend);
      await vi.runAllTimersAsync();

      const saved = JSON.parse(storage.getItem(CHAT_HISTORY_KEY)!);
      const reply = saved.conversations[0].messages.at(-1);
      expect(reply).toMatchObject({ content: 'Hello there friend', status: 'done' });
      expect(storage.writes - writesAtSend).toBeLessThanOrEqual(2);
    });

    it('restores a reply interrupted by a reload as stopped', async () => {
      client.chunks = Array.from({ length: 100 }, (_, i) => `w${i} `);
      store.send('question');
      await vi.advanceTimersByTimeAsync(100 + SAVE_THROTTLE_MS);
      const reloaded = createStore();
      const reply = reloaded.conversations()[0].messages.at(-1)!;
      expect(reply.status).toBe('stopped');
      expect(reply.content.length).toBeGreaterThan(0);
      expect(reloaded.isGenerating()).toBe(false);
    });

    it('seeds again, with one warning, when saved history is corrupt', () => {
      storage.setItem(CHAT_HISTORY_KEY, '{oops');
      const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
      const fresh = createStore();
      expect(fresh.conversations()).toHaveLength(5);
      expect(warn).toHaveBeenCalledTimes(1);
      warn.mockRestore();
    });

    it('keeps working and shows one notice when history cannot be saved', async () => {
      storage.failWrites = true;
      store.send('one');
      await vi.runAllTimersAsync();
      store.send('two');
      await vi.runAllTimersAsync();

      expect(store.messages().filter((m) => m.status === 'done')).toHaveLength(4);
      expect(store.notices().filter((n) => n === HISTORY_NOT_SAVED_NOTICE)).toHaveLength(1);
    });
  });

  it('builds short titles', () => {
    expect(titleFrom('a\n b')).toBe('a b');
    expect(titleFrom('x'.repeat(80))).toHaveLength(48);
  });
});
