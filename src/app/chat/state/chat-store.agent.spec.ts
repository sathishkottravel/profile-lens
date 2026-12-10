import { TestBed } from '@angular/core/testing';
import { BROWSER_STORAGE } from '../infrastructure/browser-storage';
import { ChatApiService } from '../infrastructure/chat-api/chat-api.service';
import { CHAT_HISTORY_KEY } from '../infrastructure/chat-history-storage';
import { ReplyEvent } from '../infrastructure/chat-api/chat-api.service';
import { flush, ManualChatApi } from '../testing/manual-chat-api';
import { MemoryStorage } from '../testing/memory-storage';
import { AWAITING_APPROVAL_HINT, ChatStore, REPLY_ERROR_MESSAGES } from './chat-store';
import { MODEL_STORAGE_KEY, ModelStore } from './model-store';

const APPROVAL: ReplyEvent = {
  type: 'approval-request',
  request: {
    approvalId: 'apr_1',
    title: 'Send outreach email',
    parameters: [
      { label: 'to', value: 'jane@example.com' },
      { label: 'subject', value: 'Hello' },
    ],
  },
};

describe('ChatStore agent features', () => {
  let api: ManualChatApi;
  let storage: MemoryStorage;
  let store: ChatStore;

  function createStore(): ChatStore {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [
        { provide: ChatApiService, useValue: api },
        { provide: BROWSER_STORAGE, useValue: storage },
      ],
    });
    return TestBed.inject(ChatStore);
  }

  const lastReply = () => store.messages().at(-1)!;

  beforeEach(() => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    storage = new MemoryStorage();
    api = new ManualChatApi();
    store = createStore();
  });

  afterEach(() => vi.restoreAllMocks());

  describe('reply events', () => {
    it('saves tool steps, retrievals, blocks and diagnostics on the reply', async () => {
      store.setProfileUrl('https://example.com/jane');
      await flush();
      const sourceId = store.sources()[0].id;
      store.send('skills');
      await flush();
      api.emit(
        { type: 'tool-start', toolCallId: 't1', name: 'search_profile', input: { query: 'skills' } },
        { type: 'tool-end', toolCallId: 't1', status: 'ok', output: { matches: 2 } },
        { type: 'retrieval', references: [{ sourceId, snippet: 'Angular expert' }] },
        { type: 'structured', block: { kind: 'json', data: { a: 1 } } },
        { type: 'diagnostics', traceId: 'tr_1', usage: { totalTokens: 10 } },
      );
      api.push('Done');
      api.end();
      await flush();

      expect(lastReply()).toMatchObject({
        status: 'done',
        steps: [{ id: 't1', state: 'done', input: { query: 'skills' }, output: { matches: 2 } }],
        retrievals: [{ sourceId, label: 'example.com/jane', snippet: 'Angular expert' }],
        blocks: [{ kind: 'json', data: { a: 1 } }],
        diagnostics: { traceId: 'tr_1', totalTokens: 10 },
      });
      expect(storage.getItem(CHAT_HISTORY_KEY)).toContain('search_profile');
    });

    it('measures the first-token and total latency', async () => {
      store.send('hi');
      await flush();
      api.push('a');
      await flush();
      expect(lastReply().diagnostics?.firstTokenMs).toEqual(expect.any(Number));
      expect(lastReply().diagnostics?.totalMs).toBeUndefined();
      api.end();
      await flush();
      expect(lastReply().diagnostics).toEqual({ firstTokenMs: expect.any(Number), totalMs: expect.any(Number) });
    });

    it('marks a running step as stopped when the reply is stopped', async () => {
      store.send('hi');
      await flush();
      api.emit({ type: 'tool-start', toolCallId: 't1', name: 'slow' });
      await flush();
      expect(store.liveStatus()).toMatchObject({ phase: 'calling-tool', label: 'Using slow' });
      store.stop();
      expect(lastReply().status).toBe('stopped');
      expect(lastReply().steps?.[0].state).toBe('stopped');
      expect(lastReply().diagnostics?.totalMs).toEqual(expect.any(Number));
      expect(store.liveStatus()).toBeNull();
    });

    it('shows the live phase: Thinking, then Writing, and clears it at the end', async () => {
      store.send('hi');
      await flush();
      expect(store.liveStatus()).toEqual({ replyId: lastReply().id, phase: 'thinking' });
      api.push('a');
      await flush();
      expect(store.liveStatus()?.phase).toBe('writing');
      api.end();
      await flush();
      expect(store.liveStatus()).toBeNull();
    });
  });

  describe('approvals', () => {
    async function pause(): Promise<string> {
      store.send('Draft an intro email');
      await flush();
      api.push('Here is a draft.');
      api.emit(APPROVAL);
      api.end('approval');
      await flush();
      return lastReply().id;
    }

    it('pauses the reply on an approval request', async () => {
      const replyId = await pause();
      expect(lastReply()).toMatchObject({
        status: 'awaiting-approval',
        content: 'Here is a draft.',
        approval: { id: 'apr_1', title: 'Send outreach email', severity: 'info' },
      });
      expect(store.awaitingApprovalId()).toBe(replyId);
      expect(store.isGenerating()).toBe(false);
      expect(store.regenerableId()).toBeNull();
    });

    it.each(['approve', 'reject'] as const)('%s continues the same reply with the decision', async (decision) => {
      const replyId = await pause();
      expect(store.decide(replyId, decision)).toBe(true);
      expect(lastReply().approval?.decision).toBe(decision);
      await flush();

      const request = api.requests.at(-1)!;
      expect(request.approval).toEqual({ approvalId: 'apr_1', decision });
      expect(request.question).toBe('Draft an intro email');
      expect(request.history).toEqual([]);

      api.emit({ type: 'tool-start', toolCallId: 't9', name: 'send_email' }, { type: 'tool-end', toolCallId: 't9', status: 'ok' });
      api.push(' Sent.');
      api.end();
      await flush();
      expect(store.messages().filter((m) => m.role === 'assistant')).toHaveLength(1);
      expect(lastReply()).toMatchObject({ id: replyId, status: 'done', content: 'Here is a draft. Sent.' });
      expect(lastReply().steps?.map((s) => s.id)).toEqual(['t9']);
      expect(store.awaitingApprovalId()).toBeNull();
    });

    it('sends only one decision when deciding twice', async () => {
      const replyId = await pause();
      const before = api.requests.length;
      expect(store.decide(replyId, 'approve')).toBe(true);
      expect(store.decide(replyId, 'approve')).toBe(false);
      expect(store.decide(replyId, 'reject')).toBe(false);
      await flush();
      expect(api.requests.length).toBe(before + 1);
    });

    it('resends the same decision on Retry after a failure', async () => {
      const replyId = await pause();
      store.decide(replyId, 'approve');
      await flush();
      api.push(' partial');
      api.fail('unavailable');
      await flush();
      expect(lastReply()).toMatchObject({ status: 'error', error: REPLY_ERROR_MESSAGES.unavailable });
      expect(store.retryableId()).toBe(replyId);

      store.retry();
      await flush();
      expect(api.requests.at(-1)?.approval).toEqual({ approvalId: 'apr_1', decision: 'approve' });
      api.push(' Sent.');
      api.end();
      await flush();
      expect(lastReply()).toMatchObject({ id: replyId, status: 'done', content: 'Here is a draft. Sent.' });
    });

    it('blocks new questions while the latest reply awaits approval', async () => {
      await pause();
      const before = api.requests.length;
      expect(store.send('Something else')).toBe(false);
      expect(api.requests.length).toBe(before);
      expect(AWAITING_APPROVAL_HINT).toContain('Approve or reject');
    });

    it('keeps a pending approval across a reload, and deciding resumes it', async () => {
      const replyId = await pause();
      store = createStore();
      store.select(store.conversations()[0].id);
      expect(lastReply()).toMatchObject({ id: replyId, status: 'awaiting-approval', approval: { id: 'apr_1' } });
      expect(store.decide(replyId, 'approve')).toBe(true);
      await flush();
      expect(api.requests.at(-1)?.approval?.decision).toBe('approve');
    });
  });

  describe('model choice', () => {
    it('sends the chosen model and records it on the reply', async () => {
      api.models = { default: 'a:one', models: [{ id: 'a:one', default: true }, { id: 'b:two', default: false }] };
      store = createStore();
      const models = TestBed.inject(ModelStore);
      await models.ready;

      store.send('first');
      await flush();
      expect(api.requests.at(-1)).not.toHaveProperty('model');
      api.end();
      await flush();

      models.select('b:two');
      expect(storage.getItem(MODEL_STORAGE_KEY)).toBe('b:two');
      store.send('second');
      await flush();
      expect(api.requests.at(-1)?.model).toBe('b:two');
      expect(lastReply().requestedModel).toBe('b:two');
    });
  });

  describe('clear history', () => {
    it('deletes every conversation, survives a reload and does not bring back the samples', async () => {
      expect(store.conversations().length).toBeGreaterThan(0);
      store.clearAll();
      expect(store.conversations()).toEqual([]);
      expect(store.isEmpty()).toBe(true);
      store = createStore();
      expect(store.conversations()).toEqual([]);
    });

    it('aborts a reply in progress', async () => {
      store.send('hi');
      await flush();
      expect(store.isGenerating()).toBe(true);
      store.clearAll();
      expect(api.signals.at(-1)?.aborted).toBe(true);
      await flush();
      expect(store.isGenerating()).toBe(false);
      expect(store.conversations()).toEqual([]);
      expect(store.activeId()).toBeNull();
    });
  });
});
