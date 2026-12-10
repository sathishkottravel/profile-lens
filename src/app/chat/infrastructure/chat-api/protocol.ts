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
  /** Agent extension: the model the user chose. Left out for the backend default. */
  model?: string;
  /** Agent extension: the decision on a paused reply's approval request. */
  approval?: ApprovalDecision;
}

export interface ApprovalDecision {
  approvalId: string;
  decision: 'approve' | 'reject';
}

/** Response of `GET /models` (agent extension). */
export interface ModelList {
  default: string;
  models: { id: string; default: boolean }[];
}

export interface WireCitation {
  sourceId: string;
  title?: string;
  snippet?: string;
  url?: string;
  /** Agent extension: the `[n]` marker the reply text uses for this citation. */
  marker?: number;
}

export type AgentPhase = 'thinking' | 'retrieving' | 'calling-tool' | 'awaiting-approval' | 'writing';
export const AGENT_PHASES: readonly AgentPhase[] = [
  'thinking',
  'retrieving',
  'calling-tool',
  'awaiting-approval',
  'writing',
];

export interface WireRetrievalReference {
  sourceId: string;
  snippet: string;
  title?: string;
  score?: number;
  location?: string;
}

export type WireApprovalSeverity = 'info' | 'warning' | 'destructive';

export interface WireApprovalRequest {
  approvalId: string;
  title: string;
  description?: string;
  action?: string;
  severity?: WireApprovalSeverity;
  parameters?: { label: string; value: string }[];
}

export type WireStructuredBlock =
  | { kind: 'table'; title?: string; columns: string[]; rows: string[][] }
  | { kind: 'key-value'; title?: string; items: { label: string; value: string }[] }
  | { kind: 'json'; title?: string; data: unknown };

export interface WireUsage {
  inputTokens?: number;
  outputTokens?: number;
  totalTokens?: number;
}

/** One Server-Sent Event of a streamed reply. */
export type ChatStreamEvent =
  | { type: 'text-delta'; delta: string }
  | { type: 'citation'; citation: WireCitation }
  | { type: 'tool-start'; toolCallId: string; name: string; label?: string; input?: unknown }
  | { type: 'tool-end'; toolCallId: string; status: 'ok' | 'error'; output?: unknown; errorText?: string }
  | { type: 'done'; finishReason?: 'stop' | 'length'; awaiting?: 'approval' }
  | { type: 'error'; code: ChatErrorCode; message?: string; retryable: boolean }
  // Agent extension (still protocol version 1): optional events older apps ignore.
  | { type: 'status'; status: AgentPhase; label?: string }
  | { type: 'retrieval'; toolCallId?: string; references: WireRetrievalReference[] }
  | { type: 'approval-request'; request: WireApprovalRequest }
  | { type: 'structured'; block: WireStructuredBlock }
  | { type: 'diagnostics'; traceId?: string; model?: string; usage?: WireUsage };

export type ChatStreamEventType = ChatStreamEvent['type'];

const KNOWN_TYPES: readonly string[] = [
  'text-delta',
  'citation',
  'tool-start',
  'tool-end',
  'done',
  'error',
  'status',
  'retrieval',
  'approval-request',
  'structured',
  'diagnostics',
] satisfies ChatStreamEventType[];

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v);
const isStr = (v: unknown): v is string => typeof v === 'string';
const optStr = (v: unknown): v is string | undefined => v === undefined || isStr(v);
const isCount = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v) && v >= 0;
const optCount = (v: unknown): v is number | undefined => v === undefined || isCount(v);
const optNum = (v: unknown): v is number | undefined =>
  v === undefined || (typeof v === 'number' && Number.isFinite(v));
const isStrArray = (v: unknown): v is string[] => Array.isArray(v) && v.every(isStr);
const isLabelValue = (v: unknown): v is { label: string; value: string } =>
  isObj(v) && isStr(v['label']) && isStr(v['value']);

/** Copies the listed keys whose value is not `undefined`. */
function pick<T extends object>(source: Obj, keys: readonly (keyof T & string)[]): Partial<T> {
  const out: Partial<T> = {};
  for (const key of keys) if (source[key] !== undefined) (out as Obj)[key] = source[key];
  return out;
}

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
      const marker = c['marker'];
      if (marker !== undefined && !(Number.isInteger(marker) && (marker as number) > 0)) {
        invalid('citation with a bad marker');
      }
      const citation: WireCitation = { sourceId: c['sourceId'] };
      if (c['title'] !== undefined) citation.title = c['title'];
      if (c['snippet'] !== undefined) citation.snippet = c['snippet'];
      if (c['url'] !== undefined) citation.url = c['url'];
      if (marker !== undefined) citation.marker = marker as number;
      return { type: 'citation', citation };
    }
    case 'tool-start':
      if (!isStr(e['toolCallId']) || !isStr(e['name']) || !optStr(e['label'])) invalid('tool-start with a bad shape');
      return {
        type: 'tool-start',
        toolCallId: e['toolCallId'],
        name: e['name'],
        ...pick<{ label: string; input: unknown }>(e, ['label', 'input']),
      };
    case 'tool-end':
      if (!isStr(e['toolCallId']) || (e['status'] !== 'ok' && e['status'] !== 'error') || !optStr(e['errorText'])) {
        invalid('tool-end with a bad shape');
      }
      return {
        type: 'tool-end',
        toolCallId: e['toolCallId'],
        status: e['status'],
        ...pick<{ output: unknown; errorText: string }>(e, ['output', 'errorText']),
      };
    case 'done': {
      const reason = e['finishReason'];
      if (reason !== undefined && reason !== 'stop' && reason !== 'length') invalid('done with a bad finishReason');
      if (e['awaiting'] !== undefined && e['awaiting'] !== 'approval') invalid('done with a bad awaiting');
      const done: ChatStreamEvent = { type: 'done' };
      if (reason !== undefined) done.finishReason = reason;
      if (e['awaiting'] === 'approval') done.awaiting = 'approval';
      return done;
    }
    case 'status':
      if (!AGENT_PHASES.includes(e['status'] as AgentPhase) || !optStr(e['label'])) invalid('status with a bad shape');
      return { type: 'status', status: e['status'] as AgentPhase, ...pick<{ label: string }>(e, ['label']) };
    case 'retrieval': {
      const refs = e['references'];
      if (!optStr(e['toolCallId']) || !Array.isArray(refs)) invalid('retrieval with a bad shape');
      const references = refs.map((r): WireRetrievalReference => {
        if (
          !isObj(r) ||
          !isStr(r['sourceId']) ||
          !isStr(r['snippet']) ||
          !optStr(r['title']) ||
          !optNum(r['score']) ||
          !optStr(r['location'])
        ) {
          invalid('retrieval reference with a bad shape');
        }
        return {
          sourceId: r['sourceId'],
          snippet: r['snippet'],
          ...pick<WireRetrievalReference>(r, ['title', 'score', 'location']),
        };
      });
      return { type: 'retrieval', references, ...pick<{ toolCallId: string }>(e, ['toolCallId']) };
    }
    case 'approval-request': {
      const severity = e['severity'];
      const params = e['parameters'];
      if (
        !isStr(e['approvalId']) ||
        !isStr(e['title']) ||
        !optStr(e['description']) ||
        !optStr(e['action']) ||
        (severity !== undefined && severity !== 'info' && severity !== 'warning' && severity !== 'destructive') ||
        (params !== undefined && !(Array.isArray(params) && params.every(isLabelValue)))
      ) {
        invalid('approval-request with a bad shape');
      }
      const request: WireApprovalRequest = {
        approvalId: e['approvalId'],
        title: e['title'],
        ...pick<WireApprovalRequest>(e, ['description', 'action', 'severity']),
      };
      if (params !== undefined) {
        request.parameters = (params as { label: string; value: string }[]).map(({ label, value }) => ({ label, value }));
      }
      return { type: 'approval-request', request };
    }
    case 'structured': {
      // Unknown or malformed blocks are skipped (not a failure), so newer block kinds degrade.
      const block = parseBlock(e['block']);
      return block ? { type: 'structured', block } : null;
    }
    case 'diagnostics': {
      const usage = e['usage'];
      if (
        !optStr(e['traceId']) ||
        !optStr(e['model']) ||
        (usage !== undefined &&
          !(isObj(usage) && optCount(usage['inputTokens']) && optCount(usage['outputTokens']) && optCount(usage['totalTokens'])))
      ) {
        invalid('diagnostics with a bad shape');
      }
      const event: ChatStreamEvent = { type: 'diagnostics', ...pick<{ traceId: string; model: string }>(e, ['traceId', 'model']) };
      if (isObj(usage)) event.usage = pick<WireUsage>(usage, ['inputTokens', 'outputTokens', 'totalTokens']);
      return event;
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

/** A structured block, or `null` when its kind is unknown or its shape is malformed. */
function parseBlock(b: unknown): WireStructuredBlock | null {
  if (!isObj(b) || !optStr(b['title'])) return null;
  const title = pick<{ title: string }>(b, ['title']);
  switch (b['kind']) {
    case 'table': {
      const columns = b['columns'];
      const rows = b['rows'];
      if (!isStrArray(columns) || !Array.isArray(rows) || !rows.every(isStrArray)) return null;
      return { kind: 'table', ...title, columns: [...columns], rows: rows.map((r) => [...r]) };
    }
    case 'key-value': {
      const items = b['items'];
      if (!Array.isArray(items) || !items.every(isLabelValue)) return null;
      return { kind: 'key-value', ...title, items: items.map(({ label, value }) => ({ label, value })) };
    }
    case 'json':
      if (!('data' in b)) return null;
      return { kind: 'json', ...title, data: b['data'] };
    default:
      return null;
  }
}

/** Validates a `GET /models` response body. */
export function parseModelList(value: unknown): ModelList {
  if (
    !isObj(value) ||
    !isStr(value['default']) ||
    !Array.isArray(value['models']) ||
    !value['models'].every((m) => isObj(m) && isStr(m['id']) && (m['default'] === undefined || typeof m['default'] === 'boolean'))
  ) {
    invalid('model list with a bad shape');
  }
  const models = (value['models'] as Obj[]).map((m) => ({ id: m['id'] as string, default: m['default'] === true }));
  return { default: value['default'], models };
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
