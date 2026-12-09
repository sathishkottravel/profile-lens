import { InjectionToken } from '@angular/core';
import { citationsFor } from '../data/mock-citations';
import { MOCK_REPLIES, ReplyTopic, TOPIC_KEYWORDS } from '../data/mock-replies';
import {
  AssistantEvent,
  AssistantRequest,
  describeSources,
  hasSources,
} from '../models/chat.models';

/**
 * Streams an assistant reply as events (text chunks, then citations). It throws if the reply
 * fails. The chat state depends only on this interface, so a backend-backed client can replace
 * the mock without UI changes.
 */
export interface AssistantClient {
  stream(request: AssistantRequest, signal: AbortSignal): AsyncIterable<AssistantEvent>;
}

export const ASSISTANT_CLIENT = new InjectionToken<AssistantClient>('ASSISTANT_CLIENT', {
  providedIn: 'root',
  factory: () => new MockAssistant(),
});

/** Questions containing this phrase fail on their first attempt, to demo the error state. */
export const SIMULATED_ERROR = /simulate error/i;

export function pickTopic(question: string): ReplyTopic {
  return TOPIC_KEYWORDS.find(([, pattern]) => pattern.test(question))?.[0] ?? 'generic';
}

/** Splits text into word-sized chunks that keep their trailing whitespace. */
export function chunkText(text: string): string[] {
  return text.match(/\S+\s*|\s+/g) ?? [];
}

let nextReply = 0;

/** Local stand-in for a real assistant: canned, profile-aware Markdown with no network use. */
export class MockAssistant implements AssistantClient {
  constructor(
    private readonly chunkDelayMs = 25,
    /** Wait before the first chunk, so the "thinking" state is visible. */
    private readonly firstChunkDelayMs = 400,
  ) {}

  reply(request: AssistantRequest): string {
    if (!hasSources(request.sources)) return MOCK_REPLIES['no-source'];
    const label = describeSources(request.sources) ?? 'the profile';
    return MOCK_REPLIES[pickTopic(request.question)].replaceAll('{{source}}', label);
  }

  async *stream(request: AssistantRequest, signal: AbortSignal): AsyncIterable<AssistantEvent> {
    const chunks = chunkText(this.reply(request));
    const failAt =
      request.attempt === 1 && SIMULATED_ERROR.test(request.question)
        ? Math.max(1, Math.floor(chunks.length * 0.4))
        : -1;

    for (const [i, text] of chunks.entries()) {
      if (i === failAt) throw new Error('Simulated assistant failure');
      await this.delay(i === 0 ? this.firstChunkDelayMs : this.chunkDelayMs, signal);
      if (signal.aborted) return;
      yield { type: 'text', text };
    }
    const citations = citationsFor(request.sources, `reply-${nextReply++}`);
    if (citations.length) yield { type: 'citations', citations };
  }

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
