import { AssistantEvent, AssistantRequest, Citation } from '../models/chat.models';
import { AssistantClient } from '../infrastructure/mock-assistant';

/**
 * Test double for the assistant: each reply waits until the test pushes text, citations, an end
 * or a failure, so pending, streaming, stop, error and retry can be driven step by step.
 */
export class ManualAssistant implements AssistantClient {
  readonly requests: AssistantRequest[] = [];
  private queue: AssistantEvent[] = [];
  private finished = false;
  private failure: Error | null = null;
  private wake: (() => void) | null = null;

  /** Optional canned reply: when set, every stream yields it at once and ends. */
  constructor(private readonly instant: string | null = null) {}

  push(...chunks: string[]): void {
    this.queue.push(...chunks.map((text): AssistantEvent => ({ type: 'text', text })));
    this.wake?.();
  }

  cite(...citations: Citation[]): void {
    this.queue.push({ type: 'citations', citations });
    this.wake?.();
  }

  end(): void {
    this.finished = true;
    this.wake?.();
  }

  /** Makes the current reply fail once the queued events have been yielded. */
  fail(message = 'boom'): void {
    this.failure = new Error(message);
    this.wake?.();
  }

  async *stream(request: AssistantRequest, signal: AbortSignal): AsyncIterable<AssistantEvent> {
    this.requests.push(request);
    if (this.instant !== null) {
      yield { type: 'text', text: this.instant };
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
      if (this.finished) return;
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
