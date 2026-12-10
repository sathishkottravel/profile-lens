import {
  approvalContinuation,
  approvalDraft,
  citationEvents,
  diagnosticsEvent,
  openingEvents,
  SIMULATE_APPROVAL,
  SIMULATE_TABLE,
  SIMULATE_TOOL_ERROR,
  structuredEvents,
  withMarker,
} from '../../data/mock-agent';
import { MOCK_REPLIES, ReplyTopic, TOPIC_KEYWORDS } from '../../data/mock-replies';
import { describeSources, hasSources, MOCK_BACKEND, ProfileSource } from '../../models/chat.models';
import { abortError } from './abort';
import type { ChatApiService, ReplyEvent, ReplyRequest } from './chat-api.service';
import { ChatApiError } from './errors';
import { IngestionStatus, ModelList } from './protocol';

/** Questions containing this phrase fail on their first attempt, to demo the error state. */
export const SIMULATED_ERROR = /simulate error/i;
/** URLs containing this text fail their first ingestion, to demo a URL that can't be read. */
export const SIMULATED_INGEST_ERROR = 'simulate-ingest-error';

export function pickTopic(question: string): ReplyTopic {
  return TOPIC_KEYWORDS.find(([, pattern]) => pattern.test(question))?.[0] ?? 'generic';
}

/** Splits text into word-sized chunks that keep their trailing whitespace. */
export function chunkText(text: string): string[] {
  return text.match(/\S+\s*|\s+/g) ?? [];
}

/** Canned reply for a request: profile-aware Markdown citing `[1]`, or a request for a source. */
export function mockReply(question: string, sources: readonly ProfileSource[]): string {
  if (!hasSources(sources)) return MOCK_REPLIES['no-source'];
  const label = describeSources(sources) ?? 'the profile';
  return withMarker(MOCK_REPLIES[pickTopic(question)].replaceAll('{{source}}', label));
}

/** The models mock mode offers; `mock:fast` is the default. */
export const MOCK_MODELS: ModelList = {
  default: 'mock:fast',
  models: [
    { id: 'mock:fast', default: true },
    { id: 'mock:smart', default: false },
    { id: 'mock:echo', default: false },
  ],
};

/** URLs that already failed once, so their retry succeeds. */
const failedOnce = new Set<string>();
let nextSource = 0;

/**
 * Mock mode: simulates ingestion and streams canned, profile-aware replies as protocol events,
 * entirely in the browser. Never touches the network.
 */
export class MockChatApi implements ChatApiService {
  readonly mode = 'mock' as const;
  readonly backendId = MOCK_BACKEND;
  private readonly statuses = new Map<string, IngestionStatus>();

  constructor(
    private readonly chunkDelayMs = 25,
    /** Wait before the first chunk, so the "thinking" state and activity are visible. */
    private readonly firstChunkDelayMs = 400,
    /** How long reading a URL takes. */
    private readonly ingestDelayMs = 600,
  ) {}

  async ingest(url: string, signal: AbortSignal): Promise<IngestionStatus> {
    await this.delay(this.ingestDelayMs, signal);
    if (signal.aborted) throw abortError();
    const fails = url.includes(SIMULATED_INGEST_ERROR) && !failedOnce.has(url);
    if (fails) failedOnce.add(url);
    const status: IngestionStatus = fails
      ? { sourceId: `mock-src-${nextSource++}`, status: 'failed', error: 'Simulated ingestion failure' }
      : { sourceId: `mock-src-${nextSource++}`, status: 'ready' };
    this.statuses.set(status.sourceId, status);
    return status;
  }

  async ingestionStatus(sourceId: string): Promise<IngestionStatus> {
    // Mock ingestion settles within `ingest`; an unknown id (say, after a reload) reads as ready.
    return this.statuses.get(sourceId) ?? { sourceId, status: 'ready' };
  }

  /**
   * Streams a canned reply as agent events: status, a tool call, retrieved passages, the text
   * (citing `[1]`), citations, diagnostics and done. Trigger phrases in the question exercise an
   * approval pause (`simulate-approval`), a failing tool (`simulate-tool-error`), structured
   * blocks (`simulate-table`) and a failure part-way (`simulate error`).
   */
  async *streamReply(request: ReplyRequest, signal: AbortSignal): AsyncIterable<ReplyEvent> {
    const { question, sources, attempt } = request;

    // The decision on a paused reply: act on it (or not) and continue that reply.
    if (request.approval) {
      const { before, text } = approvalContinuation(request.approval.decision);
      await this.delay(this.firstChunkDelayMs, signal);
      if (signal.aborted) return;
      yield* before;
      for (const delta of chunkText(text)) {
        await this.delay(this.chunkDelayMs, signal);
        if (signal.aborted) return;
        yield { type: 'text-delta', delta };
      }
      yield diagnosticsEvent(request, text);
      yield { type: 'done', finishReason: 'stop' };
      return;
    }

    const asksApproval = SIMULATE_APPROVAL.test(question);
    const draft = asksApproval ? approvalDraft(sources) : null;
    const text = draft ? draft.text : mockReply(question, sources);
    const chunks = chunkText(text);
    const failAt =
      attempt === 1 && SIMULATED_ERROR.test(question) ? Math.max(1, Math.floor(chunks.length * 0.4)) : -1;

    const reading = hasSources(sources);
    const opening = reading ? openingEvents(sources, question, SIMULATE_TOOL_ERROR.test(question)) : null;
    if (opening) yield* opening.start;
    for (const [i, delta] of chunks.entries()) {
      if (i === failAt) throw new ChatApiError('internal', true, 'Simulated assistant failure');
      await this.delay(i === 0 ? this.firstChunkDelayMs : this.chunkDelayMs, signal);
      if (signal.aborted) return;
      if (i === 0 && opening) yield* opening.end;
      yield { type: 'text-delta', delta };
    }
    yield* citationEvents(sources);
    if (SIMULATE_TABLE.test(question)) yield* structuredEvents();
    if (draft) yield draft.request;
    yield diagnosticsEvent(request, text);
    yield draft ? { type: 'done', awaiting: 'approval' } : { type: 'done', finishReason: 'stop' };
  }

  async listModels(): Promise<ModelList | null> {
    return structuredClone(MOCK_MODELS);
  }

  /** Waits, ending early (without throwing) when aborted. */
  private delay(ms: number, signal: AbortSignal): Promise<void> {
    return new Promise((resolve) => {
      if (signal.aborted) return resolve();
      const timer = setTimeout(done, ms);
      signal.addEventListener('abort', done, { once: true });
      function done() {
        clearTimeout(timer);
        signal.removeEventListener('abort', done);
        resolve();
      }
    });
  }
}
