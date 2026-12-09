import { computed, inject, Injectable, OnDestroy, signal } from '@angular/core';
import { createMockConversations } from '../data/mock-conversations';
import { ChatHistoryStorage } from '../infrastructure/chat-history-storage';
import { ASSISTANT_CLIENT } from '../infrastructure/mock-assistant';
import {
  Conversation,
  documentsOf,
  Message,
  NO_SOURCES,
  ProfileSource,
  profileUrlOf,
} from '../models/chat.models';
import { checkDocuments, DocumentCheck } from '../utils/document-rules';

const TITLE_MAX = 48;
/** While a reply streams, history is saved at most this often. */
export const SAVE_THROTTLE_MS = 500;
export const REPLY_FAILED_MESSAGE = 'Something went wrong while answering. Try again.';
export const HISTORY_NOT_SAVED_NOTICE = "History couldn't be saved in this browser.";

let nextId = 0;
const newId = (prefix: string) => `${prefix}-${Date.now().toString(36)}-${nextId++}`;

export function titleFrom(text: string): string {
  const oneLine = text.replace(/\s+/g, ' ').trim();
  return oneLine.length > TITLE_MAX ? `${oneLine.slice(0, TITLE_MAX - 1).trimEnd()}…` : oneLine;
}

/** What the open conversation is doing, for the UI. */
export type ChatStatus = 'empty' | 'pending' | 'streaming' | 'idle';

/**
 * Application state for the chat feature: conversation history (saved in the browser), the open
 * conversation (or an unsaved draft when `activeId` is null), its profile sources, and replies.
 * Signals in, computed signals out; components never write state directly.
 */
@Injectable({ providedIn: 'root' })
export class ChatStore implements OnDestroy {
  private readonly client = inject(ASSISTANT_CLIENT);
  private readonly history = inject(ChatHistoryStorage);

  private readonly _conversations = signal<Conversation[]>(this.restore());
  private readonly _activeId = signal<string | null>(null);
  private readonly _draftSources = signal<readonly ProfileSource[]>(NO_SOURCES);
  private readonly _generatingId = signal<string | null>(null);
  private readonly _notices = signal<readonly string[]>([]);
  private controller: AbortController | null = null;
  /** Attempts per user message id, so the assistant knows a regenerate or retry from a first try. */
  private readonly attempts = new Map<string, number>();
  private saveTimer: ReturnType<typeof setTimeout> | null = null;
  private saveFailed = false;

  // --- derived state -------------------------------------------------------------------------

  /** History, newest first. Also the shape the conversation list expects. */
  readonly conversations = computed(() =>
    [...this._conversations()].sort((a, b) => b.updatedAt.getTime() - a.updatedAt.getTime()),
  );
  readonly hasHistory = computed(() => this._conversations().length > 0);
  readonly activeId = this._activeId.asReadonly();
  readonly activeConversation = computed(
    () => this._conversations().find((c) => c.id === this._activeId()) ?? null,
  );
  readonly messages = computed<readonly Message[]>(() => this.activeConversation()?.messages ?? []);
  readonly sources = computed(() => this.activeConversation()?.sources ?? this._draftSources());
  readonly profileUrl = computed(() => profileUrlOf(this.sources()));
  readonly documents = computed(() => documentsOf(this.sources()));
  readonly title = computed(() => this.activeConversation()?.title ?? 'New chat');
  readonly isEmpty = computed(() => this.messages().length === 0);
  readonly isGenerating = computed(() => this._generatingId() !== null);
  readonly status = computed<ChatStatus>(() => {
    const last = this.messages().at(-1);
    if (!last) return 'empty';
    if (last.status === 'pending') return 'pending';
    if (last.status === 'streaming') return 'streaming';
    return 'idle';
  });
  private readonly lastReply = computed(() => {
    const last = this.messages().at(-1);
    return last?.role === 'assistant' ? last : null;
  });
  /** The latest reply, if it finished or was stopped, so it can be regenerated. */
  readonly regenerableId = computed(() => {
    const reply = this.lastReply();
    return reply && (reply.status === 'done' || reply.status === 'stopped') ? reply.id : null;
  });
  /** The latest reply, if it failed, so it can be retried. */
  readonly retryableId = computed(() => {
    const reply = this.lastReply();
    return reply?.status === 'error' ? reply.id : null;
  });
  readonly lastError = computed(() => {
    const reply = this.lastReply();
    return reply?.status === 'error' ? (reply.error ?? REPLY_FAILED_MESSAGE) : null;
  });
  /** File rejections and storage problems to show near the composer. */
  readonly notices = this._notices.asReadonly();

  // --- conversations -------------------------------------------------------------------------

  newChat(): void {
    this.cancel();
    this._activeId.set(null);
    this._draftSources.set(NO_SOURCES);
    this._notices.set([]);
  }

  select(id: string): void {
    if (id === this._activeId()) return;
    this.cancel();
    this._activeId.set(id);
    this._notices.set([]);
  }

  rename(id: string, title: string): void {
    const trimmed = title.trim();
    if (!trimmed) return;
    this.patch(id, (c) => ({ ...c, title: trimmed }));
  }

  delete(id: string): void {
    if (id === this._activeId()) this.newChat();
    this.write((list) => list.filter((c) => c.id !== id));
  }

  // --- messages ------------------------------------------------------------------------------

  /** Sends a user message and starts a reply. Returns false when nothing was sent. */
  send(text: string): boolean {
    const question = text.trim();
    if (!question || this.isGenerating()) return false;

    let id = this._activeId();
    if (id === null) {
      id = newId('conv');
      const conversation: Conversation = {
        id,
        title: titleFrom(question),
        updatedAt: new Date(),
        preview: question,
        sources: this._draftSources(),
        messages: [],
      };
      this.write((list) => [conversation, ...list]);
      this._activeId.set(id);
      this._draftSources.set(NO_SOURCES);
    }

    const message: Message = {
      id: newId('msg'),
      role: 'user',
      content: question,
      status: 'done',
      createdAt: new Date(),
      sources: this.sources(),
    };
    this.attempts.set(message.id, 1);
    this.patch(id, (c) => ({ ...c, messages: [...c.messages, message], preview: question }));
    void this.generate(id, message, 1);
    return true;
  }

  /** Ends the current reply now (pending or streaming), keeping what has arrived so far. */
  cancel(): void {
    const messageId = this._generatingId();
    if (!messageId) return;
    this.controller?.abort();
    this.controller = null;
    this._generatingId.set(null);
    this.updateMessage(messageId, (m) => ({ ...m, status: 'stopped' }));
    this.saveNow();
  }

  /** Alias of `cancel()`, matching the composer's stop button. */
  stop(): void {
    this.cancel();
  }

  /** Replaces the latest finished or stopped reply with a new one to the same question. */
  regenerate(): void {
    this.rerun(this.regenerableId());
  }

  /** Replaces the latest failed reply with a new one to the same question. */
  retry(): void {
    this.rerun(this.retryableId());
  }

  // --- sources -------------------------------------------------------------------------------

  /** Sets the conversation's profile URL, replacing any previous one. */
  setProfileUrl(url: string): void {
    const source: ProfileSource = { id: newId('src'), kind: 'url', url };
    this.updateSources((list) => [source, ...list.filter((s) => s.kind !== 'url')]);
  }

  clearProfileUrl(): void {
    this.updateSources((list) => list.filter((s) => s.kind !== 'url'));
  }

  addDocuments(files: readonly File[]): DocumentCheck {
    const result = checkDocuments(this.documents(), files);
    if (result.accepted.length) this.updateSources((list) => [...list, ...result.accepted]);
    this._notices.set(result.rejections);
    return result;
  }

  /** Removes an attached document by its attachment id. */
  removeDocument(attachmentId: string): void {
    this.updateSources((list) =>
      list.filter((s) => s.kind !== 'document' || s.attachment.id !== attachmentId),
    );
  }

  dismissNotices(): void {
    this._notices.set([]);
  }

  ngOnDestroy(): void {
    this.controller?.abort();
    if (this.saveTimer) {
      clearTimeout(this.saveTimer);
      this.saveTimer = null;
      this.history.save(this._conversations());
    }
  }

  // --- replies -------------------------------------------------------------------------------

  private rerun(replyId: string | null): void {
    const id = this._activeId();
    if (!id || !replyId || this.isGenerating()) return;
    const question = [...this.messages()].reverse().find((m) => m.role === 'user');
    if (!question) return;
    const attempt = (this.attempts.get(question.id) ?? 1) + 1;
    this.attempts.set(question.id, attempt);
    this.patch(id, (c) => ({ ...c, messages: c.messages.filter((m) => m.id !== replyId) }));
    void this.generate(id, question, attempt);
  }

  private async generate(conversationId: string, question: Message, attempt: number): Promise<void> {
    const conversation = this._conversations().find((c) => c.id === conversationId);
    if (!conversation) return;

    const reply: Message = {
      id: newId('msg'),
      role: 'assistant',
      content: '',
      status: 'pending',
      createdAt: new Date(),
    };
    const history = conversation.messages.filter((m) => m.id !== question.id);
    const controller = new AbortController();
    this.controller = controller;
    this._generatingId.set(reply.id);
    this.patch(conversationId, (c) => ({ ...c, updatedAt: new Date(), messages: [...c.messages, reply] }));

    try {
      const events = this.client.stream(
        { question: question.content, sources: conversation.sources, history, attempt },
        controller.signal,
      );
      for await (const event of events) {
        if (controller.signal.aborted) break;
        if (event.type === 'text') {
          this.updateMessage(reply.id, (m) => ({
            ...m,
            status: 'streaming',
            content: m.content + event.text,
          }));
        } else {
          this.updateMessage(reply.id, (m) => ({ ...m, citations: event.citations }));
        }
      }
      if (!controller.signal.aborted) this.finish(reply.id, (m) => ({ ...m, status: 'done' }));
    } catch {
      if (!controller.signal.aborted) {
        this.finish(reply.id, (m) => ({ ...m, status: 'error', error: REPLY_FAILED_MESSAGE }));
      }
    }
    // When aborted, cancel() has already marked the reply as stopped.
  }

  private finish(replyId: string, fn: (m: Message) => Message): void {
    this.updateMessage(replyId, fn);
    this._generatingId.set(null);
    this.controller = null;
    this.saveNow();
  }

  // --- writes and persistence ----------------------------------------------------------------

  private restore(): Conversation[] {
    const loaded = this.history.load();
    if (loaded.kind === 'ok') return loaded.conversations;
    if (loaded.kind === 'invalid') {
      console.warn('Saved chat history could not be read; starting with sample conversations.');
    }
    return createMockConversations();
  }

  private updateSources(fn: (list: readonly ProfileSource[]) => readonly ProfileSource[]): void {
    const id = this._activeId();
    if (id === null) this._draftSources.update(fn);
    else this.patch(id, (c) => ({ ...c, sources: fn(c.sources) }));
  }

  private patch(id: string, fn: (c: Conversation) => Conversation): void {
    this.write((list) => list.map((c) => (c.id === id ? fn(c) : c)));
  }

  private updateMessage(messageId: string, fn: (m: Message) => Message): void {
    this.write((list) =>
      list.map((c) =>
        c.messages.some((m) => m.id === messageId)
          ? { ...c, messages: c.messages.map((m) => (m.id === messageId ? fn(m) : m)) }
          : c,
      ),
    );
  }

  /** The only place history changes; every change is saved (throttled while streaming). */
  private write(fn: (list: Conversation[]) => Conversation[]): void {
    this._conversations.update(fn);
    if (this.isGenerating()) this.saveSoon();
    else this.saveNow();
  }

  private saveSoon(): void {
    this.saveTimer ??= setTimeout(() => {
      this.saveTimer = null;
      this.persist();
    }, SAVE_THROTTLE_MS);
  }

  private saveNow(): void {
    if (this.saveTimer) {
      clearTimeout(this.saveTimer);
      this.saveTimer = null;
    }
    this.persist();
  }

  private persist(): void {
    if (this.history.save(this._conversations()) || this.saveFailed) return;
    this.saveFailed = true;
    this._notices.update((n) => [...n, HISTORY_NOT_SAVED_NOTICE]);
  }
}
