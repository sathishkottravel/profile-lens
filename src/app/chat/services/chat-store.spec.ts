import { TestBed } from '@angular/core/testing';
import { AssistantRequest } from '../models/chat.models';
import { ChatStore, titleFrom } from './chat-store';
import { ASSISTANT_CLIENT, AssistantClient } from './mock-assistant';

/** Yields fixed chunks every 10 ms and records each request. */
class StubClient implements AssistantClient {
  requests: AssistantRequest[] = [];
  chunks = ['Hello ', 'there ', 'friend'];

  async *stream(request: AssistantRequest, signal: AbortSignal): AsyncIterable<string> {
    this.requests.push(request);
    for (const chunk of this.chunks) {
      await new Promise((r) => setTimeout(r, 10));
      if (signal.aborted) return;
      yield chunk;
    }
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

  beforeEach(() => {
    vi.useFakeTimers();
    client = new StubClient();
    TestBed.configureTestingModule({ providers: [{ provide: ASSISTANT_CLIENT, useValue: client }] });
    store = TestBed.inject(ChatStore);
  });

  afterEach(() => vi.useRealTimers());

  it('starts on an empty draft with seeded history, newest first', () => {
    expect(store.activeId()).toBeNull();
    expect(store.isEmpty()).toBe(true);
    const dates = store.conversations().map((c) => c.updatedAt.getTime());
    expect(dates.length).toBeGreaterThanOrEqual(5);
    expect([...dates].sort((a, b) => b - a)).toEqual(dates);
  });

  it('adds a draft to history on first send, titled from the message', async () => {
    const before = store.conversations().length;
    store.setProfileUrl('https://example.com/jane');
    expect(store.send('  What are their key skills?  ')).toBe(true);

    expect(store.conversations()).toHaveLength(before + 1);
    expect(store.conversations()[0].title).toBe('What are their key skills?');
    expect(store.activeId()).toBe(store.conversations()[0].id);
    expect(store.messages()[0]).toMatchObject({ role: 'user', content: 'What are their key skills?' });
    expect(store.messages()[0].sources?.url).toBe('https://example.com/jane');

    await vi.runAllTimersAsync();
    expect(store.messages()[1]).toMatchObject({ role: 'assistant', content: 'Hello there friend', status: 'done' });
    expect(store.isGenerating()).toBe(false);
    expect(client.requests[0].sources.url).toBe('https://example.com/jane');
  });

  it('ignores empty messages and messages sent while generating', async () => {
    expect(store.send('   ')).toBe(false);
    store.send('first');
    expect(store.isGenerating()).toBe(true);
    expect(store.send('second')).toBe(false);
    await vi.runAllTimersAsync();
    expect(store.messages().filter((m) => m.role === 'user')).toHaveLength(1);
  });

  it('stop keeps the partial reply and allows sending again', async () => {
    store.send('question');
    await vi.advanceTimersByTimeAsync(10);
    store.stop();

    const reply = store.messages().at(-1)!;
    expect(reply).toMatchObject({ status: 'stopped', content: 'Hello ' });
    expect(store.isGenerating()).toBe(false);

    await vi.runAllTimersAsync();
    expect(store.messages().at(-1)!.content).toBe('Hello ');
    expect(store.send('next')).toBe(true);
  });

  it('regenerate replaces only the latest reply', async () => {
    store.send('question');
    await vi.runAllTimersAsync();
    const firstReplyId = store.regenerableId();
    expect(firstReplyId).not.toBeNull();

    client.chunks = ['New ', 'answer'];
    store.regenerate();
    await vi.runAllTimersAsync();

    expect(store.messages()).toHaveLength(2);
    expect(store.messages()[0].content).toBe('question');
    expect(store.messages()[1]).toMatchObject({ content: 'New answer', status: 'done' });
    expect(store.messages()[1].id).not.toBe(firstReplyId);
    expect(client.requests.at(-1)!.question).toBe('question');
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
    expect(store.sources()).toEqual({ url: null, documents: [] });
  });

  it('renames and deletes; deleting the active one returns to a new chat', () => {
    const target = store.conversations()[1];
    store.rename(target.id, '  Renamed  ');
    expect(store.conversations().find((c) => c.id === target.id)!.title).toBe('Renamed');

    store.select(target.id);
    store.delete(target.id);
    expect(store.conversations().some((c) => c.id === target.id)).toBe(false);
    expect(store.activeId()).toBeNull();
  });

  it('adds, rejects and removes documents for the open conversation', () => {
    const result = store.addDocuments([file('jane-cv.pdf'), file('virus.exe')]);
    expect(result.accepted).toHaveLength(1);
    expect(store.sources().documents.map((d) => d.name)).toEqual(['jane-cv.pdf']);
    expect(store.notices()[0]).toMatch(/virus\.exe/);

    store.removeDocument(store.sources().documents[0].id);
    expect(store.sources().documents).toEqual([]);
  });

  it('source changes apply to later replies only', async () => {
    store.setProfileUrl('https://a.example.com/');
    store.send('one');
    await vi.runAllTimersAsync();
    store.setProfileUrl('https://b.example.com/');
    store.send('two');
    await vi.runAllTimersAsync();

    const users = store.messages().filter((m) => m.role === 'user');
    expect(users[0].sources?.url).toBe('https://a.example.com/');
    expect(users[1].sources?.url).toBe('https://b.example.com/');
    expect(client.requests.map((r) => r.sources.url)).toEqual([
      'https://a.example.com/',
      'https://b.example.com/',
    ]);
  });

  it('builds short titles', () => {
    expect(titleFrom('a\n b')).toBe('a b');
    expect(titleFrom('x'.repeat(80))).toHaveLength(48);
  });
});
