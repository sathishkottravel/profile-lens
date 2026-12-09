import { inject, Injectable } from '@angular/core';
import type {
  Attachment,
  Citation,
  Conversation,
  Message,
  MessageStatus,
  ProfileSource,
  SourceIngestion,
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
const STATUSES: readonly MessageStatus[] = ['pending', 'streaming', 'done', 'stopped', 'error'];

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
  return {
    id: id as string,
    sourceId: sourceId as string,
    kind,
    label: label as string,
    href,
    title: title as string,
    description: description as string,
  };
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
  // Older tabs may have saved a reply mid-stream; it can never resume.
  if (status === 'pending' || status === 'streaming') message.status = 'stopped';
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
