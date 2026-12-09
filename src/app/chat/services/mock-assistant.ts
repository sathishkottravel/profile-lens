import { InjectionToken } from '@angular/core';
import { MOCK_REPLIES, ReplyTopic, TOPIC_KEYWORDS } from '../data/mock-replies';
import { AssistantRequest, describeSources, hasSources } from '../models/chat.models';

/**
 * Streams an assistant reply as text chunks. The chat UI depends only on this interface, so a
 * backend-backed client can replace the mock without UI changes.
 */
export interface AssistantClient {
  stream(request: AssistantRequest, signal: AbortSignal): AsyncIterable<string>;
}

export const ASSISTANT_CLIENT = new InjectionToken<AssistantClient>('ASSISTANT_CLIENT', {
  providedIn: 'root',
  factory: () => new MockAssistant(),
});

export function pickTopic(question: string): ReplyTopic {
  return TOPIC_KEYWORDS.find(([, pattern]) => pattern.test(question))?.[0] ?? 'generic';
}

/** Splits text into word-sized chunks that keep their trailing whitespace. */
export function chunkText(text: string): string[] {
  return text.match(/\S+\s*|\s+/g) ?? [];
}

/** Local stand-in for a real assistant: canned, profile-aware Markdown with no network use. */
export class MockAssistant implements AssistantClient {
  constructor(private readonly chunkDelayMs = 25) {}

  reply(request: AssistantRequest): string {
    if (!hasSources(request.sources)) return MOCK_REPLIES['no-source'];
    const label = describeSources(request.sources) ?? 'the profile';
    return MOCK_REPLIES[pickTopic(request.question)].replaceAll('{{source}}', label);
  }

  async *stream(request: AssistantRequest, signal: AbortSignal): AsyncIterable<string> {
    for (const chunk of chunkText(this.reply(request))) {
      await this.delay(signal);
      if (signal.aborted) return;
      yield chunk;
    }
  }

  private delay(signal: AbortSignal): Promise<void> {
    return new Promise((resolve) => {
      if (signal.aborted) return resolve();
      const timer = setTimeout(done, this.chunkDelayMs);
      signal.addEventListener('abort', done, { once: true });
      function done() {
        clearTimeout(timer);
        signal.removeEventListener('abort', done);
        resolve();
      }
    });
  }
}
