import { MOCK_REPLIES, ReplyTopic, TOPIC_KEYWORDS } from '../../data/mock-replies';
import { describeSources, displayUrl, hasSources, MOCK_BACKEND, ProfileSource } from '../../models/chat.models';
import { abortError } from './abort';
import type { ChatApiService, ReplyEvent, ReplyRequest } from './chat-api.service';
import { ChatApiError } from './errors';
import { IngestionStatus } from './protocol';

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

/** Canned reply for a request: profile-aware Markdown, or a request for a source. */
export function mockReply(question: string, sources: readonly ProfileSource[]): string {
  if (!hasSources(sources)) return MOCK_REPLIES['no-source'];
  const label = describeSources(sources) ?? 'the profile';
  return MOCK_REPLIES[pickTopic(question)].replaceAll('{{source}}', label);
}

/** URLs that already failed once, so their retry succeeds. */
const failedOnce = new Set<string>();
let nextSource = 0;
let nextTool = 0;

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

  async *streamReply(request: ReplyRequest, signal: AbortSignal): AsyncIterable<ReplyEvent> {
    const { question, sources, attempt } = request;
    const chunks = chunkText(mockReply(question, sources));
    const failAt =
      attempt === 1 && SIMULATED_ERROR.test(question) ? Math.max(1, Math.floor(chunks.length * 0.4)) : -1;

    const toolCallId = `mock-tool-${nextTool++}`;
    const reading = hasSources(sources);
    if (reading) {
      yield { type: 'tool-start', toolCallId, name: 'read_profile', label: `Reading ${describeSources(sources)}` };
    }
    for (const [i, delta] of chunks.entries()) {
      if (i === failAt) throw new ChatApiError('internal', true, 'Simulated assistant failure');
      await this.delay(i === 0 ? this.firstChunkDelayMs : this.chunkDelayMs, signal);
      if (signal.aborted) return;
      if (i === 0 && reading) yield { type: 'tool-end', toolCallId, status: 'ok' };
      yield { type: 'text-delta', delta };
    }
    for (const source of sources) {
      yield {
        type: 'citation',
        citation:
          source.kind === 'url'
            ? { sourceId: source.id, title: displayUrl(source.url), url: source.url }
            : { sourceId: source.id, title: source.attachment.name },
      };
    }
    yield { type: 'done', finishReason: 'stop' };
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
