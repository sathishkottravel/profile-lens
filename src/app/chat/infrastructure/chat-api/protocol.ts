/*
 * ProfileLens backend protocol, version 1: JSON over HTTP, with replies streamed as Server-Sent
 * Events. Framework-neutral on purpose; see docs/backend-protocol.md.
 */
import { ChatApiError, ChatErrorCode, isChatErrorCode } from './errors';

export const PROTOCOL_VERSION = 1;

export type IngestionState = 'ingesting' | 'ready' | 'failed';

/** Body of `POST /sources`. Only URLs are ingested; `document` is reserved for a later version. */
export interface IngestRequest {
  protocolVersion: typeof PROTOCOL_VERSION;
  kind: 'url';
  url: string;
}

/** Response of `POST /sources` and `GET /sources/{sourceId}`. */
export interface IngestionStatus {
  sourceId: string;
  status: IngestionState;
  /** Backend explanation of a failure, for logs only. */
  error?: string;
}

/** Body of `POST /chat`. */
export interface ChatRequest {
  protocolVersion: typeof PROTOCOL_VERSION;
  conversationId: string;
  question: string;
  /** Backend ids of ingested sources the reply may draw on. */
  sourceIds: string[];
  /** Earlier messages of the conversation, oldest first. */
  history: { role: 'user' | 'assistant'; content: string }[];
  /** 1 for a new question; higher for a regenerate or retry. */
  attempt: number;
}

export interface WireCitation {
  sourceId: string;
  title?: string;
  snippet?: string;
  url?: string;
}

/** One Server-Sent Event of a streamed reply. */
export type ChatStreamEvent =
  | { type: 'text-delta'; delta: string }
  | { type: 'citation'; citation: WireCitation }
  | { type: 'tool-start'; toolCallId: string; name: string; label?: string }
  | { type: 'tool-end'; toolCallId: string; status: 'ok' | 'error' }
  | { type: 'done'; finishReason?: 'stop' | 'length' }
  | { type: 'error'; code: ChatErrorCode; message?: string; retryable: boolean };

export type ChatStreamEventType = ChatStreamEvent['type'];

const KNOWN_TYPES: readonly string[] = [
  'text-delta',
  'citation',
  'tool-start',
  'tool-end',
  'done',
  'error',
] satisfies ChatStreamEventType[];

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v);
const isStr = (v: unknown): v is string => typeof v === 'string';
const optStr = (v: unknown): v is string | undefined => v === undefined || isStr(v);

function invalid(reason: string): never {
  throw new ChatApiError('protocol', true, reason);
}

/**
 * Parses one SSE `data` payload. Returns `null` for an event of unknown type (to be ignored), and
 * throws a `protocol` error for malformed JSON or a known event with the wrong shape.
 */
export function parseEvent(data: string): ChatStreamEvent | null {
  let value: unknown;
  try {
    value = JSON.parse(data);
  } catch {
    invalid('event is not valid JSON');
  }
  if (!isObj(value) || !isStr(value['type'])) invalid('event has no type');
  const e = value;
  if (!KNOWN_TYPES.includes(e['type'] as string)) return null;

  switch (e['type'] as ChatStreamEventType) {
    case 'text-delta':
      if (!isStr(e['delta'])) invalid('text-delta without delta');
      return { type: 'text-delta', delta: e['delta'] };
    case 'citation': {
      const c = e['citation'];
      if (!isObj(c) || !isStr(c['sourceId']) || !optStr(c['title']) || !optStr(c['snippet']) || !optStr(c['url'])) {
        invalid('citation with a bad shape');
      }
      const citation: WireCitation = { sourceId: c['sourceId'] };
      if (c['title'] !== undefined) citation.title = c['title'];
      if (c['snippet'] !== undefined) citation.snippet = c['snippet'];
      if (c['url'] !== undefined) citation.url = c['url'];
      return { type: 'citation', citation };
    }
    case 'tool-start':
      if (!isStr(e['toolCallId']) || !isStr(e['name']) || !optStr(e['label'])) invalid('tool-start with a bad shape');
      return e['label'] === undefined
        ? { type: 'tool-start', toolCallId: e['toolCallId'], name: e['name'] }
        : { type: 'tool-start', toolCallId: e['toolCallId'], name: e['name'], label: e['label'] };
    case 'tool-end':
      if (!isStr(e['toolCallId']) || (e['status'] !== 'ok' && e['status'] !== 'error')) {
        invalid('tool-end with a bad shape');
      }
      return { type: 'tool-end', toolCallId: e['toolCallId'], status: e['status'] };
    case 'done': {
      const reason = e['finishReason'];
      if (reason !== undefined && reason !== 'stop' && reason !== 'length') invalid('done with a bad finishReason');
      return reason === undefined ? { type: 'done' } : { type: 'done', finishReason: reason };
    }
    case 'error': {
      if (!optStr(e['message']) || (e['retryable'] !== undefined && typeof e['retryable'] !== 'boolean')) {
        invalid('error with a bad shape');
      }
      // Unknown codes from newer backends degrade to a retryable internal error.
      const known = isChatErrorCode(e['code']);
      const event: ChatStreamEvent = {
        type: 'error',
        code: known ? (e['code'] as ChatErrorCode) : 'internal',
        retryable: typeof e['retryable'] === 'boolean' ? e['retryable'] : true,
      };
      if (e['message'] !== undefined) event.message = e['message'];
      return event;
    }
  }
}

/** Validates an ingestion status response body. */
export function parseIngestionStatus(value: unknown): IngestionStatus {
  if (
    !isObj(value) ||
    !isStr(value['sourceId']) ||
    (value['status'] !== 'ingesting' && value['status'] !== 'ready' && value['status'] !== 'failed') ||
    !optStr(value['error'])
  ) {
    invalid('ingestion status with a bad shape');
  }
  const status: IngestionStatus = { sourceId: value['sourceId'], status: value['status'] };
  if (value['error'] !== undefined) status.error = value['error'];
  return status;
}
