import { AssistantRequest } from '../models/chat.models';
import { AssistantClient } from '../services/mock-assistant';

/**
 * Test double for the assistant: each reply waits until the test pushes chunks and ends it,
 * so streaming, stop and regenerate can be driven step by step.
 */
export class ManualAssistant implements AssistantClient {
  readonly requests: AssistantRequest[] = [];
  private queue: string[] = [];
  private finished = false;
  private wake: (() => void) | null = null;

  /** Optional canned reply: when set, every stream yields it at once and ends. */
  constructor(private readonly instant: string | null = null) {}

  push(...chunks: string[]): void {
    this.queue.push(...chunks);
    this.wake?.();
  }

  end(): void {
    this.finished = true;
    this.wake?.();
  }

  async *stream(request: AssistantRequest, signal: AbortSignal): AsyncIterable<string> {
    this.requests.push(request);
    if (this.instant !== null) {
      yield this.instant;
      return;
    }
    this.queue = [];
    this.finished = false;
    signal.addEventListener('abort', () => this.wake?.(), { once: true });
    while (!signal.aborted) {
      if (this.queue.length) {
        yield this.queue.shift()!;
        continue;
      }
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
