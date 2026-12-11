import { InjectionToken } from '@angular/core';
import { readySourceId } from '../../models/chat.models';
import type { ChatApiService, ReplyEvent, ReplyRequest } from './chat-api.service';
import { ChatApiError, fromHttpStatus } from './errors';
import {
  ChatRequest,
  IngestionStatus,
  IngestRequest,
  ModelList,
  parseEvent,
  parseIngestionStatus,
  parseModelList,
  PROTOCOL_VERSION,
} from './protocol';
import { readSseData } from './sse';

/** The `fetch` the HTTP client uses; replaced in tests. */
export const FETCH = new InjectionToken<typeof fetch>('FETCH', {
  providedIn: 'root',
  factory: () => (input, init) => fetch(input, init),
});

/** A reply that receives nothing (not even a ping) for this long is abandoned. */
export const IDLE_TIMEOUT_MS = 60_000;
/** Backend error bodies are kept for logs only, and only this much of them. */
const MAX_DETAIL = 500;

/** The header that carries the backend access key. */
export const API_KEY_HEADER = 'X-API-Key';

/**
 * Backend mode: protocol v1 over `fetch`. JSON requests, replies streamed as Server-Sent Events.
 * Provider keys stay on the backend. The only credential sent is the optional backend access key,
 * on every request in `X-API-Key`; it is public, and never goes in a URL, a body or `Authorization`.
 */
export class HttpChatApi implements ChatApiService {
  readonly mode = 'backend' as const;
  readonly backendId: string;

  constructor(
    private readonly baseUrl: string,
    private readonly fetchFn: typeof fetch,
    private readonly idleTimeoutMs = IDLE_TIMEOUT_MS,
    private readonly apiKey: string | null = null,
  ) {
    // Source ids belong to the backend, not the key, so rotating the key keeps saved sources.
    this.backendId = baseUrl;
  }

  async ingest(url: string, signal: AbortSignal): Promise<IngestionStatus> {
    const body: IngestRequest = { protocolVersion: PROTOCOL_VERSION, kind: 'url', url };
    const response = await this.send('/sources', { method: 'POST', body: JSON.stringify(body) }, signal);
    return parseIngestionStatus(await this.json(response));
  }

  async ingestionStatus(sourceId: string, signal: AbortSignal): Promise<IngestionStatus> {
    const response = await this.send(`/sources/${encodeURIComponent(sourceId)}`, { method: 'GET' }, signal);
    return parseIngestionStatus(await this.json(response));
  }

  async *streamReply(request: ReplyRequest, signal: AbortSignal): AsyncIterable<ReplyEvent> {
    // Only URL sources this backend has read are sent; documents never leave the browser.
    const localIdOf = new Map<string, string>();
    for (const source of request.sources) {
      const remote = readySourceId(source, this.backendId);
      if (remote) localIdOf.set(remote, source.id);
    }
    const body: ChatRequest = {
      protocolVersion: PROTOCOL_VERSION,
      conversationId: request.conversationId,
      question: request.question,
      sourceIds: [...localIdOf.keys()],
      history: request.history
        .filter((m) => (m.status === 'done' || m.status === 'stopped') && m.content.trim() !== '')
        .map(({ role, content }) => ({ role, content })),
      attempt: request.attempt,
    };
    if (request.model) body.model = request.model;
    if (request.approval) body.approval = { ...request.approval };

    // Our own controller, so the idle timeout and an early exit can also end the request.
    const controller = new AbortController();
    const abort = () => controller.abort();
    signal.addEventListener('abort', abort, { once: true });
    let timedOut = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const touch = () => {
      clearTimeout(timer);
      timer = setTimeout(() => {
        timedOut = true;
        controller.abort();
      }, this.idleTimeoutMs);
    };

    try {
      touch();
      const response = await this.send(
        '/chat',
        { method: 'POST', body: JSON.stringify(body), headers: { Accept: 'text/event-stream' } },
        controller.signal,
      );
      if (!response.body) throw new ChatApiError('protocol', true, 'response has no body');

      for await (const data of readSseData(response.body, touch)) {
        const event = parseEvent(data);
        if (!event) continue;
        if (event.type === 'error') throw new ChatApiError(event.code, event.retryable, event.message);
        if (event.type === 'citation') {
          const sourceId = localIdOf.get(event.citation.sourceId);
          if (sourceId) yield { type: 'citation', citation: { ...event.citation, sourceId } };
          continue;
        }
        if (event.type === 'retrieval') {
          // Passages are reported by app source id; ones from sources we didn't send are dropped.
          const references = event.references.flatMap((r) => {
            const sourceId = localIdOf.get(r.sourceId);
            return sourceId ? [{ ...r, sourceId }] : [];
          });
          if (references.length) yield { ...event, references };
          continue;
        }
        yield event;
        if (event.type === 'done') return;
      }
      throw new ChatApiError('unavailable', true, 'stream ended without a done event');
    } catch (error) {
      if (timedOut && !signal.aborted) {
        throw new ChatApiError('timeout', true, `no event for ${this.idleTimeoutMs} ms`);
      }
      throw error;
    } finally {
      clearTimeout(timer);
      signal.removeEventListener('abort', abort);
      // Closes the connection if the reply ended early, so the backend can stop generating.
      controller.abort();
    }
  }

  async listModels(signal: AbortSignal): Promise<ModelList | null> {
    try {
      const response = await this.send('/models', { method: 'GET' }, signal);
      return parseModelList(await this.json(response));
    } catch {
      // Model choice is optional: any failure leaves the backend default in place.
      return null;
    }
  }

  private async send(path: string, init: RequestInit, signal: AbortSignal): Promise<Response> {
    const headers: Record<string, string> = { Accept: 'application/json', ...(init.headers as Record<string, string>) };
    if (init.body !== undefined) headers['Content-Type'] = 'application/json';
    // Set last, so a caller's headers can't drop it.
    if (this.apiKey) headers[API_KEY_HEADER] = this.apiKey;
    let response: Response;
    try {
      response = await this.fetchFn(`${this.baseUrl}${path}`, { ...init, headers, signal });
    } catch (error) {
      if (signal.aborted) throw error;
      throw new ChatApiError('unavailable', true, error instanceof Error ? error.message : String(error));
    }
    if (!response.ok) {
      const detail = await response.text().catch(() => '');
      throw fromHttpStatus(response.status, detail.slice(0, MAX_DETAIL) || response.statusText);
    }
    return response;
  }

  private async json(response: Response): Promise<unknown> {
    try {
      return await response.json();
    } catch {
      throw new ChatApiError('protocol', true, 'response is not valid JSON');
    }
  }
}
