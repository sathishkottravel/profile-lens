/*
 * Chat feature models, shared by the ui, state and infrastructure layers.
 * Plain readonly data only: everything here can be saved to and restored from browser storage
 * (except `Attachment.file`, which is never stored).
 */

export type MessageRole = 'user' | 'assistant';

/**
 * Lifecycle of a message. User messages are always `done`. An assistant reply starts `pending`
 * (no text yet), becomes `streaming` when text arrives, and ends `done`, `stopped` (cancelled by
 * the user or interrupted by a reload) or `error`.
 */
export type MessageStatus = 'pending' | 'streaming' | 'done' | 'stopped' | 'error';

/**
 * A document attached in the browser. Its contents are never uploaded, parsed or stored.
 * `file` exists only for documents attached during this visit; restored documents are metadata.
 */
export interface Attachment {
  id: string;
  name: string;
  /** Size in bytes. */
  size: number;
  mimeType?: string;
  file?: File;
}

/** The `SourceIngestion.backend` of sources read in mock mode. */
export const MOCK_BACKEND = 'mock';

/** Progress of reading a profile URL for the assistant. */
export type IngestionProgress = 'ingesting' | 'ready' | 'failed';

/**
 * How far the assistant got reading a profile URL. Tied to the backend that read it (`'mock'` or the
 * backend URL): with a different backend the URL counts as not read yet.
 */
export interface SourceIngestion {
  backend: string;
  status: IngestionProgress;
  /** The backend's id for the source, once it has issued one. */
  sourceId?: string;
}

/** Something the conversation is about: a profile URL or an attached document. */
export type ProfileSource =
  | { id: string; kind: 'url'; url: string; ingestion?: SourceIngestion }
  | { id: string; kind: 'document'; attachment: Attachment };

export type UrlSource = Extract<ProfileSource, { kind: 'url' }>;
export type DocumentSource = Extract<ProfileSource, { kind: 'document' }>;

/**
 * A profile source that a reply draws on. Self-contained (it copies label and link), so it keeps
 * naming the source after the source is removed from the conversation.
 */
export interface Citation {
  id: string;
  sourceId: string;
  kind: ProfileSource['kind'];
  /** Short text shown in the Sources row: the domain or the file name. */
  label: string;
  /** Link target, for URL citations only. */
  href?: string;
  title: string;
  description: string;
}

export interface Message {
  id: string;
  role: MessageRole;
  /** Plain text for user messages, Markdown for assistant replies. */
  content: string;
  status: MessageStatus;
  createdAt: Date;
  /** Snapshot of the sources in effect when a user message was sent. */
  sources?: readonly ProfileSource[];
  /** Sources an assistant reply draws on, set when the reply has finished. */
  citations?: readonly Citation[];
  /** User-facing reason, when `status` is `error`. */
  error?: string;
  /** Whether retrying a failed reply can help. A failed reply without it counts as retryable. */
  retryable?: boolean;
}

/** A conversation with its sources and thread. */
export interface Conversation {
  id: string;
  title: string;
  /** Last user question, shown under the title in the history list. */
  preview: string;
  updatedAt: Date;
  sources: readonly ProfileSource[];
  messages: readonly Message[];
}

export const NO_SOURCES: readonly ProfileSource[] = [];

export function profileUrlOf(sources: readonly ProfileSource[]): string | null {
  return sources.find((s): s is UrlSource => s.kind === 'url')?.url ?? null;
}

export function documentsOf(sources: readonly ProfileSource[]): Attachment[] {
  return sources.filter((s): s is DocumentSource => s.kind === 'document').map((s) => s.attachment);
}

/** The backend id of a URL source that `backend` has finished reading, else null. */
export function readySourceId(source: ProfileSource, backend: string): string | null {
  if (source.kind !== 'url') return null;
  const ingestion = source.ingestion;
  return ingestion?.backend === backend && ingestion.status === 'ready' ? (ingestion.sourceId ?? null) : null;
}

export function hasSources(sources: readonly ProfileSource[]): boolean {
  return sources.length > 0;
}

/** A URL without its scheme and trailing slash, e.g. "linkedin.com/in/jane-doe". */
export function displayUrl(url: string): string {
  return url.replace(/^https?:\/\//, '').replace(/^www\./, '').replace(/\/$/, '');
}

/** Short label for a source: its display URL or its file name. */
export function sourceLabel(source: ProfileSource): string {
  return source.kind === 'url' ? displayUrl(source.url) : source.attachment.name;
}

/** Human label for the sources, URL first, e.g. "linkedin.com/in/jane-doe and jane-cv.pdf". */
export function describeSources(sources: readonly ProfileSource[]): string | null {
  const parts = [...sources]
    .sort((a, b) => (a.kind === b.kind ? 0 : a.kind === 'url' ? -1 : 1))
    .map(sourceLabel);
  if (parts.length === 0) return null;
  if (parts.length === 1) return parts[0];
  return `${parts.slice(0, -1).join(', ')} and ${parts[parts.length - 1]}`;
}
