import { computed, inject, Injectable, OnDestroy, signal } from '@angular/core';
import { createMockConversations } from '../data/mock-conversations';
import { ChatApiService, waitForIngestion } from '../infrastructure/chat-api/chat-api.service';
import { ChatApiError, ChatErrorCode, toChatApiError } from '../infrastructure/chat-api/errors';
import { AgentPhase, ApprovalDecision } from '../infrastructure/chat-api/protocol';
import { ChatHistoryStorage } from '../infrastructure/chat-history-storage';
import {
  ApprovalDecisionValue,
  Conversation,
  documentsOf,
  IngestionProgress,
  Message,
  NO_SOURCES,
  ProfileSource,
  profileUrlOf,
  SourceIngestion,
  UrlSource,
} from '../models/chat.models';
import { checkDocuments, DocumentCheck } from '../utils/document-rules';
import { ModelStore } from './model-store';
import { applyEvent, initialState, liveStatus, ReplyState, stopRunningSteps } from './reply-reducer';

const TITLE_MAX = 48;
/** While a reply streams, history is saved at most this often. */
export const SAVE_THROTTLE_MS = 500;
export const REPLY_FAILED_MESSAGE = 'Something went wrong while answering. Try again.';
export const HISTORY_NOT_SAVED_NOTICE = "History couldn't be saved in this browser.";

/** What the user is told for each kind of failure. Backend error text is never shown. */
export const REPLY_ERROR_MESSAGES: Record<ChatErrorCode, string> = {
  invalid_request: "The assistant couldn't handle this request.",
  source_unavailable: "Couldn't read the profile. Check the URL or try again.",
  rate_limited: 'The assistant is busy right now. Wait a moment and try again.',
  unavailable: "Couldn't reach the assistant. Check your connection and try again.",
  timeout: 'The assistant took too long to answer. Try again.',
  internal: REPLY_FAILED_MESSAGE,
  protocol: REPLY_FAILED_MESSAGE,
};

let nextId = 0;
const newId = (prefix: string) => `${prefix}-${Date.now().toString(36)}-${nextId++}`;

export function titleFrom(text: string): string {
  const oneLine = text.replace(/\s+/g, ' ').trim();
  return oneLine.length > TITLE_MAX ? `${oneLine.slice(0, TITLE_MAX - 1).trimEnd()}…` : oneLine;
}

/** "Reading linkedin.com…" for a URL. */
export function readingLabel(url: string): string {
  let host = url;
  try {
    host = new URL(url).hostname.replace(/^www\./, '');
  } catch {
    // keep the raw text
  }
  return `Reading ${host}…`;
}

/** An activity label with exactly one trailing ellipsis. */
function activityText(label: string): string {
  return `${label.replace(/(…|\.\.\.)$/, '')}…`;
}

const isUrl = (s: ProfileSource): s is UrlSource => s.kind === 'url';

/** Sets the given latencies on a reply's diagnostics; undefined values are left out. */
function withLatency(reply: Message, latency: { firstTokenMs?: number; totalMs?: number }): Message {
  const known = Object.entries(latency).filter(([, v]) => v !== undefined);
  if (!known.length) return reply;
  return { ...reply, diagnostics: { ...reply.diagnostics, ...Object.fromEntries(known) } };
}

/** Resolves when `signal` aborts. */
function aborted(signal: AbortSignal): Promise<void> {
  return new Promise((resolve) => {
    if (signal.aborted) return resolve();
    signal.addEventListener('abort', () => resolve(), { once: true });
  });
}

/** What the open conversation is doing, for the UI. */
export type ChatStatus = 'empty' | 'pending' | 'streaming' | 'idle';

/** What the assistant is doing for a reply right now. Never saved. */
export interface ReplyActivity {
  replyId: string;
  text: string;
}

/** The execution phase of the reply being generated, with an optional label. Never saved. */
export interface ReplyLiveStatus {
  replyId: string;
  phase: AgentPhase;
  label?: string;
}

/** Continuing a reply that paused on an approval request, with the user's decision. */
interface Resume {
  replyId: string;
  approval: ApprovalDecision;
}

/** Shown near the composer while the latest reply waits for a decision. */
export const AWAITING_APPROVAL_HINT = 'Approve or reject the pending request before asking something else.';

/**
 * Application state for the chat feature: conversation history (saved in the browser), the open
 * conversation (or an unsaved draft when `activeId` is null), its profile sources and their
 * ingestion, and replies. Signals in, computed signals out; components never write state directly.
 */
@Injectable({ providedIn: 'root' })
export class ChatStore implements OnDestroy {
  private readonly api = inject(ChatApiService);
  private readonly history = inject(ChatHistoryStorage);
  private readonly models = inject(ModelStore);

  private readonly _conversations = signal<Conversation[]>(this.restore());
  private readonly _activeId = signal<string | null>(null);
  private readonly _draftSources = signal<readonly ProfileSource[]>(NO_SOURCES);
  private readonly _generatingId = signal<string | null>(null);
  private readonly _live = signal<ReplyLiveStatus | null>(null);
  private readonly _notices = signal<readonly string[]>([]);
  private controller: AbortController | null = null;
  /** Attempts per user message id, so the assistant knows a regenerate or retry from a first try. */
  private readonly attempts = new Map<string, number>();
  /** Running URL ingestions, by the app's source id. */
  private readonly ingestions = new Map<string, { controller: AbortController; done: Promise<void> }>();
  private saveTimer: ReturnType<typeof setTimeout> | null = null;
  private saveFailed = false;
  /** When the current reply's request was sent (`performance.now()`), for its latency. */
  private requestStart: number | null = null;
  /** Each decided reply as it was when the decision was made, so a retry starts from there. */
  private readonly beforeDecision = new Map<string, Message>();

  /** `mock` when no backend is configured. */
  readonly mode = this.api.mode;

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
  /**
   * How far the assistant got reading the profile URL, for the current backend. A URL that this
   * backend has not read yet counts as being read: reading starts as soon as it is shown.
   */
  readonly profileIngestion = computed<IngestionProgress | null>(() => {
    const source = this.sources().find(isUrl);
    if (!source) return null;
    const ingestion = source.ingestion;
    return ingestion && ingestion.backend === this.api.backendId ? ingestion.status : 'ingesting';
  });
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
  /** The execution status of the reply being generated, if any. */
  readonly liveStatus = this._live.asReadonly();
  /** What the assistant is doing for the reply being generated, when it has a label. */
  readonly activity = computed<ReplyActivity | null>(() => {
    const live = this._live();
    return live?.label ? { replyId: live.replyId, text: activityText(live.label) } : null;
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
  /** The latest reply, if it failed in a way that retrying can help. */
  readonly retryableId = computed(() => {
    const reply = this.lastReply();
    return reply?.status === 'error' && reply.retryable !== false ? reply.id : null;
  });
  /** The latest reply, if it is paused on an approval request without a decision. */
  readonly awaitingApprovalId = computed(() => {
    const reply = this.lastReply();
    return reply?.status === 'awaiting-approval' && reply.approval && !reply.approval.decision ? reply.id : null;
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
    this.stopIngesting(this._draftSources());
    this._activeId.set(null);
    this._draftSources.set(NO_SOURCES);
    this._notices.set([]);
  }

  select(id: string): void {
    if (id === this._activeId()) return;
    this.cancel();
    this._activeId.set(id);
    this._notices.set([]);
    this.resumeIngestion();
  }

  rename(id: string, title: string): void {
    const trimmed = title.trim();
    if (!trimmed) return;
    this.patch(id, (c) => ({ ...c, title: trimmed }));
  }

  delete(id: string): void {
    if (id === this._activeId()) this.newChat();
    const conversation = this._conversations().find((c) => c.id === id);
    if (conversation) this.stopIngesting(conversation.sources);
    this.write((list) => list.filter((c) => c.id !== id));
  }

  /**
   * Deletes every conversation: stops any reply in progress, saves an empty history (so the sample
   * history is not brought back) and shows the welcome screen.
   */
  clearAll(): void {
    this.newChat();
    for (const conversation of this._conversations()) this.stopIngesting(conversation.sources);
    this.attempts.clear();
    this.beforeDecision.clear();
    this.write(() => []);
  }

  // --- messages ------------------------------------------------------------------------------

  /** Sends a user message and starts a reply. Returns false when nothing was sent. */
  send(text: string): boolean {
    const question = text.trim();
    if (!question || this.isGenerating() || this.awaitingApprovalId()) return false;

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
    this._live.set(null);
    const totalMs = this.elapsed();
    this.updateMessage(messageId, (m) => ({
      ...withLatency(stopRunningSteps(m, Date.now()), { totalMs }),
      status: 'stopped',
    }));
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

  /**
   * Replaces the latest failed reply with a new one to the same question. A reply that failed
   * after an approval decision instead resends that decision.
   */
  retry(): void {
    const replyId = this.retryableId();
    const reply = this.messages().find((m) => m.id === replyId);
    const decision = reply?.approval?.decision;
    if (reply && decision) {
      const base = this.beforeDecision.get(reply.id);
      if (base) this.updateMessage(reply.id, () => base);
      this.resume(reply.id, decision);
    } else {
      this.rerun(replyId);
    }
  }

  /**
   * Approves or rejects the action the latest reply paused on. The decision is recorded at once
   * (so a second one is refused) and sent to the assistant, whose answer continues the same reply.
   * Returns false when nothing was sent.
   */
  decide(replyId: string, decision: ApprovalDecisionValue): boolean {
    if (replyId !== this.awaitingApprovalId() || this.isGenerating()) return false;
    this.updateMessage(replyId, (m) => ({ ...m, approval: { ...m.approval!, decision } }));
    const decided = this.messages().find((m) => m.id === replyId);
    if (decided) this.beforeDecision.set(replyId, decided);
    return this.resume(replyId, decision);
  }

  // --- sources -------------------------------------------------------------------------------

  /** Sets the conversation's profile URL, replacing any previous one, and starts reading it. */
  setProfileUrl(url: string): void {
    const source: UrlSource = { id: newId('src'), kind: 'url', url };
    this.stopIngesting(this.sources());
    this.updateSources((list) => [source, ...list.filter((s) => s.kind !== 'url')]);
    void this.ingest(source);
  }

  clearProfileUrl(): void {
    this.stopIngesting(this.sources());
    this.updateSources((list) => list.filter((s) => s.kind !== 'url'));
  }

  /** Reads the profile URL again after it could not be read. */
  retryIngestion(): void {
    const source = this.sources().find(isUrl);
    if (source && this.profileIngestion() === 'failed') void this.ingest(source);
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
    for (const { controller } of this.ingestions.values()) controller.abort();
    this.ingestions.clear();
    if (this.saveTimer) {
      clearTimeout(this.saveTimer);
      this.saveTimer = null;
      this.history.save(this._conversations());
    }
  }

  // --- ingestion -----------------------------------------------------------------------------

  /**
   * Reads a URL source for the current backend, resuming a read already in progress. Resolves
   * when it is ready, failed or aborted; the outcome is saved on the source.
   */
  private ingest(source: UrlSource): Promise<void> {
    this.ingestions.get(source.id)?.controller.abort();
    const controller = new AbortController();
    const { signal } = controller;
    const backend = this.api.backendId;
    const previous = source.ingestion;
    const resumeId =
      previous?.backend === backend && previous.status === 'ingesting' ? previous.sourceId : undefined;
    const set = (ingestion: SourceIngestion) => {
      if (!signal.aborted) this.setIngestion(source.id, ingestion);
    };

    set({ backend, status: 'ingesting', ...(resumeId ? { sourceId: resumeId } : {}) });
    const done = (async () => {
      try {
        let status = resumeId
          ? await this.api.ingestionStatus(resumeId, signal)
          : await this.api.ingest(source.url, signal);
        set({ backend, status: status.status, sourceId: status.sourceId });
        status = await waitForIngestion(this.api, status, signal);
        set({ backend, status: status.status, sourceId: status.sourceId });
        if (status.status === 'failed' && status.error) console.warn(`Profile could not be read: ${status.error}`);
      } catch (error) {
        if (signal.aborted) return;
        console.warn('Profile could not be read:', error);
        set({ backend, status: 'failed' });
      } finally {
        if (this.ingestions.get(source.id)?.controller === controller) this.ingestions.delete(source.id);
      }
    })();
    this.ingestions.set(source.id, { controller, done });
    return done;
  }

  /** Starts or resumes reading the open conversation's URL if this backend hasn't read it yet. */
  private resumeIngestion(): void {
    const source = this.sources().find(isUrl);
    if (!source || this.ingestions.has(source.id)) return;
    const ingestion = source.ingestion;
    const settled =
      ingestion?.backend === this.api.backendId && (ingestion.status === 'ready' || ingestion.status === 'failed');
    if (!settled) void this.ingest(source);
  }

  private stopIngesting(sources: readonly ProfileSource[]): void {
    for (const source of sources) {
      const running = this.ingestions.get(source.id);
      if (!running) continue;
      running.controller.abort();
      this.ingestions.delete(source.id);
    }
  }

  private setIngestion(sourceId: string, ingestion: SourceIngestion): void {
    const apply = (list: readonly ProfileSource[]) =>
      list.some((s) => s.id === sourceId)
        ? list.map((s) => (s.id === sourceId && s.kind === 'url' ? { ...s, ingestion } : s))
        : list;
    this._draftSources.update(apply);
    if (this._conversations().some((c) => c.sources.some((s) => s.id === sourceId))) {
      this.write((list) => list.map((c) => ({ ...c, sources: apply(c.sources) })));
    }
  }

  /** The latest version of a source, wherever it lives (draft or saved conversation). */
  private findSource(sourceId: string): ProfileSource | undefined {
    return (
      this._draftSources().find((s) => s.id === sourceId) ??
      this._conversations()
        .flatMap((c) => c.sources)
        .find((s) => s.id === sourceId)
    );
  }

  /** The latest version of a URL source, if the current backend has finished reading it. */
  private readUrl(sourceId: string): UrlSource | null {
    const latest = this.findSource(sourceId);
    return latest?.kind === 'url' &&
      latest.ingestion?.backend === this.api.backendId &&
      latest.ingestion.status === 'ready'
      ? latest
      : null;
  }

  /** Waits until the URL is read for the current backend, reading it (again) if needed. */
  private async ensureRead(url: UrlSource, signal: AbortSignal): Promise<UrlSource> {
    const latest = this.findSource(url.id);
    const running =
      this.ingestions.get(url.id)?.done ?? this.ingest(latest?.kind === 'url' ? latest : url);
    await Promise.race([running, aborted(signal)]);
    if (signal.aborted) return url;
    const read = this.readUrl(url.id);
    if (!read) throw new ChatApiError('source_unavailable', true, 'profile could not be read');
    return read;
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

  /** Sends a decision on a paused reply, continuing that reply. */
  private resume(replyId: string, decision: ApprovalDecisionValue): boolean {
    const id = this._activeId();
    const messages = this.messages();
    const index = messages.findIndex((m) => m.id === replyId);
    const approvalId = messages[index]?.approval?.id;
    const question = messages
      .slice(0, Math.max(index, 0))
      .reverse()
      .find((m) => m.role === 'user');
    if (!id || index < 0 || !approvalId || !question || this.isGenerating()) return false;
    const attempt = (this.attempts.get(question.id) ?? 1) + 1;
    this.attempts.set(question.id, attempt);
    void this.generate(id, question, attempt, { replyId, approval: { approvalId, decision } });
    return true;
  }

  /**
   * Streams a reply to `question`: a new one, or (with `resume`) the continuation of a reply that
   * paused on an approval request. Events go through the reply reducer; the live status, latency,
   * tool steps and the other agent details are kept up to date as they arrive.
   */
  private async generate(conversationId: string, question: Message, attempt: number, resume?: Resume): Promise<void> {
    const conversation = this._conversations().find((c) => c.id === conversationId);
    if (!conversation) return;

    let reply: Message;
    if (resume) {
      const paused = conversation.messages.find((m) => m.id === resume.replyId);
      if (!paused) return;
      const { error: _error, retryable: _retryable, ...rest } = paused;
      reply = { ...rest, status: paused.content ? 'streaming' : 'pending' };
    } else {
      const model = this.models.requestModel();
      reply = {
        id: newId('msg'),
        role: 'assistant',
        content: '',
        status: 'pending',
        createdAt: new Date(),
        ...(model ? { requestedModel: model } : {}),
      };
    }
    // The model a reply was requested with also serves its continuation.
    const model = reply.requestedModel;
    const history = conversation.messages.filter((m) => m.id !== question.id && m.id !== reply.id);
    const controller = new AbortController();
    const { signal } = controller;
    this.controller = controller;
    this.requestStart = null;
    this._generatingId.set(reply.id);
    if (resume) this.updateMessage(reply.id, () => reply);
    else this.patch(conversationId, (c) => ({ ...c, updatedAt: new Date(), messages: [...c.messages, reply] }));

    let state: ReplyState = initialState(reply);
    const publish = () => this._live.set({ replyId: reply.id, ...liveStatus(state) });
    let sources = conversation.sources;
    const url = sources.find(isUrl);

    try {
      if (url) {
        let read = this.readUrl(url.id);
        if (!read) {
          this._live.set({ replyId: reply.id, phase: 'retrieving', label: readingLabel(url.url) });
          read = await this.ensureRead(url, signal);
          if (signal.aborted) return;
        }
        const latest = read;
        sources = sources.map((s) => (s.id === latest.id ? latest : s));
      }
      publish();

      this.requestStart = performance.now();
      let awaiting = false;
      const events = this.api.streamReply(
        {
          conversationId,
          question: question.content,
          sources,
          history,
          attempt,
          ...(model ? { model } : {}),
          ...(resume ? { approval: resume.approval } : {}),
        },
        signal,
      );
      for await (const event of events) {
        if (signal.aborted) break;
        if (event.type === 'done') {
          awaiting = event.awaiting === 'approval';
          break;
        }
        const firstText = event.type === 'text-delta' && state.reply.diagnostics?.firstTokenMs === undefined;
        state = applyEvent(state, event, { sources, now: Date.now() });
        if (firstText) state = { ...state, reply: withLatency(state.reply, { firstTokenMs: this.elapsed() }) };
        const next = state.reply;
        this.updateMessage(reply.id, () => next);
        publish();
      }
      if (!signal.aborted) {
        const paused = awaiting && !!state.reply.approval && !state.reply.approval.decision;
        const totalMs = this.elapsed();
        this.finish(reply.id, (m) => ({
          ...withLatency(stopRunningSteps(m, Date.now()), { totalMs }),
          status: paused ? 'awaiting-approval' : 'done',
        }));
      }
    } catch (error) {
      if (signal.aborted) return;
      const failure = toChatApiError(error);
      console.warn(`Reply failed (${failure.code})${failure.detail ? `: ${failure.detail}` : ''}`);
      if (failure.code === 'source_unavailable' && url) {
        this.setIngestion(url.id, { backend: this.api.backendId, status: 'failed' });
      }
      const totalMs = this.elapsed();
      this.finish(reply.id, (m) => ({
        ...withLatency(stopRunningSteps(m, Date.now()), { totalMs }),
        status: 'error',
        error: REPLY_ERROR_MESSAGES[failure.code],
        retryable: failure.retryable,
      }));
    }
    // When aborted, cancel() has already marked the reply as stopped.
  }

  /** Milliseconds since the current reply's request was sent, if it was. */
  private elapsed(): number | undefined {
    return this.requestStart === null ? undefined : Math.round(performance.now() - this.requestStart);
  }

  private finish(replyId: string, fn: (m: Message) => Message): void {
    this.updateMessage(replyId, fn);
    this._generatingId.set(null);
    this._live.set(null);
    this.controller = null;
    this.requestStart = null;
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
