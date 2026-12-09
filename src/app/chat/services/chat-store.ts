import { computed, inject, Injectable, signal } from '@angular/core';
import { createMockConversations } from '../data/mock-conversations';
import {
  ChatConversation,
  ChatMessage,
  EMPTY_SOURCES,
  ProfileSources,
} from '../models/chat.models';
import { checkDocuments, DocumentCheck } from '../utils/document-rules';
import { ASSISTANT_CLIENT } from './mock-assistant';

const TITLE_MAX = 48;
let nextId = 0;
const newId = (prefix: string) => `${prefix}-${Date.now().toString(36)}-${nextId++}`;

export function titleFrom(text: string): string {
  const oneLine = text.replace(/\s+/g, ' ').trim();
  return oneLine.length > TITLE_MAX ? `${oneLine.slice(0, TITLE_MAX - 1).trimEnd()}…` : oneLine;
}

/**
 * Single source of truth for the chat feature: conversation history, the open conversation
 * (or an unsaved draft when `activeId` is null), its profile sources, and reply generation.
 */
@Injectable({ providedIn: 'root' })
export class ChatStore {
  private readonly client = inject(ASSISTANT_CLIENT);

  private readonly _conversations = signal<ChatConversation[]>(createMockConversations());
  private readonly _activeId = signal<string | null>(null);
  private readonly _draftSources = signal<ProfileSources>(EMPTY_SOURCES);
  private readonly _generatingId = signal<string | null>(null);
  private readonly _notices = signal<readonly string[]>([]);
  private controller: AbortController | null = null;

  /** History, newest first. */
  readonly conversations = computed(() =>
    [...this._conversations()].sort((a, b) => b.updatedAt.getTime() - a.updatedAt.getTime()),
  );
  readonly activeId = this._activeId.asReadonly();
  readonly activeConversation = computed(
    () => this._conversations().find((c) => c.id === this._activeId()) ?? null,
  );
  readonly messages = computed<readonly ChatMessage[]>(
    () => this.activeConversation()?.messages ?? [],
  );
  readonly sources = computed(() => this.activeConversation()?.sources ?? this._draftSources());
  readonly title = computed(() => this.activeConversation()?.title ?? 'New chat');
  readonly isEmpty = computed(() => this.messages().length === 0);
  readonly isGenerating = computed(() => this._generatingId() !== null);
  /** Id of the latest assistant reply, if it is finished, so it can be regenerated. */
  readonly regenerableId = computed(() => {
    const last = this.messages().at(-1);
    return last?.role === 'assistant' && last.status !== 'streaming' ? last.id : null;
  });
  /** File rejection messages to show near the composer. */
  readonly notices = this._notices.asReadonly();

  newChat(): void {
    this.stop();
    this._activeId.set(null);
    this._draftSources.set(EMPTY_SOURCES);
    this._notices.set([]);
  }

  select(id: string): void {
    if (id === this._activeId()) return;
    this.stop();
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
    this._conversations.update((list) => list.filter((c) => c.id !== id));
  }

  /** Sends a user message and starts a reply. Returns false when nothing was sent. */
  send(text: string): boolean {
    const question = text.trim();
    if (!question || this.isGenerating()) return false;

    let id = this._activeId();
    if (id === null) {
      id = newId('conv');
      const conversation: ChatConversation = {
        id,
        title: titleFrom(question),
        updatedAt: new Date(),
        preview: question,
        sources: this._draftSources(),
        messages: [],
      };
      this._conversations.update((list) => [conversation, ...list]);
      this._activeId.set(id);
      this._draftSources.set(EMPTY_SOURCES);
    }

    const message: ChatMessage = {
      id: newId('msg'),
      role: 'user',
      content: question,
      status: 'done',
      createdAt: new Date(),
      sources: this.sources(),
    };
    this.patch(id, (c) => ({ ...c, messages: [...c.messages, message], preview: question }));
    void this.generate(id, question);
    return true;
  }

  /** Ends the current reply now, keeping what has arrived so far. */
  stop(): void {
    const messageId = this._generatingId();
    if (!messageId) return;
    this.controller?.abort();
    this.controller = null;
    this._generatingId.set(null);
    this.updateMessage(messageId, (m) => ({ ...m, status: 'stopped' }));
  }

  /** Replaces the latest finished reply with a new one to the same question. */
  regenerate(): void {
    const id = this._activeId();
    const replyId = this.regenerableId();
    if (!id || !replyId || this.isGenerating()) return;

    const messages = this.messages();
    const question = [...messages].reverse().find((m) => m.role === 'user')?.content;
    if (!question) return;
    this.patch(id, (c) => ({ ...c, messages: c.messages.filter((m) => m.id !== replyId) }));
    void this.generate(id, question);
  }

  setProfileUrl(url: string): void {
    this.updateSources((s) => ({ ...s, url }));
  }

  clearProfileUrl(): void {
    this.updateSources((s) => ({ ...s, url: null }));
  }

  addDocuments(files: readonly File[]): DocumentCheck {
    const result = checkDocuments(this.sources().documents, files);
    if (result.accepted.length) {
      this.updateSources((s) => ({ ...s, documents: [...s.documents, ...result.accepted] }));
    }
    this._notices.set(result.rejections);
    return result;
  }

  removeDocument(documentId: string): void {
    this.updateSources((s) => ({
      ...s,
      documents: s.documents.filter((d) => d.id !== documentId),
    }));
  }

  dismissNotices(): void {
    this._notices.set([]);
  }

  private async generate(conversationId: string, question: string): Promise<void> {
    const conversation = this._conversations().find((c) => c.id === conversationId);
    if (!conversation) return;

    const reply: ChatMessage = {
      id: newId('msg'),
      role: 'assistant',
      content: '',
      status: 'streaming',
      createdAt: new Date(),
    };
    const history = conversation.messages;
    this.patch(conversationId, (c) => ({
      ...c,
      updatedAt: new Date(),
      messages: [...c.messages, reply],
    }));

    const controller = new AbortController();
    this.controller = controller;
    this._generatingId.set(reply.id);

    try {
      const stream = this.client.stream(
        { question, sources: conversation.sources, history },
        controller.signal,
      );
      for await (const chunk of stream) {
        if (controller.signal.aborted) break;
        this.updateMessage(reply.id, (m) => ({ ...m, content: m.content + chunk }));
      }
    } finally {
      // stop() already marked the reply when it aborted this stream.
      if (!controller.signal.aborted) {
        this.updateMessage(reply.id, (m) => ({ ...m, status: 'done' }));
        this._generatingId.set(null);
        this.controller = null;
      }
    }
  }

  private updateSources(fn: (s: ProfileSources) => ProfileSources): void {
    const id = this._activeId();
    if (id === null) this._draftSources.update(fn);
    else this.patch(id, (c) => ({ ...c, sources: fn(c.sources) }));
  }

  private patch(id: string, fn: (c: ChatConversation) => ChatConversation): void {
    this._conversations.update((list) => list.map((c) => (c.id === id ? fn(c) : c)));
  }

  private updateMessage(messageId: string, fn: (m: ChatMessage) => ChatMessage): void {
    this._conversations.update((list) =>
      list.map((c) =>
        c.messages.some((m) => m.id === messageId)
          ? { ...c, messages: c.messages.map((m) => (m.id === messageId ? fn(m) : m)) }
          : c,
      ),
    );
  }
}
