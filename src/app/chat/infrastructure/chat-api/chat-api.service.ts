import { inject, Injectable } from '@angular/core';
import { APP_CONFIG } from '../../../core/app-config';
import { Message, ProfileSource } from '../../models/chat.models';
import { abortableDelay } from './abort';
import { ChatApiError } from './errors';
import { FETCH, HttpChatApi } from './http-chat-api';
import { MockChatApi } from './mock-chat-api';
import { ChatStreamEvent, IngestionStatus } from './protocol';

/** What the chat asks for a reply. Implementations decide what of it reaches a backend. */
export interface ReplyRequest {
  conversationId: string;
  question: string;
  /** The conversation's sources when the question was sent. */
  sources: readonly ProfileSource[];
  /** Earlier messages, oldest first. */
  history: readonly Message[];
  /** 1 for a new question; increases with each regenerate or retry. */
  attempt: number;
}

/**
 * A reply event as the chat sees it: protocol events except `error`, which is thrown as a
 * `ChatApiError` instead. Citation `sourceId`s are the app's own source ids.
 */
export type ReplyEvent = Exclude<ChatStreamEvent, { type: 'error' }>;

/**
 * The chat's only way to reach an assistant, independent of the backend framework behind it.
 * Every call takes an `AbortSignal`; failures are thrown as `ChatApiError`. Mock mode when no
 * backend URL is configured.
 */
@Injectable({
  providedIn: 'root',
  useFactory: (): ChatApiService => {
    const { apiBaseUrl } = inject(APP_CONFIG);
    return apiBaseUrl ? new HttpChatApi(apiBaseUrl, inject(FETCH)) : new MockChatApi();
  },
})
export abstract class ChatApiService {
  abstract readonly mode: 'mock' | 'backend';
  /** Identifies who issued source ids: `'mock'` or the backend URL. */
  abstract readonly backendId: string;

  /** Starts reading a profile URL. */
  abstract ingest(url: string, signal: AbortSignal): Promise<IngestionStatus>;

  /** Current ingestion status of a source the backend issued. */
  abstract ingestionStatus(sourceId: string, signal: AbortSignal): Promise<IngestionStatus>;

  /** Streams a reply. Ends after `done`; throws `ChatApiError` on failure. */
  abstract streamReply(request: ReplyRequest, signal: AbortSignal): AsyncIterable<ReplyEvent>;
}

export const INGESTION_POLL_MS = 1000;
export const INGESTION_TIMEOUT_MS = 120_000;

/**
 * Polls until ingestion is `ready` or `failed`. Throws a `timeout` error after `timeoutMs`, and an
 * `AbortError` when `signal` aborts.
 */
export async function waitForIngestion(
  api: ChatApiService,
  status: IngestionStatus,
  signal: AbortSignal,
  intervalMs = INGESTION_POLL_MS,
  timeoutMs = INGESTION_TIMEOUT_MS,
): Promise<IngestionStatus> {
  const deadline = Date.now() + timeoutMs;
  let current = status;
  while (current.status === 'ingesting') {
    if (Date.now() + intervalMs > deadline) throw new ChatApiError('timeout', true, 'ingestion timed out');
    await abortableDelay(intervalMs, signal);
    current = await api.ingestionStatus(current.sourceId, signal);
  }
  return current;
}
