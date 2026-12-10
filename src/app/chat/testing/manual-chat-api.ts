import type { ChatApiService, ReplyEvent, ReplyRequest } from '../infrastructure/chat-api/chat-api.service';
import { ChatApiError, ChatErrorCode } from '../infrastructure/chat-api/errors';
import { IngestionStatus, IngestionState, ModelList } from '../infrastructure/chat-api/protocol';
import { Citation, MOCK_BACKEND } from '../models/chat.models';
import { CitedSource } from '../utils/citations';

interface PendingIngestion {
  url: string;
  signal: AbortSignal;
  resolve: (status: IngestionStatus) => void;
  reject: (error: unknown) => void;
}

/**
 * Test double for `ChatApiService`. Each reply waits until the test pushes text, citations, tool
 * activity, an end or a failure, so every reply state can be driven step by step. Ingestion
 * settles at once with `autoIngest`, or when the test calls `settleIngestion` when it is `null`.
 */
export class ManualChatApi implements ChatApiService {
  readonly requests: ReplyRequest[] = [];
  /** The abort signal of each reply request, in order. */
  readonly signals: AbortSignal[] = [];
  readonly ingested: string[] = [];
  readonly pendingIngestions: PendingIngestion[] = [];
  /** How ingestion settles on its own; `null` leaves it to `settleIngestion`. */
  autoIngest: IngestionState | null = 'ready';
  /** What `listModels` returns; `null` simulates a failed model list. */
  models: ModelList | null = null;
  /** How the last stream ended: `done` (with its fields), or not at all yet. */
  doneEvent: Extract<ReplyEvent, { type: 'done' }> = { type: 'done' };
  private queue: ReplyEvent[] = [];
  private finished = false;
  private failure: ChatApiError | null = null;
  private wake: (() => void) | null = null;
  private nextSource = 0;

  /** Optional canned reply: when set, every stream yields it at once and ends. */
  constructor(
    private readonly instant: string | null = null,
    readonly mode: 'mock' | 'backend' = 'mock',
    readonly backendId: string = mode === 'mock' ? MOCK_BACKEND : 'https://api.test',
  ) {}

  // --- ingestion ------------------------------------------------------------------------------

  ingest(url: string, signal: AbortSignal): Promise<IngestionStatus> {
    this.ingested.push(url);
    const sourceId = `remote-${this.nextSource++}`;
    if (this.autoIngest) return Promise.resolve({ sourceId, status: this.autoIngest });
    return new Promise((resolve, reject) => {
      const pending = { url, signal, resolve, reject };
      this.pendingIngestions.push(pending);
      signal.addEventListener('abort', () => reject(new DOMException('Aborted', 'AbortError')), { once: true });
    });
  }

  async ingestionStatus(sourceId: string): Promise<IngestionStatus> {
    return { sourceId, status: this.autoIngest ?? 'ready' };
  }

  /** Settles the oldest unsettled ingestion. */
  settleIngestion(status: IngestionState = 'ready'): void {
    const next = this.pendingIngestions.shift();
    if (!next) throw new Error('no pending ingestion');
    next.resolve({ sourceId: `remote-${this.nextSource++}`, status });
  }

  // --- replies --------------------------------------------------------------------------------

  push(...deltas: string[]): void {
    this.queue.push(...deltas.map((delta): ReplyEvent => ({ type: 'text-delta', delta })));
    this.wake?.();
  }

  /** Cites sources by their app id, with optional preview text. */
  cite(...cited: (CitedSource | Citation)[]): void {
    for (const { sourceId, title } of cited) {
      this.queue.push({ type: 'citation', citation: title ? { sourceId, title } : { sourceId } });
    }
    this.wake?.();
  }

  toolStart(toolCallId: string, label?: string, name = 'tool'): void {
    this.queue.push(label ? { type: 'tool-start', toolCallId, name, label } : { type: 'tool-start', toolCallId, name });
    this.wake?.();
  }

  toolEnd(toolCallId: string, status: 'ok' | 'error' = 'ok'): void {
    this.queue.push({ type: 'tool-end', toolCallId, status });
    this.wake?.();
  }

  /** Queues any reply events, such as agent-extension events. */
  emit(...events: ReplyEvent[]): void {
    this.queue.push(...events);
    this.wake?.();
  }

  /** Ends the reply; `awaiting` pauses it for an approval decision. */
  end(awaiting?: 'approval'): void {
    this.doneEvent = awaiting ? { type: 'done', awaiting } : { type: 'done' };
    this.finished = true;
    this.wake?.();
  }

  async listModels(): Promise<ModelList | null> {
    return this.models && structuredClone(this.models);
  }

  /** Makes the current reply fail once the queued events have been yielded. */
  fail(code: ChatErrorCode = 'internal', retryable = true, detail = 'boom'): void {
    this.failure = new ChatApiError(code, retryable, detail);
    this.wake?.();
  }

  async *streamReply(request: ReplyRequest, signal: AbortSignal): AsyncIterable<ReplyEvent> {
    this.requests.push(request);
    this.signals.push(signal);
    if (this.instant !== null) {
      yield { type: 'text-delta', delta: this.instant };
      yield { type: 'done' };
      return;
    }
    this.queue = [];
    this.finished = false;
    this.failure = null;
    signal.addEventListener('abort', () => this.wake?.(), { once: true });
    while (!signal.aborted) {
      if (this.queue.length) {
        yield this.queue.shift()!;
        continue;
      }
      if (this.failure) throw this.failure;
      if (this.finished) {
        yield this.doneEvent;
        return;
      }
      await new Promise<void>((resolve) => (this.wake = resolve));
      this.wake = null;
    }
  }
}

/** Lets pending stream iterations and signal updates settle. */
export async function flush(times = 5): Promise<void> {
  for (let i = 0; i < times; i++) await Promise.resolve();
  await new Promise((r) => setTimeout(r, 0));
}

export const urlCitation = (sourceId: string, href: string): Citation => ({
  id: `cite-${sourceId}`,
  sourceId,
  kind: 'url',
  label: new URL(href).hostname,
  href,
  title: href,
  description: 'Public profile page provided for this conversation.',
});

export const documentCitation = (sourceId: string, name: string): Citation => ({
  id: `cite-${sourceId}`,
  sourceId,
  kind: 'document',
  label: name,
  title: name,
  description: 'Attached CV, read in your browser only.',
});
