import { TestBed } from '@angular/core/testing';
import { createMockConversations } from '../data/mock-conversations';
import type { Conversation } from '../models/chat.models';
import { MemoryStorage } from '../testing/memory-storage';
import { BROWSER_STORAGE } from './browser-storage';
import { CHAT_HISTORY_KEY, ChatHistoryStorage } from './chat-history-storage';

describe('ChatHistoryStorage', () => {
  let storage: MemoryStorage;
  let history: ChatHistoryStorage;

  beforeEach(() => {
    storage = new MemoryStorage();
    TestBed.configureTestingModule({ providers: [{ provide: BROWSER_STORAGE, useValue: storage }] });
    history = TestBed.inject(ChatHistoryStorage);
  });

  const stored = () => JSON.parse(storage.getItem(CHAT_HISTORY_KEY)!);

  it('reports a first visit as missing', () => {
    expect(history.load()).toEqual({ kind: 'missing' });
  });

  it('round-trips conversations, including dates and citations', () => {
    const seeds = createMockConversations(new Date('2026-12-09T12:00:00Z'));
    expect(history.save(seeds)).toBe(true);
    const loaded = history.load();
    expect(loaded).toEqual({ kind: 'ok', conversations: seeds });
    if (loaded.kind === 'ok') expect(loaded.conversations[0].updatedAt).toBeInstanceOf(Date);
  });

  it('round-trips URL ingestion state and whether a failed reply is retryable', () => {
    const conversation: Conversation = {
      id: 'c1',
      title: 'Jane',
      preview: 'Skills?',
      updatedAt: new Date('2026-12-09T12:00:00Z'),
      sources: [
        { id: 's1', kind: 'url', url: 'https://x.dev', ingestion: { backend: 'https://api.dev', status: 'ready', sourceId: 'src_1' } },
      ],
      messages: [
        { id: 'm1', role: 'assistant', content: 'Oops', status: 'error', error: 'No.', retryable: false, createdAt: new Date('2026-12-09T12:00:00Z') },
      ],
    };
    history.save([conversation]);
    expect(history.load()).toEqual({ kind: 'ok', conversations: [conversation] });
  });

  it('loads history saved before ingestion and retryability existed', () => {
    storage.setItem(
      CHAT_HISTORY_KEY,
      JSON.stringify({
        version: 1,
        conversations: [
          {
            id: 'c1',
            title: 'Old',
            preview: 'q',
            updatedAt: '2026-12-01T00:00:00Z',
            sources: [{ id: 's1', kind: 'url', url: 'https://x.dev' }],
            messages: [{ id: 'm1', role: 'assistant', content: 'x', status: 'error', createdAt: '2026-12-01T00:00:00Z' }],
          },
        ],
      }),
    );
    const loaded = history.load();
    expect(loaded.kind).toBe('ok');
    if (loaded.kind !== 'ok') return;
    expect(loaded.conversations[0].sources[0]).toEqual({ id: 's1', kind: 'url', url: 'https://x.dev' });
    expect(loaded.conversations[0].messages[0].retryable).toBeUndefined();
  });

  it.each([
    ['an unknown ingestion status', { backend: 'mock', status: 'done' }],
    ['a missing backend', { status: 'ready' }],
    ['a numeric source id', { backend: 'mock', status: 'ready', sourceId: 7 }],
  ])('treats %s as invalid', (_, ingestion) => {
    storage.setItem(
      CHAT_HISTORY_KEY,
      JSON.stringify({
        version: 1,
        conversations: [
          { id: 'c1', title: 't', preview: '', updatedAt: '2026-12-01T00:00:00Z', sources: [{ id: 's1', kind: 'url', url: 'https://x.dev', ingestion }], messages: [] },
        ],
      }),
    );
    expect(history.load()).toEqual({ kind: 'invalid' });
  });

  it('keeps an empty list distinct from a first visit', () => {
    history.save([]);
    expect(history.load()).toEqual({ kind: 'ok', conversations: [] });
  });

  it('stores only document metadata, never the file', () => {
    const file = new File(['secret cv text'], 'jane-cv.pdf', { type: 'application/pdf' });
    const conversation: Conversation = {
      id: 'c1',
      title: 'Jane',
      preview: 'Skills?',
      updatedAt: new Date(),
      sources: [
        { id: 's1', kind: 'document', attachment: { id: 'a1', name: 'jane-cv.pdf', size: 240_000, file } },
      ],
      messages: [],
    };
    history.save([conversation]);
    const raw = storage.getItem(CHAT_HISTORY_KEY)!;
    expect(raw).not.toContain('secret cv text');
    expect(stored().conversations[0].sources[0].attachment).toEqual({
      id: 'a1',
      name: 'jane-cv.pdf',
      size: 240_000,
    });
  });

  it('restores a reply interrupted mid-stream as stopped, keeping its text', () => {
    const conversation: Conversation = {
      id: 'c1',
      title: 'Jane',
      preview: 'Skills?',
      updatedAt: new Date(),
      sources: [],
      messages: [
        { id: 'm1', role: 'user', content: 'Skills?', status: 'done', createdAt: new Date() },
        { id: 'm2', role: 'assistant', content: 'Partial', status: 'streaming', createdAt: new Date() },
        { id: 'm3', role: 'assistant', content: '', status: 'pending', createdAt: new Date() },
      ],
    };
    history.save([conversation]);
    const loaded = history.load();
    expect(loaded.kind).toBe('ok');
    if (loaded.kind !== 'ok') return;
    expect(loaded.conversations[0].messages.map((m) => [m.content, m.status])).toEqual([
      ['Skills?', 'done'],
      ['Partial', 'stopped'],
      ['', 'stopped'],
    ]);
  });

  it('treats an unknown version as invalid', () => {
    storage.setItem(CHAT_HISTORY_KEY, JSON.stringify({ version: 99, conversations: [] }));
    expect(history.load()).toEqual({ kind: 'invalid' });
  });

  it('treats corrupt JSON or a wrong shape as invalid', () => {
    storage.setItem(CHAT_HISTORY_KEY, '{oops');
    expect(history.load()).toEqual({ kind: 'invalid' });
    storage.setItem(
      CHAT_HISTORY_KEY,
      JSON.stringify({ version: 1, conversations: [{ id: 'c1', title: 3 }] }),
    );
    expect(history.load()).toEqual({ kind: 'invalid' });
  });

  it('returns false when the write fails', () => {
    storage.failWrites = true;
    expect(history.save([])).toBe(false);
  });
});
