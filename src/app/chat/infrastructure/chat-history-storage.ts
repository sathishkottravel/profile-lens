import { inject, Injectable } from '@angular/core';
import type {
  ApprovalRequest,
  Attachment,
  Citation,
  Conversation,
  Diagnostics,
  Message,
  MessageStatus,
  ProfileSource,
  Retrieval,
  SourceIngestion,
  StructuredBlock,
  ToolStep,
} from '../models/chat.models';
import { BROWSER_STORAGE, readJson, writeJson } from './browser-storage';

export const CHAT_HISTORY_KEY = 'pl-chat-history';
export const CHAT_HISTORY_VERSION = 1;

/**
 * Result of loading history:
 * - `missing`: nothing saved yet (first visit);
 * - `invalid`: something is saved but unreadable or from an unknown version;
 * - `ok`: the saved conversations (possibly an empty list).
 */
export type HistoryLoad =
  | { kind: 'missing' }
  | { kind: 'invalid' }
  | { kind: 'ok'; conversations: Conversation[] };

/** Saves and restores conversation history in browser storage. Never throws. */
@Injectable({ providedIn: 'root' })
export class ChatHistoryStorage {
  private readonly storage = inject(BROWSER_STORAGE);

  load(): HistoryLoad {
    const read = readJson(this.storage, CHAT_HISTORY_KEY);
    if (read.kind !== 'ok') return read;
    const conversations = parseHistory(read.value);
    return conversations ? { kind: 'ok', conversations } : { kind: 'invalid' };
  }

  /** Returns false when the history could not be written. */
  save(conversations: readonly Conversation[]): boolean {
    return writeJson(this.storage, CHAT_HISTORY_KEY, {
      version: CHAT_HISTORY_VERSION,
      conversations: conversations.map(serializeConversation),
    });
  }
}

// --- writing ---------------------------------------------------------------------------------

function serializeSource(source: ProfileSource): ProfileSource {
  if (source.kind === 'url') return source;
  // Only metadata is kept: the file contents never reach storage.
  const { file: _file, ...attachment } = source.attachment;
  return { ...source, attachment };
}

function serializeMessage(message: Message) {
  // A reply still in progress cannot be resumed after a reload; keep its text as stopped.
  const status: MessageStatus =
    message.status === 'pending' || message.status === 'streaming' ? 'stopped' : message.status;
  return {
    ...message,
    status,
    createdAt: message.createdAt.toISOString(),
    sources: message.sources?.map(serializeSource),
    // A tool still running cannot finish after a reload.
    steps: message.steps?.map((s) => (s.state === 'running' ? { ...s, state: 'stopped' } : s)),
  };
}

function serializeConversation(conversation: Conversation) {
  return {
    ...conversation,
    updatedAt: conversation.updatedAt.toISOString(),
    sources: conversation.sources.map(serializeSource),
    messages: conversation.messages.map(serializeMessage),
  };
}

// --- reading ---------------------------------------------------------------------------------

type Json = Record<string, unknown>;

const isObject = (v: unknown): v is Json => typeof v === 'object' && v !== null && !Array.isArray(v);
const isString = (v: unknown): v is string => typeof v === 'string';
const optional = <T>(v: unknown, guard: (x: unknown) => x is T): v is T | undefined =>
  v === undefined || guard(v);
const STATUSES: readonly MessageStatus[] = ['pending', 'streaming', 'done', 'stopped', 'error', 'awaiting-approval'];
const isCount = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v) && v >= 0;
const isLabelValue = (v: unknown): v is { label: string; value: string } =>
  isObject(v) && isString(v['label']) && isString(v['value']);
const isStringArray = (v: unknown): v is string[] => Array.isArray(v) && v.every(isString);

function parseDate(v: unknown): Date | null {
  if (!isString(v)) return null;
  const date = new Date(v);
  return Number.isNaN(date.getTime()) ? null : date;
}

function parseAttachment(v: unknown): Attachment | null {
  if (!isObject(v) || !isString(v['id']) || !isString(v['name']) || typeof v['size'] !== 'number') {
    return null;
  }
  if (!optional(v['mimeType'], isString)) return null;
  return { id: v['id'], name: v['name'], size: v['size'], mimeType: v['mimeType'] };
}

const INGESTION_STATUSES: readonly string[] = ['ingesting', 'ready', 'failed'];

function parseIngestion(v: unknown): SourceIngestion | null {
  if (!isObject(v) || !isString(v['backend']) || !INGESTION_STATUSES.includes(v['status'] as string)) return null;
  if (!optional(v['sourceId'], isString)) return null;
  const ingestion: SourceIngestion = { backend: v['backend'], status: v['status'] as SourceIngestion['status'] };
  if (v['sourceId'] !== undefined) ingestion.sourceId = v['sourceId'];
  return ingestion;
}

function parseSource(v: unknown): ProfileSource | null {
  if (!isObject(v) || !isString(v['id'])) return null;
  if (v['kind'] === 'url') {
    if (!isString(v['url'])) return null;
    const source: ProfileSource = { id: v['id'], kind: 'url', url: v['url'] };
    if (v['ingestion'] !== undefined) {
      const ingestion = parseIngestion(v['ingestion']);
      if (!ingestion) return null;
      source.ingestion = ingestion;
    }
    return source;
  }
  if (v['kind'] === 'document') {
    const attachment = parseAttachment(v['attachment']);
    return attachment ? { id: v['id'], kind: 'document', attachment } : null;
  }
  return null;
}

function parseCitation(v: unknown): Citation | null {
  if (!isObject(v)) return null;
  const { id, sourceId, kind, label, href, title, description } = v;
  if (![id, sourceId, label, title, description].every(isString)) return null;
  if (kind !== 'url' && kind !== 'document') return null;
  if (!optional(href, isString)) return null;
  const citation: Citation = {
    id: id as string,
    sourceId: sourceId as string,
    kind,
    label: label as string,
    href,
    title: title as string,
    description: description as string,
  };
  // A bad marker only loses the inline chip.
  const marker = v['marker'];
  if (Number.isInteger(marker) && (marker as number) > 0) citation.marker = marker as number;
  return citation;
}

// Agent details are optional extras: a malformed one is dropped, the message is kept.

const STEP_STATES: readonly string[] = ['running', 'done', 'error', 'stopped'];

function parseStep(v: unknown): ToolStep | null {
  if (!isObject(v) || !isString(v['id']) || !isString(v['name']) || !STEP_STATES.includes(v['state'] as string)) {
    return null;
  }
  if (!isCount(v['startedAt']) || !optional(v['endedAt'], isCount) || !optional(v['label'], isString)) return null;
  if (!optional(v['errorText'], isString)) return null;
  // Restored running steps can never finish.
  const state = v['state'] === 'running' ? 'stopped' : (v['state'] as ToolStep['state']);
  const step: ToolStep = { id: v['id'], name: v['name'], state, startedAt: v['startedAt'] };
  if (v['label'] !== undefined) step.label = v['label'];
  if ('input' in v) step.input = v['input'];
  if ('output' in v) step.output = v['output'];
  if (v['inputTruncated'] === true) step.inputTruncated = true;
  if (v['outputTruncated'] === true) step.outputTruncated = true;
  if (v['errorText'] !== undefined) step.errorText = v['errorText'];
  if (v['endedAt'] !== undefined) step.endedAt = v['endedAt'];
  return step;
}

function parseRetrieval(v: unknown): Retrieval | null {
  if (!isObject(v) || !isString(v['sourceId']) || !isString(v['label']) || !isString(v['snippet'])) return null;
  if (!optional(v['location'], isString)) return null;
  if (v['score'] !== undefined && !(typeof v['score'] === 'number' && Number.isFinite(v['score']))) return null;
  const retrieval: Retrieval = { sourceId: v['sourceId'], label: v['label'], snippet: v['snippet'] };
  if (v['score'] !== undefined) retrieval.score = v['score'] as number;
  if (v['location'] !== undefined) retrieval.location = v['location'];
  return retrieval;
}

function parseBlock(v: unknown): StructuredBlock | null {
  if (!isObject(v) || !optional(v['title'], isString)) return null;
  const title = v['title'] !== undefined ? { title: v['title'] as string } : {};
  switch (v['kind']) {
    case 'table': {
      const rows = v['rows'];
      if (!isStringArray(v['columns']) || !Array.isArray(rows) || !rows.every(isStringArray)) return null;
      return { kind: 'table', ...title, columns: v['columns'], rows };
    }
    case 'key-value': {
      const items = v['items'];
      if (!Array.isArray(items) || !items.every(isLabelValue)) return null;
      return { kind: 'key-value', ...title, items: items.map(({ label, value }) => ({ label, value })) };
    }
    case 'json':
      return 'data' in v ? { kind: 'json', ...title, data: v['data'] } : null;
    default:
      return null;
  }
}

const SEVERITIES: readonly string[] = ['info', 'warning', 'destructive'];

function parseApproval(v: unknown): ApprovalRequest | null {
  if (!isObject(v) || !isString(v['id']) || !isString(v['title']) || !SEVERITIES.includes(v['severity'] as string)) {
    return null;
  }
  const parameters = v['parameters'];
  if (!Array.isArray(parameters) || !parameters.every(isLabelValue)) return null;
  if (!optional(v['description'], isString) || !optional(v['action'], isString)) return null;
  const decision = v['decision'];
  if (decision !== undefined && decision !== 'approve' && decision !== 'reject') return null;
  const approval: ApprovalRequest = {
    id: v['id'],
    title: v['title'],
    severity: v['severity'] as ApprovalRequest['severity'],
    parameters: parameters.map(({ label, value }) => ({ label, value })),
  };
  if (v['description'] !== undefined) approval.description = v['description'];
  if (v['action'] !== undefined) approval.action = v['action'];
  if (decision !== undefined) approval.decision = decision;
  return approval;
}

const DIAGNOSTIC_STRINGS = ['traceId', 'model'] as const;
const DIAGNOSTIC_COUNTS = ['inputTokens', 'outputTokens', 'totalTokens', 'firstTokenMs', 'totalMs'] as const;

function parseDiagnostics(v: unknown): Diagnostics | null {
  if (!isObject(v)) return null;
  const diagnostics: Diagnostics = {};
  for (const key of DIAGNOSTIC_STRINGS) if (isString(v[key])) diagnostics[key] = v[key];
  for (const key of DIAGNOSTIC_COUNTS) if (isCount(v[key])) diagnostics[key] = v[key];
  return diagnostics;
}

/** The valid items of a list; a non-list or an empty result gives undefined. */
function parseSome<T>(v: unknown, parse: (x: unknown) => T | null): T[] | undefined {
  if (!Array.isArray(v)) return undefined;
  const items = v.map(parse).filter((x): x is T => x !== null);
  return items.length ? items : undefined;
}

/** Parses every item, or returns null if any item is invalid. */
function parseAll<T>(v: unknown, parse: (x: unknown) => T | null): T[] | null {
  if (!Array.isArray(v)) return null;
  const items: T[] = [];
  for (const raw of v) {
    const item = parse(raw);
    if (item === null) return null;
    items.push(item);
  }
  return items;
}

function parseMessage(v: unknown): Message | null {
  if (!isObject(v) || !isString(v['id']) || !isString(v['content'])) return null;
  const role = v['role'];
  const status = v['status'] as MessageStatus;
  const createdAt = parseDate(v['createdAt']);
  if ((role !== 'user' && role !== 'assistant') || !STATUSES.includes(status) || !createdAt) {
    return null;
  }
  const message: Message = { id: v['id'], role, content: v['content'], status, createdAt };
  if (v['sources'] !== undefined) {
    const sources = parseAll(v['sources'], parseSource);
    if (!sources) return null;
    message.sources = sources;
  }
  if (v['citations'] !== undefined) {
    const citations = parseAll(v['citations'], parseCitation);
    if (!citations) return null;
    message.citations = citations;
  }
  if (v['error'] !== undefined) {
    if (!isString(v['error'])) return null;
    message.error = v['error'];
  }
  if (v['retryable'] !== undefined) {
    if (typeof v['retryable'] !== 'boolean') return null;
    message.retryable = v['retryable'];
  }
  const steps = parseSome(v['steps'], parseStep);
  if (steps) message.steps = steps;
  const retrievals = parseSome(v['retrievals'], parseRetrieval);
  if (retrievals) message.retrievals = retrievals;
  const blocks = parseSome(v['blocks'], parseBlock);
  if (blocks) message.blocks = blocks;
  const approval = v['approval'] === undefined ? null : parseApproval(v['approval']);
  if (approval) message.approval = approval;
  const diagnostics = v['diagnostics'] === undefined ? null : parseDiagnostics(v['diagnostics']);
  if (diagnostics) message.diagnostics = diagnostics;
  if (isString(v['requestedModel'])) message.requestedModel = v['requestedModel'];
  // Older tabs may have saved a reply mid-stream; it can never resume.
  if (status === 'pending' || status === 'streaming') message.status = 'stopped';
  // A reply can only wait for a decision on a request it still has.
  if (status === 'awaiting-approval' && (!message.approval || message.approval.decision)) message.status = 'stopped';
  return message;
}

function parseConversation(v: unknown): Conversation | null {
  if (!isObject(v) || !isString(v['id']) || !isString(v['title'])) return null;
  const updatedAt = parseDate(v['updatedAt']);
  const sources = parseAll(v['sources'], parseSource);
  const messages = parseAll(v['messages'], parseMessage);
  if (!updatedAt || !sources || !messages || !optional(v['preview'], isString)) return null;
  return { id: v['id'], title: v['title'], preview: v['preview'] ?? '', updatedAt, sources, messages };
}

function parseHistory(v: unknown): Conversation[] | null {
  if (!isObject(v) || v['version'] !== CHAT_HISTORY_VERSION) return null;
  return parseAll(v['conversations'], parseConversation);
}
